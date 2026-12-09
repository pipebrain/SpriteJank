"""Doom II (Vanilla v1.666 & Commercial DOOM + DOOM II ID24) WAD, Arena, and DeHackEd compiler."""

from __future__ import annotations

from dataclasses import dataclass
import json
import math
import struct
import numpy as np

from .palette import DoomPalette

FRACUNIT = 65536

# Standard linuxdoom-1.10 mobjflag_t bits
MF_SOLID = 2
MF_SHOOTABLE = 4
MF_COUNTKILL = 0x400000  # 4194304
MONSTER_DEFAULT_BITS = MF_SOLID | MF_SHOOTABLE | MF_COUNTKILL  # 4194310

# Standard linuxdoom-1.10 sfxenum_t indices
SFX_POPAIN = 27
SFX_SKEPCH = 53
SFX_SKESWG = 56
SFX_SKEDTH = 74
SFX_SKEACT = 105
SFX_SKESIT = 106


@dataclass(frozen=True)
class EngineTargetSpec:
    """Supported official Doom engine targets."""

    key: str  # "vanilla" or "id24"
    label: str
    short_badge: str
    deh_doom_version: int
    supports_additive_actor: bool
    supports_shield_invuln: bool
    supports_custom_melee: bool
    embeds_gameconf: bool
    description: str


ENGINE_TARGETS: dict[str, EngineTargetSpec] = {
    "vanilla": EngineTargetSpec(
        key="vanilla",
        label="Vanilla DOS Disk (v1.666 / v1.9 — DOOM2.EXE & Chocolate Doom)",
        short_badge="VANILLA 1.666",
        deh_doom_version=19,
        supports_additive_actor=False,
        supports_shield_invuln=False,
        supports_custom_melee=False,
        embeds_gameconf=False,
        description=(
            "Original 1994 MS-DOS executable format (DeHackEd Format 6, Doom version = 19). "
            "Replaces a stock Doom II monster slot using SS_START..S_END binary patch_t lumps."
        ),
    ),
    "id24": EngineTargetSpec(
        key="id24",
        label="DOOM + DOOM II Commercial (Bethesda / Nightdive KEX · ID24 Spec)",
        short_badge="DOOM+II · ID24",
        deh_doom_version=2021,
        supports_additive_actor=True,
        supports_shield_invuln=True,
        supports_custom_melee=True,
        embeds_gameconf=True,
        description=(
            "Official modern Bethesda / Nightdive commercial release specification (ID24 + MBF21 + DSDHacked). "
            "Supports brand-new additive enemies (zero stock monsters overwritten), real damage-deflecting "
            "shield parries with riposte counter-attacks, custom melee damage/reach, GAMECONF, and UMAPINFO."
        ),
    ),
}


@dataclass(frozen=True)
class MonsterSlotPreset:
    """Doom II monster slot definition (stock v1.666 slots + ID24 additive CUSTOM slot)."""

    key: str
    label: str
    sprite_prefix: str
    sprite_num: int  # 0-based spritenum_t (or DSDHacked [SPRITES] index >= 145 for CUSTOM)
    deh_thing_num: int  # 1-based Thing ID in DeHackEd
    doomednum: int  # Map Thing type ID
    default_health: int
    default_speed: int
    default_radius: int
    default_height: int
    default_pain_chance: int
    id24_only: bool
    description: str


MONSTER_PRESETS: dict[str, MonsterSlotPreset] = {
    "CUSTOM": MonsterSlotPreset(
        key="CUSTOM",
        label="Additive New Enemy (ID24 Custom Slot — Overwrites Nothing!)",
        sprite_prefix="SKWR",
        sprite_num=145,
        deh_thing_num=151,
        doomednum=15001,
        default_health=300,
        default_speed=11,
        default_radius=20,
        default_height=56,
        default_pain_chance=200,
        id24_only=True,
        description=(
            "Allocates a brand-new actor (Thing 151, custom 4-letter [SPRITES] prefix, custom DoomEdNum) "
            "so every stock Doom II monster (Revenant, Imp, Hell Knight, etc.) stays 100% untouched."
        ),
    ),
    "SKEL": MonsterSlotPreset(
        key="SKEL",
        label="Revenant Slot (SKEL — DoomEdNum 66, Melee Whoosh + Crunch SFX)",
        sprite_prefix="SKEL",
        sprite_num=35,
        deh_thing_num=6,
        doomednum=66,
        default_health=300,
        default_speed=11,
        default_radius=20,
        default_height=56,
        default_pain_chance=200,
        id24_only=False,
        description="Rewires Revenant into a pure melee Armored Skeleton Warrior with authentic whoosh/punch SFX and active parry block.",
    ),
    "TROO": MonsterSlotPreset(
        key="TROO",
        label="Imp Slot (TROO — DoomEdNum 3001, Appears in Doom II MAP01)",
        sprite_prefix="TROO",
        sprite_num=0,
        deh_thing_num=12,
        doomednum=3001,
        default_health=180,
        default_speed=10,
        default_radius=20,
        default_height=56,
        default_pain_chance=200,
        id24_only=False,
        description="Replaces the Imp right inside Doom II MAP01 (Entryway) with melee + block/parry behavior.",
    ),
    "SARG": MonsterSlotPreset(
        key="SARG",
        label="Demon / Pinky Slot (SARG — DoomEdNum 3002, Pure Melee)",
        sprite_prefix="SARG",
        sprite_num=39,
        deh_thing_num=13,
        doomednum=3002,
        default_health=220,
        default_speed=12,
        default_radius=30,
        default_height=56,
        default_pain_chance=200,
        id24_only=False,
        description="Replaces the Pinky Demon with a fast-charging melee Skeleton Warrior.",
    ),
    "BOS2": MonsterSlotPreset(
        key="BOS2",
        label="Hell Knight Slot (BOS2 — DoomEdNum 69, Heavy Mini-Boss)",
        sprite_prefix="BOS2",
        sprite_num=43,
        deh_thing_num=18,
        doomednum=69,
        default_health=500,
        default_speed=9,
        default_radius=24,
        default_height=64,
        default_pain_chance=180,
        id24_only=False,
        description="Replaces the Hell Knight as a tanky heavy armored mini-boss.",
    ),
    "SSWV": MonsterSlotPreset(
        key="SSWV",
        label="Wolfenstein SS Slot (SSWV — DoomEdNum 84, Modding Slot)",
        sprite_prefix="SSWV",
        sprite_num=51,
        deh_thing_num=24,
        doomednum=84,
        default_health=240,
        default_speed=10,
        default_radius=20,
        default_height=56,
        default_pain_chance=200,
        id24_only=False,
        description="Dedicated modding slot that leaves standard Doom II campaign monsters untouched.",
    ),
}


def encode_doom_patch(
    indices: np.ndarray,
    opaque_mask: np.ndarray,
    *,
    left_offset: int,
    top_offset: int,
) -> bytes:
    """Encode an indexed sprite into Doom Picture Format (`patch_t`)."""
    if indices.shape != opaque_mask.shape or indices.ndim != 2:
        raise ValueError("indices and opaque_mask must be matching 2D (H, W) arrays")

    height, width = indices.shape
    if width <= 0 or height <= 0 or width > 4096 or height > 4096:
        raise ValueError(f"Invalid Doom patch dimensions: {width}x{height}")

    header = struct.pack("<HHhh", width, height, int(left_offset), int(top_offset))
    col_table_offset = 8 + width * 4

    col_offsets: list[int] = []
    col_blobs: list[bytes] = []
    running_offset = col_table_offset

    for x in range(width):
        col_offsets.append(running_offset)
        col_opaque = opaque_mask[:, x]
        col_idx = indices[:, x]

        posts = bytearray()
        y = 0
        tall_prev_delta = 0
        is_tall_mode = False

        while y < height:
            if not col_opaque[y]:
                y += 1
                continue
            y_start = y
            while y < height and col_opaque[y] and (y - y_start) < 128:
                y += 1
            run_len = y - y_start
            pixels = col_idx[y_start:y].tobytes()
            first_px = pixels[0]
            last_px = pixels[-1]

            if y_start < 254 and not is_tall_mode:
                posts.append(y_start)
                tall_prev_delta = y_start
            else:
                is_tall_mode = True
                rel = y_start - tall_prev_delta
                while rel >= 254:
                    posts.extend(b"\xfe\x00\x00\x00")
                    rel -= 254
                posts.append(rel)
                tall_prev_delta = y_start

            posts.append(run_len)
            posts.append(first_px)
            posts.extend(pixels)
            posts.append(last_px)

        posts.append(0xFF)
        blob = bytes(posts)
        col_blobs.append(blob)
        running_offset += len(blob)

    offset_table = struct.pack(f"<{width}I", *col_offsets)
    return header + offset_table + b"".join(col_blobs)


def decode_doom_patch(
    data: bytes,
    palette: DoomPalette | None = None,
) -> tuple[int, int, int, int, np.ndarray]:
    """Decode a Doom Picture (`patch_t`) lump back to (w, h, left, top, rgba)."""
    if palette is None:
        palette = DoomPalette.default()
    width, height, left_offset, top_offset = struct.unpack_from("<HHhh", data, 0)
    col_offsets = struct.unpack_from(f"<{width}I", data, 8)
    rgba = np.zeros((height, width, 4), dtype=np.uint8)

    for x, col_ofs in enumerate(col_offsets):
        pos = col_ofs
        topdelta = 0
        while pos < len(data):
            td = data[pos]
            pos += 1
            if td == 0xFF:
                break
            length = data[pos]
            pos += 1
            if td == 0xFE and length == 0:
                topdelta += 254
                pos += 2
                continue
            if td <= topdelta and topdelta >= 254:
                topdelta += td
            else:
                topdelta = td
            pos += 1
            for i in range(length):
                py = topdelta + i
                px_idx = data[pos + i]
                if 0 <= py < height:
                    rgba[py, x, :3] = palette.rgb[px_idx]
                    rgba[py, x, 3] = 255
            pos += length
            pos += 1

    return width, height, left_offset, top_offset, rgba


def directional_lump_names(prefix: str, frame_letter: str, num_angles: int = 5) -> list[str]:
    """Return Doom mirrored sprite lump names for a frame (`A`..`H`) or `0`-angle."""
    p = prefix.upper()[:4]
    f = frame_letter.upper()[0]
    if num_angles == 1:
        return [f"{p}{f}0"]
    if num_angles == 5:
        return [
            f"{p}{f}1",
            f"{p}{f}2{f}8",
            f"{p}{f}3{f}7",
            f"{p}{f}4{f}6",
            f"{p}{f}5",
        ]
    if num_angles == 8:
        return [f"{p}{f}{i}" for i in range(1, 9)]
    raise ValueError(f"Unsupported angle count {num_angles}; expected 1, 5, or 8")


def generate_gameconf_json(
    *,
    title: str,
    author: str = "sprite-gen",
    description: str = "",
    version: str = "1.0",
    executable: str = "id24",
) -> str:
    """Build an official ID24 `GAMECONF` JSON lump for Bethesda / Nightdive DOOM + DOOM II."""
    payload = {
        "type": "gameconf",
        "version": "1.0.0",
        "metadata": {"generator": "sprite-gen"},
        "data": {
            "title": title,
            "author": author,
            "description": description or f"{title} — ID24 custom monster package",
            "version": version,
            "iwad": "doom2.wad",
            "pwadfiles": None,
            "dehfiles": None,
            "executable": executable,
            "mode": "commercial",
            "options": None,
        },
    }
    return json.dumps(payload, indent=2) + "\n"


def generate_umapinfo_lump(
    *,
    monster_name: str,
    author: str = "sprite-gen",
) -> str:
    """Build a UMAPINFO lump naming the MAP01 test arena for DOOM + DOOM II (ID24)."""
    safe_title = monster_name.replace('"', "'")
    safe_author = author.replace('"', "'")
    return (
        "MAP MAP01\n"
        "{\n"
        f'    levelname = "{safe_title} Proving Grounds"\n'
        f'    author = "{safe_author}"\n'
        "}\n"
    )


def generate_id24_dehacked_patch(
    slot_key: str = "CUSTOM",
    *,
    monster_name: str = "Armored Skeleton Warrior",
    custom_prefix: str = "SKWR",
    custom_doomednum: int = 15001,
    health: int | None = None,
    speed: int | None = None,
    pain_chance: int | None = None,
    attack_fullbright: bool = False,
    shield_block_invuln: bool = True,
    block_duration_tics: int = 10,
    riposte_range_units: int = 96,
    melee_damage_base: int = 8,
    melee_damage_dice: int = 8,
    melee_range_units: int = 72,
    base_frame_start: int = 1100,
) -> str:
    """Generate an ID24 / MBF21 / DSDHacked DeHackEd patch for Bethesda's DOOM + DOOM II.

    Allocates dedicated high states (`1100..1125`) so even stock-slot replacements never
    steal states from other monsters, and wires:
    - Optional 100% additive `Thing 151` + `[SPRITES] 145 = <PREFIX>` (overwriting nothing!)
    - Real damage-deflecting Shield Parry (`A_RemoveFlags` / `A_AddFlags` toggling `MF_SHOOTABLE`)
    - Automatic melee Riposte Counter-Attack (`A_JumpIfTargetCloser`) out of a successful block
    - Customizable `A_MonsterMeleeAttack(base, dice, sound, range)` damage & reach
    """
    key = slot_key.upper()
    if key not in MONSTER_PRESETS:
        key = "CUSTOM"
    preset = MONSTER_PRESETS[key]

    is_custom = preset.key == "CUSTOM"
    prefix = (
        custom_prefix.strip().upper()[:4]
        if (is_custom and len(custom_prefix.strip()) >= 4)
        else preset.sprite_prefix
    )
    spr_num = preset.sprite_num
    thing_id = preset.deh_thing_num
    ednum = int(custom_doomednum) if is_custom else preset.doomednum

    hp = health if health is not None else preset.default_health
    spd = speed if speed is not None else preset.default_speed
    pc = pain_chance if pain_chance is not None else preset.default_pain_chance
    atk_sub_h = 7 + (32768 if attack_fullbright else 0)
    melee_fixed = max(32, int(melee_range_units)) * FRACUNIT
    riposte_fixed = max(0, int(riposte_range_units)) * FRACUNIT
    blk_tics = max(2, int(block_duration_tics))
    dmg_base = max(1, int(melee_damage_base))
    dmg_dice = max(1, int(melee_damage_dice))

    # Dedicated DSDHacked / ID24 state layout (base_frame_start .. base_frame_start + 26)
    s_stnd1 = base_frame_start + 0
    s_stnd2 = base_frame_start + 1
    s_run1 = base_frame_start + 2  # .. +9 (8-step AABBCCDD chase loop)
    s_atk1 = base_frame_start + 10  # E guard/aim
    s_atk2 = base_frame_start + 11  # G wind-up + A_SkelWhoosh
    s_atk3 = base_frame_start + 12  # G hold + A_FaceTarget
    s_atk4 = base_frame_start + 13  # H smash + A_MonsterMeleeAttack
    s_blk1 = base_frame_start + 14  # E snap to attacker (A_FaceTarget)
    s_blk2 = base_frame_start + 15  # E engage shield invuln (A_RemoveFlags SHOOTABLE)
    s_blk3 = base_frame_start + 16  # F braced shield hold (A_Pain)
    s_blk4 = base_frame_start + 17  # E drop shield invuln (A_AddFlags SHOOTABLE)
    s_blk5 = base_frame_start + 18  # E riposte check (A_JumpIfTargetCloser -> s_atk2!)
    s_die1 = base_frame_start + 19  # .. +24 (6-frame death I..N)
    s_raise1 = base_frame_start + 25  # .. +30 (6-frame Arch-Vile raise N..I)

    lines = [
        "Patch File for DeHackEd v3.0",
        f"# Created by sprite-gen for {monster_name} (DOOM + DOOM II Commercial / ID24 + MBF21)",
        "# Compatible with Bethesda/Nightdive DOOM + DOOM II (KEX), DSDA-Doom, and Woof!",
        "",
        "Doom version = 2021",
        "Patch format = 6",
        "",
        f"Thing {thing_id} ({monster_name})",
    ]

    if is_custom:
        lines.extend(
            [
                f"ID # = {ednum}",
                f"Width = {preset.default_radius * FRACUNIT}",
                f"Height = {preset.default_height * FRACUNIT}",
                "Mass = 250",
                "Reaction time = 8",
                f"Bits = {MONSTER_DEFAULT_BITS}",
                f"Alert sound = {SFX_SKESIT}",
                f"Action sound = {SFX_SKEACT}",
                f"Pain sound = {SFX_POPAIN}",
                f"Death sound = {SFX_SKEDTH}",
            ]
        )

    lines.extend(
        [
            f"Hit points = {hp}",
            f"Speed = {spd}",
            f"Fast speed = {spd + 4}",
            f"Pain chance = {pc}",
            f"Melee range = {melee_fixed}",
            f"Initial frame = {s_stnd1}",
            f"First moving frame = {s_run1}",
            f"Injury frame = {s_blk1}",
            f"Close attack frame = {s_atk1}",
            "Far attack frame = 0",
            f"Death frame = {s_die1}",
            "Exploding frame = 0",
            f"Respawn frame = {s_raise1}",
            "",
        ]
    )

    codeptrs: list[tuple[int, str]] = []

    def emit_state(
        fid: int,
        subnum: int,
        tics: int,
        nxt: int,
        action: str = "NULL",
        args: list[int] | None = None,
        skill5fast: bool = False,
    ) -> None:
        lines.extend(
            [
                f"Frame {fid}",
                f"Sprite number = {spr_num}",
                f"Sprite subnumber = {subnum}",
                f"Duration = {tics}",
                f"Next frame = {nxt}",
            ]
        )
        if skill5fast:
            lines.append("MBF21 Bits = 1")
        if args:
            for idx_a, val_a in enumerate(args, start=1):
                lines.append(f"Args{idx_a} = {val_a}")
        lines.append("")
        codeptrs.append((fid, action))

    # Stand loop (A, B)
    emit_state(s_stnd1, 0, 10, s_stnd2, "Look")
    emit_state(s_stnd2, 1, 10, s_stnd1, "Look")

    # 8-step Chase loop (A, A, B, B, C, C, D, D)
    for i, sub in enumerate([0, 0, 1, 1, 2, 2, 3, 3]):
        fid = s_run1 + i
        nxt = s_run1 + i + 1 if i < 7 else s_run1
        emit_state(fid, sub, 3, nxt, "Chase", skill5fast=True)

    # Melee Attack: E brace -> G whoosh wind-up -> G aim -> H customizable A_MonsterMeleeAttack
    emit_state(s_atk1, 4, 4, s_atk2, "FaceTarget", skill5fast=True)
    emit_state(s_atk2, 6, 7, s_atk3, "SkelWhoosh", skill5fast=True)
    emit_state(s_atk3, 6, 4, s_atk4, "FaceTarget", skill5fast=True)
    emit_state(
        s_atk4,
        atk_sub_h,
        8,
        s_run1,
        "MonsterMeleeAttack",
        args=[dmg_base, dmg_dice, SFX_SKEPCH, melee_fixed],
        skill5fast=True,
    )

    # Active Shield Parry + Riposte Counter-Attack!
    emit_state(s_blk1, 4, 3, s_blk2, "FaceTarget")
    if shield_block_invuln:
        # Temporarily strip MF_SHOOTABLE (4) while keeping MF_SOLID (2) so shots deflect harmlessly!
        emit_state(s_blk2, 4, 0, s_blk3, "RemoveFlags", args=[MF_SHOOTABLE, 0])
        emit_state(s_blk3, 5, blk_tics, s_blk4, "Pain")
        emit_state(s_blk4, 4, 3, s_blk5, "AddFlags", args=[MF_SHOOTABLE, 0])
    else:
        emit_state(s_blk2, 4, 0, s_blk3, "Null")
        emit_state(s_blk3, 5, blk_tics, s_blk4, "Pain")
        emit_state(s_blk4, 4, 3, s_blk5, "Null")

    if riposte_fixed > 0:
        # Riposte! If attacker is within riposte range when guard drops, counter-smash immediately!
        emit_state(
            s_blk5,
            4,
            0,
            s_run1,
            "JumpIfTargetCloser",
            args=[s_atk2, riposte_fixed],
        )
    else:
        emit_state(s_blk5, 4, 0, s_run1, "Null")

    # 6-Frame Death collapse (I..N)
    emit_state(s_die1 + 0, 8, 6, s_die1 + 1, "Null")
    emit_state(s_die1 + 1, 9, 6, s_die1 + 2, "Scream")
    emit_state(s_die1 + 2, 10, 6, s_die1 + 3, "Null")
    emit_state(s_die1 + 3, 11, 6, s_die1 + 4, "Fall")
    emit_state(s_die1 + 4, 12, 6, s_die1 + 5, "Null")
    emit_state(s_die1 + 5, 13, -1, 0, "Null")

    # 6-Frame Arch-Vile Resurrection (N..I)
    for idx in range(6):
        fid = s_raise1 + idx
        nxt = fid + 1 if idx < 5 else s_run1
        emit_state(fid, 13 - idx, 5, nxt, "Null")

    lines.append("[CODEPTR]")
    for fid, act in codeptrs:
        lines.append(f"FRAME {fid} = {act}")
    lines.append("")

    if is_custom:
        lines.extend(
            [
                "[SPRITES]",
                f"{spr_num} = {prefix}",
                "",
            ]
        )

    return "\n".join(lines) + "\n"


def generate_dehacked_patch(
    slot_key: str = "SKEL",
    *,
    engine_target: str = "vanilla",
    monster_name: str = "Armored Skeleton Warrior",
    custom_prefix: str = "SKWR",
    custom_doomednum: int = 15001,
    health: int | None = None,
    speed: int | None = None,
    pain_chance: int | None = None,
    melee_only: bool = True,
    attack_fullbright: bool = False,
    shield_block_invuln: bool = True,
    block_duration_tics: int = 10,
    riposte_range_units: int = 96,
    melee_damage_base: int = 8,
    melee_damage_dice: int = 8,
    melee_range_units: int = 72,
) -> str:
    """Dispatch DeHackEd patch generation for either Vanilla `v1.666` or Commercial `ID24`."""
    if engine_target.lower() == "id24":
        return generate_id24_dehacked_patch(
            slot_key,
            monster_name=monster_name,
            custom_prefix=custom_prefix,
            custom_doomednum=custom_doomednum,
            health=health,
            speed=speed,
            pain_chance=pain_chance,
            attack_fullbright=attack_fullbright,
            shield_block_invuln=shield_block_invuln,
            block_duration_tics=block_duration_tics,
            riposte_range_units=riposte_range_units,
            melee_damage_base=melee_damage_base,
            melee_damage_dice=melee_damage_dice,
            melee_range_units=melee_range_units,
        )

    # Vanilla DOS v1.666 / v1.9 cannot allocate additive CUSTOM slots; fallback cleanly to SKEL
    v_slot = slot_key.upper()
    if v_slot not in MONSTER_PRESETS or MONSTER_PRESETS[v_slot].id24_only:
        v_slot = "SKEL"

    preset = MONSTER_PRESETS[v_slot]
    spr = preset.sprite_num
    hp = health if health is not None else preset.default_health
    spd = speed if speed is not None else preset.default_speed
    pc = pain_chance if pain_chance is not None else preset.default_pain_chance
    atk_sub_h = 7 + (32768 if attack_fullbright else 0)

    lines = [
        "Patch File for DeHackEd v3.0",
        f"# Created by sprite-gen for {monster_name} (Vanilla Doom II v1.666 compatible)",
        "# Note: Use the pound sign ('#') to start comment lines.",
        "",
        "Doom version = 19",
        "Patch format = 6",
        "",
    ]

    def add_frame(
        frame_id: int,
        subnum: int,
        duration: int,
        next_frame: int,
    ) -> None:
        lines.extend(
            [
                f"Frame {frame_id}",
                f"Sprite number = {spr}",
                f"Sprite subnumber = {subnum}",
                f"Duration = {duration}",
                f"Next frame = {next_frame}",
                "",
            ]
        )

    if preset.key == "SKEL":
        lines.extend(
            [
                f"Thing {preset.deh_thing_num} ({monster_name})",
                f"Hit points = {hp}",
                f"Speed = {spd}",
                f"Pain chance = {pc}",
                "Initial frame = 321",
                "First moving frame = 323",
                "Injury frame = 339",
                "Close attack frame = 335",
                f"Far attack frame = {0 if melee_only else 335}",
                "Death frame = 345",
                "Exploding frame = 0",
                "Respawn frame = 351",
                "",
            ]
        )
        add_frame(321, 0, 10, 322)
        add_frame(322, 1, 10, 321)
        walk_subs = [0, 0, 1, 1, 2, 2, 3, 3]
        for i, sub in enumerate(walk_subs):
            fid = 323 + i
            nxt = 323 + i + 1 if i < 7 else 323
            add_frame(fid, sub, 3, nxt)
        for fid in range(331, 335):
            add_frame(fid, 0, 2, 323)
        add_frame(335, 4, 4, 336)
        add_frame(336, 6, 7, 337)
        add_frame(337, 6, 4, 338)
        add_frame(338, atk_sub_h, 8, 323)
        add_frame(339, 4, 5, 343)
        add_frame(340, 5, 4, 323)
        add_frame(341, 4, 4, 323)
        add_frame(342, 4, 4, 323)
        add_frame(343, 5, 6, 344)
        add_frame(344, 4, 4, 323)
        add_frame(345, 8, 6, 346)
        add_frame(346, 9, 6, 347)
        add_frame(347, 10, 6, 348)
        add_frame(348, 11, 6, 349)
        add_frame(349, 12, 6, 350)
        add_frame(350, 13, -1, 0)
        for idx, fid in enumerate(range(351, 357)):
            sub = 13 - idx
            nxt = fid + 1 if fid < 356 else 323
            add_frame(fid, sub, 5, nxt)

    elif preset.key == "TROO":
        lines.extend(
            [
                f"Thing {preset.deh_thing_num} ({monster_name})",
                f"Hit points = {hp}",
                f"Speed = {spd}",
                f"Pain chance = {pc}",
                "Initial frame = 442",
                "First moving frame = 444",
                "Injury frame = 455",
                "Close attack frame = 452",
                f"Far attack frame = {0 if melee_only else 452}",
                "Death frame = 457",
                "Exploding frame = 0",
                "Respawn frame = 470",
                "",
            ]
        )
        add_frame(442, 0, 10, 443)
        add_frame(443, 1, 10, 442)
        for i, sub in enumerate([0, 0, 1, 1, 2, 2, 3, 3]):
            add_frame(444 + i, sub, 3, 444 + i + 1 if i < 7 else 444)
        add_frame(452, 4, 5, 453)
        add_frame(453, 6, 8, 454)
        add_frame(454, atk_sub_h, 7, 444)
        add_frame(455, 4, 6, 456)
        add_frame(456, 5, 6, 444)
        add_frame(457, 8, 6, 458)
        add_frame(458, 9, 6, 459)
        add_frame(459, 10, 6, 460)
        add_frame(460, 11, 6, 462)
        add_frame(462, 12, 6, 461)
        add_frame(461, 13, -1, 0)
        for idx, (fid, sub) in enumerate([(470, 13), (471, 12), (472, 11), (473, 10), (474, 8)]):
            add_frame(fid, sub, 6, fid + 1 if idx < 4 else 444)

    elif preset.key == "SARG":
        lines.extend(
            [
                f"Thing {preset.deh_thing_num} ({monster_name})",
                f"Hit points = {hp}",
                f"Speed = {spd}",
                f"Pain chance = {pc}",
                "Initial frame = 475",
                "First moving frame = 477",
                "Injury frame = 488",
                "Close attack frame = 485",
                "Far attack frame = 0",
                "Death frame = 490",
                "Exploding frame = 0",
                "Respawn frame = 496",
                "",
            ]
        )
        add_frame(475, 0, 10, 476)
        add_frame(476, 1, 10, 475)
        for i, sub in enumerate([0, 0, 1, 1, 2, 2, 3, 3]):
            add_frame(477 + i, sub, 3, 477 + i + 1 if i < 7 else 477)
        add_frame(485, 4, 5, 486)
        add_frame(486, 6, 8, 487)
        add_frame(487, atk_sub_h, 8, 477)
        add_frame(488, 4, 6, 489)
        add_frame(489, 5, 6, 477)
        for i in range(6):
            add_frame(490 + i, 8 + i, 6 if i < 5 else -1, 491 + i if i < 5 else 0)
        for i in range(6):
            add_frame(496 + i, 13 - i, 5, 497 + i if i < 5 else 477)

    elif preset.key == "BOS2":
        lines.extend(
            [
                f"Thing {preset.deh_thing_num} ({monster_name})",
                f"Hit points = {hp}",
                f"Speed = {spd}",
                f"Pain chance = {pc}",
                "Initial frame = 556",
                "First moving frame = 558",
                "Injury frame = 569",
                "Close attack frame = 566",
                f"Far attack frame = {0 if melee_only else 566}",
                "Death frame = 571",
                "Exploding frame = 0",
                "Respawn frame = 578",
                "",
            ]
        )
        add_frame(556, 0, 10, 557)
        add_frame(557, 1, 10, 556)
        for i, sub in enumerate([0, 0, 1, 1, 2, 2, 3, 3]):
            add_frame(558 + i, sub, 3, 558 + i + 1 if i < 7 else 558)
        add_frame(566, 4, 5, 567)
        add_frame(567, 6, 8, 568)
        add_frame(568, atk_sub_h, 8, 558)
        add_frame(569, 4, 6, 570)
        add_frame(570, 5, 6, 558)
        add_frame(571, 8, 7, 572)
        add_frame(572, 9, 7, 573)
        add_frame(573, 10, 7, 574)
        add_frame(574, 11, 7, 575)
        add_frame(575, 12, 7, 577)
        add_frame(576, 13, 7, 577)
        add_frame(577, 13, -1, 0)
        for idx, (fid, sub) in enumerate([(578, 13), (579, 12), (580, 11), (581, 10), (582, 9), (583, 8)]):
            add_frame(fid, sub, 6, fid + 1 if idx < 5 else 558)
        add_frame(584, 8, 6, 558)

    else:  # SSWV
        lines.extend(
            [
                f"Thing {preset.deh_thing_num} ({monster_name})",
                f"Hit points = {hp}",
                f"Speed = {spd}",
                f"Pain chance = {pc}",
                "Initial frame = 726",
                "First moving frame = 728",
                "Injury frame = 739",
                "Close attack frame = 736",
                f"Far attack frame = {0 if melee_only else 736}",
                "Death frame = 744",
                "Exploding frame = 0",
                "Respawn frame = 758",
                "",
            ]
        )
        add_frame(726, 0, 10, 727)
        add_frame(727, 1, 10, 726)
        for i, sub in enumerate([0, 0, 1, 1, 2, 2, 3, 3]):
            add_frame(728 + i, sub, 3, 728 + i + 1 if i < 7 else 728)
        add_frame(736, 4, 5, 737)
        add_frame(737, 6, 8, 738)
        add_frame(738, atk_sub_h, 7, 728)
        add_frame(739, 4, 5, 742)
        add_frame(740, 4, 4, 728)
        add_frame(741, 4, 4, 728)
        add_frame(742, 5, 6, 743)
        add_frame(743, 4, 4, 728)
        add_frame(744, 8, 6, 745)
        add_frame(745, 9, 6, 746)
        add_frame(746, 10, 6, 747)
        add_frame(747, 11, 6, 749)
        add_frame(749, 12, 6, 748)
        add_frame(748, 13, -1, 0)
        for idx, (fid, sub) in enumerate([(758, 13), (759, 12), (760, 11), (761, 10), (762, 8)]):
            add_frame(fid, sub, 5, fid + 1 if idx < 4 else 728)

    return "\n".join(lines) + "\n"


def _bam_angle(x0: int, y0: int, x1: int, y1: int) -> int:
    """Compute signed 16-bit Doom BAM (Binary Angle Measurement) for seg v0 -> v1."""
    rad = math.atan2(y1 - y0, x1 - x0)
    bam_u16 = int(round((rad / (2.0 * math.pi)) * 65536.0)) & 0xFFFF
    return bam_u16 - 65536 if bam_u16 >= 32768 else bam_u16


def build_test_arena_lumps(monster_doomednum: int = 66) -> list[tuple[str, bytes]]:
    """Build a valid Doom II `MAP01` convex octagon test arena with 1 BSP node."""
    verts = [
        (-512, 0),
        (-512, 256),
        (-256, 512),
        (256, 512),
        (512, 256),
        (512, 0),
        (512, -256),
        (256, -512),
        (-256, -512),
        (-512, -256),
    ]
    vertexes = b"".join(struct.pack("<hh", x, y) for x, y in verts)

    linedef_edges = [(i, (i + 1) % 10) for i in range(10)]
    sidedefs = struct.pack(
        "<hh8s8s8sh",
        0,
        0,
        b"-\x00\x00\x00\x00\x00\x00\x00",
        b"-\x00\x00\x00\x00\x00\x00\x00",
        b"STONE2\x00\x00",
        0,
    )
    linedefs = b"".join(
        struct.pack("<HHHHHHh", v0, v1, 0x0001, 0, 0, 0, -1)
        for v0, v1 in linedef_edges
    )

    sectors = struct.pack(
        "<hh8s8shhh",
        0,
        160,
        b"FLOOR4_8",
        b"CEIL3_5\x00",
        192,
        0,
        0,
    )

    segs_list = []
    for ld_idx, (v0_i, v1_i) in enumerate(linedef_edges):
        x0, y0 = verts[v0_i]
        x1, y1 = verts[v1_i]
        ang = _bam_angle(x0, y0, x1, y1)
        segs_list.append(struct.pack("<HHhHHh", v0_i, v1_i, ang, ld_idx, 0, 0))
    segs = b"".join(segs_list)

    ssectors = struct.pack("<HH", 5, 5) + struct.pack("<HH", 5, 0)

    NF_SUBSECTOR = 0x8000
    nodes = struct.pack(
        "<hhhhhhhhhhhhHH",
        -512,
        0,
        1024,
        0,
        0,
        -512,
        -512,
        512,
        512,
        0,
        -512,
        512,
        NF_SUBSECTOR | 0,
        NF_SUBSECTOR | 1,
    )

    reject = b"\x00"

    cols, rows = 8, 8
    num_blocks = cols * rows
    blocklist_bytes = struct.pack("<H10Hh", 0, *range(10), -1)
    header_bytes = struct.pack("<hhHH", -512, -512, cols, rows)
    first_list_word_ofs = 4 + num_blocks
    offsets_bytes = struct.pack(f"<{num_blocks}H", *([first_list_word_ofs] * num_blocks))
    blockmap = header_bytes + offsets_bytes + blocklist_bytes

    thing_rows = [
        (-288, 0, 0, 1, 7),
        (192, 0, 180, monster_doomednum, 7),
        (288, 176, 225, monster_doomednum, 4),
        (-192, -48, 0, 2001, 7),
        (-192, 48, 0, 82, 7),
        (-192, 0, 0, 2049, 7),
        (-224, 96, 0, 2002, 7),
        (-224, -96, 0, 2048, 7),
        (-288, 96, 0, 2018, 7),
        (-288, -96, 0, 2012, 7),
    ]
    things = b"".join(struct.pack("<hhhhH", *row) for row in thing_rows)

    return [
        ("MAP01", b""),
        ("THINGS", things),
        ("LINEDEFS", linedefs),
        ("SIDEDEFS", sidedefs),
        ("VERTEXES", vertexes),
        ("SEGS", segs),
        ("SSECTORS", ssectors),
        ("NODES", nodes),
        ("SECTORS", sectors),
        ("REJECT", reject),
        ("BLOCKMAP", blockmap),
    ]


def build_pwad(
    sprite_lumps: list[tuple[str, bytes]],
    *,
    engine_target: str = "vanilla",
    gameconf_json: str | None = None,
    umapinfo_text: str | None = None,
    dehacked_text: str | None = None,
    include_test_map: bool = False,
    monster_doomednum: int = 66,
) -> bytes:
    """Compile a Vanilla `v1.666` or Commercial `ID24` PWAD."""
    is_id24 = engine_target.lower() == "id24"
    all_lumps: list[tuple[str, bytes]] = []

    if is_id24 and gameconf_json:
        all_lumps.append(("GAMECONF", gameconf_json.encode("utf-8")))
    if is_id24 and include_test_map and umapinfo_text:
        all_lumps.append(("UMAPINFO", umapinfo_text.encode("utf-8")))
    if dehacked_text:
        all_lumps.append(("DEHACKED", dehacked_text.encode("ascii", errors="replace")))
    if include_test_map:
        all_lumps.extend(build_test_arena_lumps(monster_doomednum))

    # Standalone ID24 uses S_START..S_END (no -merge required); Vanilla DeuSF/Chocolate uses SS_START..S_END
    start_marker = "S_START" if is_id24 else "SS_START"
    all_lumps.append((start_marker, b""))
    all_lumps.extend(sprite_lumps)
    all_lumps.append(("S_END", b""))

    payload = bytearray()
    directory: list[tuple[int, int, bytes]] = []
    base_ofs = 12

    for name, raw in all_lumps:
        clean_name = name.upper().encode("ascii")[:8].ljust(8, b"\x00")
        if len(raw) == 0:
            directory.append((0, 0, clean_name))
        else:
            filepos = base_ofs + len(payload)
            directory.append((filepos, len(raw), clean_name))
            payload.extend(raw)
            pad = (-len(raw)) % 4
            if pad:
                payload.extend(b"\x00" * pad)

    dir_ofs = base_ofs + len(payload)
    header = struct.pack("<4sII", b"PWAD", len(all_lumps), dir_ofs)
    dir_bytes = b"".join(
        struct.pack("<II8s", fpos, sz, nm) for fpos, sz, nm in directory
    )
    return header + bytes(payload) + dir_bytes


def inspect_wad(data: bytes) -> list[dict[str, int | str]]:
    """Read back a WAD directory for validation and Web Studio lump inspection."""
    magic, num_lumps, dir_ofs = struct.unpack_from("<4sII", data, 0)
    if magic not in (b"IWAD", b"PWAD"):
        raise ValueError(f"Invalid WAD magic: {magic!r}")
    entries: list[dict[str, int | str]] = []
    for i in range(num_lumps):
        filepos, size, raw_name = struct.unpack_from("<II8s", data, dir_ofs + i * 16)
        name = raw_name.split(b"\x00", 1)[0].decode("ascii", errors="replace")
        entries.append({"index": i, "name": name, "filepos": filepos, "size": size})
    return entries
