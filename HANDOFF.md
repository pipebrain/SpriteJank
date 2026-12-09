# HANDOFF — `SpriteJank` (`v0.1.0`)

## Objective
Target **`v0.1.0`**, make the entire `SpriteJank` Web Studio run 100% client-side on **GitHub Pages** (`https://pipebrain.github.io/SpriteJank/`) while preserving full local FastAPI/CLI parity, deploy via GitHub Actions, and link the hosted app in `README.md`.

## Changes Made
- **Client-Side Browser Engine for GitHub Pages (`src/sprite_gen/static/browser-wad.js`, `browser-slicer.js`, `browser-engine.js`, `playpal.lmp`)**:
  - Ported the 256-color `PLAYPAL` perceptual quantizer, 2×2 Bayer dithering, `.GPL` exporter, 2D flood-fill + dual-tone checkerboard de-janker, inward edge color decontamination, 4-invariant valley-safe touch splitting, binary `patch_t` encoder, `Vanilla v1.666` + `Commercial ID24` `DEHACKED` / `GAMECONF` / `UMAPINFO`, 1-node BSP `MAP01` octagon arena, `PWAD` packer, and Deflate `.ZIP` codec (`CompressionStream` / `DecompressionStream`) to zero-dependency ES modules.
  - Added `IndexedDB` persistence (`spritejank_hosted_v1`), a zero-image procedural 46-lump starter monster (`demo-sentinel`) on first visit, full `.spritejank.zip` Save/Load interoperability with the Python CLI, and an optional `sessionStorage`-scoped BYO Gemini API key modal for direct browser Nano Banana generation.
- **Dual-Mode Static/Server Routing & GitHub Pages Workflow (`src/sprite_gen/static/index.html`, `app.js`, `.github/workflows/pages.yml`)**:
  - Switched static asset references to subpath-safe `./static/...` URLs and wired automatic fallback to `BrowserSpriteJankBackend` whenever `/api/meta` is absent (or `?static=1` is passed).
  - Added `.github/workflows/pages.yml` to assemble `_site/` and deploy automatically to `https://pipebrain.github.io/SpriteJank/`.
- **Release `v0.1.0` & Documentation (`pyproject.toml`, `src/sprite_gen/__init__.py`, `server.py`, `README.md`)**:
  - Set package & API version to `0.1.0` and added the hosted GitHub Pages Web Studio link to `README.md`.

## Checks Run
- `uv sync && uv run pytest -v` (14/14 passing).
- Live browser verification of both Server Mode (`http://127.0.0.1:8420/`) and Static GitHub Pages Mode (`http://127.0.0.1:8420/?static=1`) + deployed `https://pipebrain.github.io/SpriteJank/`.

## Unfinished Items
- None.

## Next Action
Visit `https://pipebrain.github.io/SpriteJank/` to use SpriteJank online or run `uv run spritejank serve --port 8420` locally.
