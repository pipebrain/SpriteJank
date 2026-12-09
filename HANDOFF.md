# HANDOFF — `SpriteJank`

## Objective
Rebrand `sprite-gen` to **`SpriteJank`** with Option 2's `PLAYPAL`-quantized Checkerboard Slicer logo & favicon, add portable `.spritejank.zip` / `project.json` project Save & Load (keeping `/projects/` gitignored), add MIT `LICENSE`, verify full test & browser suite without depending on gitignored `projects/`, and publish to `https://github.com/pipebrain/SpriteJank`.

## Changes Made
- **Portable Project Save & Load (`src/sprite_gen/project.py`, `server.py`, `cli.py`, `static/index.html`, `static/app.js`)**:
  - Added `SpriteProject.export_project_archive()` and `SpriteProject.import_project_file()` supporting full `.spritejank.zip` bundles (with raw `2K` sheets), compact `--no-sheets` bundles (`project.json` + `sprites_manifest.json` + `sprites/*.png` + `edited_sprites/*.png`), and standalone `project.json` configs, with strict zip-slip/path/PNG validation and sheetless WAD recompilation fallback.
  - Exposed `GET /api/projects/{slug}/save` and `POST /api/projects/load` in FastAPI, **Save Project** / **Load Project** buttons in the Web Studio top toolbar, and `spritejank save` / `spritejank load` CLI subcommands.
- **`SpriteJank` Rebrand, Option 2 Logo & GitHub Packaging (`docs/assets/spritejank-banner.png`, `src/sprite_gen/static/`, `pyproject.toml`, `LICENSE`, `.gitignore`, `README.md`)**:
  - Added Option 2 `PLAYPAL`-quantized transparent hero banner (`docs/assets/spritejank-banner.png`), `64×64` header emblem (`logo-64.png`), and `32×32` browser favicon (`favicon-32.png`).
  - Renamed package to `spritejank` (`0.2.0`) with `spritejank` primary CLI and `sprite-gen` backwards-compatible alias, added MIT `LICENSE`, and updated `.gitignore` to exclude `/projects/` and `*.spritejank.zip`.
- **Self-Contained Test Suite (`tests/test_server.py`)**:
  - Isolated FastAPI integration tests into a `tmp_path` `PROJECTS_ROOT` fixture so `uv run pytest -v` passes 100% deterministically on clean clones where `/projects/` is absent, and added round-trip tests for `.spritejank.zip` (both full and `--no-sheets` compact) and `project.json` save/load.

## Checks Run
- `uv sync && uv run spritejank --help && uv run sprite-gen --help`
- `uv run pytest -v`
- Live browser verification of `SpriteJank` header branding, favicon, and Save/Load controls at `http://127.0.0.1:8420`.

## Unfinished Items
- None.

## Next Action
Run `uv run spritejank serve --port 8420` to craft new monsters or export `projects/skele` as `skele.spritejank.zip` via **Save Project**.
