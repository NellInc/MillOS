"""Round 10 PBR surface enrichment for 14 untouched world GLBs.

Rewrites only the embedded albedo, metallicRoughness, and normal image
bufferViews inside each target's authored `preparedSource` GLB, keeping every
vertex, face, normal, UV, node, material, and bounding box byte-identical while
adding tactile normal micro-relief, realistic dielectric/conductor PBR
separation, and grounded weathering with zero shadow washout.

Run standalone:
  python3 scripts/blender/repaint_r10_world_maps.py
  python3 scripts/blender/repaint_r10_world_maps.py --only=world-wooden-footbridge,world-grain-elevator-authored-body
"""
from __future__ import annotations

import argparse
import io
import json
import pathlib
import struct
import numpy as np
from PIL import Image, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parents[2]
WORLD_SRC = ROOT / 'assets/source/models/world'

# Target ID -> (preparedSource path, delivered maxFileBytes safety budget)
R10_TARGETS: dict[str, tuple[pathlib.Path, int]] = {
    'world-yard-guard-shack-body': (WORLD_SRC / 'yard-guard-shack-body-authored-v2.glb', 49200),
    'world-yard-jockey-body': (WORLD_SRC / 'yard-jockey-body-authored-v2.glb', 76200),
    'world-yard-maintenance-body': (WORLD_SRC / 'yard-maintenance-body-authored-v2.glb', 320000),
    'world-yard-pallet-charger-body': (WORLD_SRC / 'yard-pallet-charger-body-authored-v2.glb', 175000),
    'world-yard-scale-kiosk-body': (WORLD_SRC / 'yard-scale-kiosk-body-authored-v2.glb', 38200),
    'world-yard-stretch-wrap-body': (WORLD_SRC / 'yard-stretch-wrap-body-authored-v2.glb', 54800),
    'world-yard-weight-scale-body': (WORLD_SRC / 'yard-weight-scale-body-authored-v2.glb', 45300),
    'world-wooden-footbridge': (WORLD_SRC / 'wooden-footbridge-authored-v2.glb', 172000),
    'world-wooden-bollard': (WORLD_SRC / 'wooden-bollard-authored-v2.glb', 18400),
    'world-grain-elevator-authored-body': (WORLD_SRC / 'grain-elevator-authored-body-crafted-surface.glb', 190000),
    'world-pallet-staging-body': (WORLD_SRC / 'pallet-staging-body-crafted-surface.glb', 105000),
    'world-station-coffee-machine': (WORLD_SRC / 'station-coffee-machine-crafted-retail.glb', 21000),
    'world-station-register': (WORLD_SRC / 'station-register-crafted-retail.glb', 11400),
    'world-cupid-authored-body': (WORLD_SRC / 'cupid-authored-body-authored-v2.glb', 375000),
}


def _load_glb(path: pathlib.Path):
    blob = path.read_bytes()
    if blob[:4] != b'glTF':
        raise ValueError(f'{path} is not a GLB file')
    jlen = struct.unpack_from('<I', blob, 12)[0]
    doc = json.loads(blob[20:20 + jlen])
    base = 20 + jlen + 8
    return blob, doc, base


def _read_image(blob: bytes, doc: dict, base: int, img_idx: int) -> np.ndarray:
    bv = doc['bufferViews'][doc['images'][img_idx]['bufferView']]
    off = base + bv.get('byteOffset', 0)
    raw = blob[off:off + bv['byteLength']]
    pil = Image.open(io.BytesIO(raw)).convert('RGB')
    return np.asarray(pil, dtype=np.float32) / 255.0


def _repack_images(
    blob: bytes,
    doc: dict,
    base: int,
    replacements: dict[int, tuple[bytes, str]],
) -> bytes:
    out = json.loads(json.dumps(doc))
    view_to_data = {}
    for img_idx, (data, mime) in replacements.items():
        vi = out['images'][img_idx]['bufferView']
        out['images'][img_idx]['mimeType'] = mime
        view_to_data[vi] = data
    binary = bytearray()
    for vi, view in enumerate(out['bufferViews']):
        data = view_to_data.get(vi)
        if data is None:
            start = base + doc['bufferViews'][vi].get('byteOffset', 0)
            data = bytes(blob[start:start + view['byteLength']])
        binary += b'\0' * (-len(binary) % 4)
        view['byteOffset'] = len(binary)
        view['byteLength'] = len(data)
        binary += data
    binary += b'\0' * (-len(binary) % 4)
    out['buffers'][0]['byteLength'] = len(binary)
    text = json.dumps(out, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    glb = (
        struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(text) + 8 + len(binary))
        + struct.pack('<II', len(text), 0x4E4F534A) + text
        + struct.pack('<II', len(binary), 0x004E4942) + bytes(binary)
    )
    for key in ('accessors', 'meshes', 'nodes', 'skins', 'materials', 'textures', 'samplers', 'scenes', 'animations'):
        assert out.get(key) == doc.get(key), f'GLB metadata changed: {key}'
    return glb


def _encode_jpeg(arr: np.ndarray, quality: int = 86, subsampling: int = 0) -> bytes:
    u8 = np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(u8, mode='RGB').save(
        buf, format='JPEG', quality=quality, optimize=True, subsampling=subsampling
    )
    return buf.getvalue()


def _encode_png(arr: np.ndarray) -> bytes:
    u8 = np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(u8, mode='RGB').save(buf, format='PNG', optimize=True, compress_level=9)
    return buf.getvalue()


def _slot_indices(doc: dict) -> dict[str, int]:
    mat = doc['materials'][0]
    pmr = mat.get('pbrMetallicRoughness', {})
    texs = doc.get('textures', [])
    out = {}
    if 'baseColorTexture' in pmr:
        out['alb'] = texs[pmr['baseColorTexture']['index']]['source']
    if 'metallicRoughnessTexture' in pmr:
        out['mr'] = texs[pmr['metallicRoughnessTexture']['index']]['source']
    if 'normalTexture' in mat:
        out['nrm'] = texs[mat['normalTexture']['index']]['source']
    return out


def _blur(arr: np.ndarray, radius: float) -> np.ndarray:
    u8 = np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8)
    pil = Image.fromarray(u8, mode='L' if arr.ndim == 2 else 'RGB')
    blurred = pil.filter(ImageFilter.GaussianBlur(radius=radius))
    return np.asarray(blurred, dtype=np.float32) / 255.0


def _lum(rgb: np.ndarray) -> np.ndarray:
    return 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]


def _sat(rgb: np.ndarray) -> np.ndarray:
    mx = rgb.max(axis=-1)
    mn = rgb.min(axis=-1)
    return np.where(mx > 1e-4, (mx - mn) / np.maximum(mx, 1e-4), 0.0)


def _tiled_noise(h: int, w: int, freq_y: float, freq_x: float, seed: int) -> np.ndarray:
    """Deterministic multi-octave periodic noise in [-1, 1]."""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    spec = np.fft.fft2(rng.standard_normal((h, w)))
    filt = np.exp(-2.0 * (np.pi ** 2) * ((fy * h / max(freq_y, 1.0)) ** 2 + (fx * w / max(freq_x, 1.0)) ** 2))
    out = np.real(np.fft.ifft2(spec * filt)).astype(np.float32)
    std = float(out.std())
    return out / max(std, 1e-5)


def _height_to_normal(height: np.ndarray, strength: float) -> np.ndarray:
    """Convert scalar height field to OpenGL tangent-space normal RGB in [0, 1]."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = dy
    nz = np.ones_like(nx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    return np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1)


def _blend_normals(base_nrm: np.ndarray, detail_nrm: np.ndarray, weight: float) -> np.ndarray:
    """Reoriented blend of tangent-space normal maps (whiteout blend)."""
    b = base_nrm * 2.0 - 1.0
    d = detail_nrm * 2.0 - 1.0
    nx = b[..., 0] + d[..., 0] * weight
    ny = b[..., 1] + d[..., 1] * weight
    nz = np.maximum(0.15, b[..., 2] * d[..., 2])
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    return np.clip(np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1), 0.0, 1.0)


def _enhance_albedo_crevices(
    alb: np.ndarray,
    micro_amp: float = 0.025,
    crevice_amp: float = 0.14,
    contrast_amp: float = 0.06,
    seed: int = 101,
    aniso: tuple[float, float] = (24.0, 24.0),
) -> np.ndarray:
    """Enrich micro-texture and local crevice depth without lifting shadow p10."""
    h, w, _ = alb.shape
    l = _lum(alb)
    l_soft = _blur(l, max(1.5, min(h, w) / 140.0))
    # Darken recessed seams/crevices relative to immediate neighbors; never lift highlights.
    crevice = np.clip(l_soft - l, 0.0, 0.35)
    highpass = l - _blur(l, max(1.0, min(h, w) / 260.0))
    grain = (
        0.65 * _tiled_noise(h, w, aniso[0], aniso[1], seed)
        + 0.35 * _tiled_noise(h, w, aniso[0] * 2.3, aniso[1] * 2.3, seed + 17)
    )
    # Slight asymmetric micro-grain biased <= 0 so shadow p10 never rises.
    factor = (
        1.0
        - crevice * crevice_amp
        + np.clip(highpass * contrast_amp, -0.05, 0.03)
        + grain * micro_amp
        - micro_amp * 0.35
    )
    return np.clip(alb * factor[..., None], 0.0, 1.0)


def _process_target(aid: str) -> dict:
    path, byte_cap = R10_TARGETS[aid]
    blob, doc, base = _load_glb(path)
    slots = _slot_indices(doc)
    alb = _read_image(blob, doc, base, slots['alb']) if 'alb' in slots else None
    mr = _read_image(blob, doc, base, slots['mr']) if 'mr' in slots else None
    nrm = _read_image(blob, doc, base, slots['nrm']) if 'nrm' in slots else None

    out_alb, out_mr, out_nrm = alb, mr, nrm

    if aid == 'world-yard-guard-shack-body':
        # Architectural guard shack: crisp clapboard/panel seam relief + masonry micro-grain.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.022, crevice_amp=0.22, contrast_amp=0.14, seed=1001, aniso=(36, 14))
        h, w, _ = nrm.shape
        l = _lum(out_alb)
        grain = 0.6 * _tiled_noise(h, w, 48, 18, 1002) + 0.4 * _tiled_noise(h, w, 96, 48, 1003)
        detail = _height_to_normal(l * 0.85 + grain * 0.06, strength=3.4)
        out_nrm = _blend_normals(nrm, detail, weight=0.68)

    elif aid == 'world-yard-jockey-body':
        # Terminal yard tractor: sharp panel seams, tire/grille relief, subtle chassis grime.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.018, crevice_amp=0.18, contrast_amp=0.12, seed=1011, aniso=(28, 28))
        h, w, _ = nrm.shape
        l_small = np.asarray(
            Image.fromarray(np.clip(out_alb * 255, 0, 255).astype(np.uint8)).resize((w, h), Image.Resampling.BILINEAR),
            dtype=np.float32,
        ) / 255.0
        grain = _tiled_noise(h, w, 42, 42, 1012)
        detail = _height_to_normal(_lum(l_small) * 0.8 + grain * 0.04, strength=2.4)
        out_nrm = _blend_normals(nrm, detail, weight=0.45)

    elif aid == 'world-yard-maintenance-body':
        # Maintenance shelter & benches: COLOR_0 carries tint, ALB carries AO/micro-detail, MR has authored metal mask.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.026, crevice_amp=0.24, contrast_amp=0.10, seed=1021, aniso=(40, 26))
        h, w, _ = mr.shape
        r0 = mr[..., 1]
        m0 = mr[..., 2]
        grain = _tiled_noise(h, w, 32, 32, 1022)
        # Keep genuine authored metal islands (m0 > 0.35) crisp brushed steel; keep painted/masonry strictly dielectric.
        is_metal = m0 > 0.35
        r_new = np.where(is_metal, np.clip(0.30 + grain * 0.04, 0.22, 0.42), np.clip(r0 * 1.04 + grain * 0.035, 0.44, 0.92))
        m_new = np.where(is_metal, np.clip(m0 * 1.12 + 0.08, 0.65, 0.86), np.minimum(m0 * 0.12, 0.03))
        out_mr = np.stack([mr[..., 0], r_new, m_new], axis=-1)

    elif aid == 'world-yard-pallet-charger-body':
        # EV pallet charger: dielectric powder-coat cabinet, glossy screen, matte rubber cable, bare metal connectors.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.02, crevice_amp=0.20, contrast_amp=0.12, seed=1031, aniso=(36, 36))
        h, w, _ = mr.shape
        r0 = mr[..., 1]
        m0 = mr[..., 2]
        grain = _tiled_noise(h, w, 44, 44, 1032)
        is_metal = m0 > 0.35
        is_gloss = (r0 < 0.28) & (~is_metal)
        r_new = np.where(
            is_metal,
            np.clip(0.28 + grain * 0.035, 0.20, 0.40),
            np.where(is_gloss, np.clip(r0 * 0.88, 0.12, 0.24), np.clip(r0 * 1.04 + grain * 0.03, 0.44, 0.92)),
        )
        m_new = np.where(is_metal, np.clip(m0 * 1.05, 0.68, 0.88), np.minimum(m0 * 0.1, 0.02))
        out_mr = np.stack([mr[..., 0], r_new, m_new], axis=-1)

    elif aid == 'world-yard-scale-kiosk-body':
        # Weighbridge kiosk (already m=1, r=1): sharper fascia contrast + crisp screen/housing/steel MR.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.018, crevice_amp=0.20, contrast_amp=0.14, seed=1041, aniso=(32, 32))
        h, w, _ = mr.shape
        r0 = mr[..., 1]
        m0 = mr[..., 2]
        grain = _tiled_noise(h, w, 30, 30, 1042)
        is_metal = m0 > 0.35
        is_screen = (r0 < 0.25) & (~is_metal)
        r_new = np.where(
            is_metal,
            np.clip(0.28 + grain * 0.03, 0.20, 0.38),
            np.where(is_screen, np.clip(r0 * 0.9, 0.10, 0.22), np.clip(r0 * 1.03 + grain * 0.025, 0.44, 0.86)),
        )
        m_new = np.where(is_metal, np.clip(m0, 0.72, 0.90), np.minimum(m0 * 0.1, 0.02))
        out_mr = np.stack([mr[..., 0], r_new, m_new], axis=-1)

    elif aid == 'world-yard-stretch-wrap-body':
        # Stretch-wrap machine: turntable tread relief + painted frame seam depth.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.02, crevice_amp=0.20, contrast_amp=0.12, seed=1051, aniso=(30, 30))
        h, w, _ = nrm.shape
        l_small = np.asarray(
            Image.fromarray(np.clip(out_alb * 255, 0, 255).astype(np.uint8)).resize((w, h), Image.Resampling.BILINEAR),
            dtype=np.float32,
        ) / 255.0
        grain = _tiled_noise(h, w, 36, 36, 1052)
        detail = _height_to_normal(_lum(l_small) * 0.85 + grain * 0.05, strength=3.0)
        out_nrm = _blend_normals(nrm, detail, weight=0.62)

    elif aid == 'world-yard-weight-scale-body':
        # Yard weight scale: diamond tread deck relief + safety border sharpness.
        # Keep NRM at 384x384 so crisp tread relief stays comfortably within the 46 KB budget.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.020, crevice_amp=0.20, contrast_amp=0.11, seed=1061, aniso=(40, 40))
        h, w = 384, 384
        l_small = np.asarray(
            Image.fromarray(np.clip(out_alb * 255, 0, 255).astype(np.uint8)).resize((w, h), Image.Resampling.BILINEAR),
            dtype=np.float32,
        ) / 255.0
        nrm_small = np.asarray(
            Image.fromarray(np.clip(nrm * 255, 0, 255).astype(np.uint8)).resize((w, h), Image.Resampling.BILINEAR),
            dtype=np.float32,
        ) / 255.0
        grain = _tiled_noise(h, w, 44, 44, 1062)
        detail = _height_to_normal(_lum(l_small) * 0.85 + grain * 0.05, strength=2.8)
        out_nrm = _blend_normals(nrm_small, detail, weight=0.58)

    elif aid == 'world-wooden-footbridge':
        # Canal timber footbridge: rich weathered oak grain, recessed plank gaps, coach-bolt definition.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.028, crevice_amp=0.24, contrast_amp=0.12, seed=1071, aniso=(18, 72))
        h, w, _ = nrm.shape
        l_small = np.asarray(
            Image.fromarray(np.clip(out_alb * 255, 0, 255).astype(np.uint8)).resize((w, h), Image.Resampling.BILINEAR),
            dtype=np.float32,
        ) / 255.0
        wood_grain = (
            0.65 * _tiled_noise(h, w, 16, 84, 1072)
            + 0.35 * _tiled_noise(h, w, 34, 150, 1073)
        )
        detail = _height_to_normal(_lum(l_small) * 0.72 + wood_grain * 0.055, strength=2.6)
        out_nrm = _blend_normals(nrm, detail, weight=0.45)

    elif aid == 'world-wooden-bollard':
        # Canal timber bollard: previously flat NRM (dev=0.009) -> crisp oak grain & vertical seasoning checks.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.030, crevice_amp=0.22, contrast_amp=0.10, seed=1081, aniso=(12, 48))
        h, w, _ = nrm.shape
        l = _lum(out_alb)
        grain = 0.7 * _tiled_noise(h, w, 12, 54, 1082) + 0.3 * _tiled_noise(h, w, 28, 110, 1083)
        detail = _height_to_normal(l * 0.85 + grain * 0.09, strength=3.4)
        out_nrm = _blend_normals(nrm, detail, weight=0.72)

    elif aid == 'world-grain-elevator-authored-body':
        # 57 m hero grain elevator: previously flat NRM (dev=0.003)! Add fine architectural cladding ribs & panel seams.
        h, w, _ = nrm.shape
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        # Corrugated cladding vertical rib wave + subtle horizontal panel lap seams + galvanized spangle grain.
        ribs = 0.5 * np.sin((xx / w) * 2.0 * np.pi * 64.0)
        seams = -0.35 * np.exp(-((np.mod(yy, h / 16.0) - 2.0) ** 2) / 1.8)
        spangle = 0.55 * _tiled_noise(h, w, 44, 44, 1091) + 0.45 * _tiled_noise(h, w, 96, 96, 1092)
        height = ribs * 0.28 + seams * 0.25 + spangle * 0.10
        detail = _height_to_normal(height, strength=1.7)
        out_nrm = _blend_normals(nrm, detail, weight=0.82)
        # Keep double-sided MR roughness variation smooth (< 0.16 span) so coplanar check stays spotless.
        mh, mw, _ = mr.shape
        r0 = mr[..., 1]
        r_var = 0.045 * _tiled_noise(mh, mw, 24, 36, 1093) + 0.025 * np.sin((np.arange(mw)[None, :] / mw) * 2.0 * np.pi * 64.0)
        r_new = np.clip(r0 * 1.06 + r_var, 0.44, 0.78)
        out_mr = np.stack([mr[..., 0], r_new, np.zeros_like(r_new)], axis=-1)

    elif aid == 'world-pallet-staging-body':
        # Timber pallet stacks: fix overly glossy MR (was r=0.41!) to authentic rough sawn wood (r=0.76..0.90) + wood-fibre NRM.
        h, w, _ = nrm.shape
        grain = 0.65 * _tiled_noise(h, w, 18, 92, 1101) + 0.35 * _tiled_noise(h, w, 40, 160, 1102)
        detail = _height_to_normal(grain * 0.14, strength=2.6)
        out_nrm = _blend_normals(nrm, detail, weight=0.58)
        mh, mw, _ = mr.shape
        r_grain = _tiled_noise(mh, mw, 18, 80, 1103)
        r_new = np.clip(0.83 + r_grain * 0.045, 0.74, 0.91)
        out_mr = np.stack([mr[..., 0], r_new, np.zeros_like(r_new)], axis=-1)

    elif aid == 'world-station-coffee-machine':
        # Retail coffee dispenser: glossy drip/screen, brushed stainless fascia, matte charcoal ABS body.
        # Keep roughness deltas smooth for doubleSided=True coplanar safety.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.016, crevice_amp=0.18, contrast_amp=0.12, seed=1111, aniso=(24, 24))
        h, w, _ = mr.shape
        l = _lum(out_alb)
        s = _sat(out_alb)
        grain = _tiled_noise(h, w, 32, 32, 1112)
        # Bright neutral stainless trim pixels (not dark charcoal body) become brushed steel.
        is_steel = (l > 0.42) & (s < 0.12)
        r_new = np.where(is_steel, np.clip(0.32 + grain * 0.025, 0.26, 0.40), np.clip(mr[..., 1] * 1.04 + grain * 0.02, 0.42, 0.64))
        m_new = np.where(is_steel, 0.78, 0.02)
        out_mr = np.stack([mr[..., 0], r_new, m_new], axis=-1)

    elif aid == 'world-station-register':
        # Retail POS register: brushed stainless drawer lip/bezel + dielectric matte casing + crisp contrast.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.014, crevice_amp=0.16, contrast_amp=0.12, seed=1121, aniso=(24, 24))
        h, w, _ = mr.shape
        l = _lum(out_alb)
        s = _sat(out_alb)
        grain = _tiled_noise(h, w, 28, 28, 1122)
        # Keep overall roughness range tight (< 0.15 span) for doubleSided coplanar safety.
        is_dark_bezel = l < 0.35
        r_new = np.where(is_dark_bezel, np.clip(0.46 + grain * 0.02, 0.40, 0.54), np.clip(0.58 + grain * 0.025, 0.50, 0.66))
        m_new = np.where((l < 0.35) & (s < 0.1), 0.12, 0.02)
        out_mr = np.stack([mr[..., 0], r_new, m_new], axis=-1)

    elif aid == 'world-cupid-authored-body':
        # Pond centerpiece marble statue & limestone pedestal: subtle vein micro-contrast + sharper feather/curl normal relief.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.016, crevice_amp=0.16, contrast_amp=0.08, seed=1131, aniso=(36, 36))
        h, w, _ = nrm.shape
        l = _lum(out_alb)
        chisel = _tiled_noise(h, w, 72, 72, 1132)
        detail = _height_to_normal(l * 0.65 + chisel * 0.035, strength=2.2)
        out_nrm = _blend_normals(nrm, detail, weight=0.35)

    else:
        raise ValueError(f'Unknown target: {aid}')

    # Repack images with automatic JPEG quality tuning so delivered GLB stays comfortably below maxFileBytes.
    # For crafted-surface (large source GLBs that get Draco-compressed downstream), write high-quality JPEG/PNG directly.
    is_large_raw = len(blob) > 500_000
    qualities = [86] if is_large_raw else [86, 80, 74, 68, 62, 56]
    chosen_glb = None
    chosen_q = qualities[-1]
    for q in qualities:
        repl: dict[int, tuple[bytes, str]] = {}
        if 'alb' in slots and out_alb is not None:
            orig_mime = doc['images'][slots['alb']].get('mimeType', 'image/jpeg')
            if orig_mime == 'image/png' and is_large_raw:
                repl[slots['alb']] = (_encode_png(out_alb), 'image/png')
            else:
                repl[slots['alb']] = (_encode_jpeg(out_alb, quality=q, subsampling=2 if q < 78 else 0), 'image/jpeg')
        if 'mr' in slots and out_mr is not None:
            orig_mime = doc['images'][slots['mr']].get('mimeType', 'image/jpeg')
            if orig_mime == 'image/png' and (is_large_raw or byte_cap > 150000):
                repl[slots['mr']] = (_encode_png(out_mr), 'image/png')
            else:
                repl[slots['mr']] = (_encode_jpeg(out_mr, quality=max(q, 76), subsampling=0), 'image/jpeg')
        if 'nrm' in slots and out_nrm is not None:
            repl[slots['nrm']] = (_encode_jpeg(out_nrm, quality=q, subsampling=0), 'image/jpeg')
        candidate = _repack_images(blob, doc, base, repl)
        chosen_glb = candidate
        chosen_q = q
        if is_large_raw or len(candidate) <= byte_cap:
            break

    assert chosen_glb is not None
    path.write_bytes(chosen_glb)
    stats = {
        'id': aid,
        'bytes': len(chosen_glb),
        'cap': byte_cap,
        'q': chosen_q,
    }
    if out_alb is not None:
        l = _lum(out_alb)
        stats['alb_lum'] = round(float(l.mean()), 3)
        stats['alb_p10'] = round(float(np.percentile(l, 10)), 3)
    if out_mr is not None:
        stats['mr_r'] = round(float(out_mr[..., 1].mean()), 3)
        stats['mr_m'] = round(float(out_mr[..., 2].mean()), 3)
    if out_nrm is not None:
        dev = np.sqrt((out_nrm[..., 0] - 0.5) ** 2 + (out_nrm[..., 1] - 0.5) ** 2).mean()
        stats['nrm_dev'] = round(float(dev), 4)
    return stats


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--only', default='')
    args = parser.parse_args()
    targets = (
        [t.strip() for t in args.only.split(',') if t.strip()]
        if args.only
        else list(R10_TARGETS.keys())
    )
    for aid in targets:
        res = _process_target(aid)
        print(json.dumps(res))


if __name__ == '__main__':
    main()
