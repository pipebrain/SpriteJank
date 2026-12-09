"""Unit and integration tests for Doom PLAYPAL quantization, 2D slicer, and WAD/DEH compiler."""

from __future__ import annotations

from pathlib import Path
import struct
import numpy as np
from PIL import Image

from sprite_gen.palette import DoomPalette
from sprite_gen.project import SpriteProject
from sprite_gen.slicer import extract_foreground_mask, slice_and_scale_sheet
from sprite_gen.wad import (
    ENGINE_TARGETS,
    FRACUNIT,
    MONSTER_PRESETS,
    build_pwad,
    decode_doom_patch,
    encode_doom_patch,
    generate_dehacked_patch,
    generate_gameconf_json,
    generate_umapinfo_lump,
    inspect_wad,
)


def test_default_playpal_exact_256_colors() -> None:
    pal = DoomPalette.default()
    assert pal.rgb.shape == (256, 3)
    assert tuple(pal.rgb[0]) == (0, 0, 0)
    assert tuple(pal.rgb[4]) == (255, 255, 255)
    assert len(pal.to_hex_list()) == 256
    gpl = pal.to_gpl()
    assert gpl.startswith("GIMP Palette\n")
    assert "Index 0" in gpl
    assert "Index 255" in gpl


def test_doom_patch_roundtrip() -> None:
    pal = DoomPalette.default()
    rgba = np.zeros((32, 24, 4), dtype=np.uint8)
    # Create two separate vertical runs in column 10 to exercise multi-post column encoding
    rgba[4:12, 6:18] = [180, 140, 90, 255]
    rgba[18:28, 8:16] = [220, 20, 20, 255]

    indices, mask, q_rgba = pal.quantize_rgba(rgba)
    blob = encode_doom_patch(indices, mask, left_offset=12, top_offset=29)
    w, h, left, top, decoded = decode_doom_patch(blob, pal)

    assert (w, h, left, top) == (24, 32, 12, 29)
    assert np.array_equal(decoded, q_rgba)


def test_opaque_background_floodfill_slicer(tmp_path: Path) -> None:
    # Simulate an opaque RGB sheet (black background) with 5 distinct non-touching sprites
    canvas = np.zeros((200, 500, 4), dtype=np.uint8)
    canvas[..., 3] = 255  # completely opaque!
    for i in range(5):
        x0 = 25 + i * 95
        canvas[40:160, x0 : x0 + 45, :3] = [170, 140, 95]

    sheet_file = tmp_path / "opaque_strip.png"
    Image.fromarray(canvas).save(sheet_file)

    fg_mask, _ = extract_foreground_mask(canvas)
    assert fg_mask[0, 0] == np.False_
    assert fg_mask[100, 40] == np.True_

    sprites = slice_and_scale_sheet(sheet_file, expected_count=5, target_height=64)
    assert len(sprites) == 5
    for sp in sprites:
        assert sp.height == 64
        # Corners around sprite if any should be transparent and interior opaque
        assert (sp.rgba[..., 3] == 255).any()


def test_checkerboard_background_removal() -> None:
    # Simulate a fake 2-tone grey/white checkerboard background
    canvas = np.zeros((160, 240, 4), dtype=np.uint8)
    canvas[..., 3] = 255
    for y in range(0, 160, 16):
        for x in range(0, 240, 16):
            color = 240 if ((x // 16 + y // 16) % 2 == 0) else 190
            canvas[y : y + 16, x : x + 16, :3] = color
    # Place warm brown/red pixel-art box in the center
    canvas[40:120, 80:160, :3] = [150, 75, 35]

    fg_mask, _ = extract_foreground_mask(canvas)
    assert not fg_mask[4, 4]
    assert not fg_mask[4, 20]
    assert fg_mask[80, 120]


def test_never_saws_wide_death_corpse_in_half() -> None:
    # Regression test: 5 intact poses (including wide kneeling/prone corpses) asked for 6 columns
    # must return 5 intact uncut masks rather than sawing a wide corpse vertically down the middle!
    from sprite_gen.slicer import cluster_sprite_masks

    fg = np.zeros((200, 1000), dtype=bool)
    # 3 tall narrow poses + 2 wide horizontal corpses
    fg[30:180, 20:90] = True
    fg[35:180, 130:200] = True
    fg[55:180, 240:320] = True
    fg[90:180, 360:580] = True   # wide kneeling pose + dropped helmet
    fg[135:180, 630:960] = True  # wide horizontal prone corpse

    masks = cluster_sprite_masks(fg, expected_count=6)
    assert len(masks) == 5
    # Verify wide kneeling pose (360..580) and prone corpse (630..960) remain completely intact!
    xs3 = np.where(masks[3].any(axis=0))[0]
    xs4 = np.where(masks[4].any(axis=0))[0]
    assert (int(xs3[0]), int(xs3[-1])) == (360, 579)
    assert (int(xs4[0]), int(xs4[-1])) == (630, 959)


def test_dehacked_all_presets_valid() -> None:
    for key, preset in MONSTER_PRESETS.items():
        if preset.id24_only:
            continue
        deh = generate_dehacked_patch(key, engine_target="vanilla", monster_name="Test Skeleton")
        assert "Patch File for DeHackEd v3.0" in deh
        assert "Doom version = 19" in deh
        assert "Patch format = 6" in deh
        assert f"Thing {preset.deh_thing_num}" in deh
        assert f"Sprite number = {preset.sprite_num}" in deh


def test_id24_additive_actor_gameconf_and_pwad() -> None:
    assert set(ENGINE_TARGETS.keys()) == {"vanilla", "id24"}
    deh = generate_dehacked_patch(
        "CUSTOM",
        engine_target="id24",
        monster_name="Armored Skeleton Warrior",
        custom_prefix="SKWR",
        custom_doomednum=15001,
        shield_block_invuln=True,
        riposte_range_units=96,
        melee_damage_base=8,
        melee_damage_dice=8,
        melee_range_units=72,
    )
    assert "Doom version = 2021" in deh
    assert "Thing 151 (Armored Skeleton Warrior)" in deh
    assert "ID # = 15001" in deh
    assert f"Melee range = {72 * FRACUNIT}" in deh
    assert "[CODEPTR]" in deh
    assert "RemoveFlags" in deh
    assert "AddFlags" in deh
    assert "JumpIfTargetCloser" in deh
    assert "MonsterMeleeAttack" in deh
    assert "[SPRITES]\n145 = SKWR" in deh

    gc = generate_gameconf_json(title="Armored Skeleton Warrior")
    assert '"executable": "id24"' in gc
    um = generate_umapinfo_lump(monster_name="Armored Skeleton Warrior")
    assert "MAP MAP01" in um

    pal = DoomPalette.default()
    rgba = np.zeros((16, 12, 4), dtype=np.uint8)
    rgba[2:14, 2:10] = [160, 120, 80, 255]
    idx, mask, _ = pal.quantize_rgba(rgba)
    patch = encode_doom_patch(idx, mask, left_offset=6, top_offset=13)

    wad_bytes = build_pwad(
        [("SKWRA1", patch)],
        engine_target="id24",
        gameconf_json=gc,
        umapinfo_text=um,
        dehacked_text=deh,
        include_test_map=True,
        monster_doomednum=15001,
    )
    names = [e["name"] for e in inspect_wad(wad_bytes)]
    assert names[0] == "GAMECONF"
    assert names[1] == "UMAPINFO"
    assert names[2] == "DEHACKED"
    assert "MAP01" in names
    assert "S_START" in names
    assert "SKWRA1" in names
    assert names[-1] == "S_END"


def test_pwad_and_map01_arena_structure() -> None:
    pal = DoomPalette.default()
    rgba = np.zeros((16, 12, 4), dtype=np.uint8)
    rgba[2:14, 2:10] = [160, 120, 80, 255]
    idx, mask, _ = pal.quantize_rgba(rgba)
    patch = encode_doom_patch(idx, mask, left_offset=6, top_offset=13)

    deh = generate_dehacked_patch("SKEL")
    wad_bytes = build_pwad(
        [("SKELA1", patch)],
        dehacked_text=deh,
        include_test_map=True,
        monster_doomednum=66,
    )
    entries = inspect_wad(wad_bytes)
    names = [e["name"] for e in entries]
    assert names[0] == "DEHACKED"
    assert "MAP01" in names
    assert "NODES" in names
    assert "BLOCKMAP" in names
    assert "SS_START" in names
    assert "SKELA1" in names
    assert names[-1] == "S_END"

    # Verify NODES lump is exactly 28 bytes (1 valid vanilla BSP node)
    nodes_entry = next(e for e in entries if e["name"] == "NODES")
    assert nodes_entry["size"] == 28
    # Verify PWAD header
    magic, count, _ = struct.unpack_from("<4sII", wad_bytes, 0)
    assert magic == b"PWAD"
    assert count == len(entries)


def test_real_skele_master_sheet_slicing() -> None:
    repo_root = Path(__file__).resolve().parents[1]
    proj = SpriteProject.load_or_create(repo_root / "projects", "skele")
    if not proj.sheet_path("A").exists():
        return
    manifest = proj.process_all_sheets()
    a_lumps = [m for m in manifest if m.strip_id == "A"]
    assert len(a_lumps) == 5
    p = proj.config.effective_prefix
    assert [m.lump_name for m in a_lumps] == [
        f"{p}A1",
        f"{p}A2A8",
        f"{p}A3A7",
        f"{p}A4A6",
        f"{p}A5",
    ]
    for m in a_lumps:
        assert 68 <= m.height <= 76
        assert 18 <= m.width <= 48
