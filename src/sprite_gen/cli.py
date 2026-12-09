"""Command-line interface for SpriteJank (`spritejank` / `sprite-gen`)."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import uvicorn

from .project import SpriteProject
from .prompts import STRIP_SPECS


DEFAULT_PROJECTS_ROOT = Path(__file__).resolve().parents[2] / "projects"


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="spritejank",
        description="SpriteJank — Doom II (Vanilla v1.666 & Commercial DOOM + DOOM II ID24) Sprite Studio & WAD Compiler",
    )
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_build = sub.add_parser("build", help="Slice sheets, quantize to PLAYPAL, and compile WAD + DEH")
    p_build.add_argument("--project", default="skele", help="Project slug under ./projects/")
    p_build.add_argument(
        "--engine",
        choices=["vanilla", "id24"],
        default=None,
        help="Target official Doom engine: vanilla (DOS v1.666) or id24 (Bethesda DOOM + DOOM II)",
    )
    p_build.add_argument("--slot", default=None, help="Monster slot (CUSTOM, SKEL, TROO, SARG, BOS2, SSWV)")
    p_build.add_argument("--prefix", default=None, help="Custom 4-char sprite prefix for ID24 CUSTOM slot (e.g. SKWR)")
    p_build.add_argument("--height", type=int, default=None, help="Target Frame A height in pixels (default 72)")

    p_gen = sub.add_parser("generate", help="Generate one or more sprite strips via Nano Banana")
    p_gen.add_argument("--project", default="skele", help="Project slug under ./projects/")
    p_gen.add_argument(
        "--strips",
        nargs="+",
        default=["B", "C", "D", "E", "F", "G", "H", "IN"],
        help="Strip IDs to generate (A B C D E F G H IN)",
    )
    p_gen.add_argument("--model", default=None, help="Gemini Nano Banana model ID")
    p_gen.add_argument("--size", default=None, help="Image size (1K, 2K, 4K)")
    p_gen.add_argument("--force", action="store_true", help="Regenerate even if sheet PNG already exists")

    p_serve = sub.add_parser("serve", help="Start the interactive SpriteJank web studio")
    p_serve.add_argument("--host", default="127.0.0.1")
    p_serve.add_argument("--port", type=int, default=8420)

    p_save = sub.add_parser("save", help="Export a portable .spritejank.zip project archive")
    p_save.add_argument("--project", default="skele", help="Project slug under ./projects/")
    p_save.add_argument("--out", default=None, help="Output file path (defaults to <slug>.spritejank.zip)")
    p_save.add_argument(
        "--no-sheets",
        action="store_true",
        help="Omit raw 2K turnaround sheets (saves compact ~200 KB config + PLAYPAL sprites + pixel edits)",
    )

    p_load = sub.add_parser("load", help="Import a .spritejank.zip archive or project.json into ./projects/")
    p_load.add_argument("file", help="Path to .spritejank.zip, .zip, or project.json")
    p_load.add_argument("--slug", default=None, help="Optional target project slug override")

    args = parser.parse_args()

    if args.cmd == "build":
        proj = SpriteProject.load_or_create(DEFAULT_PROJECTS_ROOT, args.project)
        changed = False
        if args.engine:
            proj.config.engine_target = args.engine.lower()
            changed = True
        if args.slot:
            proj.config.slot_key = args.slot.upper()
            changed = True
        if args.prefix:
            proj.config.custom_prefix = args.prefix.upper()[:4]
            changed = True
        if args.height:
            proj.config.target_height = args.height
            changed = True
        if changed:
            proj.save_config()
        res = proj.compile_wad_artifacts()
        print(json.dumps(res, indent=2))

    elif args.cmd == "generate":
        proj = SpriteProject.load_or_create(DEFAULT_PROJECTS_ROOT, args.project)
        valid_ids = {s.id for s in STRIP_SPECS}
        for sid in args.strips:
            sid_u = sid.upper()
            if sid_u not in valid_ids:
                raise SystemExit(f"Unknown strip ID {sid_u!r}. Valid: {sorted(valid_ids)}")
            sp = proj.sheet_path(sid_u)
            if sp.exists() and not args.force:
                print(f"[skip] {sid_u} already exists at {sp}")
                continue
            print(f"[gen] Generating strip {sid_u} ({sp.name})...", flush=True)
            info = proj.generate_strip(sid_u, model=args.model, image_size=args.size)
            print(f"  -> saved {info['path']} via {info['backend']} ({info['model']})", flush=True)

    elif args.cmd == "serve":
        uvicorn.run("sprite_gen.server:app", host=args.host, port=args.port, reload=False)

    elif args.cmd == "save":
        proj = SpriteProject.load_or_create(DEFAULT_PROJECTS_ROOT, args.project)
        include_sheets = not args.no_sheets
        default_name = f"{proj.config.slug}{'' if include_sheets else '-compact'}.spritejank.zip"
        out_path = Path(args.out) if args.out else Path.cwd() / default_name
        raw = proj.export_project_archive(out_path, include_sheets=include_sheets)
        print(f"Saved project '{proj.config.slug}' ({len(raw):,} bytes) -> {out_path}")

    elif args.cmd == "load":
        in_path = Path(args.file)
        if not in_path.exists():
            raise SystemExit(f"Project file not found: {in_path}")
        proj = SpriteProject.import_project_file(
            DEFAULT_PROJECTS_ROOT,
            in_path.read_bytes(),
            filename=in_path.name,
            slug_override=args.slug,
        )
        print(f"Loaded project '{proj.config.slug}' ({proj.config.name}) into {proj.root_dir}")


if __name__ == "__main__":
    main()
