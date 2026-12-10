<p align="center">
  <img src="docs/assets/spritejank-banner.png" alt="SpriteJank — Turn AI Sprite Sheets into PLAYPAL-Legal Doom II WADs" width="620">
</p>

<h3 align="center">Turn AI fever-dream sprite sheets into <code>PLAYPAL</code>-legal, 8-angle Doom II enemies &amp; playable <code>.WAD</code>s.</h3>

<p align="center">
  <strong>Vanilla DOS Disk (<code>v1.666 / v1.9</code>)</strong> · <strong>Commercial <em>DOOM + DOOM II</em> (<code>KEX · ID24</code>)</strong> · <strong><code>PLAYPAL</code>-Locked Pixel Editor</strong> · <strong>MIT License</strong>
</p>

<p align="center">
  <a href="https://pipebrain.github.io/SpriteJank/"><strong>▶ Launch Hosted SpriteJank Web Studio (https://pipebrain.github.io/SpriteJank/)</strong></a>
</p>

---

**SpriteJank** is an interactive local web studio and Python CLI that takes raw 2D monster turnaround strips (generated via Gemini Nano Banana or uploaded manually), strips away fake checkerboards and matte halos, quantizes every pixel to Doom II's authentic 256-color `PLAYPAL`, lets you hand-tune lumps in a built-in indexed pixel editor, and compiles ready-to-play `.WAD` + `DEHACKED` packages—complete with an embedded `MAP01` octagon test arena.

## Highlights

- **De-Jank 2D Sheet Slicer & VFX Edge Decontamination**
  - Keys out native RGBA, solid backgrounds (with enclosed-hole recovery between legs/arms/weapons), and **baked 2-tone grey/white AI checkerboards**.
  - Eliminates white anti-aliased fringes via multi-pass proportional alpha defringing + `scipy.ndimage.distance_transform_edt` inward color decontamination.
  - **4-Invariant Valley-Safe Touch Splitting** + 2D Euclidean fragment attachment: separates lightly touching columns without ever sawing wide prone death corpses (`I0`–`N0`) in half.
  - Anchors all dependent sheets (`B`–`N`) to Master Frame `A`'s stature and computes trunk-centered `leftoffset` / floor-sunk `topoffset` alignment automatically.
- **Both Official Doom II Engine Targets Built Simultaneously**
  1. **Commercial *DOOM + DOOM II* (`Bethesda / Nightdive KEX · ID24`)** — Emits `GAMECONF` (`"executable": "id24"`), `UMAPINFO`, and `ID24` / `MBF21` / `DSDHacked` `DEHACKED` (`Doom version = 2021`) for **100% additive custom actors** (`Thing 151`, custom 4-char `[SPRITES]` prefix like `SKWR`, custom `DoomEdNum 15001`—zero stock monsters overwritten), including real damage-deflecting shield parries (`A_RemoveFlags` / `A_AddFlags`), `A_JumpIfTargetCloser` counter-ripostes, and customizable `A_MonsterMeleeAttack` damage & reach.
  2. **Original DOS Disk (`Vanilla v1.666 / v1.9`)** — Emits Format 6 DeHackEd (`Doom version = 19`), stock slot replacements (`SKEL`, `TROO`, `SARG`, `BOS2`, `SSWV`), and binary `patch_t` column-post lumps inside `SS_START`..`S_END`.
- **Built-In `PLAYPAL`-Locked Pixel Studio & Dockview Tiling Workbench**
  - Drag-to-split, tab-dockable **id-Tech Iron Console** workspace (`React 19 + TypeScript + Dockview`) with guided **`1 · Strips` → `2 · Paint & Align` → `3 · Actor & Export`** stage presets and a persistent bottom `STBAR` filmstrip dock (`A`–`IN`) so you can paint pixels, drag SLADE crosshair offsets, and watch the live `35 Hz` theater simultaneously.
  - Operates directly on an `Int16` palette-index buffer (`-1` transparent | `0..255` exact `PLAYPAL` indices)—impossible to introduce anti-aliased blur or illegal RGB colors.
  - Includes Bresenham `1–3px` Pen (`B`), Eraser (`E`), straight Line (`L`), 4-connected Flood-Fill (`G`), Global Palette Color-Swap (`R`), Eyedropper (`I`), 45-step Undo/Redo, offset-preserving `Expand +4px` / `Trim Margins` / `Flip X`, Doom hardware shading ramp filters, and origin-aligned Onion-Skin ghosting.
  - Saves non-destructive overrides (`edited_sprites/<SUFFIX>.png`) that survive sheet re-slicing and `Vanilla v1.666` ↔ `ID24` engine switches, plus exports `doom2_playpal.gpl` for GIMP, Aseprite, and LibreSprite.
- **8-Angle & `35 Hz` Tic Engine Theater**
  - Previews `Walk`, `Idle`, `Block / Parry`, `Attack`, `Death`, `Arch-Vile Raise`, and full combat loops at Doom's native `35 tics/sec` across all 8 rotations (including engine-mirrored `A2A8`, `A3A7`, `A4A6` lumps) alongside a SLADE-style crosshair offset nudger.
- **Portable `.spritejank.zip` Project Save & Load**
  - User `projects/` are gitignored out of the box so your workspace stays clean. Save or load portable `.spritejank.zip` project bundles (full with raw `2K` sheets, compact `~200 KB` sprite + pixel-edit bundles, or standalone `project.json` configs) from the top toolbar or CLI.

---

## Quick Start

### 1. Hosted Web Studio (Zero Install — Runs 100% in Your Browser)

Open **[https://pipebrain.github.io/SpriteJank/](https://pipebrain.github.io/SpriteJank/)** to use SpriteJank directly online:

- **100% Client-Side Engine:** Sheet background/checkerboard keying, `PLAYPAL` quantization, the 8-Angle `35 Hz` Theater, the `PLAYPAL`-Locked Pixel Editor, binary `Vanilla v1.666` & `Commercial ID24` `.WAD` + `MAP01` BSP compilation, and `.spritejank.zip` Save/Load all run locally in your browser (persisted in `IndexedDB`).
- **Interchangeable Project Files:** `.spritejank.zip` files saved in the hosted web app load directly in the local CLI (`uv run spritejank load`), and vice versa.
- **Optional Browser Nano Banana Key:** Click **Set Gemini Key** in the bottom `STBAR` dock (or **File → Browser Gemini API Key…**) if you want to generate sprite strips directly from GitHub Pages (stored in `sessionStorage` for the active tab only).

### 2. Local Python Studio & CLI

Requires **Python 3.12+** and [`uv`](https://docs.astral.sh/uv/):

```bash
# Install dependencies and CLI entrypoints
uv sync

# Launch the interactive SpriteJank Web Studio at http://127.0.0.1:8420
uv run spritejank serve --port 8420
```

> **Optional AI Strip Generation:** To generate strips directly inside SpriteJank using Gemini Nano Banana (`gemini-nano-banana-2.1`), set `GEMINI_API_KEY` (or sign in via `gemini-api`). Without an API key, SpriteJank runs in **Upload Mode**—drag-and-drop or upload any turnaround strip PNGs directly in the Studio!

---

## CLI Usage

```bash
# Compile both Commercial DOOM + DOOM II (ID24) and companion Vanilla v1.666 WADs
uv run spritejank build --project mymonster --engine id24 --slot CUSTOM --prefix SKWR

# Or set the primary build target to Original DOS Disk (Vanilla v1.666)
uv run spritejank build --project mymonster --engine vanilla --slot SKEL

# Generate missing strips B..IN anchored to Master Frame A (A_idle.png)
uv run spritejank generate --project mymonster --strips B C D E F G H IN

# Save a portable project archive (or pass --no-sheets for a compact ~200 KB bundle)
uv run spritejank save --project mymonster --out mymonster.spritejank.zip
uv run spritejank save --project mymonster --no-sheets --out mymonster-compact.spritejank.zip

# Load a saved .spritejank.zip archive (or project.json) into ./projects/
uv run spritejank load mymonster.spritejank.zip
```

*(The legacy `sprite-gen` CLI alias is also installed for backwards compatibility.)*

---

## Testing Your Compiled `.WAD` in Doom II

Every build outputs standalone sprite WADs, `MAP01` test-arena WADs, `.deh` patches, `GAMECONF.json`, a `2×` contact sheet, and a dual-engine `.zip` bundle under `projects/<slug>/build/`:

```bash
# 1. Commercial Bethesda / Nightdive DOOM + DOOM II (KEX · ID24), DSDA-Doom, or Woof!:
dsda-doom -iwad DOOM2.WAD -file projects/<slug>/build/<slug>_id24_test.wad

# 2. Strict Original DOS Disk / Chocolate Doom (Vanilla v1.666 / v1.9):
chocolate-doom -iwad DOOM2.WAD -merge projects/<slug>/build/<slug>_vanilla_v1666_test.wad \
  -deh projects/<slug>/build/<slug>_vanilla_v1666.deh

# 3. GZDoom / Crispy Doom:
gzdoom -iwad DOOM2.WAD -file projects/<slug>/build/<slug>_vanilla_v1666_test.wad
```

---

## Project Layout

```text
SpriteJank/
├── docs/assets/             # PLAYPAL-quantized SpriteJank banner
├── src/sprite_gen/
│   ├── data/playpal.lmp     # Authentic 768-byte Doom II Palette 0 (256 RGB colors)
│   ├── palette.py           # Perceptual RGB -> PLAYPAL quantizer, Bayer dither & .GPL exporter
│   ├── slicer.py            # Flood-fill/checkerboard keying, EDT defringing & 2D slicer
│   ├── wad.py               # patch_t codec, Vanilla v1.666 + ID24 DEHACKED, GAMECONF & MAP01 BSP
│   ├── prompts.py           # 4:3 5-angle & 4:1 panoramic death strip prompt templates
│   ├── generator.py         # google-genai SDK & gemini-api CLI backends
│   ├── project.py           # Workspace manager, edited_sprites/ layer & .spritejank.zip save/load
│   ├── server.py            # FastAPI studio server
│   ├── cli.py               # spritejank / sprite-gen CLI
│   └── static/              # Compiled Vite SPA bundle served by FastAPI & GitHub Pages
├── web/                     # React 19 + TypeScript + Vite + Dockview tiling frontend source
└── tests/                   # Pytest unit & FastAPI integration suite
```

## Development & Tests

```bash
# Rebuild frontend static bundle (when editing web/)
npm --prefix web run build

# Run Python unit & FastAPI integration suite
uv run pytest -v
```

## License

Released under the [MIT License](LICENSE). *DOOM* is a registered trademark of id Software LLC; SpriteJank is an independent open-source community modding tool and contains no copyrighted IWAD assets (`playpal.lmp` holds standard 256-entry RGB palette triplets).
