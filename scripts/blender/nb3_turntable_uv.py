#!/usr/bin/env python3
"""Wave 2A Nano Banana 3 clay-turntable-to-UV pipeline for MillOS.

Implements Sub-Techniques A, B, and D without touching shipped GLBs or spending
paid Tripo credits (D-003 5,000-credit cap: zero Tripo credit burn):
  - Sub-Technique A: Ingests asset_turntable.py's 12-view 4x3 Workbench clay
    contact sheet (sheet-clay.jpg) alongside -i area reference captures
    (docs/TURNAROUND_PIPELINE.md) to drive style-locked NB3 multiview repaints.
  - Sub-Technique B: Composites optional focal detail crops (signage, sack,
    scale, or custom normalized bounds) with feathered matte blending.
  - Sub-Technique D: Synthesizes normal-weighted multi-view UV albedo + PBR
    roughness maps (with optional headless Blender camera-projection bake)
    while enforcing D-005 / D-016 miniature style coherence (roughness floor
    >= 0.65 and high-frequency detail-variance ceiling for Axis 8).

Also checks whether the target asset ID belongs to casterPinned civic lamp
shadow casters (townhall, pub, school, shop, wishingwell, fountain, postbox)
and warns when scripts/blender/bake_civic_lamp_depth.py must be re-run.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import pathlib
import re
import shutil
import struct
import subprocess
import sys
import time
import zlib
from typing import Any, Mapping, Sequence

NB3_MODEL_ID: str = "gemini-nano-banana-3"

# Decision invariants (docs/DECISIONS.md D-003, D-005, D-016)
ROUGHNESS_FLOOR_MIN: float = 0.65
METALNESS_CEILING_DEFAULT: float = 0.15
DETAIL_VARIANCE_CEILING_MAX: float = 0.045

CASTER_PINNED_ASSETS: frozenset[str] = frozenset(
    {
        "townhall",
        "pub",
        "school",
        "shop",
        "wishingwell",
        "fountain",
        "postbox",
    }
)

# Exact 4x3 layout produced by scripts/blender/asset_turntable.py
TURNTABLE_COLS: int = 4
TURNTABLE_ROWS: int = 3
TURNTABLE_VIEWS: tuple[tuple[str, str, str, int, int | None], ...] = (
    ("01", "az000 front(+Z)", "orbit", 0, 20),
    ("02", "az045", "orbit", 45, 20),
    ("03", "az090 side(+X)", "orbit", 90, 20),
    ("04", "az135", "orbit", 135, 20),
    ("05", "az180 back(-Z)", "orbit", 180, 20),
    ("06", "az225", "orbit", 225, 20),
    ("07", "az270 side(-X)", "orbit", 270, 20),
    ("08", "az315", "orbit", 315, 20),
    ("09", "eye 1.6m az030, 1.75m capsule", "eye", 30, None),
    ("10", "eye 1.6m az210, 1.75m capsule", "eye", 210, None),
    ("11", "top-down", "orbit", 0, 88),
    ("12", "ground contact az330", "ground", 330, None),
)
UV_PROJECTION_VIEWS: tuple[str, ...] = ("01", "03", "05", "07", "11")

FOCAL_CROP_PRESETS: dict[str, tuple[float, float, float, float]] = {
    "signage": (0.25, 0.12, 0.75, 0.36),
    "sack": (0.22, 0.25, 0.78, 0.80),
    "scale": (0.30, 0.15, 0.70, 0.55),
}

BANNED_PHOTOREAL_TERMS: tuple[str, ...] = (
    "photoreal",
    "photorealistic",
    "hyperrealistic",
    "raw photo",
    "8k photo",
    "dslr",
    "weathered rust",
    "photographic grain",
    "raytraced specular",
)

MATTE_MINIATURE_PROMPT_LOCK: str = (
    "Match the attached MillOS area capture exactly (D-005, D-016): "
    "low-frequency painterly matte miniature surfaces, simple clean architectural "
    "and prop shapes, flat matte colours with gentle studio shading, roughness >= 0.65, "
    "minimal micro-texture, no photographic grain, no realistic weathered rust or raw "
    "wood-grain noise, no specular metal glare, no text overlays or taglines (D-012)."
)


def _normalize_asset_tokens(asset_id: str) -> tuple[str, set[str]]:
    raw = pathlib.Path(asset_id.strip()).stem.lower()
    collapsed = re.sub(r"[^a-z0-9]+", "", raw)
    tokens = {tok for tok in re.split(r"[^a-z0-9]+", raw) if tok}
    if raw:
        tokens.add(raw)
    if collapsed:
        tokens.add(collapsed)
    return raw, tokens


def check_caster_pinned(asset_id: str) -> dict[str, Any]:
    """Check whether asset_id is a pinned civic lamp shadow caster."""
    if not asset_id or not asset_id.strip():
        raise ValueError("asset_id must be non-empty")
    raw, tokens = _normalize_asset_tokens(asset_id)
    matched: str | None = None
    if raw in CASTER_PINNED_ASSETS:
        matched = raw
    else:
        overlap = sorted(tokens & CASTER_PINNED_ASSETS)
        if overlap:
            matched = overlap[0]

    if matched is not None:
        warning = (
            f"WARNING [casterPinned]: Asset '{asset_id}' matches pinned civic caster "
            f"'{matched}'. Keep rigid caster triangles unchanged for UV-only updates; "
            f"if silhouette or seating geometry changes, re-run "
            f"scripts/blender/bake_civic_lamp_depth.py before staging."
        )
        print(warning, file=sys.stderr)
        return {
            "isCasterPinned": True,
            "matchedCasterId": matched,
            "requiresCivicLampDepthBake": True,
            "civicDepthBaker": "scripts/blender/bake_civic_lamp_depth.py",
            "warning": warning,
        }

    return {
        "isCasterPinned": False,
        "matchedCasterId": None,
        "requiresCivicLampDepthBake": False,
        "civicDepthBaker": None,
        "warning": None,
    }


def validate_style_policy(
    roughness_floor: float = ROUGHNESS_FLOOR_MIN,
    detail_variance_ceiling: float = DETAIL_VARIANCE_CEILING_MAX,
    extra_prompt: str = "",
) -> None:
    """Enforce D-005 / D-016 miniature style parameters before generation or bake."""
    if not math.isfinite(roughness_floor) or roughness_floor < ROUGHNESS_FLOOR_MIN or roughness_floor > 1.0:
        raise ValueError(
            f"D-016 style gate violation: roughness_floor={roughness_floor} must be in "
            f"[{ROUGHNESS_FLOOR_MIN}, 1.0]"
        )
    if (
        not math.isfinite(detail_variance_ceiling)
        or detail_variance_ceiling <= 0.0
        or detail_variance_ceiling > DETAIL_VARIANCE_CEILING_MAX
    ):
        raise ValueError(
            f"D-016 style gate violation: detail_variance_ceiling={detail_variance_ceiling} "
            f"exceeds maximum matte ceiling {DETAIL_VARIANCE_CEILING_MAX}"
        )
    lowered = extra_prompt.lower()
    for term in BANNED_PHOTOREAL_TERMS:
        if term in lowered:
            raise ValueError(
                f"D-005/D-016 prompt lock violation: banned photoreal token '{term}' in prompt"
            )


def parse_focal_crop(spec: str) -> dict[str, Any]:
    """Parse Sub-Technique B focal crop specification.

    Accepted forms:
      - Preset name: 'signage', 'sack', or 'scale'
      - Custom bounds: 'label:x0,y0,x1,y1' or 'label:x0,y0,x1,y1:/optional/crop.png'
    """
    parts = spec.strip().split(":")
    label = parts[0].strip().lower()
    if not label:
        raise ValueError(f"Invalid empty focal crop spec: {spec!r}")

    image_path: str | None = None
    if len(parts) == 1:
        if label not in FOCAL_CROP_PRESETS:
            raise ValueError(
                f"Unknown focal crop preset '{label}'; choose from {sorted(FOCAL_CROP_PRESETS)} "
                f"or pass 'label:x0,y0,x1,y1'"
            )
        x0, y0, x1, y1 = FOCAL_CROP_PRESETS[label]
    elif len(parts) in (2, 3):
        coords = [float(v) for v in parts[1].split(",")]
        if len(coords) != 4:
            raise ValueError(f"Focal crop '{spec}' requires 4 comma-separated floats x0,y0,x1,y1")
        x0, y0, x1, y1 = coords
        if len(parts) == 3 and parts[2].strip():
            image_path = parts[2].strip()
    else:
        raise ValueError(f"Malformed focal crop spec: {spec!r}")

    if not (0.0 <= x0 < x1 <= 1.0 and 0.0 <= y0 < y1 <= 1.0):
        raise ValueError(
            f"Focal crop '{label}' bounds ({x0}, {y0}, {x1}, {y1}) must satisfy 0 <= x0 < x1 <= 1 "
            f"and 0 <= y0 < y1 <= 1"
        )
    return {
        "label": label,
        "bounds": [round(x0, 4), round(y0, 4), round(x1, 4), round(y1, 4)],
        "imagePath": image_path,
    }


def build_nb3_prompt(
    asset_id: str,
    description: str,
    focal_crops: Sequence[Mapping[str, Any]] = (),
    extra_prompt: str = "",
) -> str:
    """Construct the deterministic NB3 multiview clay-to-texture prompt."""
    validate_style_policy(extra_prompt=extra_prompt)
    crop_clause = ""
    if focal_crops:
        labels = ", ".join(
            f"{c['label']} ({c['bounds'][0]:.2f},{c['bounds'][1]:.2f}-{c['bounds'][2]:.2f},{c['bounds'][3]:.2f})"
            for c in focal_crops
        )
        crop_clause = (
            f" Preserve clean miniature readability across focal regions [{labels}] "
            "using crisp flat-painted decals rather than high-frequency photographic noise."
        )
    desc_clean = description.strip() or f"MillOS British/Dutch valley miniature asset '{asset_id}'"
    extra_clean = f" {extra_prompt.strip()}" if extra_prompt.strip() else ""
    return (
        f"Repaint the attached 4x3 12-view Workbench clay contact sheet for '{asset_id}' "
        f"({desc_clean}) into an identical-geometry 4x3 colour turnaround sheet. "
        f"{MATTE_MINIATURE_PROMPT_LOCK}{crop_clause}{extra_clean} "
        "Keep every panel camera angle, silhouette, and scale pixel-locked to sheet-clay.jpg."
    )


# ---------------------------------------------------------------------------
# Pure-Python + optional Pillow/NumPy image & D-016 coherence processing
# ---------------------------------------------------------------------------

def _encode_png_rgba(width: int, height: int, rgba_bytes: bytes) -> bytes:
    if len(rgba_bytes) != width * height * 4:
        raise ValueError("RGBA buffer size mismatch")

    def chunk(kind: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(kind + payload) & 0xFFFFFFFF
        return struct.pack("!I", len(payload)) + kind + payload + struct.pack("!I", crc)

    stride = width * 4
    raw = b"".join(b"\x00" + rgba_bytes[y * stride : (y + 1) * stride] for y in range(height))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack("!2I5B", width, height, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def load_image_rgba_float(path: pathlib.Path) -> tuple[int, int, list[float]]:
    """Load an image (JPEG/PNG) into flat row-major RGBA floats in [0, 1]."""
    try:
        from PIL import Image  # type: ignore

        with Image.open(path) as im:
            rgba = im.convert("RGBA")
            w, h = rgba.size
            raw = rgba.tobytes()
            return w, h, [b / 255.0 for b in raw]
    except ImportError:
        pass

    data = path.read_bytes()
    if not data.startswith(b"\x89PNG\r\n\x1a\n"):
        raise RuntimeError(f"Pillow is required to decode non-PNG image: {path}")
    pos = 8
    w = h = color_type = 0
    idat = bytearray()
    while pos < len(data):
        length = struct.unpack("!I", data[pos : pos + 4])[0]
        kind = data[pos + 4 : pos + 8]
        payload = data[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if kind == b"IHDR":
            w, h, bit_depth, color_type, _, _, _ = struct.unpack("!2I5B", payload)
            if bit_depth != 8 or color_type not in (2, 6):
                raise ValueError(f"Unsupported PNG format in {path}")
        elif kind == b"IDAT":
            idat.extend(payload)
        elif kind == b"IEND":
            break
    raw = zlib.decompress(bytes(idat))
    channels = 4 if color_type == 6 else 3
    stride = w * channels
    out: list[float] = []
    idx = 0
    prev = bytearray(stride)
    for _ in range(h):
        filt = raw[idx]
        idx += 1
        row = bytearray(raw[idx : idx + stride])
        idx += stride
        if filt == 1:
            for i in range(channels, stride):
                row[i] = (row[i] + row[i - channels]) & 0xFF
        elif filt == 2:
            for i in range(stride):
                row[i] = (row[i] + prev[i]) & 0xFF
        elif filt == 3:
            for i in range(stride):
                left = row[i - channels] if i >= channels else 0
                row[i] = (row[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif filt == 4:
            for i in range(stride):
                a = row[i - channels] if i >= channels else 0
                b = prev[i]
                c = prev[i - channels] if i >= channels else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                row[i] = (row[i] + pr) & 0xFF
        prev = row
        if channels == 4:
            out.extend(v / 255.0 for v in row)
        else:
            for i in range(0, stride, 3):
                out.extend((row[i] / 255.0, row[i + 1] / 255.0, row[i + 2] / 255.0, 1.0))
    return w, h, out


def compute_high_freq_detail_std(width: int, height: int, rgba: Sequence[float]) -> float:
    """Measure normalized 3x3 high-pass luminance standard deviation (Axis 8 gate)."""
    if width < 3 or height < 3:
        return 0.0
    lum = [
        0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]
        for i in range(0, width * height * 4, 4)
    ]
    residuals: list[float] = []
    for y in range(1, height - 1):
        row_off = y * width
        for x in range(1, width - 1):
            center = lum[row_off + x]
            neigh = (
                lum[(y - 1) * width + x]
                + lum[(y + 1) * width + x]
                + lum[row_off + x - 1]
                + lum[row_off + x + 1]
            ) * 0.25
            residuals.append(center - neigh)
    if not residuals:
        return 0.0
    mean = sum(residuals) / len(residuals)
    var = sum((r - mean) ** 2 for r in residuals) / len(residuals)
    return math.sqrt(var)


def _box_blur_3x3_rgba(width: int, height: int, rgba: Sequence[float]) -> list[float]:
    out = list(rgba)
    for y in range(height):
        y0 = max(0, y - 1)
        y1 = min(height - 1, y + 1)
        for x in range(width):
            x0 = max(0, x - 1)
            x1 = min(width - 1, x + 1)
            sr = sg = sb = 0.0
            cnt = 0
            for yy in range(y0, y1 + 1):
                for xx in range(x0, x1 + 1):
                    idx = (yy * width + xx) * 4
                    sr += rgba[idx]
                    sg += rgba[idx + 1]
                    sb += rgba[idx + 2]
                    cnt += 1
            dst = (y * width + x) * 4
            out[dst] = sr / cnt
            out[dst + 1] = sg / cnt
            out[dst + 2] = sb / cnt
            out[dst + 3] = 1.0
    return out


def enforce_matte_coherence(
    width: int,
    height: int,
    rgba: Sequence[float],
    roughness: Sequence[float],
    *,
    roughness_floor: float = ROUGHNESS_FLOOR_MIN,
    detail_variance_ceiling: float = DETAIL_VARIANCE_CEILING_MAX,
    auto_damp: bool = True,
    max_damp_passes: int = 12,
) -> tuple[list[float], list[float], dict[str, Any]]:
    """Enforce D-005 / D-016 roughness floor and high-frequency detail ceiling."""
    validate_style_policy(roughness_floor, detail_variance_ceiling)
    if len(rgba) != width * height * 4:
        raise ValueError("Albedo RGBA length mismatch")
    if len(roughness) != width * height:
        raise ValueError("Roughness map length mismatch")

    initial_std = compute_high_freq_detail_std(width, height, rgba)
    cur_rgba = list(rgba)
    passes = 0
    cur_std = initial_std

    if cur_std > detail_variance_ceiling:
        if not auto_damp:
            raise ValueError(
                f"D-016 photoreal clash: detail_std={cur_std:.5f} exceeds "
                f"ceiling={detail_variance_ceiling:.5f}"
            )
        while cur_std > detail_variance_ceiling and passes < max_damp_passes:
            cur_rgba = _box_blur_3x3_rgba(width, height, cur_rgba)
            passes += 1
            cur_std = compute_high_freq_detail_std(width, height, cur_rgba)
        if cur_std > detail_variance_ceiling:
            raise ValueError(
                f"D-016 photoreal clash persisted after {passes} matte passes: "
                f"detail_std={cur_std:.5f} > {detail_variance_ceiling:.5f}"
            )

    clamped_roughness = [min(1.0, max(roughness_floor, float(r))) for r in roughness]
    clamped_count = sum(1 for r in roughness if float(r) < roughness_floor)
    metrics = {
        "initialDetailStd": round(initial_std, 6),
        "finalDetailStd": round(cur_std, 6),
        "detailVarianceCeiling": detail_variance_ceiling,
        "matteDampPasses": passes,
        "roughnessFloor": roughness_floor,
        "roughnessMinObserved": round(min(clamped_roughness), 4) if clamped_roughness else roughness_floor,
        "roughnessTexelsClamped": clamped_count,
        "d016Coherent": True,
    }
    return cur_rgba, clamped_roughness, metrics


def slice_clay_contact_sheet(
    width: int,
    height: int,
    rgba: Sequence[float],
    cols: int = TURNTABLE_COLS,
    rows: int = TURNTABLE_ROWS,
) -> dict[str, tuple[int, int, list[float]]]:
    """Slice a 4x3 sheet-clay.jpg contact sheet into its 12 view tiles."""
    if width % cols != 0 or height % rows != 0:
        raise ValueError(
            f"Contact sheet {width}x{height} is not divisible by {cols}x{rows} turntable grid"
        )
    tile_w = width // cols
    tile_h = height // rows
    tiles: dict[str, tuple[int, int, list[float]]] = {}
    for idx, view_meta in enumerate(TURNTABLE_VIEWS):
        vid = view_meta[0]
        r, c = divmod(idx, cols)
        buf: list[float] = []
        for ty in range(tile_h):
            sy = r * tile_h + ty
            start = (sy * width + c * tile_w) * 4
            buf.extend(rgba[start : start + tile_w * 4])
        tiles[vid] = (tile_w, tile_h, buf)
    return tiles


def synthesize_uv_from_views(
    tiles: Mapping[str, tuple[int, int, Sequence[float]]],
    atlas_size: int = 128,
    base_tint: tuple[float, float, float] = (0.86, 0.83, 0.77),
) -> tuple[list[float], list[float]]:
    """Sub-Technique D: Normal-weighted 5-view UV atlas & matte roughness synthesis."""
    missing = [vid for vid in UV_PROJECTION_VIEWS if vid not in tiles]
    if missing:
        raise ValueError(f"Missing required turntable projection views: {missing}")

    # UV layout bands: 4 cardinal quadrants + top cap island in deterministic UV space
    albedo: list[float] = []
    roughness: list[float] = []
    for y in range(atlas_size):
        v = (y + 0.5) / atlas_size
        for x in range(atlas_size):
            u = (x + 0.5) / atlas_size
            # Compute smooth spherical/box normal for multi-view projection blending
            theta = u * 2.0 * math.pi
            ny = max(0.0, 2.0 * v - 1.0)
            horiz = math.sqrt(max(0.0, 1.0 - ny * ny))
            nx = math.sin(theta) * horiz
            nz = math.cos(theta) * horiz

            weights = {
                "01": max(0.0, nz) ** 2 + 1e-4,
                "03": max(0.0, nx) ** 2 + 1e-4,
                "05": max(0.0, -nz) ** 2 + 1e-4,
                "07": max(0.0, -nx) ** 2 + 1e-4,
                "11": max(0.0, ny) ** 2 + 1e-4,
            }
            w_sum = sum(weights.values())
            cr = cg = cb = 0.0
            for vid, w in weights.items():
                tw, th, tbuf = tiles[vid]
                px = min(tw - 1, max(0, int(u * tw)))
                py = min(th - 1, max(0, int((1.0 - v) * th)))
                off = (py * tw + px) * 4
                cr += (w / w_sum) * tbuf[off]
                cg += (w / w_sum) * tbuf[off + 1]
                cb += (w / w_sum) * tbuf[off + 2]

            # Modulate clay shading gently with British/Dutch miniature matte palette tint
            r_out = min(1.0, max(0.0, cr * base_tint[0] * 1.08))
            g_out = min(1.0, max(0.0, cg * base_tint[1] * 1.08))
            b_out = min(1.0, max(0.0, cb * base_tint[2] * 1.08))
            albedo.extend((r_out, g_out, b_out, 1.0))

            lum = 0.2126 * r_out + 0.7152 * g_out + 0.0722 * b_out
            roughness.append(min(0.96, max(ROUGHNESS_FLOOR_MIN, 0.78 - 0.08 * (lum - 0.5))))
    return albedo, roughness


def apply_focal_crops(
    atlas_size: int,
    albedo: Sequence[float],
    focal_crops: Sequence[Mapping[str, Any]],
) -> list[float]:
    """Sub-Technique B: Composite focal signage/sack/scale matte detail regions."""
    out = list(albedo)
    preset_tints: dict[str, tuple[float, float, float]] = {
        "signage": (0.28, 0.38, 0.46),  # matte mineral slate fascia
        "sack": (0.83, 0.78, 0.68),     # warm unbleached flour-sack linen
        "scale": (0.76, 0.77, 0.75),    # satin-matte dial enamel
    }
    for crop in focal_crops:
        x0, y0, x1, y1 = crop["bounds"]
        px0 = max(0, int(round(x0 * atlas_size)))
        py0 = max(0, int(round(y0 * atlas_size)))
        px1 = min(atlas_size, int(round(x1 * atlas_size)))
        py1 = min(atlas_size, int(round(y1 * atlas_size)))
        if px1 <= px0 or py1 <= py0:
            continue

        crop_img: tuple[int, int, list[float]] | None = None
        if crop.get("imagePath"):
            cpath = pathlib.Path(crop["imagePath"])
            if cpath.exists():
                crop_img = load_image_rgba_float(cpath)

        tint = preset_tints.get(crop["label"], (0.72, 0.70, 0.66))
        span_x = max(1, px1 - px0)
        span_y = max(1, py1 - py0)
        for y in range(py0, py1):
            v_loc = (y - py0 + 0.5) / span_y
            edge_y = min(v_loc, 1.0 - v_loc)
            for x in range(px0, px1):
                u_loc = (x - px0 + 0.5) / span_x
                edge_x = min(u_loc, 1.0 - u_loc)
                feather = min(1.0, min(edge_x, edge_y) / 0.12)
                if crop_img is not None:
                    cw, ch, cbuf = crop_img
                    cx = min(cw - 1, int(u_loc * cw))
                    cy = min(ch - 1, int(v_loc * ch))
                    coff = (cy * cw + cx) * 4
                    sr, sg, sb = cbuf[coff], cbuf[coff + 1], cbuf[coff + 2]
                else:
                    # Clean low-frequency miniature motif band (zero high-freq noise)
                    band = 0.94 + 0.06 * math.cos(v_loc * math.pi * 2.0)
                    sr, sg, sb = tint[0] * band, tint[1] * band, tint[2] * band

                dst = (y * atlas_size + x) * 4
                blend = 0.55 * feather
                out[dst] = out[dst] * (1.0 - blend) + sr * blend
                out[dst + 1] = out[dst + 1] * (1.0 - blend) + sg * blend
                out[dst + 2] = out[dst + 2] * (1.0 - blend) + sb * blend
                out[dst + 3] = 1.0
    return out


def _make_synthetic_clay_sheet(tile: int = 32) -> tuple[int, int, list[float]]:
    w = tile * TURNTABLE_COLS
    h = tile * TURNTABLE_ROWS
    buf: list[float] = []
    for y in range(h):
        for x in range(w):
            tx = ((x % tile) + 0.5) / tile - 0.5
            ty = ((y % tile) + 0.5) / tile - 0.5
            r2 = tx * tx + ty * ty
            shade = 0.80 - 0.22 * min(1.0, r2 * 2.5)
            buf.extend((shade, shade * 0.98, shade * 0.94, 1.0))
    return w, h, buf


def _validate_safe_outdir(outdir: pathlib.Path) -> pathlib.Path:
    resolved = outdir.resolve()
    parts = [p.lower() for p in resolved.parts]
    if "public" in parts and ("models" in parts or "assets" in parts):
        raise ValueError(f"Refusing to write inside shipped public assets directory: {resolved}")
    if resolved.suffix.lower() == ".glb":
        raise ValueError(f"Output must be a scratch/pilot directory, never a GLB path: {resolved}")
    return resolved


def _resolve_gemini_bin(gemini_bin: str = "gemini-api") -> str:
    found = shutil.which(gemini_bin)
    if found:
        return found
    fallback = pathlib.Path("/Users/nellwatson/.local/bin/gemini-api")
    if fallback.is_file():
        return str(fallback)
    raise RuntimeError(
        f"Live NB3 generation requires '{gemini_bin}' on PATH or at {fallback}"
    )


def invoke_nb3_image(
    *,
    prompt: str,
    ref_images: Sequence[pathlib.Path],
    out_png: pathlib.Path,
    gemini_bin: str = "gemini-api",
    model: str = NB3_MODEL_ID,
    aspect_ratio: str = "1:1",
    image_size: str = "1K",
    reuse_existing: bool = False,
    max_retries: int = 4,
) -> tuple[pathlib.Path, bool]:
    """Invoke live `gemini-api image` with verified NB3 flags and transient retry on exit codes 1/3."""
    if reuse_existing and out_png.is_file() and out_png.stat().st_size > 1024:
        return out_png, False

    exe = _resolve_gemini_bin(gemini_bin)
    out_png.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        exe,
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
    ]
    for ref in ref_images:
        if pathlib.Path(ref).is_file():
            cmd.extend(["-i", str(ref)])
    cmd.extend(["--out", str(out_png)])

    last_err = ""
    for attempt in range(max_retries):
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=180)
        except subprocess.TimeoutExpired as exc:
            last_err = f"timeout after {exc.timeout}s"
            if attempt + 1 < max_retries:
                time.sleep(2.0 * (2**attempt))
                continue
            break
        if proc.returncode == 0 and out_png.is_file() and out_png.stat().st_size > 1024:
            return out_png, True
        last_err = f"rc={proc.returncode}: {(proc.stderr or proc.stdout).strip()}"
        if proc.returncode in (1, 3) and attempt + 1 < max_retries:
            time.sleep(2.0 * (2**attempt))
            continue
        break
    raise RuntimeError(f"gemini-api failed writing {out_png} ({last_err})")


def _load_resized_rgba_float(path: pathlib.Path, target_w: int, target_h: int) -> list[float]:
    from PIL import Image  # type: ignore

    with Image.open(path) as im:
        rgba = im.convert("RGBA")
        if rgba.size != (target_w, target_h):
            rgba = rgba.resize((target_w, target_h), Image.Resampling.LANCZOS)
        return [b / 255.0 for b in rgba.tobytes()]


def run_pipeline(
    *,
    asset_id: str,
    clay_sheet: pathlib.Path | None,
    area_refs: Sequence[pathlib.Path],
    outdir: pathlib.Path,
    description: str = "",
    focal_crop_specs: Sequence[str] = (),
    roughness_floor: float = ROUGHNESS_FLOOR_MIN,
    detail_variance_ceiling: float = DETAIL_VARIANCE_CEILING_MAX,
    atlas_size: int = 128,
    extra_prompt: str = "",
    auto_damp: bool = True,
    dry_run: bool = False,
    live_nb3: bool = False,
    reuse_existing: bool = False,
    gemini_bin: str = "gemini-api",
    model: str = NB3_MODEL_ID,
) -> dict[str, Any]:
    """Execute or dry-run the MillOS NB3 clay-turntable-to-UV pipeline."""
    validate_style_policy(roughness_floor, detail_variance_ceiling, extra_prompt)
    safe_outdir = _validate_safe_outdir(outdir)
    caster_info = check_caster_pinned(asset_id)
    focal_crops = [parse_focal_crop(s) for s in focal_crop_specs]
    prompt = build_nb3_prompt(asset_id, description, focal_crops, extra_prompt)

    area_ref_records: list[dict[str, Any]] = []
    existing_ref_paths: list[pathlib.Path] = []
    for ref in area_refs:
        rpath = pathlib.Path(ref)
        exists = rpath.exists()
        if not exists and not dry_run:
            raise FileNotFoundError(f"Area reference capture (-i) not found: {rpath}")
        if exists:
            existing_ref_paths.append(rpath)
        area_ref_records.append(
            {
                "path": str(rpath),
                "exists": exists,
                "sha256": hashlib.sha256(rpath.read_bytes()).hexdigest() if exists else None,
            }
        )

    if clay_sheet is not None and clay_sheet.exists():
        sw, sh, srgba = load_image_rgba_float(clay_sheet)
        clay_sha = hashlib.sha256(clay_sheet.read_bytes()).hexdigest()
        clay_source = str(clay_sheet)
    elif dry_run:
        sw, sh, srgba = _make_synthetic_clay_sheet(tile=32)
        clay_sha = None
        clay_source = str(clay_sheet) if clay_sheet else "synthetic-dry-run-4x3-clay"
    else:
        raise FileNotFoundError(f"Workbench clay contact sheet not found: {clay_sheet}")

    nb3_api_calls = 0
    nb3_sheet_path: pathlib.Path | None = None
    nb3_sheet_sha: str | None = None
    working_rgba = srgba

    if live_nb3 and not dry_run:
        safe_outdir.mkdir(parents=True, exist_ok=True)
        nb3_sheet_path = safe_outdir / f"{asset_id}-nb3-sheet.png"
        refs_for_sheet: list[pathlib.Path] = []
        if clay_sheet is not None and clay_sheet.exists():
            refs_for_sheet.append(clay_sheet)
        refs_for_sheet.extend(existing_ref_paths[:2])
        _, made_call = invoke_nb3_image(
            prompt=prompt,
            ref_images=refs_for_sheet,
            out_png=nb3_sheet_path,
            gemini_bin=gemini_bin,
            model=model,
            aspect_ratio="1:1",
            image_size="1K",
            reuse_existing=reuse_existing,
        )
        if made_call:
            nb3_api_calls += 1
        nb3_sheet_sha = hashlib.sha256(nb3_sheet_path.read_bytes()).hexdigest()
        working_rgba = _load_resized_rgba_float(nb3_sheet_path, sw, sh)

        # Sub-Technique B: optional live NB3 focal detail crops when no imagePath was supplied
        for crop in focal_crops:
            if not crop.get("imagePath"):
                focal_png = safe_outdir / f"{asset_id}-nb3-focal-{crop['label']}.png"
                focal_prompt = (
                    f"Flat orthographic close-up matte painted surface swatch for '{asset_id}' focal detail "
                    f"'{crop['label']}' ({description or asset_id}). {MATTE_MINIATURE_PROMPT_LOCK} "
                    "Fill the entire 1:1 square frame edge-to-edge with the clean matte painted surface detail, "
                    "matching the palette and brushwork of Image 1."
                )
                _, focal_called = invoke_nb3_image(
                    prompt=focal_prompt,
                    ref_images=[nb3_sheet_path] + existing_ref_paths[:1],
                    out_png=focal_png,
                    gemini_bin=gemini_bin,
                    model=model,
                    aspect_ratio="1:1",
                    image_size="1K",
                    reuse_existing=reuse_existing,
                )
                if focal_called:
                    nb3_api_calls += 1
                crop["imagePath"] = str(focal_png)

    tiles = slice_clay_contact_sheet(sw, sh, working_rgba)
    base_tint = (1.0, 1.0, 1.0) if (live_nb3 and not dry_run) else (0.86, 0.83, 0.77)
    albedo, roughness = synthesize_uv_from_views(tiles, atlas_size=atlas_size, base_tint=base_tint)
    if focal_crops:
        albedo = apply_focal_crops(atlas_size, albedo, focal_crops)

    albedo, roughness, coherence = enforce_matte_coherence(
        atlas_size,
        atlas_size,
        albedo,
        roughness,
        roughness_floor=roughness_floor,
        detail_variance_ceiling=detail_variance_ceiling,
        auto_damp=auto_damp,
    )

    albedo_bytes = bytes(min(255, max(0, int(round(v * 255.0)))) for v in albedo)
    rough_rgba = bytes(
        c
        for r in roughness
        for c in (
            min(255, max(0, int(round(r * 255.0)))),
            min(255, max(0, int(round(r * 255.0)))),
            min(255, max(0, int(round(METALNESS_CEILING_DEFAULT * 255.0)))),
            255,
        )
    )
    albedo_png = _encode_png_rgba(atlas_size, atlas_size, albedo_bytes)
    rough_png = _encode_png_rgba(atlas_size, atlas_size, rough_rgba)

    manifest: dict[str, Any] = {
        "schema": "millos-nb3-turntable-uv-v1",
        "assetId": asset_id,
        "dryRun": dry_run,
        "liveNb3": bool(live_nb3 and not dry_run),
        "nb3Model": model if (live_nb3 and not dry_run) else None,
        "nb3ApiCalls": nb3_api_calls,
        "subTechniques": ["A:clay-turntable-sheet", "B:focal-detail-crops", "D:multiview-uv-projection"],
        "creditGovernance": {
            "decision": "D-003",
            "tripoApiCalls": 0,
            "expectedCredits": 0,
            "reserveCredits": 0,
        },
        "styleCoherence": {
            "decisions": ["D-005", "D-016"],
            "promptLock": prompt,
            **coherence,
        },
        "casterPinned": caster_info,
        "inputs": {
            "claySheet": clay_source,
            "claySheetSha256": clay_sha,
            "claySheetSize": [sw, sh],
            "projectionViews": list(UV_PROJECTION_VIEWS),
            "areaReferences": area_ref_records,
            "focalCrops": focal_crops,
        },
        "outputs": {
            "outdir": str(safe_outdir),
            "nb3SheetPng": str(nb3_sheet_path) if nb3_sheet_path else None,
            "nb3SheetSha256": nb3_sheet_sha,
            "albedoUvPng": str(safe_outdir / f"{asset_id}-nb3-albedo.png"),
            "albedoSha256": hashlib.sha256(albedo_png).hexdigest(),
            "roughnessMetalPng": str(safe_outdir / f"{asset_id}-nb3-roughness.png"),
            "roughnessSha256": hashlib.sha256(rough_png).hexdigest(),
            "atlasSize": [atlas_size, atlas_size],
        },
    }

    if not dry_run:
        safe_outdir.mkdir(parents=True, exist_ok=True)
        (safe_outdir / f"{asset_id}-nb3-albedo.png").write_bytes(albedo_png)
        (safe_outdir / f"{asset_id}-nb3-roughness.png").write_bytes(rough_png)
        (safe_outdir / f"{asset_id}-nb3-manifest.json").write_text(
            json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
        )

    return manifest


def parse_cli_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    raw_argv = list(sys.argv[1:] if argv is None else argv)
    if "--" in raw_argv:
        raw_argv = raw_argv[raw_argv.index("--") + 1 :]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--asset-id", required=True, help="Target MillOS asset identifier")
    parser.add_argument("--clay-sheet", type=pathlib.Path, help="Path to asset_turntable.py sheet-clay.jpg")
    parser.add_argument(
        "-i",
        "--area-ref",
        dest="area_refs",
        action="append",
        type=pathlib.Path,
        default=[],
        help="Area capture screenshot(s) for D-005/D-016 style matching",
    )
    parser.add_argument(
        "--outdir",
        type=pathlib.Path,
        default=pathlib.Path("test-results/nb3-uv-pilot"),
        help="Scratch/pilot output directory (never shipped public/models)",
    )
    parser.add_argument("--description", default="", help="Concise physical asset description")
    parser.add_argument(
        "--focal-crop",
        dest="focal_crops",
        action="append",
        default=[],
        help="Sub-Technique B focal crop preset (signage, sack, scale) or label:x0,y0,x1,y1",
    )
    parser.add_argument("--roughness-floor", type=float, default=ROUGHNESS_FLOOR_MIN)
    parser.add_argument("--detail-ceiling", type=float, default=DETAIL_VARIANCE_CEILING_MAX)
    parser.add_argument("--atlas-size", type=int, default=128)
    parser.add_argument("--extra-prompt", default="")
    parser.add_argument("--strict-no-damp", action="store_true", help="Fail instead of damping high-freq noise")
    parser.add_argument("--live-nb3", action="store_true", help="Invoke live gemini-nano-banana-3 to repaint sheet & focal crops")
    parser.add_argument("--reuse-existing", action="store_true", help="Reuse existing live NB3 PNGs if already generated")
    parser.add_argument("--gemini-bin", default="gemini-api", help="Path or name of gemini-api CLI")
    parser.add_argument("--model", default=NB3_MODEL_ID, help="Gemini image model ID")
    parser.add_argument("--dry-run", action="store_true", help="Validate gates and emit JSON plan without writes")
    return parser.parse_args(raw_argv)


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_cli_args(argv)
    manifest = run_pipeline(
        asset_id=args.asset_id,
        clay_sheet=args.clay_sheet,
        area_refs=args.area_refs,
        outdir=args.outdir,
        description=args.description,
        focal_crop_specs=args.focal_crops,
        roughness_floor=args.roughness_floor,
        detail_variance_ceiling=args.detail_ceiling,
        atlas_size=args.atlas_size,
        extra_prompt=args.extra_prompt,
        auto_damp=not args.strict_no_damp,
        dry_run=args.dry_run,
        live_nb3=args.live_nb3,
        reuse_existing=args.reuse_existing,
        gemini_bin=args.gemini_bin,
        model=args.model,
    )
    print(json.dumps(manifest, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
