"""Smart 2D sprite sheet background keying, slicing, and Doom baseline scaling."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage


@dataclass
class SlicedSprite:
    """A single extracted and downscaled sprite ready for PLAYPAL quantization."""

    index: int
    source_bbox: tuple[int, int, int, int]  # (x0, y0, x1_excl, y1_excl) in source sheet
    rgba: np.ndarray  # (H, W, 4) uint8 downscaled RGBA
    left_offset: int  # Doom patch_t leftoffset (X anchor)
    top_offset: int  # Doom patch_t topoffset (Y anchor)

    @property
    def width(self) -> int:
        return int(self.rgba.shape[1])

    @property
    def height(self) -> int:
        return int(self.rgba.shape[0])

    def to_pil(self) -> Image.Image:
        return Image.fromarray(self.rgba)


def extract_foreground_mask(
    rgba: np.ndarray,
    *,
    alpha_threshold: int = 28,
    bg_tolerance: float = 36.0,
    key_enclosed_holes: bool = True,
    min_speck_area: int = 24,
) -> tuple[np.ndarray, np.ndarray]:
    """Return cleaned (mask, cleaned_rgba) from either native RGBA or solid-bg RGB sheets.

    Handles both:
    - True RGBA transparency from Nano Banana / edited sheets
    - Solid flat background colors (black, white, grey, checkerboard corners) when the
      model returns opaque RGB (`alpha == 255` across perimeter)
    """
    h, w, _ = rgba.shape
    alpha = rgba[..., 3]

    # Sample perimeter pixels to check if sheet already uses native alpha transparency
    perimeter_alpha = np.concatenate(
        [alpha[0, :], alpha[-1, :], alpha[:, 0], alpha[:, -1]]
    )
    has_native_alpha = float((perimeter_alpha < alpha_threshold).mean()) > 0.50

    cleaned = rgba.copy()
    if has_native_alpha:
        fg_mask = alpha >= alpha_threshold
    else:
        # Estimate dominant background RGB(s) from perimeter edges
        # Supports both flat solid backgrounds AND 2-tone baked checkerboards!
        border_rgb = np.concatenate(
            [
                rgba[0, :, :3],
                rgba[-1, :, :3],
                rgba[:, 0, :3],
                rgba[:, -1, :3],
            ],
            axis=0,
        ).astype(np.float32)
        bg_luma = border_rgb.mean(axis=1)
        p25 = float(np.percentile(bg_luma, 25))
        p75 = float(np.percentile(bg_luma, 75))

        rgb_f = rgba[..., :3].astype(np.float32)
        if (p75 - p25) > 18.0:
            # Dual-tone perimeter (e.g. baked light/dark checkerboard squares)
            mid = 0.5 * (p25 + p75)
            bg_c1 = np.median(border_rgb[bg_luma <= mid], axis=0)
            bg_c2 = np.median(border_rgb[bg_luma > mid], axis=0)
            d1 = np.linalg.norm(rgb_f - bg_c1[None, None, :], axis=-1)
            d2 = np.linalg.norm(rgb_f - bg_c2[None, None, :], axis=-1)
            dist = np.minimum(d1, d2)
        else:
            bg_color = np.median(border_rgb, axis=0)
            dist = np.linalg.norm(rgb_f - bg_color[None, None, :], axis=-1)
        eff_tol = max(bg_tolerance, 36.0)
        bg_candidate = dist <= eff_tol

        # Flood-fill background starting exclusively from the outer border
        seed = np.zeros((h, w), dtype=bool)
        seed[0, :] = bg_candidate[0, :]
        seed[-1, :] = bg_candidate[-1, :]
        seed[:, 0] = bg_candidate[:, 0]
        seed[:, -1] = bg_candidate[:, -1]

        labeled_bg, _ = ndimage.label(bg_candidate, structure=np.ones((3, 3), dtype=int))
        border_labels = np.unique(labeled_bg[seed])
        border_labels = border_labels[border_labels > 0]
        outer_bg = np.isin(labeled_bg, border_labels)

        if key_enclosed_holes:
            # Key enclosed background pockets (between spine & arm, between mace & leg, etc.)
            tight_bg = dist <= max(18.0, eff_tol * 0.90)
            hole_labels, num_holes = ndimage.label(tight_bg & (~outer_bg))
            if num_holes > 0:
                counts = np.bincount(hole_labels.ravel())
                min_hole_px = max(6, int(h * w * 0.000003))
                valid_holes = np.where(counts >= min_hole_px)[0]
                valid_holes = valid_holes[valid_holes > 0]
                if len(valid_holes) > 0:
                    outer_bg = outer_bg | np.isin(hole_labels, valid_holes)

        fg_mask = ~outer_bg

        # Multi-pass proportional edge defringe + VFX inward color decontamination
        # Eliminates white/dark anti-aliased matte fringes on 2K RGB outputs completely!
        defringe_passes = max(2, int(round(min(h, w) / 500.0)))
        halo_thresh = eff_tol * 2.6
        for _ in range(defringe_passes):
            eroded = ndimage.binary_erosion(fg_mask, iterations=1)
            boundary = fg_mask & (~eroded)
            fringe = boundary & (dist <= halo_thresh)
            if not fringe.any():
                break
            fg_mask = fg_mask & (~fringe)

        # Pull clean interior armor/bone colors outward onto any remaining semi-blended edge pixels
        core_iters = max(2, int(round(min(h, w) / 420.0)))
        interior_core = ndimage.binary_erosion(fg_mask, iterations=core_iters) & (dist > halo_thresh)
        if interior_core.any():
            edge_band = fg_mask & (~interior_core) & (dist <= eff_tol * 3.4)
            if edge_band.any():
                nearest_idx = ndimage.distance_transform_edt(
                    ~interior_core, return_distances=False, return_indices=True
                )
                cleaned[edge_band, :3] = cleaned[
                    nearest_idx[0][edge_band], nearest_idx[1][edge_band], :3
                ]

    # Remove tiny isolated dust specks
    if min_speck_area > 1 and fg_mask.any():
        comp_lbl, num_comp = ndimage.label(fg_mask, structure=np.ones((3, 3), dtype=int))
        if num_comp > 0:
            areas = np.bincount(comp_lbl.ravel())
            keep_ids = np.where(areas >= min_speck_area)[0]
            keep_ids = keep_ids[keep_ids > 0]
            fg_mask = np.isin(comp_lbl, keep_ids)

    cleaned[~fg_mask, 3] = 0
    # Ensure foreground pixels have crisp full opacity before nearest-neighbor resize
    cleaned[fg_mask, 3] = 255
    return fg_mask, cleaned


def _find_best_touch_split_x(
    mask: np.ndarray,
    *,
    ref_body_width: float,
    ref_body_area: float,
    max_valley_ratio: float = 0.24,
) -> int | None:
    """Find a thin accidental touch seam between TWO full sprites, or None if one sprite.

    Requires all four invariants before allowing any vertical split:
    1. Merged blob width is at least 1.48x a normal sprite's width (`ref_body_width`).
    2. Both left and right sides contain full-stature peaks (>= 65% of overall peak height),
       rejecting single poses with dropped helmets, outstretched arms, or prone corpses.
    3. Interior valley drops to <= 24% of peak height between those two stature peaks.
    4. Both resulting halves carry >= 35% of a full sprite's pixel area.
    """
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    width = x1 - x0
    if width < max(32.0, ref_body_width * 1.48):
        return None

    col_counts = mask[:, x0:x1].sum(axis=0).astype(np.float32)
    peak = float(col_counts.max())
    if peak <= 0:
        return None

    kernel = np.ones(5, dtype=np.float32) / 5.0
    smoothed = np.convolve(col_counts, kernel, mode="same")

    lo = max(4, int(width * 0.25))
    hi = min(width - 4, int(width * 0.75))
    if hi <= lo:
        return None

    best_rel = lo + int(np.argmin(smoothed[lo:hi]))
    valley_val = float(smoothed[best_rel])
    if valley_val > max(18.0, peak * max_valley_ratio):
        return None

    left_peak = float(col_counts[:best_rel].max()) if best_rel > 0 else 0.0
    right_peak = float(col_counts[best_rel:].max()) if best_rel < width else 0.0
    if left_peak < peak * 0.65 or right_peak < peak * 0.65:
        return None

    cut_x = x0 + best_rel
    left_area = float(mask[:, :cut_x].sum())
    right_area = float(mask[:, cut_x:].sum())
    min_half_area = ref_body_area * 0.35
    if left_area < min_half_area or right_area < min_half_area:
        return None

    return cut_x


def _split_at_x(mask: np.ndarray, cut_x: int) -> list[np.ndarray]:
    left = np.zeros_like(mask)
    right = np.zeros_like(mask)
    left[:, :cut_x] = mask[:, :cut_x]
    right[:, cut_x:] = mask[:, cut_x:]
    return [m for m in (left, right) if m.any()]


def cluster_sprite_masks(
    fg_mask: np.ndarray,
    expected_count: int,
) -> list[np.ndarray]:
    """Cluster a horizontal strip's foreground mask into ordered sprite masks without cutting bodies.

    Key guarantees:
    - Separates overlapping X-bounding boxes via 8-connected 2D components.
    - Distinguishes primary character bodies from detached accessories/debris (dropped mace,
      rolled helmet, bone splinters) and merges accessories into their owning pose using
      exact 2D pixel-to-pixel Euclidean boundary distance (`distance_transform_edt`).
    - Splits touching sprites ONLY at genuine thin pinch valleys (`valley <= 22%` of peak height);
      NEVER saws a solid kneeling or prone death corpse in half if a sheet has fewer poses.
    """
    if expected_count < 1:
        raise ValueError("expected_count must be >= 1")

    if not fg_mask.any():
        return []

    structure = np.ones((3, 3), dtype=int)
    labeled, num = ndimage.label(fg_mask, structure=structure)
    objs = ndimage.find_objects(labeled)

    comp_records: list[tuple[int, np.ndarray]] = []
    for idx, sl in enumerate(objs, start=1):
        if sl is None:
            continue
        sub_eq = labeled[sl] == idx
        area = int(sub_eq.sum())
        comp_mask = np.zeros_like(fg_mask)
        comp_mask[sl] = sub_eq
        comp_records.append((area, comp_mask))

    if not comp_records:
        return []

    comp_records.sort(key=lambda item: item[0], reverse=True)
    top_areas = [a for a, _ in comp_records[: min(len(comp_records), expected_count)]]
    ref_body_area = float(np.median(top_areas))
    # Primary character/corpse bodies carry >= 24% of a typical sprite's pixel mass;
    # smaller detached pieces (dropped mace ~7%, rolled helmet ~8%, bone splinters <1%)
    # are secondary fragments attached by 2D boundary proximity below!
    primary_thresh = max(64, int(ref_body_area * 0.24))

    primaries: list[np.ndarray] = []
    fragments: list[np.ndarray] = []
    for area, cmask in comp_records:
        if area >= primary_thresh:
            primaries.append(cmask)
        else:
            fragments.append(cmask)

    if not primaries:
        primaries = [comp_records[0][1]]
        fragments = [cm for _, cm in comp_records[1:]]

    def _centroid_x(m: np.ndarray) -> float:
        xs = np.where(m.any(axis=0))[0]
        return float(xs.mean()) if len(xs) else 0.0

    primaries.sort(key=_centroid_x)

    # Only split a primary blob when we have FEWER primaries than expected AND two full bodies
    # genuinely touched across a thin weapon/elbow seam. Never cleave arms or saw corpses!
    while len(primaries) < expected_count:
        widths_list = []
        for m in primaries:
            xs = np.where(m.any(axis=0))[0]
            if len(xs):
                widths_list.append(float(xs[-1] - xs[0] + 1))
        ref_body_width = float(np.median(widths_list)) if widths_list else 64.0

        best_split_idx: int | None = None
        best_cut_x: int | None = None
        best_width = 0.0
        for idx, m in enumerate(primaries):
            xs = np.where(m.any(axis=0))[0]
            w_m = float(xs[-1] - xs[0] + 1) if len(xs) else 0.0
            cut_x = _find_best_touch_split_x(
                m,
                ref_body_width=ref_body_width,
                ref_body_area=ref_body_area,
                max_valley_ratio=0.24,
            )
            if cut_x is not None and w_m > best_width:
                best_width = w_m
                best_split_idx = idx
                best_cut_x = cut_x
        if best_split_idx is None or best_cut_x is None:
            break
        parts = _split_at_x(primaries[best_split_idx], best_cut_x)
        if len(parts) <= 1:
            break
        primaries = (
            primaries[:best_split_idx] + parts + primaries[best_split_idx + 1 :]
        )
        primaries.sort(key=_centroid_x)

    # If a scattered corpse pile split into > expected_count primary chunks, merge closest X neighbors
    while len(primaries) > expected_count:
        centers = [_centroid_x(m) for m in primaries]
        gaps = [centers[i + 1] - centers[i] for i in range(len(centers) - 1)]
        merge_i = int(np.argmin(gaps))
        merged = primaries[merge_i] | primaries[merge_i + 1]
        primaries = primaries[:merge_i] + [merged] + primaries[merge_i + 2 :]

    # Attach every detached fragment (dropped mace, rolled helmet, bone splinters) to the
    # primary sprite with the smallest 2D pixel-to-pixel Euclidean boundary distance!
    if fragments and primaries:
        if len(primaries) == 1:
            for frag in fragments:
                primaries[0] = primaries[0] | frag
        else:
            dist_maps = [ndimage.distance_transform_edt(~p) for p in primaries]
            for frag in fragments:
                min_dists = [float(dm[frag].min()) for dm in dist_maps]
                owner = int(np.argmin(min_dists))
                primaries[owner] = primaries[owner] | frag

    primaries.sort(key=_centroid_x)
    return primaries


def compute_sheet_reference_ratio(
    sheet_path: str | Path,
    *,
    expected_count: int = 5,
    alpha_threshold: int = 28,
    bg_tolerance: float = 24.0,
) -> float:
    """Compute median (sprite_bbox_height / sheet_canvas_height) from Master Frame A."""
    im = Image.open(sheet_path).convert("RGBA")
    rgba = np.array(im, dtype=np.uint8)
    sheet_h = rgba.shape[0]
    fg_mask, _ = extract_foreground_mask(
        rgba, alpha_threshold=alpha_threshold, bg_tolerance=bg_tolerance
    )
    masks = cluster_sprite_masks(fg_mask, expected_count)
    heights: list[int] = []
    for m in masks:
        ys = np.where(m.any(axis=1))[0]
        if len(ys):
            heights.append(int(ys[-1] - ys[0] + 1))
    if not heights:
        return 0.58
    return float(np.median(heights)) / float(sheet_h)


def _compute_trunk_center_x(opaque_mask: np.ndarray) -> int:
    """Estimate horizontal body centerline so wide side-weapons don't shift feet sideways."""
    h, w = opaque_mask.shape
    if w <= 2 or h <= 4:
        return w // 2
    # Sample lower-middle trunk & legs band (35%..95% of sprite height)
    y0 = int(h * 0.35)
    y1 = max(y0 + 1, int(h * 0.95))
    band = opaque_mask[y0:y1, :]
    if not band.any():
        band = opaque_mask
    # Column density weighted center (torso/legs have much higher vertical density than an outstretched mace!)
    col_weights = band.sum(axis=0).astype(np.float64)
    total = col_weights.sum()
    if total <= 0:
        return w // 2
    xs = np.arange(w, dtype=np.float64)
    weighted_center = float((xs * col_weights).sum() / total)
    bbox_center = (w - 1) * 0.5
    # Blend 70% density center + 30% bbox center and clamp safely inside sprite bounds
    center = int(round(0.70 * weighted_center + 0.30 * bbox_center))
    return max(1, min(w - 1, center))


def slice_and_scale_sheet(
    sheet_path: str | Path,
    *,
    expected_count: int = 5,
    target_height: int = 72,
    reference_height_ratio: float | None = None,
    anchor_first_column: bool = False,
    foot_sink_px: int = 3,
    alpha_threshold: int = 28,
    bg_tolerance: float = 36.0,
    key_enclosed_holes: bool = True,
) -> list[SlicedSprite]:
    """Slice a horizontal sprite strip into individual nearest-neighbor scaled Doom sprites.

    When `reference_height_ratio` (from Master Frame A) is supplied, every sheet scales
    proportionally relative to Frame A so overhead weapon swings can exceed `target_height`
    and collapsed corpses naturally settle low to the floor without blowing up!
    """
    im = Image.open(sheet_path).convert("RGBA")
    rgba = np.array(im, dtype=np.uint8)
    sheet_h = rgba.shape[0]

    fg_mask, cleaned_rgba = extract_foreground_mask(
        rgba,
        alpha_threshold=alpha_threshold,
        bg_tolerance=bg_tolerance,
        key_enclosed_holes=key_enclosed_holes,
    )
    masks = cluster_sprite_masks(fg_mask, expected_count)
    if not masks:
        return []

    if anchor_first_column:
        ys0 = np.where(masks[0].any(axis=1))[0]
        first_h = float(int(ys0[-1] - ys0[0] + 1)) if len(ys0) else float(sheet_h * 0.58)
        scale = float(target_height) / max(1.0, first_h)
    elif reference_height_ratio is None or reference_height_ratio <= 0:
        heights = []
        for m in masks:
            ys = np.where(m.any(axis=1))[0]
            if len(ys):
                heights.append(int(ys[-1] - ys[0] + 1))
        median_h = float(np.median(heights)) if heights else float(sheet_h * 0.58)
        scale = float(target_height) / max(1.0, median_h)
    else:
        equiv_master_px = reference_height_ratio * float(sheet_h)
        scale = float(target_height) / max(1.0, equiv_master_px)

    results: list[SlicedSprite] = []
    for idx, m in enumerate(masks):
        ys = np.where(m.any(axis=1))[0]
        xs = np.where(m.any(axis=0))[0]
        if len(ys) == 0 or len(xs) == 0:
            continue
        x0, x1 = int(xs[0]), int(xs[-1]) + 1
        y0, y1 = int(ys[0]), int(ys[-1]) + 1

        # Strictly mask out any pixel belonging to a neighboring component whose bbox overlaps!
        sub_rgba = cleaned_rgba[y0:y1, x0:x1].copy()
        sub_mask = m[y0:y1, x0:x1]
        sub_rgba[~sub_mask] = 0

        raw_w = x1 - x0
        raw_h = y1 - y0
        out_w = max(1, int(round(raw_w * scale)))
        out_h = max(1, int(round(raw_h * scale)))

        pil_crop = Image.fromarray(sub_rgba)
        pil_scaled = pil_crop.resize((out_w, out_h), resample=Image.Resampling.NEAREST)
        scaled_rgba = np.array(pil_scaled, dtype=np.uint8)

        # Re-trim any empty 1px border introduced by rounding during nearest-neighbor resize
        opaque = scaled_rgba[..., 3] >= 128
        if opaque.any():
            oys = np.where(opaque.any(axis=1))[0]
            oxs = np.where(opaque.any(axis=0))[0]
            scaled_rgba = scaled_rgba[
                int(oys[0]) : int(oys[-1]) + 1,
                int(oxs[0]) : int(oxs[-1]) + 1,
            ]
            opaque = scaled_rgba[..., 3] >= 128

        final_h, final_w = scaled_rgba.shape[:2]
        left_offset = _compute_trunk_center_x(opaque)
        # Keep corpses and standing monsters grounded cleanly on Doom's sector floor
        sink = min(foot_sink_px, max(1, final_h // 5))
        top_offset = max(1, final_h - sink)

        results.append(
            SlicedSprite(
                index=idx,
                source_bbox=(x0, y0, x1, y1),
                rgba=scaled_rgba,
                left_offset=left_offset,
                top_offset=top_offset,
            )
        )
    return results
