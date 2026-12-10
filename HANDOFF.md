# HANDOFF — `SpriteJank` (`v0.1.0` — React + TypeScript + Vite + Dockview Tiling Workbench)

## Objective
Redesign the `SpriteJank` Web Studio into a tactile **id-Tech Iron Console** tiling window manager built with **React + TypeScript + Vite + Dockview (`dockview`)**, combining **Direction B's Guided `1 → 2 → 3` Stage Presets** with **Direction C's chiseled iron chrome & persistent bottom `STBAR` Filmstrip Dock** while keeping 100% feature parity across local FastAPI (`uv run spritejank serve`) and static GitHub Pages (`https://pipebrain.github.io/SpriteJank/`).

## Changes Made
- **React + TypeScript + Vite + Dockview Frontend (`web/`)**:
  - Scaffolded `web/` (`react@^19.0.0`, `dockview@^4.11.0`, `lucide-react@^0.475.0`, `vite@^6.2.0`, `typescript@~5.7.2`) compiling directly into `src/sprite_gen/static/` (`base: "./"`, vendor + lazy `browser-engine` chunking).
  - Built `web/src/store/StudioContext.tsx` bridging both the Python FastAPI `/api/*` backend and the zero-dependency `BrowserSpriteJankBackend` (`IndexedDB`, procedural 46-lump `demo-sentinel`, `.spritejank.zip` archive Save/Load, session BYO Gemini API key), with a mount-only startup effect, `localStorage` active-project persistence, and synchronous post-preload `slug`/`project` commits so switching projects never loops or tears.
  - Built 7 drag-to-split / tab-dockable tiles under `web/src/panels/` following Impeccable `craft-floor` principles (flush `1px` structural borders, zero nested cards, `lucide-react` uniform-stroke SVGs, `light-dark()` dual theme with >=4.5:1 contrast, `tabular-nums` technical readouts, native `<dialog closedby="any">` modals):
    1. `TheaterPanel.tsx` (`35-Tic Theater` — responsive canvas, 35 Hz Doom tic loop, 8-angle chips, Orbit, Crosshair, 1-click `Edit Lump`).
    2. `StripsGridPanel.tsx` (`Strip Contact Grid` — 9 turnaround strips `A`–`IN` with status tags and `Generate Missing`).
    3. `StripForgePanel.tsx` (`Strip Forge & Prompt` — drag-and-drop PNG upload, Contact Sheet link, Nano Banana prompt & resolution controls, plus standalone `Save Prompt`, `Reset Prompt`, and auto-saving `Copy Prompt`).
    4. `PixelEditorPanel.tsx` (`PLAYPAL Pixel Studio` — 256-color `PLAYPAL`-locked `Int16Array` painter, Bresenham Pen/Eraser/Line/Fill/Global-Swap/Pick, Undo/Redo, Expand/Trim/Flip, Onion-Skinning, `2× Actual` mini preview, Doom shading ramps, `.GPL` export).
    5. `OffsetsPanel.tsx` (`Lumps & Offsets` — SLADE crosshair alignment canvas with direct pointer drag-to-align, 1px nudge pad, and 46-lump picker).
    6. `ActorRulesPanel.tsx` (`Actor & ID24 Rules` — Vanilla DOS `v1.666` vs Commercial `ID24`, additive `CUSTOM` prefix/`DoomEdNum`, shield parry/riposte, slicer settings).
    7. `WadInspectorPanel.tsx` (`WAD & DeHackEd` — dual-engine `.WAD`/`.ZIP` exports, `GAMECONF` + `UMAPINFO` + `DEHACKED` preview, `PWAD` lump directory table).
  - Wired `web/src/App.tsx` with guided `1 · Strips`, `2 · Paint & Align`, and `3 · Actor & Export` stage presets (`localStorage` layout persistence + `Panels` summon/close/reset menu), full `File` project lifecycle actions (`New`, `Duplicate`, `Rename`, `Delete`, `Save Full`, `Save Compact (No 2K Sheets)`, `Load`), and persistent bottom `STBAR` filmstrip pips (`A`–`IN`).
- **Project Lifecycle & FastAPI Root SPA Serving (`src/sprite_gen/project.py`, `src/sprite_gen/server.py`, `.github/workflows/pages.yml`, `tests/test_server.py`)**:
  - Added path-safe `SpriteProject.duplicate_project`, `SpriteProject.rename_project`, `SpriteProject.delete_project`, and fast metadata-only `prompt_overrides` updates on both FastAPI and `BrowserSpriteJankBackend` (`IndexedDB`).
  - Mounted `StaticFiles(directory=str(STATIC_DIR), html=True)` at `"/"` after `/api/*` routes so FastAPI serves `/assets/*`, `/logo-64.png`, `/favicon-32.png`, and `/playpal.lmp` identically to GitHub Pages.
  - Updated `.github/workflows/pages.yml` to build `web/` on Node 22 (`npm --prefix web ci && npm --prefix web run build`) and deploy `src/sprite_gen/static`.
  - Excluded project-local `/.agents/` and `/web/node_modules/` in `.gitignore`.

## Checks Run
- `npm --prefix web run build` (`tsc -b && vite build`, 0 errors, 0 warnings).
- `uv run pytest -v` (`15/15` passing).
- Live browser verification on `http://127.0.0.1:8420/` (all 3 Dockview stage presets, `Duplicate` → `Rename` → `Delete` dialogs, `Save Compact`, `Save Prompt` / `Reset Prompt`, crosshair canvas drag-to-align, `0` console/HTTP errors) and `http://127.0.0.1:8420/?static=1` (`demo-sentinel`, `46 / 46 LUMPS`, `blob:` full & compact `.spritejank.zip` + WAD exports, `0` console/HTTP errors).

## Unfinished Items
- None.

## Next Action
Use `https://pipebrain.github.io/SpriteJank/` online or `uv run spritejank serve --port 8420` locally (`http://127.0.0.1:8420/`).
