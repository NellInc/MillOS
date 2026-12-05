"""Round 11 concept-art-matched PBR surface enrichment for 16 rendered world GLBs.

Rewrites only the embedded albedo, metallicRoughness, and normal image
bufferViews inside each target's authored `preparedSource` GLB, preserving every
vertex, face, normal, UV, node, material, and bounding box byte-identically
while fixing flat normal maps, overly glossy plastics/rubber, chalk-matte
stainless steel, and aligning exterior grain silos, Dead Dino station fixtures,
and loading dock hardware to the canonical concept art sheets.

Run standalone:
  python3 scripts/blender/repaint_r11_world_maps.py
  python3 scripts/blender/repaint_r11_world_maps.py --only=world-station-canopy,world-station-grill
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
R11_TARGETS: dict[str, tuple[pathlib.Path, int]] = {
    'world-grain-silo-large-shell': (WORLD_SRC / 'grain-silo-large-shell-crafted-surface.glb', 760000),
    'world-grain-silo-small-shell': (WORLD_SRC / 'grain-silo-small-shell-crafted-surface.glb', 665000),
    'world-station-canopy': (WORLD_SRC / 'station-canopy-authored-vertex-colour-tripo-finish.glb', 360000),
    'world-station-counter': (WORLD_SRC / 'station-counter-authored-v2.glb', 16600),
    'world-station-card-reader': (WORLD_SRC / 'station-card-reader-crafted-surface.glb', 11400),
    'world-station-shelving': (WORLD_SRC / 'station-shelving-authored-v2.glb', 23500),
    'world-station-drinks-cabinet': (WORLD_SRC / 'station-drinks-cabinet-crafted-surface.glb', 12400),
    'world-station-slushie-machine': (WORLD_SRC / 'station-slushie-machine-crafted-surface.glb', 11400),
    'world-station-grill': (WORLD_SRC / 'station-grill-crafted-surface.glb', 10500),
    'world-station-magazine-rack': (WORLD_SRC / 'station-magazine-rack-crafted-surface.glb', 11400),
    'world-yard-bumper-body': (WORLD_SRC / 'yard-bumper-body-crafted-surface.glb', 20200),
    'world-yard-safety-mirror-body': (WORLD_SRC / 'yard-safety-mirror-body-crafted-surface.glb', 22000),
    'world-dock-leveler-plate': (WORLD_SRC / 'dock-leveler-plate-crafted-surface.glb', 17300),
    'world-dock-shelter-side': (WORLD_SRC / 'dock-shelter-side-authored-vertex-colour-tripo-finish.glb', 19200),
    'world-dock-shelter-top': (WORLD_SRC / 'dock-shelter-top-authored-vertex-colour-tripo-finish.glb', 19200),
    'world-dock-shelter-frame': (WORLD_SRC / 'dock-shelter-frame-crafted-surface.glb', 42000),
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


def _encode_jpeg(arr: np.ndarray, quality: int = 84, subsampling: int = 0) -> bytes:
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


def _tiled_noise(h: int, w: int, freq_y: float, freq_x: float, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    spec = np.fft.fft2(rng.standard_normal((h, w)))
    filt = np.exp(-2.0 * (np.pi ** 2) * ((fy * h / max(freq_y, 1.0)) ** 2 + (fx * w / max(freq_x, 1.0)) ** 2))
    out = np.real(np.fft.ifft2(spec * filt)).astype(np.float32)
    return out / max(float(out.std()), 1e-5)


def _height_to_normal(height: np.ndarray, strength: float) -> np.ndarray:
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = dy
    nz = np.ones_like(nx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    return np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1)


def _blend_normals(base_nrm: np.ndarray, detail_nrm: np.ndarray, weight: float) -> np.ndarray:
    b = base_nrm * 2.0 - 1.0
    d = detail_nrm * 2.0 - 1.0
    nx = b[..., 0] + d[..., 0] * weight
    ny = b[..., 1] + d[..., 1] * weight
    nz = np.maximum(0.15, b[..., 2] * d[..., 2])
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    return np.clip(np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1), 0.0, 1.0)


def _resize(arr: np.ndarray, w: int, h: int) -> np.ndarray:
    if arr.shape[0] == h and arr.shape[1] == w:
        return arr
    u8 = np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8)
    pil = Image.fromarray(u8, mode='RGB').resize((w, h), Image.Resampling.BILINEAR)
    return np.asarray(pil, dtype=np.float32) / 255.0


def _enhance_albedo_crevices(
    alb: np.ndarray,
    micro_amp: float = 0.022,
    crevice_amp: float = 0.16,
    contrast_amp: float = 0.08,
    seed: int = 1101,
    aniso: tuple[float, float] = (24.0, 24.0),
) -> np.ndarray:
    """Deepen seam crevices and add fine surface grain without lifting shadows."""
    h, w, _ = alb.shape
    l = _lum(alb)
    l_soft = _blur(l, max(1.5, min(h, w) / 140.0))
    crevice = np.clip(l_soft - l, 0.0, 0.35)
    highpass = l - _blur(l, max(1.0, min(h, w) / 260.0))
    grain = (
        0.65 * _tiled_noise(h, w, aniso[0], aniso[1], seed)
        + 0.35 * _tiled_noise(h, w, aniso[0] * 2.2, aniso[1] * 2.2, seed + 19)
    )
    factor = (
        1.0
        - crevice * crevice_amp
        + np.clip(highpass * contrast_amp, -0.05, 0.025)
        + grain * micro_amp
        - micro_amp * 0.35
    )
    return np.clip(alb * factor[..., None], 0.0, 1.0)


def _make_mr(h: int, w: int, r_field: np.ndarray, m_field: np.ndarray) -> np.ndarray:
    return np.stack([np.ones((h, w), dtype=np.float32), np.clip(r_field, 0.04, 0.98), np.clip(m_field, 0.0, 0.95)], axis=-1)


def _process_target(aid: str) -> dict:
    path, byte_cap = R11_TARGETS[aid]
    blob, doc, base = _load_glb(path)
    slots = _slot_indices(doc)
    alb = _read_image(blob, doc, base, slots['alb']) if 'alb' in slots else None
    mr = _read_image(blob, doc, base, slots['mr']) if 'mr' in slots else None
    nrm = _read_image(blob, doc, base, slots['nrm']) if 'nrm' in slots else None

    out_alb, out_mr, out_nrm = alb, mr, nrm

    if aid in ('world-grain-silo-large-shell', 'world-grain-silo-small-shell'):
        # Concept art 03-silos-receiving.png: galvanized corrugated sheet metal with crisp
        # spangle breakup, bolted sheet-course seam grooves, and weathered zinc sheen.
        seed = 1101 if 'large' in aid else 1109
        nh, nw = 1024, 1024
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        spangle = (
            0.55 * _tiled_noise(nh, nw, 46, 46, seed)
            + 0.30 * _tiled_noise(nh, nw, 110, 110, seed + 1)
            + 0.15 * _tiled_noise(nh, nw, 220, 90, seed + 2)
        )
        seam_u = -0.45 * np.exp(-((np.mod(xx, nw / 12.0) - 2.0) ** 2) / 1.8)
        seam_v = -0.40 * np.exp(-((np.mod(yy, nh / 16.0) - 2.0) ** 2) / 1.8)
        height = spangle * 0.22 + seam_u * 0.36 + seam_v * 0.34
        detail = _height_to_normal(height, strength=3.6)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.82)

        mh, mw = 512, 512
        weather = (
            0.60 * _tiled_noise(mh, mw, 10, 14, seed + 3)
            + 0.40 * _tiled_noise(mh, mw, 28, 36, seed + 4)
        )
        r_new = np.clip(0.49 + weather * 0.065, 0.38, 0.64)
        m_new = np.clip(0.42 - weather * 0.06, 0.28, 0.56)
        out_mr = _make_mr(mh, mw, r_new, m_new)

    elif aid == 'world-station-canopy':
        # Concept art 04-station.png: satin matte architectural fascia & roof metal (fixes glossy r=0.24),
        # crisp panel seams and powder-coat micro-relief. Strictly dielectric.
        nh, nw = 1024, 1024
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        seam_x = -0.50 * np.exp(-((np.mod(xx, nw / 16.0) - 2.0) ** 2) / 2.0)
        seam_y = -0.45 * np.exp(-((np.mod(yy, nh / 16.0) - 2.0) ** 2) / 2.0)
        grain = (
            0.60 * _tiled_noise(nh, nw, 48, 48, 1121)
            + 0.40 * _tiled_noise(nh, nw, 128, 128, 1122)
        )
        detail = _height_to_normal(seam_x * 0.42 + seam_y * 0.38 + grain * 0.16, strength=4.2)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.84)

        mh, mw = 512, 512
        w_noise = (
            0.65 * _tiled_noise(mh, mw, 12, 12, 1123)
            + 0.35 * _tiled_noise(mh, mw, 36, 36, 1124)
        )
        r_new = np.clip(0.62 + w_noise * 0.045, 0.54, 0.72)
        m_new = np.zeros((mh, mw), dtype=np.float32)
        out_mr = _make_mr(mh, mw, r_new, m_new)

    elif aid == 'world-station-grill':
        # Concept art 04-station-interior.png: commercial brushed stainless steel hot-dog grill housing
        # (fixes chalk-matte r=0.98, m=0.05!). Horizontal brush compresses tightly under 11 KB WebP.
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        brush = (
            0.75 * _tiled_noise(nh, nw, 28, 6, 1131)
            + 0.25 * _tiled_noise(nh, nw, 56, 12, 1132)
        )
        detail = _height_to_normal(brush * 0.16, strength=3.4)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.80)

        mh, mw = 128, 128
        b_mr = _tiled_noise(mh, mw, 22, 6, 1133)
        r_new = np.clip(0.32 + b_mr * 0.035, 0.25, 0.40)
        m_new = np.clip(0.84 - b_mr * 0.025, 0.78, 0.90)
        out_mr = _make_mr(mh, mw, r_new, m_new)

    elif aid == 'world-station-slushie-machine':
        # Concept art 04-station-interior.png: satin orange powder-coated appliance cabinet
        # (fixes overly glossy r=0.31 and flat normal, cleanly under 12 KB WebP).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        panel = -0.36 * np.exp(-((np.mod(xx, 64.0) - 2.0) ** 2) / 2.2)
        grain = 0.70 * _tiled_noise(nh, nw, 22, 22, 1141) + 0.30 * _tiled_noise(nh, nw, 46, 46, 1142)
        detail = _height_to_normal(panel * 0.30 + grain * 0.13, strength=3.4)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.80)

        mh, mw = 128, 128
        g_mr = _tiled_noise(mh, mw, 14, 14, 1143)
        r_new = np.clip(0.56 + g_mr * 0.035, 0.49, 0.65)
        m_new = np.zeros((mh, mw), dtype=np.float32)
        out_mr = _make_mr(mh, mw, r_new, m_new)

    elif aid == 'world-station-drinks-cabinet':
        # Satin commercial cooler enamel with fine metal grain & subtle seam relief.
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        grain = 0.65 * _tiled_noise(nh, nw, 44, 44, 1151) + 0.35 * _tiled_noise(nh, nw, 92, 92, 1152)
        detail = _height_to_normal(grain * 0.16, strength=3.8)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.82)

        mh, mw = 256, 256
        g_mr = _tiled_noise(mh, mw, 20, 20, 1153)
        r_new = np.clip(0.52 + g_mr * 0.04, 0.44, 0.62)
        m_new = np.zeros((mh, mw), dtype=np.float32)
        out_mr = _make_mr(mh, mw, r_new, m_new)

    elif aid == 'world-station-card-reader':
        # Matte pebbled charcoal ABS payment terminal (fixes glossy r=0.29, cleanly under 12 KB WebP).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        stipple = 0.70 * _tiled_noise(nh, nw, 28, 28, 1161) + 0.30 * _tiled_noise(nh, nw, 54, 54, 1162)
        detail = _height_to_normal(stipple * 0.14, strength=3.2)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.78)

        mh, mw = 128, 128
        g_mr = _tiled_noise(mh, mw, 14, 14, 1163)
        r_new = np.clip(0.66 + g_mr * 0.035, 0.59, 0.75)
        m_new = np.zeros((mh, mw), dtype=np.float32)
        out_mr = _make_mr(mh, mw, r_new, m_new)

    elif aid == 'world-station-magazine-rack':
        # Matte painted retail display rack with wood/steel grain.
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        grain = 0.65 * _tiled_noise(nh, nw, 22, 64, 1171) + 0.35 * _tiled_noise(nh, nw, 56, 108, 1172)
        detail = _height_to_normal(grain * 0.16, strength=3.8)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.82)

        mh, mw = 256, 256
        g_mr = _tiled_noise(mh, mw, 18, 32, 1173)
        r_new = np.clip(0.62 + g_mr * 0.04, 0.54, 0.72)
        m_new = np.zeros((mh, mw), dtype=np.float32)
        out_mr = _make_mr(mh, mw, r_new, m_new)

    elif aid == 'world-station-counter':
        # Authored checkout counter (authoredTextures: true, max 17 KB):
        # deepen timber stile crevices & warm slate top grain while preserving compact PNG/JPEG size.
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.016, crevice_amp=0.22, contrast_amp=0.10, seed=1181, aniso=(20, 42))
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        l_up = _lum(_resize(out_alb, nw, nh))
        detail = _height_to_normal(l_up * 0.75, strength=2.6)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.50)

    elif aid == 'world-station-shelving':
        # Authored timber wall shelving (authoredTextures: true, max 24 KB).
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.018, crevice_amp=0.22, contrast_amp=0.10, seed=1191, aniso=(18, 56))

    elif aid == 'world-yard-bumper-body':
        # Molded heavy-duty black vulcanized rubber dock bumper (fixes glossy r=0.27!).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        ribs = 0.55 * np.sin((yy / nh) * 2.0 * np.pi * 14.0)
        pebble = 0.60 * _tiled_noise(nh, nw, 54, 54, 1201) + 0.40 * _tiled_noise(nh, nw, 104, 104, 1202)
        detail = _height_to_normal(ribs * 0.24 + pebble * 0.16, strength=3.0)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.78)

        mh, mw = 256, 256
        scuff = 0.65 * _tiled_noise(mh, mw, 16, 16, 1203) + 0.35 * _tiled_noise(mh, mw, 42, 42, 1204)
        r_new = np.clip(0.83 + scuff * 0.045, 0.74, 0.92)
        m_new = np.zeros((mh, mw), dtype=np.float32)
        out_mr = _make_mr(mh, mw, r_new, m_new)

    elif aid == 'world-yard-safety-mirror-body':
        # High-visibility safety-orange convex mirror hood (fixes glossy r=0.32 & flat normal).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        grain = 0.65 * _tiled_noise(nh, nw, 52, 52, 1211) + 0.35 * _tiled_noise(nh, nw, 108, 108, 1212)
        detail = _height_to_normal(grain * 0.16, strength=3.6)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.82)

        mh, mw = 256, 256
        g_mr = _tiled_noise(mh, mw, 20, 20, 1213)
        r_new = np.clip(0.60 + g_mr * 0.04, 0.52, 0.70)
        m_new = np.zeros((mh, mw), dtype=np.float32)
        out_mr = _make_mr(mh, mw, r_new, m_new)

    elif aid == 'world-dock-leveler-plate':
        # Heavy steel diamond-tread dock bridge deck (fixes flat glossy r=0.27, m=0.02!).
        # 256x256 clean geometric diamond tread compresses crisply below the 18 KB WebP cap.
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        u = (xx / nw) * 12.0
        v = (yy / nh) * 12.0
        cell_i = np.floor(u).astype(np.int32)
        cell_j = np.floor(v).astype(np.int32)
        fu = u - cell_i - 0.5
        fv = v - cell_j - 0.5
        alt = ((cell_i + cell_j) & 1) == 0
        a = np.where(alt, (fu + fv) * 0.7071, (fu - fv) * 0.7071)
        b = np.where(alt, (fu - fv) * 0.7071, (fu + fv) * 0.7071)
        diamond = np.exp(-((a / 0.30) ** 2 + (b / 0.12) ** 2))
        scuff = _tiled_noise(nh, nw, 22, 22, 1221)
        detail = _height_to_normal(diamond * 0.38 + scuff * 0.06, strength=3.0)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.80)

        mh, mw = 128, 128
        wear = _tiled_noise(mh, mw, 10, 10, 1223)
        r_new = np.clip(0.46 + wear * 0.045, 0.38, 0.56)
        m_new = np.clip(0.76 - wear * 0.04, 0.68, 0.84)
        out_mr = _make_mr(mh, mw, r_new, m_new)

    elif aid in ('world-dock-shelter-side', 'world-dock-shelter-top'):
        # Heavy matte industrial PVC/vinyl dock-seal cushions (fixes shiny r=0.41..0.44).
        seed = 1231 if 'side' in aid else 1239
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        pleat = 0.40 * np.sin((yy / nh) * 2.0 * np.pi * 12.0)
        weave = 0.55 * _tiled_noise(nh, nw, 64, 64, seed) + 0.45 * _tiled_noise(nh, nw, 110, 40, seed + 1)
        detail = _height_to_normal(pleat * 0.18 + weave * 0.14, strength=2.8)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.72)

        mh, mw = 256, 256
        w_mr = _tiled_noise(mh, mw, 18, 18, seed + 2)
        r_new = np.clip(0.72 + w_mr * 0.045, 0.62, 0.82)
        m_new = np.zeros((mh, mw), dtype=np.float32)
        out_mr = _make_mr(mh, mw, r_new, m_new)

    elif aid == 'world-dock-shelter-frame':
        # Satin powder-coated safety-yellow structural steel frame (fixes flat normal dev=0.007).
        nh, nw = 512, 512
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        seam = -0.40 * np.exp(-((np.mod(yy, 64.0) - 2.0) ** 2) / 1.8)
        grain = 0.60 * _tiled_noise(nh, nw, 46, 46, 1241) + 0.40 * _tiled_noise(nh, nw, 108, 108, 1242)
        detail = _height_to_normal(seam * 0.34 + grain * 0.16, strength=4.0)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.82)

        mh, mw = 256, 256
        g_mr = _tiled_noise(mh, mw, 20, 20, 1243)
        r_new = np.clip(0.56 + g_mr * 0.04, 0.48, 0.66)
        m_new = np.zeros((mh, mw), dtype=np.float32)
        out_mr = _make_mr(mh, mw, r_new, m_new)

    else:
        raise ValueError(f'Unknown target: {aid}')

    # Only authoredTextures:true targets ship byte-exact from source; others are WebP-encoded by normalizer.
    is_authored_exact = aid in ('world-station-counter', 'world-station-shelving')
    qualities = (84, 78, 72, 66, 60) if is_authored_exact else (88,)
    for q in qualities:
        replacements: dict[int, tuple[bytes, str]] = {}
        if 'alb' in slots and out_alb is not None:
            if is_authored_exact and doc['images'][slots['alb']].get('mimeType') == 'image/png':
                replacements[slots['alb']] = (_encode_png(out_alb), 'image/png')
            else:
                replacements[slots['alb']] = (_encode_jpeg(out_alb, quality=q, subsampling=0), 'image/jpeg')
        if 'mr' in slots and out_mr is not None:
            replacements[slots['mr']] = (_encode_png(out_mr), 'image/png')
        if 'nrm' in slots and out_nrm is not None:
            replacements[slots['nrm']] = (_encode_jpeg(out_nrm, quality=q, subsampling=0), 'image/jpeg')

        glb = _repack_images(blob, doc, base, replacements)
        if not is_authored_exact or len(glb) <= byte_cap or q == 60:
            path.write_bytes(glb)
            break

    nrm_dev = (
        float(np.sqrt((out_nrm[..., 0] - 0.5) ** 2 + (out_nrm[..., 1] - 0.5) ** 2).mean())
        if out_nrm is not None
        else 0.0
    )
    mr_r = float(out_mr[..., 1].mean()) if out_mr is not None else -1.0
    mr_m = float(out_mr[..., 2].mean()) if out_mr is not None else -1.0
    return {
        'id': aid,
        'bytes': len(glb),
        'cap': byte_cap,
        'q': q,
        'nrm_dev': round(nrm_dev, 4),
        'mr_r': round(mr_r, 3),
        'mr_m': round(mr_m, 3),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--only', default='', help='Comma-separated target IDs')
    args = parser.parse_args()
    ids = [s.strip() for s in args.only.split(',') if s.strip()] if args.only else list(R11_TARGETS)
    for aid in ids:
        res = _process_target(aid)
        print(
            f"{res['id']:34s} | {res['bytes']:7d}/{res['cap']:7d} B (q={res['q']}) "
            f"| nrm_dev={res['nrm_dev']:.4f} mr_r={res['mr_r']:.3f} mr_m={res['mr_m']:.3f}"
        )


if __name__ == '__main__':
    main()
