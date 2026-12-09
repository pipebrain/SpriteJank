"""Doom II PLAYPAL 256-color palette loading and perceptual quantization."""

from __future__ import annotations

from importlib import resources
from pathlib import Path
import struct
import numpy as np
from PIL import Image


# Bayer 2x2 matrix normalized to [-0.5, 0.5] for optional retro ordered dithering
_BAYER_2X2 = (np.array([[0.0, 2.0], [3.0, 1.0]], dtype=np.float32) / 4.0) - 0.375


class DoomPalette:
    """Authentic 256-color Doom PLAYPAL (Palette 0, 768 bytes)."""

    def __init__(self, rgb_table: np.ndarray) -> None:
        if rgb_table.shape != (256, 3):
            raise ValueError(f"Expected (256, 3) RGB table, got {rgb_table.shape}")
        self.rgb = rgb_table.astype(np.uint8)
        self._rgb_f = self.rgb.astype(np.float32)
        # Redmean-style perceptual RGB weights for crisp pixel-art palette matching
        self._weights = np.array([2.1, 4.0, 1.4], dtype=np.float32)

    @classmethod
    def default(cls) -> "DoomPalette":
        data_path = Path(__file__).resolve().parent / "data" / "playpal.lmp"
        raw = data_path.read_bytes()
        return cls.from_bytes(raw)

    @classmethod
    def from_bytes(cls, data: bytes) -> "DoomPalette":
        # Allow passing either a raw PLAYPAL lump (>= 768 bytes) or a full WAD file
        if len(data) >= 12 and data[:4] in (b"IWAD", b"PWAD"):
            _, num_lumps, dir_offset = struct.unpack_from("<4sII", data, 0)
            for i in range(num_lumps):
                filepos, size, name = struct.unpack_from("<II8s", data, dir_offset + i * 16)
                lump_name = name.split(b"\x00", 1)[0].decode("ascii", errors="ignore").upper()
                if lump_name == "PLAYPAL" and size >= 768:
                    raw_pal = data[filepos : filepos + 768]
                    return cls(np.frombuffer(raw_pal, dtype=np.uint8).reshape(256, 3).copy())
            raise ValueError("WAD file does not contain a valid PLAYPAL lump")
        if len(data) < 768:
            raise ValueError(f"PLAYPAL data must be at least 768 bytes, got {len(data)}")
        arr = np.frombuffer(data[:768], dtype=np.uint8).reshape(256, 3).copy()
        return cls(arr)

    @classmethod
    def from_file(cls, path: str | Path) -> "DoomPalette":
        return cls.from_bytes(Path(path).read_bytes())

    def to_hex_list(self) -> list[str]:
        return [f"#{r:02x}{g:02x}{b:02x}" for r, g, b in self.rgb]

    def to_gpl(self, name: str = "Doom II PLAYPAL") -> str:
        """Export an authentic GIMP / Aseprite / LibreSprite .gpl 256-color palette."""
        lines = [
            "GIMP Palette",
            f"Name: {name}",
            "Columns: 16",
            "# Authentic 256-color id Software Doom II PLAYPAL (Palette 0)",
        ]
        for idx, (r, g, b) in enumerate(self.rgb):
            lines.append(f"{int(r):3d} {int(g):3d} {int(b):3d}\tIndex {idx}")
        return "\n".join(lines) + "\n"

    def quantize_rgba(
        self,
        rgba: np.ndarray,
        *,
        alpha_cutoff: int = 128,
        dither: bool = False,
        dither_strength: float = 10.0,
    ) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Quantize an HxWx4 uint8 RGBA sprite to Doom PLAYPAL indices.

        Returns:
            indices: (H, W) uint8 PLAYPAL indices (0..255)
            opaque_mask: (H, W) bool mask where pixels are opaque
            quantized_rgba: (H, W, 4) uint8 RGBA preview with exact PLAYPAL RGB + binary alpha
        """
        if rgba.ndim != 3 or rgba.shape[2] != 4:
            raise ValueError(f"Expected HxWx4 RGBA array, got {rgba.shape}")

        h, w, _ = rgba.shape
        opaque_mask = rgba[..., 3] >= alpha_cutoff
        indices = np.zeros((h, w), dtype=np.uint8)
        quantized_rgba = np.zeros((h, w, 4), dtype=np.uint8)

        if not opaque_mask.any():
            return indices, opaque_mask, quantized_rgba

        rgb = rgba[..., :3].astype(np.float32)
        if dither:
            tiled = np.tile(_BAYER_2X2, ((h + 1) // 2, (w + 1) // 2))[:h, :w]
            rgb = np.clip(rgb + tiled[..., None] * dither_strength, 0.0, 255.0)

        flat_pixels = rgb[opaque_mask]  # (N, 3)
        # Compute weighted perceptual squared Euclidean distance to all 256 PLAYPAL entries
        # Chunked to avoid huge temporary allocations on large sheets
        n = flat_pixels.shape[0]
        matched = np.empty(n, dtype=np.uint8)
        chunk = 16384
        for start in range(0, n, chunk):
            sub = flat_pixels[start : start + chunk]  # (M, 3)
            r_mean = 0.5 * (sub[:, None, 0] + self._rgb_f[None, :, 0])
            diff = sub[:, None, :] - self._rgb_f[None, :, :]  # (M, 256, 3)
            w_r = 2.0 + r_mean / 256.0
            w_g = 4.0
            w_b = 2.0 + (255.0 - r_mean) / 256.0
            dist2 = (
                w_r * (diff[..., 0] ** 2)
                + w_g * (diff[..., 1] ** 2)
                + w_b * (diff[..., 2] ** 2)
            )
            matched[start : start + chunk] = np.argmin(dist2, axis=1).astype(np.uint8)

        indices[opaque_mask] = matched
        quantized_rgba[opaque_mask, :3] = self.rgb[matched]
        quantized_rgba[opaque_mask, 3] = 255
        return indices, opaque_mask, quantized_rgba

    def quantized_pil(
        self,
        image: Image.Image,
        *,
        alpha_cutoff: int = 128,
        dither: bool = False,
    ) -> tuple[np.ndarray, np.ndarray, Image.Image]:
        rgba = np.array(image.convert("RGBA"), dtype=np.uint8)
        indices, mask, q_rgba = self.quantize_rgba(
            rgba, alpha_cutoff=alpha_cutoff, dither=dither
        )
        return indices, mask, Image.fromarray(q_rgba)
