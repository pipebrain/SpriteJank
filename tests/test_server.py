"""Integration tests for the FastAPI SpriteJank backend (self-contained without gitignored projects/)."""

from __future__ import annotations

import base64
import io
import json
from pathlib import Path
import re
import zipfile

from fastapi.testclient import TestClient
import numpy as np
from PIL import Image
import pytest

import sprite_gen.server as server_mod
from sprite_gen.project import SpriteProject
from sprite_gen.server import app


@pytest.fixture()
def isolated_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """Provide an isolated PROJECTS_ROOT seeded with a synthetic 'skele' project so tests pass on clean clones."""
    tmp_projects = tmp_path / "projects"
    tmp_projects.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(server_mod, "PROJECTS_ROOT", tmp_projects)

    proj = SpriteProject.load_or_create(tmp_projects, "skele")
    # Seed a clean 5-rotation Master Frame A sheet on solid white background
    canvas = np.full((180, 460, 4), 255, dtype=np.uint8)
    for col in range(5):
        x0 = 24 + col * 88
        canvas[28:152, x0 : x0 + 38, :3] = [165, 132, 92]
        # Helmet & glowing crimson eyes
        canvas[28:52, x0 + 4 : x0 + 34, :3] = [96, 102, 112]
        canvas[40:44, x0 + 11 : x0 + 15, :3] = [235, 24, 24]
        canvas[40:44, x0 + 23 : x0 + 27, :3] = [235, 24, 24]
    Image.fromarray(canvas, "RGBA").save(proj.sheet_path("A"))
    proj.compile_wad_artifacts()
    return TestClient(app)


def test_studio_index_branding_and_meta(isolated_client: TestClient) -> None:
    res_html = isolated_client.get("/")
    assert res_html.status_code == 200
    assert "SpriteJank" in res_html.text
    assert 'meta name="color-scheme" content="light dark"' in res_html.text
    assert '<div id="root"></div>' in res_html.text

    bundled_assets = re.findall(r"\./(assets/[^\"']+)", res_html.text)
    assert len(bundled_assets) >= 2
    combined_js = ""
    for rel_asset in bundled_assets:
        a_res = isolated_client.get(f"/{rel_asset}")
        assert a_res.status_code == 200
        if rel_asset.endswith(".js"):
            combined_js += a_res.text

    assert "btn-save-project" in combined_js
    assert "btn-save-compact" in combined_js
    assert "btn-duplicate-project" in combined_js
    assert "btn-rename-project" in combined_js
    assert "btn-delete-project" in combined_js
    assert "btn-save-prompt" in combined_js
    assert "load-project-input" in combined_js
    assert "dockview-theme-iron" in combined_js

    for asset_url in ("/logo-64.png", "/favicon-32.png", "/static/logo-64.png", "/static/favicon-32.png"):
        asset_res = isolated_client.get(asset_url)
        assert asset_res.status_code == 200
        assert asset_res.content.startswith(b"\x89PNG")

    for pal_url in ("/playpal.lmp", "/static/playpal.lmp"):
        s_res = isolated_client.get(pal_url)
        assert s_res.status_code == 200
        assert len(s_res.content) == 768

    res_meta = isolated_client.get("/api/meta")
    assert res_meta.status_code == 200
    body = res_meta.json()
    assert "skele" in body["projects"]
    assert len(body["playpal"]) == 256
    assert "SKEL" in body["presets"]
    assert "TROO" in body["presets"]


def test_skele_project_and_artifact_downloads(isolated_client: TestClient) -> None:
    res_proj = isolated_client.get("/api/projects/skele")
    assert res_proj.status_code == 200
    proj = res_proj.json()
    assert proj["config"]["slug"] == "skele"
    assert len(proj["strips"]) == 9
    assert len(proj["sprites"]) == 5

    for kind, expected_prefix in [
        ("wad", b"PWAD"),
        ("test_wad", b"PWAD"),
        ("vanilla_test_wad", b"PWAD"),
        ("id24_test_wad", b"PWAD"),
        ("gameconf", b"{"),
        ("deh", b"Patch File for DeHackEd v3.0"),
        ("contact", b"\x89PNG"),
    ]:
        dl = isolated_client.get(f"/api/projects/skele/download/{kind}")
        assert dl.status_code == 200
        assert dl.content.startswith(expected_prefix)


def test_engine_target_toggle_roundtrip(isolated_client: TestClient) -> None:
    r_van = isolated_client.patch("/api/projects/skele/config", json={"engine_target": "vanilla"})
    assert r_van.status_code == 200
    b_van = r_van.json()
    assert b_van["config"]["effective_engine"] == "vanilla"
    assert "Doom version = 19" in b_van["dehacked_preview"]

    r_id24 = isolated_client.patch(
        "/api/projects/skele/config",
        json={"engine_target": "id24", "slot_key": "CUSTOM", "custom_prefix": "SKWR"},
    )
    assert r_id24.status_code == 200
    b_id24 = r_id24.json()
    assert b_id24["config"]["effective_engine"] == "id24"
    assert b_id24["config"]["effective_prefix"] == "SKWR"
    assert '"executable": "id24"' in b_id24["gameconf_preview"]
    assert "Doom version = 2021" in b_id24["dehacked_preview"]


def test_pixel_editor_override_persists_across_engines_and_reverts(isolated_client: TestClient) -> None:
    gpl_res = isolated_client.get("/api/playpal.gpl")
    assert gpl_res.status_code == 200
    assert gpl_res.text.startswith("GIMP Palette\n")

    proj_before = isolated_client.get("/api/projects/skele").json()
    first_sp = proj_before["sprites"][0]
    lump_name = first_sp["lump_name"]
    orig_w, orig_h = first_sp["width"], first_sp["height"]

    rgba = np.zeros((orig_h + 2, orig_w + 2, 4), dtype=np.uint8)
    rgba[4:12, 4:12] = [239, 0, 0, 255]
    buf = io.BytesIO()
    Image.fromarray(rgba).save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")

    put_res = isolated_client.put(
        f"/api/projects/skele/sprites/{lump_name}/pixels",
        json={
            "png_base64": f"data:image/png;base64,{b64}",
            "left_offset": first_sp["left_offset"] + 1,
            "top_offset": first_sp["top_offset"] + 1,
        },
    )
    assert put_res.status_code == 200
    edited_sp = put_res.json()["sprites"][0]
    assert edited_sp["is_edited"] is True
    assert (edited_sp["width"], edited_sp["height"]) == (orig_w + 2, orig_h + 2)

    # Switch to Vanilla DOS v1.666 and confirm override persists on SKELA1
    van_res = isolated_client.patch("/api/projects/skele/config", json={"engine_target": "vanilla"})
    assert van_res.status_code == 200
    van_sp = van_res.json()["sprites"][0]
    assert van_sp["lump_name"] == "SKELA1"
    assert van_sp["is_edited"] is True
    assert (van_sp["width"], van_sp["height"]) == (orig_w + 2, orig_h + 2)

    isolated_client.patch(
        "/api/projects/skele/config",
        json={"engine_target": "id24", "slot_key": "CUSTOM", "custom_prefix": "SKWR"},
    )
    rev_res = isolated_client.delete("/api/projects/skele/sprites/SKWRA1/pixels")
    assert rev_res.status_code == 200
    rev_sp = rev_res.json()["sprites"][0]
    assert rev_sp["is_edited"] is False
    assert (rev_sp["width"], rev_sp["height"]) == (orig_w, orig_h)


def test_project_save_and_load_roundtrip(isolated_client: TestClient) -> None:
    # 1. Save compact project archive (without raw 2K sheets) and re-load under a new slug
    save_compact = isolated_client.get("/api/projects/skele/save?include_sheets=false")
    assert save_compact.status_code == 200
    assert save_compact.content[:4] == b"PK\x03\x04"

    load_res = isolated_client.post(
        "/api/projects/load",
        data={"slug": "skele-imported"},
        files={"file": ("skele-compact.spritejank.zip", save_compact.content, "application/zip")},
    )
    assert load_res.status_code == 200
    loaded_body = load_res.json()
    assert loaded_body["loaded_slug"] == "skele-imported"
    assert "skele-imported" in loaded_body["projects"]
    assert len(loaded_body["project"]["sprites"]) == 5

    # Verify engine switching & WAD compilation still work on a sheetless compact loaded project!
    sw_res = isolated_client.patch(
        "/api/projects/skele-imported/config",
        json={"engine_target": "vanilla"},
    )
    assert sw_res.status_code == 200
    assert sw_res.json()["sprites"][0]["lump_name"] == "SKELA1"
    wad_dl = isolated_client.get("/api/projects/skele-imported/download/test_wad")
    assert wad_dl.status_code == 200
    assert wad_dl.content.startswith(b"PWAD")

    # 2. Standalone project.json import
    cfg_payload = json.dumps({"slug": "json-imp", "name": "Cyber Imp", "health": 420}).encode("utf-8")
    json_res = isolated_client.post(
        "/api/projects/load",
        files={"file": ("cyber-imp.json", cfg_payload, "application/json")},
    )
    assert json_res.status_code == 200
    assert json_res.json()["loaded_slug"] == "json-imp"
    assert json_res.json()["project"]["config"]["health"] == 420

    # 3. Reject malicious path-traversal zip entries
    bad_buf = io.BytesIO()
    with zipfile.ZipFile(bad_buf, "w") as zf:
        zf.writestr("../escape.json", "{}")
    bad_res = isolated_client.post(
        "/api/projects/load",
        files={"file": ("evil.zip", bad_buf.getvalue(), "application/zip")},
    )
    assert bad_res.status_code == 400


def test_project_duplicate_rename_delete_and_prompt_override(isolated_client: TestClient) -> None:
    # 1. Save custom prompt override and reset it back to template
    p_save = isolated_client.patch(
        "/api/projects/skele/config",
        json={"prompt_overrides": {"B": "Custom mid-stride skeleton prompt"}},
    )
    assert p_save.status_code == 200
    b_strip = next(s for s in p_save.json()["strips"] if s["id"] == "B")
    assert b_strip["prompt"] == "Custom mid-stride skeleton prompt"
    assert p_save.json()["config"]["prompt_overrides"]["B"] == "Custom mid-stride skeleton prompt"

    p_reset = isolated_client.patch(
        "/api/projects/skele/config",
        json={"prompt_overrides": {"B": ""}},
    )
    assert p_reset.status_code == 200
    assert "B" not in p_reset.json()["config"]["prompt_overrides"]
    b_strip_after = next(s for s in p_reset.json()["strips"] if s["id"] == "B")
    assert b_strip_after["prompt"] != "Custom mid-stride skeleton prompt"

    # 2. Duplicate 'skele' -> 'skele-clone'
    dup_res = isolated_client.post(
        "/api/projects/skele/duplicate",
        json={"new_slug": "skele-clone", "new_name": "Skeleton Clone"},
    )
    assert dup_res.status_code == 200
    dup_body = dup_res.json()
    assert dup_body["slug"] == "skele-clone"
    assert "skele-clone" in dup_body["projects"]
    assert dup_body["project"]["config"]["name"] == "Skeleton Clone"
    assert len(dup_body["project"]["sprites"]) == 5

    # Reject duplicate onto an existing slug
    dup_collide = isolated_client.post(
        "/api/projects/skele/duplicate",
        json={"new_slug": "skele-clone"},
    )
    assert dup_collide.status_code == 400

    # 3. Rename 'skele-clone' -> 'skele-renamed'
    ren_res = isolated_client.post(
        "/api/projects/skele-clone/rename",
        json={"new_slug": "skele-renamed", "new_name": "Renamed Champion"},
    )
    assert ren_res.status_code == 200
    ren_body = ren_res.json()
    assert ren_body["slug"] == "skele-renamed"
    assert "skele-renamed" in ren_body["projects"]
    assert "skele-clone" not in ren_body["projects"]
    assert ren_body["project"]["config"]["name"] == "Renamed Champion"
    wad_dl = isolated_client.get("/api/projects/skele-renamed/download/test_wad")
    assert wad_dl.status_code == 200
    assert wad_dl.content.startswith(b"PWAD")

    # 4. Delete 'skele-renamed'
    del_res = isolated_client.delete("/api/projects/skele-renamed")
    assert del_res.status_code == 200
    del_body = del_res.json()
    assert del_body["deleted_slug"] == "skele-renamed"
    assert "skele-renamed" not in del_body["projects"]
    assert del_body["next_slug"] == "skele"

