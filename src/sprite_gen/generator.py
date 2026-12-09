"""Nano Banana sprite sheet generation via Google GenAI SDK or authenticated `gemini-api` CLI."""

from __future__ import annotations

import base64
import json
import os
from pathlib import Path
import shutil
import subprocess


SUPPORTED_IMAGE_MODELS: tuple[str, ...] = (
    "gemini-nano-banana-2.1",
    "gemini-3-pro-image",
    "gemini-3.1-flash-lite-image",
)


def _find_gemini_api_cli() -> str | None:
    found = shutil.which("gemini-api")
    if found:
        return found
    fallback = Path.home() / ".local" / "bin" / "gemini-api"
    if fallback.exists():
        return str(fallback)
    return None


def check_generator_backend() -> dict[str, str | bool]:
    """Report which Gemini Nano Banana authentication source is active."""
    if os.environ.get("GEMINI_API_KEY"):
        return {
            "available": True,
            "backend": "google-genai-sdk",
            "auth_source": "GEMINI_API_KEY env",
        }
    cli = _find_gemini_api_cli()
    if cli:
        try:
            proc = subprocess.run(
                [cli, "whoami"],
                capture_output=True,
                text=True,
                timeout=5,
                check=False,
            )
            has_key = "[keyring]" in proc.stdout or "[config" in proc.stdout or "[env" in proc.stdout
            return {
                "available": has_key,
                "backend": "gemini-api-cli",
                "auth_source": "OS Keychain (gemini-api)" if has_key else "unconfigured",
            }
        except Exception:
            pass
    return {"available": False, "backend": "none", "auth_source": "none"}


def generate_sprite_sheet(
    prompt: str,
    out_path: str | Path,
    *,
    reference_image_path: str | Path | None = None,
    model: str = "gemini-nano-banana-2.1",
    aspect_ratio: str = "16:9",
    image_size: str = "2K",
    api_key: str | None = None,
) -> dict[str, str]:
    """Generate a Doom sprite strip PNG with Nano Banana using reference image consistency."""
    if model not in SUPPORTED_IMAGE_MODELS:
        model = "gemini-nano-banana-2.1"

    # gemini-3-pro-image max panoramic ratio is 21:9 (whereas Nano Banana 2.1 supports 4:1 / 8:1)
    if model == "gemini-3-pro-image" and aspect_ratio in ("4:1", "8:1", "1:4", "1:8"):
        aspect_ratio = "21:9"

    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    resolved_key = api_key or os.environ.get("GEMINI_API_KEY")

    if resolved_key:
        from google import genai

        client = genai.Client(api_key=resolved_key)
        inputs: list[dict[str, str]] = [{"type": "text", "text": prompt}]
        if reference_image_path is not None:
            ref_bytes = Path(reference_image_path).read_bytes()
            inputs.append(
                {
                    "type": "image",
                    "mime_type": "image/png",
                    "data": base64.b64encode(ref_bytes).decode("utf-8"),
                }
            )

        interaction = client.interactions.create(
            model=model,
            input=inputs,
            response_format={
                "type": "image",
                "mime_type": "image/png",
                "aspect_ratio": aspect_ratio,
                "image_size": image_size,
            },
        )
        img = interaction.output_image
        if not img or not img.data:
            raise RuntimeError("Gemini Interactions API returned no image output.")
        out.write_bytes(base64.b64decode(img.data))
        return {
            "path": str(out),
            "model": model,
            "interaction_id": getattr(interaction, "id", "") or "",
            "backend": "google-genai-sdk",
        }

    cli = _find_gemini_api_cli()
    if not cli:
        raise RuntimeError(
            "Neither GEMINI_API_KEY nor the `gemini-api` CLI was found. "
            "Set GEMINI_API_KEY or run `gemini-api configure --api-key ...`."
        )

    cmd = [
        cli,
        "image",
        prompt,
        "-m",
        model,
        "--aspect-ratio",
        aspect_ratio,
        "--image-size",
        image_size,
        "--output-mime-type",
        "image/png",
        "--out",
        str(out),
        "-o",
        "json",
        "--no-interactive",
    ]
    if reference_image_path is not None:
        cmd.extend(["-i", str(reference_image_path)])

    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=240,
        check=False,
    )
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or "Unknown error").strip()
        raise RuntimeError(f"gemini-api image failed (exit {proc.returncode}): {err}")

    meta: dict[str, str] = {}
    try:
        meta = json.loads(proc.stdout)
    except Exception:
        pass

    written_path = Path(str(meta.get("path", out)))
    if written_path != out and written_path.exists():
        shutil.move(str(written_path), str(out))

    if not out.exists():
        raise RuntimeError(f"Expected generated PNG at {out}, but file was not written.")

    return {
        "path": str(out),
        "model": model,
        "interaction_id": str(meta.get("response_id", "")),
        "backend": "gemini-api-cli",
    }
