"""Project workspace manager: sheet registry, PLAYPAL slicing, contact sheet, and dual-engine WAD builds."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field, fields
import io
import json
from pathlib import Path
import re
import shutil
import zipfile
import numpy as np
from PIL import Image, ImageDraw

from .generator import generate_sprite_sheet
from .palette import DoomPalette
from .prompts import (
    SKELETON_WARRIOR_DEFAULTS,
    STRIP_SPECS,
    STRIP_SPEC_BY_ID,
    build_strip_prompt,
)
from .slicer import compute_sheet_reference_ratio, slice_and_scale_sheet
from .wad import (
    ENGINE_TARGETS,
    MONSTER_PRESETS,
    build_pwad,
    directional_lump_names,
    encode_doom_patch,
    generate_dehacked_patch,
    generate_gameconf_json,
    generate_umapinfo_lump,
    inspect_wad,
)


STRIP_FILENAMES: dict[str, str] = {
    "A": "A_idle.png",
    "B": "B_walk1.png",
    "C": "C_walk2.png",
    "D": "D_walk3.png",
    "E": "E_block1.png",
    "F": "F_block2.png",
    "G": "G_attack1.png",
    "H": "H_attack2.png",
    "IN": "IN_death.png",
}


@dataclass
class SpriteLumpMeta:
    """Metadata for one processed Doom sprite lump."""

    lump_name: str
    frame: str
    strip_id: str
    column_index: int
    width: int
    height: int
    left_offset: int
    top_offset: int
    png_filename: str
    is_edited: bool = False


@dataclass
class ProjectConfig:
    """Persistent configuration for a Doom II sprite project (Vanilla v1.666 & Commercial ID24)."""

    slug: str
    name: str = "Armored Skeleton Warrior"
    engine_target: str = "id24"  # "vanilla" or "id24"
    slot_key: str = "CUSTOM"
    custom_prefix: str = "SKWR"
    custom_doomednum: int = 15001
    target_height: int = 72
    foot_sink_px: int = 3
    alpha_threshold: int = 28
    bg_tolerance: float = 36.0
    key_enclosed_holes: bool = True
    dither: bool = False
    health: int = 300
    speed: int = 11
    pain_chance: int = 200
    melee_only: bool = True
    attack_fullbright: bool = False
    # ID24 / MBF21 extended gameplay mechanics
    shield_block_invuln: bool = True
    block_duration_tics: int = 10
    riposte_range_units: int = 96
    melee_damage_base: int = 8
    melee_damage_dice: int = 8
    melee_range_units: int = 72
    model: str = "gemini-nano-banana-2.1"
    image_size: str = "2K"
    character_description: str = SKELETON_WARRIOR_DEFAULTS["character"]
    pose_descriptions: dict[str, str] = field(
        default_factory=lambda: {
            k: v for k, v in SKELETON_WARRIOR_DEFAULTS.items() if k.startswith("pose_")
        }
    )
    prompt_overrides: dict[str, str] = field(default_factory=dict)
    offset_overrides: dict[str, list[int]] = field(default_factory=dict)

    @property
    def effective_engine(self) -> str:
        t = (self.engine_target or "vanilla").lower()
        return t if t in ENGINE_TARGETS else "vanilla"

    @property
    def effective_slot(self) -> str:
        sk = (self.slot_key or "SKEL").upper()
        if sk not in MONSTER_PRESETS:
            sk = "SKEL"
        if self.effective_engine == "vanilla" and MONSTER_PRESETS[sk].id24_only:
            return "SKEL"
        return sk

    @property
    def effective_prefix(self) -> str:
        sk = self.effective_slot
        if sk == "CUSTOM":
            cleaned = re.sub(r"[^A-Z0-9]", "", (self.custom_prefix or "").upper())
            return cleaned[:4] if len(cleaned) >= 4 else "SKWR"
        return MONSTER_PRESETS[sk].sprite_prefix

    @property
    def effective_doomednum(self) -> int:
        sk = self.effective_slot
        if sk == "CUSTOM":
            return max(1000, int(self.custom_doomednum or 15001))
        return MONSTER_PRESETS[sk].doomednum


class SpriteProject:
    """Manages a character project directory under `<workspace>/projects/<slug>/`."""

    def __init__(self, root_dir: str | Path, config: ProjectConfig) -> None:
        self.root_dir = Path(root_dir)
        self.config = config
        self.sheets_dir = self.root_dir / "sheets"
        self.sprites_dir = self.root_dir / "sprites"
        self.edited_dir = self.root_dir / "edited_sprites"
        self.build_dir = self.root_dir / "build"
        self.config_path = self.root_dir / "project.json"
        self.manifest_path = self.root_dir / "sprites_manifest.json"

    @staticmethod
    def sanitize_slug(slug: str) -> str:
        clean = re.sub(r"[^a-z0-9_-]+", "-", (slug or "").strip().lower()).strip("-")
        if not clean:
            raise ValueError("Project slug must contain at least one letter or digit.")
        return clean

    @classmethod
    def load_or_create(cls, projects_root: str | Path, slug: str) -> "SpriteProject":
        clean_slug = re.sub(r"[^a-z0-9_-]+", "-", slug.lower()).strip("-") or "monster"
        pdir = Path(projects_root) / clean_slug
        pdir.mkdir(parents=True, exist_ok=True)
        cfg_file = pdir / "project.json"
        if cfg_file.exists():
            raw = json.loads(cfg_file.read_text(encoding="utf-8"))
            valid_keys = {f.name for f in fields(ProjectConfig)}
            filtered = {k: v for k, v in raw.items() if k in valid_keys}
            # Preserve existing vanilla slot if upgrading an older project.json without engine_target
            if "engine_target" not in filtered:
                filtered["engine_target"] = "vanilla"
            cfg = ProjectConfig(**filtered)
        else:
            cfg = ProjectConfig(slug=clean_slug)
        proj = cls(pdir, cfg)
        proj.sheets_dir.mkdir(parents=True, exist_ok=True)
        proj.sprites_dir.mkdir(parents=True, exist_ok=True)
        proj.edited_dir.mkdir(parents=True, exist_ok=True)
        proj.build_dir.mkdir(parents=True, exist_ok=True)
        if not cfg_file.exists():
            proj.save_config()
        return proj

    def save_config(self) -> None:
        self.root_dir.mkdir(parents=True, exist_ok=True)
        self.config_path.write_text(
            json.dumps(asdict(self.config), indent=2) + "\n",
            encoding="utf-8",
        )

    @classmethod
    def rename_project(
        cls,
        projects_root: str | Path,
        old_slug: str,
        new_slug: str,
        *,
        new_name: str | None = None,
        palette: DoomPalette | None = None,
    ) -> "SpriteProject":
        src_slug = cls.sanitize_slug(old_slug)
        dst_slug = cls.sanitize_slug(new_slug)
        base = Path(projects_root).resolve()
        src_dir = (base / src_slug).resolve()
        dst_dir = (base / dst_slug).resolve()
        if src_dir.parent != base or dst_dir.parent != base:
            raise ValueError("Unsafe project slug.")
        if not src_dir.exists():
            raise ValueError(f"Project '{src_slug}' does not exist.")
        if dst_slug != src_slug:
            if dst_dir.exists():
                raise ValueError(f"A project named '{dst_slug}' already exists.")
            src_dir.rename(dst_dir)
            shutil.rmtree(dst_dir / "build", ignore_errors=True)

        proj = cls.load_or_create(base, dst_slug)
        proj.config.slug = dst_slug
        if new_name is not None and new_name.strip():
            proj.config.name = new_name.strip()
        proj.save_config()
        if (
            dst_slug != src_slug
            and (
                proj.sheet_path("A").exists()
                or any(proj.sprites_dir.glob("*.png"))
                or any(proj.edited_dir.glob("*.png"))
            )
        ):
            proj.compile_wad_artifacts(palette)
        return proj

    @classmethod
    def duplicate_project(
        cls,
        projects_root: str | Path,
        source_slug: str,
        new_slug: str,
        *,
        new_name: str | None = None,
        palette: DoomPalette | None = None,
    ) -> "SpriteProject":
        src_slug = cls.sanitize_slug(source_slug)
        dst_slug = cls.sanitize_slug(new_slug)
        base = Path(projects_root).resolve()
        src_dir = (base / src_slug).resolve()
        dst_dir = (base / dst_slug).resolve()
        if src_dir.parent != base or dst_dir.parent != base:
            raise ValueError("Unsafe project slug.")
        if not src_dir.exists():
            raise ValueError(f"Project '{src_slug}' does not exist.")
        if dst_dir.exists():
            raise ValueError(f"A project named '{dst_slug}' already exists.")

        shutil.copytree(src_dir, dst_dir)
        shutil.rmtree(dst_dir / "build", ignore_errors=True)
        proj = cls.load_or_create(base, dst_slug)
        proj.config.slug = dst_slug
        proj.config.name = (
            new_name.strip() if new_name and new_name.strip() else f"{proj.config.name} (Copy)"
        )
        proj.save_config()
        if (
            proj.sheet_path("A").exists()
            or any(proj.sprites_dir.glob("*.png"))
            or any(proj.edited_dir.glob("*.png"))
        ):
            proj.compile_wad_artifacts(palette)
        return proj

    @classmethod
    def delete_project(cls, projects_root: str | Path, slug: str) -> str:
        target_slug = cls.sanitize_slug(slug)
        base = Path(projects_root).resolve()
        target_dir = (base / target_slug).resolve()
        if target_dir.parent != base:
            raise ValueError("Unsafe project slug.")
        if not target_dir.exists():
            raise ValueError(f"Project '{target_slug}' does not exist.")
        shutil.rmtree(target_dir)
        return target_slug

    def export_project_archive(
        self,
        out_path: str | Path | None = None,
        *,
        include_sheets: bool = True,
    ) -> bytes:
        """Package portable project state (`.spritejank.zip`) for saving, backup, or sharing."""
        self.save_config()
        buf = io.BytesIO()
        meta_doc = {
            "format": "spritejank-project",
            "version": 1,
            "slug": self.config.slug,
            "name": self.config.name,
            "include_sheets": bool(include_sheets),
        }
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("spritejank_meta.json", json.dumps(meta_doc, indent=2) + "\n")
            if self.config_path.exists():
                zf.write(self.config_path, arcname="project.json")
            if self.manifest_path.exists():
                zf.write(self.manifest_path, arcname="sprites_manifest.json")
            for sub_name, folder in [
                ("edited_sprites", self.edited_dir),
                ("sprites", self.sprites_dir),
            ]:
                if folder.exists():
                    for png in sorted(folder.glob("*.png")):
                        zf.write(png, arcname=f"{sub_name}/{png.name}")
            if include_sheets and self.sheets_dir.exists():
                for fname in STRIP_FILENAMES.values():
                    sp = self.sheets_dir / fname
                    if sp.exists():
                        zf.write(sp, arcname=f"sheets/{fname}")

        raw = buf.getvalue()
        if out_path is not None:
            dest = Path(out_path)
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(raw)
        return raw

    @classmethod
    def import_project_file(
        cls,
        projects_root: str | Path,
        payload: bytes,
        *,
        filename: str = "",
        slug_override: str | None = None,
        palette: DoomPalette | None = None,
    ) -> "SpriteProject":
        """Import a `.spritejank.zip` / `.zip` archive or standalone `project.json` file."""
        if not payload:
            raise ValueError("Uploaded project file is empty.")

        valid_cfg_keys = {f.name for f in fields(ProjectConfig)}
        valid_sheet_names = set(STRIP_FILENAMES.values())
        projects_base = Path(projects_root)
        projects_base.mkdir(parents=True, exist_ok=True)

        # Case 1: Standalone JSON project config file
        is_zip = len(payload) >= 4 and payload[:4] == b"PK\x03\x04"
        if not is_zip:
            try:
                raw_cfg = json.loads(payload.decode("utf-8"))
            except Exception as exc:
                raise ValueError("Project file must be a valid .spritejank.zip archive or project.json") from exc
            if not isinstance(raw_cfg, dict):
                raise ValueError("Invalid project.json structure (expected JSON object).")

            stem_slug = re.sub(r"\.(spritejank|json)$", "", Path(filename).stem, flags=re.IGNORECASE)
            chosen_slug = slug_override or str(raw_cfg.get("slug") or stem_slug or "monster")
            clean_slug = re.sub(r"[^a-z0-9_-]+", "-", chosen_slug.lower()).strip("-") or "monster"
            filtered = {k: v for k, v in raw_cfg.items() if k in valid_cfg_keys}
            filtered["slug"] = clean_slug
            proj = cls.load_or_create(projects_base, clean_slug)
            proj.config = ProjectConfig(**filtered)
            proj.save_config()
            if any(proj.sprites_dir.glob("*.png")) or proj.sheet_path("A").exists():
                proj.compile_wad_artifacts(palette)
            return proj

        # Case 2: ZIP / .spritejank.zip archive with strict path & PNG validation
        max_entries = 256
        max_total_bytes = 260 * 1024 * 1024
        extracted_files: dict[str, bytes] = {}
        total_bytes = 0

        try:
            with zipfile.ZipFile(io.BytesIO(payload), "r") as zf:
                infos = zf.infolist()
                if len(infos) > max_entries:
                    raise ValueError(f"Archive contains too many files ({len(infos)} > {max_entries}).")
                for info in infos:
                    if info.is_dir():
                        continue
                    norm = info.filename.replace("\\", "/").lstrip("/")
                    parts = [p for p in norm.split("/") if p]
                    if not parts or any(p in (".", "..") for p in parts):
                        raise ValueError(f"Unsafe path in archive: {info.filename!r}")
                    # Allow optional single top-level wrapper folder when zipped manually
                    if len(parts) >= 2 and parts[0] not in ("sheets", "sprites", "edited_sprites"):
                        parts = parts[1:]
                    rel = "/".join(parts)
                    if rel in ("project.json", "sprites_manifest.json", "spritejank_meta.json"):
                        pass
                    elif len(parts) == 2 and parts[0] == "sheets" and parts[1] in valid_sheet_names:
                        pass
                    elif (
                        len(parts) == 2
                        and parts[0] in ("sprites", "edited_sprites")
                        and re.fullmatch(r"[A-Za-z0-9_-]{1,24}\.png", parts[1])
                    ):
                        pass
                    else:
                        continue

                    total_bytes += info.file_size
                    if total_bytes > max_total_bytes:
                        raise ValueError("Archive exceeds maximum allowed uncompressed size (260 MB).")
                    data = zf.read(info)
                    if rel.endswith(".png"):
                        try:
                            with Image.open(io.BytesIO(data)) as im:
                                im.verify()
                        except Exception as exc:
                            raise ValueError(f"Corrupt PNG in archive ({rel}): {exc}") from exc
                    extracted_files[rel] = data
        except zipfile.BadZipFile as exc:
            raise ValueError(f"Invalid ZIP archive: {exc}") from exc

        if "project.json" not in extracted_files:
            raise ValueError("Archive does not contain a project.json file.")

        raw_cfg = json.loads(extracted_files["project.json"].decode("utf-8"))
        if not isinstance(raw_cfg, dict):
            raise ValueError("project.json inside archive must be a JSON object.")

        stem_slug = re.sub(r"\.(spritejank|zip)$", "", Path(filename).stem, flags=re.IGNORECASE)
        stem_slug = re.sub(r"\.spritejank$", "", stem_slug, flags=re.IGNORECASE)
        chosen_slug = slug_override or str(raw_cfg.get("slug") or stem_slug or "monster")
        clean_slug = re.sub(r"[^a-z0-9_-]+", "-", chosen_slug.lower()).strip("-") or "monster"

        pdir = projects_base / clean_slug
        if pdir.exists():
            shutil.rmtree(pdir)
        pdir.mkdir(parents=True, exist_ok=True)

        filtered = {k: v for k, v in raw_cfg.items() if k in valid_cfg_keys}
        filtered["slug"] = clean_slug
        cfg = ProjectConfig(**filtered)
        proj = cls(pdir, cfg)
        proj.sheets_dir.mkdir(parents=True, exist_ok=True)
        proj.sprites_dir.mkdir(parents=True, exist_ok=True)
        proj.edited_dir.mkdir(parents=True, exist_ok=True)
        proj.build_dir.mkdir(parents=True, exist_ok=True)
        proj.save_config()

        if "sprites_manifest.json" in extracted_files:
            proj.manifest_path.write_bytes(extracted_files["sprites_manifest.json"])

        for rel, data in extracted_files.items():
            if rel.startswith(("sheets/", "sprites/", "edited_sprites/")):
                target = pdir / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)

        if any(proj.sheets_dir.glob("*.png")) or any(proj.sprites_dir.glob("*.png")) or any(proj.edited_dir.glob("*.png")):
            proj.compile_wad_artifacts(palette)
        return proj

    def sheet_path(self, strip_id: str) -> Path:
        return self.sheets_dir / STRIP_FILENAMES[strip_id]

    def get_prompt(self, strip_id: str) -> str:
        override = self.config.prompt_overrides.get(strip_id, "").strip()
        if override:
            return override
        return build_strip_prompt(
            strip_id,
            self.config.character_description,
            self.config.pose_descriptions,
        )

    def sheet_status(self) -> list[dict[str, object]]:
        items: list[dict[str, object]] = []
        for spec in STRIP_SPECS:
            sp = self.sheet_path(spec.id)
            exists = sp.exists()
            dims = None
            if exists:
                try:
                    with Image.open(sp) as im:
                        dims = [im.width, im.height]
                except Exception:
                    dims = None
            items.append(
                {
                    "id": spec.id,
                    "title": spec.title,
                    "frames": list(spec.frames),
                    "expected_columns": spec.expected_columns,
                    "rotations": spec.rotations,
                    "aspect_ratio": spec.aspect_ratio,
                    "requires_master_ref": spec.requires_master_ref,
                    "role_summary": spec.role_summary,
                    "filename": STRIP_FILENAMES[spec.id],
                    "exists": exists,
                    "dimensions": dims,
                    "prompt": self.get_prompt(spec.id),
                }
            )
        return items

    def generate_strip(
        self,
        strip_id: str,
        *,
        prompt_override: str | None = None,
        model: str | None = None,
        image_size: str | None = None,
        api_key: str | None = None,
    ) -> dict[str, str]:
        spec = STRIP_SPEC_BY_ID[strip_id]
        if prompt_override is not None and prompt_override.strip():
            self.config.prompt_overrides[strip_id] = prompt_override.strip()
            self.save_config()

        prompt = self.get_prompt(strip_id)
        ref_path: Path | None = None
        if spec.requires_master_ref:
            master = self.sheet_path("A")
            if not master.exists():
                raise FileNotFoundError(
                    "Master turnaround sheet Frame A (A_idle.png) must exist before generating dependent frames."
                )
            ref_path = master

        out_path = self.sheet_path(strip_id)
        return generate_sprite_sheet(
            prompt,
            out_path,
            reference_image_path=ref_path,
            model=model or self.config.model,
            aspect_ratio=spec.aspect_ratio,
            image_size=image_size or self.config.image_size,
            api_key=api_key,
        )

    def process_all_sheets(
        self,
        palette: DoomPalette | None = None,
    ) -> list[SpriteLumpMeta]:
        """Slice, master-scale, and PLAYPAL-quantize all available strips in `sheets/`."""
        if palette is None:
            palette = DoomPalette.default()

        self.sprites_dir.mkdir(parents=True, exist_ok=True)
        existing_pngs = {p.name for p in self.sprites_dir.glob("*.png")}

        master_sheet = self.sheet_path("A")
        ref_ratio: float | None = None
        if master_sheet.exists():
            ref_ratio = compute_sheet_reference_ratio(
                master_sheet,
                expected_count=5,
                alpha_threshold=self.config.alpha_threshold,
                bg_tolerance=self.config.bg_tolerance,
            )

        prefix = self.config.effective_prefix
        manifest: list[SpriteLumpMeta] = []

        # Map any previously saved sprite metadata & PNGs by suffix (e.g. "A1", "A2A8", "I0")
        # so compact project archives loaded without raw 2K sheets still rebuild and switch engines cleanly.
        prev_meta_by_suffix: dict[str, SpriteLumpMeta] = {}
        if self.manifest_path.exists():
            try:
                for item in json.loads(self.manifest_path.read_text(encoding="utf-8")):
                    m_prev = SpriteLumpMeta(**item)
                    prev_meta_by_suffix[m_prev.lump_name[4:]] = m_prev
            except Exception:
                prev_meta_by_suffix = {}

        existing_sprite_by_suffix: dict[str, Path] = {}
        for p_png in sorted(self.sprites_dir.glob("*.png")):
            if len(p_png.stem) > 4:
                existing_sprite_by_suffix[p_png.stem[4:].upper()] = p_png

        for spec in STRIP_SPECS:
            sp = self.sheet_path(spec.id)
            if not sp.exists():
                expected_names = (
                    directional_lump_names(prefix, spec.frames[0], 5)
                    if spec.rotations == 5
                    else [f"{prefix}{fl}0" for fl in spec.frames]
                )
                for col_i, lump_name in enumerate(expected_names):
                    sfx = lump_name[4:]
                    ov_png = self.edited_dir / f"{sfx}.png"
                    fallback_png = ov_png if ov_png.exists() else existing_sprite_by_suffix.get(sfx)
                    if fallback_png is None or not fallback_png.exists():
                        continue
                    src_rgba = np.array(Image.open(fallback_png).convert("RGBA"), dtype=np.uint8)
                    _idx, _mask, q_rgba = palette.quantize_rgba(
                        src_rgba,
                        dither=(False if ov_png.exists() else self.config.dither),
                    )
                    prev_m = prev_meta_by_suffix.get(sfx)
                    left_ofs = prev_m.left_offset if prev_m else q_rgba.shape[1] // 2
                    top_ofs = (
                        prev_m.top_offset
                        if prev_m
                        else max(1, q_rgba.shape[0] - self.config.foot_sink_px)
                    )
                    if lump_name in self.config.offset_overrides:
                        ov = self.config.offset_overrides[lump_name]
                        if len(ov) == 2:
                            left_ofs, top_ofs = int(ov[0]), int(ov[1])
                    elif sfx in self.config.offset_overrides:
                        ov = self.config.offset_overrides[sfx]
                        if len(ov) == 2:
                            left_ofs, top_ofs = int(ov[0]), int(ov[1])

                    png_name = f"{lump_name}.png"
                    Image.fromarray(q_rgba).save(self.sprites_dir / png_name, format="PNG")
                    frame_letter = spec.frames[0] if spec.rotations == 5 else spec.frames[col_i]
                    manifest.append(
                        SpriteLumpMeta(
                            lump_name=lump_name,
                            frame=frame_letter,
                            strip_id=spec.id,
                            column_index=col_i,
                            width=int(q_rgba.shape[1]),
                            height=int(q_rgba.shape[0]),
                            left_offset=left_ofs,
                            top_offset=top_ofs,
                            png_filename=png_name,
                            is_edited=ov_png.exists(),
                        )
                    )
                continue

            sliced = slice_and_scale_sheet(
                sp,
                expected_count=spec.expected_columns,
                target_height=self.config.target_height,
                reference_height_ratio=None if spec.id == "A" else ref_ratio,
                anchor_first_column=(spec.id == "IN"),
                foot_sink_px=self.config.foot_sink_px,
                alpha_threshold=self.config.alpha_threshold,
                bg_tolerance=self.config.bg_tolerance,
                key_enclosed_holes=self.config.key_enclosed_holes,
            )
            if not sliced:
                continue

            if spec.rotations == 5:
                frame_letter = spec.frames[0]
                names = directional_lump_names(prefix, frame_letter, 5)
                for col_i, spr in enumerate(sliced[: len(names)]):
                    lump_name = names[col_i]
                    manifest.append(
                        self._save_quantized_sprite(spr, lump_name, frame_letter, spec.id, palette)
                    )
            else:
                for col_i, frame_letter in enumerate(spec.frames):
                    src_spr = sliced[min(col_i, len(sliced) - 1)]
                    lump_name = f"{prefix}{frame_letter}0"
                    manifest.append(
                        self._save_quantized_sprite(src_spr, lump_name, frame_letter, spec.id, palette)
                    )

        written_pngs = {m.png_filename for m in manifest}
        for stale_name in existing_pngs - written_pngs:
            stale_path = self.sprites_dir / stale_name
            stale_path.unlink(missing_ok=True)

        self.manifest_path.write_text(
            json.dumps([asdict(m) for m in manifest], indent=2) + "\n",
            encoding="utf-8",
        )
        return manifest

    def _save_quantized_sprite(
        self,
        spr,
        lump_name: str,
        frame_letter: str,
        strip_id: str,
        palette: DoomPalette,
    ) -> SpriteLumpMeta:
        suffix_key = lump_name[4:]
        override_png = self.edited_dir / f"{suffix_key}.png"
        is_edited = override_png.exists()

        if is_edited:
            ov_rgba = np.array(Image.open(override_png).convert("RGBA"), dtype=np.uint8)
            _indices, _mask, q_rgba = palette.quantize_rgba(ov_rgba, dither=False)
            left_ofs = q_rgba.shape[1] // 2
            top_ofs = max(1, q_rgba.shape[0] - self.config.foot_sink_px)
        else:
            _indices, _mask, q_rgba = palette.quantize_rgba(
                spr.rgba,
                dither=self.config.dither,
            )
            left_ofs = spr.left_offset
            top_ofs = spr.top_offset

        if lump_name in self.config.offset_overrides:
            ov = self.config.offset_overrides[lump_name]
            if len(ov) == 2:
                left_ofs, top_ofs = int(ov[0]), int(ov[1])
        elif suffix_key in self.config.offset_overrides:
            ov = self.config.offset_overrides[suffix_key]
            if len(ov) == 2:
                left_ofs, top_ofs = int(ov[0]), int(ov[1])

        png_name = f"{lump_name}.png"
        Image.fromarray(q_rgba).save(self.sprites_dir / png_name, format="PNG")
        return SpriteLumpMeta(
            lump_name=lump_name,
            frame=frame_letter,
            strip_id=strip_id,
            column_index=spr.index,
            width=int(q_rgba.shape[1]),
            height=int(q_rgba.shape[0]),
            left_offset=left_ofs,
            top_offset=top_ofs,
            png_filename=png_name,
            is_edited=is_edited,
        )

    def save_edited_sprite(
        self,
        lump_name: str,
        rgba: np.ndarray,
        *,
        left_offset: int | None = None,
        top_offset: int | None = None,
        palette: DoomPalette | None = None,
    ) -> None:
        """Persist a hand-edited sprite lump into `edited_sprites/<SUFFIX>.png` locked to PLAYPAL."""
        if palette is None:
            palette = DoomPalette.default()
        lump_u = lump_name.strip().upper()
        suffix_key = lump_u[4:] if len(lump_u) > 4 else lump_u
        if not suffix_key:
            raise ValueError(f"Invalid lump name: {lump_name!r}")

        _idx, _mask, q_rgba = palette.quantize_rgba(rgba, dither=False)
        self.edited_dir.mkdir(parents=True, exist_ok=True)
        Image.fromarray(q_rgba).save(self.edited_dir / f"{suffix_key}.png", format="PNG")

        if left_offset is not None and top_offset is not None:
            pair = [int(left_offset), int(top_offset)]
            self.config.offset_overrides[lump_u] = pair
            self.config.offset_overrides[suffix_key] = pair
            self.save_config()

    def revert_edited_sprite(self, lump_name: str) -> bool:
        """Remove a hand-edited override for `lump_name`, reverting to the sliced sheet."""
        lump_u = lump_name.strip().upper()
        suffix_key = lump_u[4:] if len(lump_u) > 4 else lump_u
        ov_path = self.edited_dir / f"{suffix_key}.png"
        existed = ov_path.exists()
        ov_path.unlink(missing_ok=True)
        self.config.offset_overrides.pop(lump_u, None)
        self.config.offset_overrides.pop(suffix_key, None)
        self.save_config()
        return existed

    def load_manifest(self) -> list[SpriteLumpMeta]:
        if not self.manifest_path.exists():
            return self.process_all_sheets()
        raw = json.loads(self.manifest_path.read_text(encoding="utf-8"))
        items = [SpriteLumpMeta(**item) for item in raw]
        # Re-slice automatically if active prefix changed since last manifest write
        if items and not items[0].lump_name.startswith(self.config.effective_prefix):
            return self.process_all_sheets()
        return items

    def build_contact_sheet(self, scale: int = 2) -> Path:
        """Render a crisp dark-slate pixel-art contact sheet of all quantized Doom lumps."""
        manifest = self.load_manifest()
        self.build_dir.mkdir(parents=True, exist_ok=True)
        out_path = self.build_dir / f"{self.config.slug}_contact_sheet.png"

        if not manifest:
            blank = Image.new("RGBA", (320, 120), (20, 22, 26, 255))
            blank.save(out_path)
            return out_path

        by_frame: dict[str, list[SpriteLumpMeta]] = {}
        for m in manifest:
            row_key = "I-N" if m.strip_id == "IN" else m.frame
            by_frame.setdefault(row_key, []).append(m)

        max_half_x = max(
            max(m.left_offset, m.width - m.left_offset) for m in manifest
        )
        cell_w = (max_half_x * 2) * scale + 32
        cell_h = max(m.height for m in manifest) * scale + 38
        max_cols = max(len(v) for v in by_frame.values())
        num_rows = len(by_frame)

        canvas_w = max(480, max_cols * cell_w + 32)
        canvas_h = num_rows * cell_h + 32
        canvas = Image.new("RGBA", (canvas_w, canvas_h), (18, 20, 25, 255))
        draw = ImageDraw.Draw(canvas)

        for row_i, (_row_key, items) in enumerate(by_frame.items()):
            for col_i, meta in enumerate(items):
                cx0 = 16 + col_i * cell_w
                cy0 = 16 + row_i * cell_h
                draw.rectangle(
                    [cx0, cy0, cx0 + cell_w - 8, cy0 + cell_h - 8],
                    fill=(28, 31, 38, 255),
                    outline=(52, 58, 70, 255),
                )
                floor_y = cy0 + cell_h - 24
                origin_x = cx0 + (cell_w - 8) // 2
                draw.line(
                    [(cx0 + 6, floor_y), (cx0 + cell_w - 14, floor_y)],
                    fill=(95, 72, 54, 255),
                    width=1,
                )
                draw.line(
                    [(origin_x, cy0 + 6), (origin_x, cy0 + cell_h - 12)],
                    fill=(60, 76, 92, 255),
                    width=1,
                )

                sp_path = self.sprites_dir / meta.png_filename
                if sp_path.exists():
                    sp_im = Image.open(sp_path).convert("RGBA")
                    up_im = sp_im.resize(
                        (sp_im.width * scale, sp_im.height * scale),
                        resample=Image.Resampling.NEAREST,
                    )
                    paste_x = origin_x - meta.left_offset * scale
                    paste_y = floor_y - meta.top_offset * scale
                    canvas.alpha_composite(up_im, (paste_x, paste_y))

                draw.text(
                    (cx0 + 6, cy0 + cell_h - 20),
                    meta.lump_name,
                    fill=(210, 214, 224, 255),
                )

        canvas.save(out_path, format="PNG")
        return out_path

    def render_dehacked_text(self, engine_override: str | None = None) -> str:
        eng = (engine_override or self.config.effective_engine).lower()
        return generate_dehacked_patch(
            self.config.slot_key,
            engine_target=eng,
            monster_name=self.config.name,
            custom_prefix=self.config.effective_prefix,
            custom_doomednum=self.config.effective_doomednum,
            health=self.config.health,
            speed=self.config.speed,
            pain_chance=self.config.pain_chance,
            melee_only=self.config.melee_only,
            attack_fullbright=self.config.attack_fullbright,
            shield_block_invuln=self.config.shield_block_invuln,
            block_duration_tics=self.config.block_duration_tics,
            riposte_range_units=self.config.riposte_range_units,
            melee_damage_base=self.config.melee_damage_base,
            melee_damage_dice=self.config.melee_damage_dice,
            melee_range_units=self.config.melee_range_units,
        )

    def render_gameconf_text(self) -> str:
        return generate_gameconf_json(
            title=self.config.name,
            description=f"{self.config.name} — ID24 custom monster with active parry & melee riposte",
            executable="id24",
        )

    def render_umapinfo_text(self) -> str:
        return generate_umapinfo_lump(monster_name=self.config.name)

    def compile_wad_artifacts(
        self,
        palette: DoomPalette | None = None,
    ) -> dict[str, object]:
        """Compile active engine `.wad`, `_test.wad`, `.deh`, PLUS dual-target bundle exports."""
        if palette is None:
            palette = DoomPalette.default()

        manifest = self.process_all_sheets(palette)
        if not manifest:
            raise RuntimeError("No sprite lumps available to compile. Upload or generate Frame A first.")

        prefix = self.config.effective_prefix

        def _encode_meta(m: SpriteLumpMeta) -> bytes:
            im = Image.open(self.sprites_dir / m.png_filename).convert("RGBA")
            rgba = np.array(im, dtype=np.uint8)
            indices, mask, _ = palette.quantize_rgba(rgba, dither=False)
            return encode_doom_patch(
                indices,
                mask,
                left_offset=m.left_offset,
                top_offset=m.top_offset,
            )

        # Key encoded patches by suffix (e.g. "A1", "A2A8", "I0") so we can emit both
        # active-prefix lumps AND vanilla-compatible stock-prefix lumps in the bundle!
        encoded_by_suffix: dict[str, bytes] = {
            m.lump_name[4:]: _encode_meta(m) for m in manifest
        }

        def _assemble_sprite_lumps(target_prefix: str) -> tuple[list[tuple[str, bytes]], list[str]]:
            lumps_out: list[tuple[str, bytes]] = []
            fallbacks_out: list[str] = []
            master_suffixes = [nm[4:] for nm in directional_lump_names(target_prefix, "A", 5)]

            for frame_ch in ("A", "B", "C", "D", "E", "F", "G", "H"):
                names = directional_lump_names(target_prefix, frame_ch, 5)
                for idx, lname in enumerate(names):
                    sfx = lname[4:]
                    if sfx in encoded_by_suffix:
                        lumps_out.append((lname, encoded_by_suffix[sfx]))
                    elif idx < len(master_suffixes) and master_suffixes[idx] in encoded_by_suffix:
                        lumps_out.append((lname, encoded_by_suffix[master_suffixes[idx]]))
                        fallbacks_out.append(lname)

            for frame_ch in ("I", "J", "K", "L", "M", "N"):
                sfx = f"{frame_ch}0"
                lname = f"{target_prefix}{sfx}"
                if sfx in encoded_by_suffix:
                    lumps_out.append((lname, encoded_by_suffix[sfx]))
                elif "A1" in encoded_by_suffix:
                    lumps_out.append((lname, encoded_by_suffix["A1"]))
                    fallbacks_out.append(lname)

            return lumps_out, fallbacks_out

        eng = self.config.effective_engine
        active_lumps, fallback_lumps = _assemble_sprite_lumps(prefix)
        deh_text = self.render_dehacked_text(eng)
        gameconf_text = self.render_gameconf_text() if eng == "id24" else None
        umapinfo_text = self.render_umapinfo_text() if eng == "id24" else None
        doomednum = self.config.effective_doomednum

        pwad_bytes = build_pwad(
            active_lumps,
            engine_target=eng,
            gameconf_json=gameconf_text,
            umapinfo_text=None,
            dehacked_text=deh_text,
            include_test_map=False,
            monster_doomednum=doomednum,
        )
        test_wad_bytes = build_pwad(
            active_lumps,
            engine_target=eng,
            gameconf_json=gameconf_text,
            umapinfo_text=umapinfo_text,
            dehacked_text=deh_text,
            include_test_map=True,
            monster_doomednum=doomednum,
        )

        # Also compile explicitly-named Vanilla v1.666 AND Commercial ID24 WAD pairs so both
        # official targets are always ready on disk and inside the .ZIP bundle!
        v_slot = self.config.slot_key.upper()
        if v_slot not in MONSTER_PRESETS or MONSTER_PRESETS[v_slot].id24_only:
            v_slot = "SKEL"
        v_preset = MONSTER_PRESETS[v_slot]
        v_lumps, _ = _assemble_sprite_lumps(v_preset.sprite_prefix)
        v_deh = self.render_dehacked_text("vanilla")
        v_wad_bytes = build_pwad(
            v_lumps,
            engine_target="vanilla",
            dehacked_text=v_deh,
            include_test_map=False,
            monster_doomednum=v_preset.doomednum,
        )
        v_test_bytes = build_pwad(
            v_lumps,
            engine_target="vanilla",
            dehacked_text=v_deh,
            include_test_map=True,
            monster_doomednum=v_preset.doomednum,
        )

        id24_slot = self.config.slot_key.upper() if self.config.slot_key.upper() in MONSTER_PRESETS else "CUSTOM"
        id24_prefix = (
            (re.sub(r"[^A-Z0-9]", "", (self.config.custom_prefix or "").upper())[:4] or "SKWR")
            if id24_slot == "CUSTOM"
            else MONSTER_PRESETS[id24_slot].sprite_prefix
        )
        id24_ednum = (
            max(1000, int(self.config.custom_doomednum or 15001))
            if id24_slot == "CUSTOM"
            else MONSTER_PRESETS[id24_slot].doomednum
        )
        id24_lumps, _ = _assemble_sprite_lumps(id24_prefix)
        id24_deh = generate_dehacked_patch(
            id24_slot,
            engine_target="id24",
            monster_name=self.config.name,
            custom_prefix=id24_prefix,
            custom_doomednum=id24_ednum,
            health=self.config.health,
            speed=self.config.speed,
            pain_chance=self.config.pain_chance,
            attack_fullbright=self.config.attack_fullbright,
            shield_block_invuln=self.config.shield_block_invuln,
            block_duration_tics=self.config.block_duration_tics,
            riposte_range_units=self.config.riposte_range_units,
            melee_damage_base=self.config.melee_damage_base,
            melee_damage_dice=self.config.melee_damage_dice,
            melee_range_units=self.config.melee_range_units,
        )
        id24_gc = self.render_gameconf_text()
        id24_um = self.render_umapinfo_text()
        id24_wad_bytes = build_pwad(
            id24_lumps,
            engine_target="id24",
            gameconf_json=id24_gc,
            dehacked_text=id24_deh,
            include_test_map=False,
            monster_doomednum=id24_ednum,
        )
        id24_test_bytes = build_pwad(
            id24_lumps,
            engine_target="id24",
            gameconf_json=id24_gc,
            umapinfo_text=id24_um,
            dehacked_text=id24_deh,
            include_test_map=True,
            monster_doomednum=id24_ednum,
        )

        self.build_dir.mkdir(parents=True, exist_ok=True)
        slug = self.config.slug
        deh_path = self.build_dir / f"{slug}.deh"
        wad_path = self.build_dir / f"{slug}.wad"
        test_wad_path = self.build_dir / f"{slug}_test.wad"

        v_deh_path = self.build_dir / f"{slug}_vanilla_v1666.deh"
        v_wad_path = self.build_dir / f"{slug}_vanilla_v1666.wad"
        v_test_path = self.build_dir / f"{slug}_vanilla_v1666_test.wad"

        id24_deh_path = self.build_dir / f"{slug}_id24.deh"
        id24_wad_path = self.build_dir / f"{slug}_id24.wad"
        id24_test_path = self.build_dir / f"{slug}_id24_test.wad"
        gameconf_path = self.build_dir / "GAMECONF.json"
        zip_path = self.build_dir / f"{slug}_doom2_bundle.zip"

        deh_path.write_text(deh_text, encoding="utf-8")
        wad_path.write_bytes(pwad_bytes)
        test_wad_path.write_bytes(test_wad_bytes)

        v_deh_path.write_text(v_deh, encoding="utf-8")
        v_wad_path.write_bytes(v_wad_bytes)
        v_test_path.write_bytes(v_test_bytes)

        id24_deh_path.write_text(id24_deh, encoding="utf-8")
        id24_wad_path.write_bytes(id24_wad_bytes)
        id24_test_path.write_bytes(id24_test_bytes)
        gameconf_path.write_text(id24_gc, encoding="utf-8")

        contact_path = self.build_contact_sheet(scale=2)

        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.write(v_wad_path, arcname=f"vanilla_v1666/{v_wad_path.name}")
            zf.write(v_test_path, arcname=f"vanilla_v1666/{v_test_path.name}")
            zf.write(v_deh_path, arcname=f"vanilla_v1666/{v_deh_path.name}")
            zf.write(id24_wad_path, arcname=f"commercial_id24/{id24_wad_path.name}")
            zf.write(id24_test_path, arcname=f"commercial_id24/{id24_test_path.name}")
            zf.write(id24_deh_path, arcname=f"commercial_id24/{id24_deh_path.name}")
            zf.write(gameconf_path, arcname="commercial_id24/GAMECONF.json")
            zf.write(contact_path, arcname=contact_path.name)
            for m in manifest:
                sp = self.sprites_dir / m.png_filename
                if sp.exists():
                    zf.write(sp, arcname=f"sprites/{m.png_filename}")

        return {
            "engine_target": eng,
            "effective_slot": self.config.effective_slot,
            "effective_prefix": prefix,
            "effective_doomednum": doomednum,
            "deh_path": str(deh_path),
            "wad_path": str(wad_path),
            "test_wad_path": str(test_wad_path),
            "vanilla_wad_path": str(v_wad_path),
            "vanilla_test_wad_path": str(v_test_path),
            "id24_wad_path": str(id24_wad_path),
            "id24_test_wad_path": str(id24_test_path),
            "contact_sheet_path": str(contact_path),
            "zip_path": str(zip_path),
            "real_lump_count": len(manifest),
            "total_wad_sprite_lumps": len(active_lumps),
            "fallback_lumps": fallback_lumps,
            "wad_directory": inspect_wad(pwad_bytes),
            "test_wad_size": len(test_wad_bytes),
        }
