"""FastAPI backend for SpriteJank — Doom II (Vanilla v1.666 & Commercial ID24) Sprite Studio."""

from __future__ import annotations

import base64
from dataclasses import asdict
import io
from pathlib import Path
import shutil
import threading
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
import numpy as np
from PIL import Image
from pydantic import BaseModel

from .generator import SUPPORTED_IMAGE_MODELS, check_generator_backend
from .palette import DoomPalette
from .project import STRIP_FILENAMES, SpriteProject
from .prompts import STRIP_SPEC_BY_ID, STRIP_SPECS
from .wad import ENGINE_TARGETS, MONSTER_PRESETS, inspect_wad


PACKAGE_DIR = Path(__file__).resolve().parent
STATIC_DIR = PACKAGE_DIR / "static"
PROJECTS_ROOT = PACKAGE_DIR.parents[1] / "projects"

app = FastAPI(
    title="SpriteJank — Doom II (Vanilla v1.666 & Commercial ID24) Sprite Studio",
    version="0.1.0",
)

STATIC_DIR.mkdir(parents=True, exist_ok=True)
PROJECTS_ROOT.mkdir(parents=True, exist_ok=True)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

_PALETTE = DoomPalette.default()
_BUILD_LOCK = threading.RLock()


class CreateProjectRequest(BaseModel):
    slug: str
    name: str
    engine_target: str = "id24"
    slot_key: str = "CUSTOM"
    custom_prefix: str = "SKWR"
    target_height: int = 72
    character_description: str = ""


class UpdateConfigRequest(BaseModel):
    name: str | None = None
    engine_target: str | None = None
    slot_key: str | None = None
    custom_prefix: str | None = None
    custom_doomednum: int | None = None
    target_height: int | None = None
    foot_sink_px: int | None = None
    alpha_threshold: int | None = None
    bg_tolerance: float | None = None
    key_enclosed_holes: bool | None = None
    dither: bool | None = None
    health: int | None = None
    speed: int | None = None
    pain_chance: int | None = None
    melee_only: bool | None = None
    attack_fullbright: bool | None = None
    shield_block_invuln: bool | None = None
    block_duration_tics: int | None = None
    riposte_range_units: int | None = None
    melee_damage_base: int | None = None
    melee_damage_dice: int | None = None
    melee_range_units: int | None = None
    model: str | None = None
    image_size: str | None = None
    character_description: str | None = None
    pose_descriptions: dict[str, str] | None = None
    prompt_overrides: dict[str, str] | None = None


class GenerateStripRequest(BaseModel):
    prompt_override: str | None = None
    model: str | None = None
    image_size: str | None = None


class OffsetUpdateRequest(BaseModel):
    lump_name: str
    left_offset: int
    top_offset: int


class SavePixelEditRequest(BaseModel):
    png_base64: str
    left_offset: int | None = None
    top_offset: int | None = None


class RenameOrDuplicateProjectRequest(BaseModel):
    new_slug: str
    new_name: str | None = None


def _list_project_slugs() -> list[str]:
    projects = sorted(
        [
            p.name
            for p in PROJECTS_ROOT.iterdir()
            if p.is_dir() and not p.name.startswith(".")
        ]
    )
    if not projects:
        _get_project("skele")
        projects = ["skele"]
    return projects


def _get_project(slug: str) -> SpriteProject:
    return SpriteProject.load_or_create(PROJECTS_ROOT, slug)


def _serialize_project_state(proj: SpriteProject) -> dict[str, Any]:
    manifest = proj.load_manifest()
    slug = proj.config.slug
    deh_path = proj.build_dir / f"{slug}.deh"
    wad_path = proj.build_dir / f"{slug}.wad"
    test_wad_path = proj.build_dir / f"{slug}_test.wad"
    zip_path = proj.build_dir / f"{slug}_doom2_bundle.zip"
    contact_path = proj.build_dir / f"{slug}_contact_sheet.png"

    deh_text = proj.render_dehacked_text()
    gameconf_text = (
        proj.render_gameconf_text() if proj.config.effective_engine == "id24" else ""
    )
    umapinfo_text = (
        proj.render_umapinfo_text() if proj.config.effective_engine == "id24" else ""
    )
    wad_dir = inspect_wad(wad_path.read_bytes()) if wad_path.exists() else []

    return {
        "config": {
            **asdict(proj.config),
            "effective_engine": proj.config.effective_engine,
            "effective_slot": proj.config.effective_slot,
            "effective_prefix": proj.config.effective_prefix,
            "effective_doomednum": proj.config.effective_doomednum,
        },
        "strips": proj.sheet_status(),
        "sprites": [asdict(m) for m in manifest],
        "artifacts": {
            "wad_exists": wad_path.exists(),
            "wad_size": wad_path.stat().st_size if wad_path.exists() else 0,
            "test_wad_exists": test_wad_path.exists(),
            "test_wad_size": test_wad_path.stat().st_size if test_wad_path.exists() else 0,
            "deh_exists": deh_path.exists(),
            "zip_exists": zip_path.exists(),
            "contact_exists": contact_path.exists(),
        },
        "dehacked_preview": deh_text,
        "gameconf_preview": gameconf_text,
        "umapinfo_preview": umapinfo_text,
        "wad_directory": wad_dir,
    }


@app.get("/", response_class=HTMLResponse)
def index() -> HTMLResponse:
    index_file = STATIC_DIR / "index.html"
    if not index_file.exists():
        return HTMLResponse("<h1>Sprite Studio UI building...</h1>")
    return HTMLResponse(index_file.read_text(encoding="utf-8"))


@app.get("/api/meta")
def get_studio_meta() -> dict[str, Any]:
    projects = _list_project_slugs()

    return {
        "projects": projects,
        "generator": check_generator_backend(),
        "models": list(SUPPORTED_IMAGE_MODELS),
        "engines": {k: asdict(v) for k, v in ENGINE_TARGETS.items()},
        "presets": {k: asdict(v) for k, v in MONSTER_PRESETS.items()},
        "strip_specs": [asdict(s) for s in STRIP_SPECS],
        "playpal": _PALETTE.to_hex_list(),
    }


@app.post("/api/projects")
def create_project(req: CreateProjectRequest) -> dict[str, Any]:
    proj = _get_project(req.slug)
    proj.config.name = req.name.strip() or req.slug
    eng = req.engine_target.lower()
    proj.config.engine_target = eng if eng in ENGINE_TARGETS else "id24"
    if req.slot_key.upper() in MONSTER_PRESETS:
        preset = MONSTER_PRESETS[req.slot_key.upper()]
        proj.config.slot_key = preset.key
        proj.config.health = preset.default_health
        proj.config.speed = preset.default_speed
        proj.config.pain_chance = preset.default_pain_chance
    if req.custom_prefix.strip():
        proj.config.custom_prefix = req.custom_prefix.strip().upper()[:4]
    proj.config.target_height = max(24, min(256, req.target_height))
    if req.character_description.strip():
        proj.config.character_description = req.character_description.strip()
    proj.save_config()
    return _serialize_project_state(proj)


@app.get("/api/projects/{slug}")
def get_project(slug: str) -> dict[str, Any]:
    with _BUILD_LOCK:
        proj = _get_project(slug)
        return _serialize_project_state(proj)


@app.patch("/api/projects/{slug}/config")
def update_project_config(slug: str, req: UpdateConfigRequest) -> dict[str, Any]:
    with _BUILD_LOCK:
        proj = _get_project(slug)
        updates = req.model_dump(exclude_none=True)
        for k, v in updates.items():
            if k == "pose_descriptions" and isinstance(v, dict):
                proj.config.pose_descriptions.update(v)
            elif k == "prompt_overrides" and isinstance(v, dict):
                for pk, pv in v.items():
                    if isinstance(pv, str) and pv.strip():
                        proj.config.prompt_overrides[pk] = pv.strip()
                    else:
                        proj.config.prompt_overrides.pop(pk, None)
            elif hasattr(proj.config, k):
                setattr(proj.config, k, v)
        proj.save_config()
        metadata_only = bool(updates) and set(updates.keys()).issubset(
            {"prompt_overrides", "pose_descriptions", "character_description", "model", "image_size"}
        )
        if not metadata_only and (
            proj.sheet_path("A").exists()
            or any(proj.sprites_dir.glob("*.png"))
            or any(proj.edited_dir.glob("*.png"))
        ):
            proj.compile_wad_artifacts(_PALETTE)
        return _serialize_project_state(proj)


@app.post("/api/projects/{slug}/rename")
def rename_project_endpoint(slug: str, req: RenameOrDuplicateProjectRequest) -> dict[str, Any]:
    with _BUILD_LOCK:
        try:
            proj = SpriteProject.rename_project(
                PROJECTS_ROOT,
                slug,
                req.new_slug,
                new_name=req.new_name,
                palette=_PALETTE,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {
            "slug": proj.config.slug,
            "projects": _list_project_slugs(),
            "project": _serialize_project_state(proj),
        }


@app.post("/api/projects/{slug}/duplicate")
def duplicate_project_endpoint(slug: str, req: RenameOrDuplicateProjectRequest) -> dict[str, Any]:
    with _BUILD_LOCK:
        try:
            proj = SpriteProject.duplicate_project(
                PROJECTS_ROOT,
                slug,
                req.new_slug,
                new_name=req.new_name,
                palette=_PALETTE,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {
            "slug": proj.config.slug,
            "projects": _list_project_slugs(),
            "project": _serialize_project_state(proj),
        }


@app.delete("/api/projects/{slug}")
def delete_project_endpoint(slug: str) -> dict[str, Any]:
    with _BUILD_LOCK:
        try:
            deleted = SpriteProject.delete_project(PROJECTS_ROOT, slug)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        projects = _list_project_slugs()
        next_slug = "skele" if "skele" in projects else projects[0]
        next_proj = _get_project(next_slug)
        return {
            "deleted_slug": deleted,
            "next_slug": next_slug,
            "projects": projects,
            "project": _serialize_project_state(next_proj),
        }


@app.get("/api/projects/{slug}/save")
def save_project_archive(slug: str, include_sheets: bool = True) -> Response:
    with _BUILD_LOCK:
        proj = _get_project(slug)
        archive_bytes = proj.export_project_archive(include_sheets=include_sheets)
        suffix = "" if include_sheets else "-compact"
        dl_name = f"{proj.config.slug}{suffix}.spritejank.zip"
        return Response(
            content=archive_bytes,
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{dl_name}"'},
        )


@app.post("/api/projects/load")
async def load_project_archive(
    file: UploadFile = File(...),
    slug: str | None = Form(default=None),
) -> dict[str, Any]:
    raw_bytes = await file.read()
    with _BUILD_LOCK:
        try:
            proj = SpriteProject.import_project_file(
                PROJECTS_ROOT,
                raw_bytes,
                filename=file.filename or "",
                slug_override=slug,
                palette=_PALETTE,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        projects = sorted(
            [
                p.name
                for p in PROJECTS_ROOT.iterdir()
                if p.is_dir() and not p.name.startswith(".")
            ]
        )
        return {
            "loaded_slug": proj.config.slug,
            "projects": projects,
            "project": _serialize_project_state(proj),
        }


@app.get("/api/playpal.gpl", response_class=PlainTextResponse)
def download_playpal_gpl() -> PlainTextResponse:
    return PlainTextResponse(
        content=_PALETTE.to_gpl("Doom II PLAYPAL"),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="doom2_playpal.gpl"'},
    )


@app.put("/api/projects/{slug}/sprites/{lump_name}/pixels")
def save_sprite_pixels(
    slug: str,
    lump_name: str,
    req: SavePixelEditRequest,
) -> dict[str, Any]:
    with _BUILD_LOCK:
        proj = _get_project(slug)
        raw_b64 = req.png_base64.strip()
        if "," in raw_b64 and raw_b64.startswith("data:"):
            raw_b64 = raw_b64.split(",", 1)[1]
        try:
            png_bytes = base64.b64decode(raw_b64)
            im = Image.open(io.BytesIO(png_bytes)).convert("RGBA")
            rgba = np.array(im, dtype=np.uint8)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid PNG payload: {exc}") from exc

        if rgba.shape[0] < 1 or rgba.shape[1] < 1 or rgba.shape[0] > 512 or rgba.shape[1] > 512:
            raise HTTPException(status_code=400, detail="Edited sprite dimensions must be 1..512px")

        proj.save_edited_sprite(
            lump_name,
            rgba,
            left_offset=req.left_offset,
            top_offset=req.top_offset,
            palette=_PALETTE,
        )
        proj.compile_wad_artifacts(_PALETTE)
        return _serialize_project_state(proj)


@app.delete("/api/projects/{slug}/sprites/{lump_name}/pixels")
def revert_sprite_pixels(slug: str, lump_name: str) -> dict[str, Any]:
    with _BUILD_LOCK:
        proj = _get_project(slug)
        proj.revert_edited_sprite(lump_name)
        proj.compile_wad_artifacts(_PALETTE)
        return _serialize_project_state(proj)


@app.post("/api/projects/{slug}/offset")
def update_sprite_offset(slug: str, req: OffsetUpdateRequest) -> dict[str, Any]:
    with _BUILD_LOCK:
        proj = _get_project(slug)
        lump_u = req.lump_name.upper()
        suffix_key = lump_u[4:] if len(lump_u) > 4 else lump_u
        pair = [int(req.left_offset), int(req.top_offset)]
        proj.config.offset_overrides[lump_u] = pair
        proj.config.offset_overrides[suffix_key] = pair
        proj.save_config()
        proj.compile_wad_artifacts(_PALETTE)
        return _serialize_project_state(proj)


@app.post("/api/projects/{slug}/strips/{strip_id}/upload")
async def upload_strip_png(
    slug: str,
    strip_id: str,
    file: UploadFile = File(...),
) -> dict[str, Any]:
    sid = strip_id.upper()
    if sid not in STRIP_SPEC_BY_ID:
        raise HTTPException(status_code=400, detail=f"Invalid strip_id: {sid}")
    proj = _get_project(slug)
    dest = proj.sheet_path(sid)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("wb") as f:
        shutil.copyfileobj(file.file, f)
    proj.compile_wad_artifacts(_PALETTE)
    return _serialize_project_state(proj)


@app.post("/api/projects/{slug}/strips/{strip_id}/generate")
def generate_strip_endpoint(
    slug: str,
    strip_id: str,
    req: GenerateStripRequest,
) -> dict[str, Any]:
    sid = strip_id.upper()
    if sid not in STRIP_SPEC_BY_ID:
        raise HTTPException(status_code=400, detail=f"Invalid strip_id: {sid}")
    proj = _get_project(slug)
    try:
        proj.generate_strip(
            sid,
            prompt_override=req.prompt_override,
            model=req.model,
            image_size=req.image_size,
        )
        proj.compile_wad_artifacts(_PALETTE)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return _serialize_project_state(proj)


@app.post("/api/projects/{slug}/build")
def build_project_endpoint(slug: str) -> dict[str, Any]:
    with _BUILD_LOCK:
        proj = _get_project(slug)
        try:
            proj.compile_wad_artifacts(_PALETTE)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return _serialize_project_state(proj)


@app.get("/api/projects/{slug}/sheets/{strip_id}.png")
def serve_sheet_image(slug: str, strip_id: str) -> FileResponse:
    sid = strip_id.upper()
    if sid not in STRIP_FILENAMES:
        raise HTTPException(status_code=404, detail="Unknown strip")
    proj = _get_project(slug)
    sp = proj.sheet_path(sid)
    if not sp.exists():
        raise HTTPException(status_code=404, detail="Sheet not generated yet")
    return FileResponse(sp, media_type="image/png")


@app.get("/api/projects/{slug}/sprites/{filename}")
def serve_sprite_image(slug: str, filename: str) -> FileResponse:
    proj = _get_project(slug)
    safe_name = Path(filename).name
    sp = proj.sprites_dir / safe_name
    if not sp.exists():
        raise HTTPException(status_code=404, detail="Sprite lump PNG not found")
    return FileResponse(sp, media_type="image/png")


@app.get("/api/projects/{slug}/download/{kind}")
def download_artifact(slug: str, kind: str) -> FileResponse:
    proj = _get_project(slug)
    s = proj.config.slug
    mapping = {
        "wad": (proj.build_dir / f"{s}.wad", "application/octet-stream"),
        "test_wad": (proj.build_dir / f"{s}_test.wad", "application/octet-stream"),
        "deh": (proj.build_dir / f"{s}.deh", "text/plain"),
        "vanilla_wad": (proj.build_dir / f"{s}_vanilla_v1666.wad", "application/octet-stream"),
        "vanilla_test_wad": (
            proj.build_dir / f"{s}_vanilla_v1666_test.wad",
            "application/octet-stream",
        ),
        "id24_wad": (proj.build_dir / f"{s}_id24.wad", "application/octet-stream"),
        "id24_test_wad": (proj.build_dir / f"{s}_id24_test.wad", "application/octet-stream"),
        "gameconf": (proj.build_dir / "GAMECONF.json", "application/json"),
        "zip": (proj.build_dir / f"{s}_doom2_bundle.zip", "application/zip"),
        "contact": (proj.build_dir / f"{s}_contact_sheet.png", "image/png"),
    }
    if kind not in mapping:
        raise HTTPException(status_code=404, detail="Unknown artifact type")
    path, mime = mapping[kind]
    if not path.exists():
        proj.compile_wad_artifacts(_PALETTE)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Artifact not built yet")
    return FileResponse(path, media_type=mime, filename=path.name)


# Serve Vite SPA root assets (/assets/*, /logo-64.png, /favicon-32.png, /playpal.lmp)
app.mount("/", StaticFiles(directory=str(STATIC_DIR), html=True), name="spa_root")

