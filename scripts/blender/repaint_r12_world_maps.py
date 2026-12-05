"""Round 12 concept-art-matched PBR & normal-atlas upgrades for 19 rendered world GLBs.

Upgrades the remaining three standalone authored yard props (access node, manifest
box, wheel chock) and 16 GeneratedGeometrySurface unit atlases (core mill
machinery, flour sacks, spouting flanges/columns/crossbeams, dock bumper rubber,
factory concrete/steel, Dead Dino walls/roof, and oak/park/pine tree trunks and
canopies). Rewrites only embedded image bufferViews, preserving every vertex,
triangle, normal, UV, node, material, and bounding box byte-identically so every
runtime-contract matcher remains 100% intact.

Run standalone:
  python3 scripts/blender/repaint_r12_world_maps.py
  python3 scripts/blender/repaint_r12_world_maps.py --only=world-flour-sack-unit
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
R12_TARGETS: dict[str, tuple[pathlib.Path, int]] = {
    # Remaining standalone authored yard props (authoredTextures: true, 2/2 tex: alb + nrm)
    'world-yard-access-node-body': (WORLD_SRC / 'yard-access-node-body-authored-v2.glb', 60500),
    'world-yard-manifest-body': (WORLD_SRC / 'yard-manifest-body-authored-v2.glb', 53500),
    'world-wheel-chock-body': (WORLD_SRC / 'wheel-chock-body-authored-v2.glb', 36800),
    # Runtime-contract & GeneratedGeometrySurface unit atlases (2/2 tex: mr + nrm)
    'world-dock-bumper-rubber': (WORLD_SRC / 'dock-bumper-rubber-crafted-surface.glb', 22000),
    'world-machine-mill-unit': (WORLD_SRC / 'machine-mill-unit-crafted-surface.glb', 56000),
    'world-machine-sifter-unit': (WORLD_SRC / 'machine-sifter-unit-crafted-surface.glb', 72000),
    'world-machine-packer-unit': (WORLD_SRC / 'machine-packer-unit-crafted-surface.glb', 62000),
    'world-flour-sack-unit': (WORLD_SRC / 'flour-sack-unit-pillow-profile.glb', 37500),
    'world-spouting-flange-unit': (WORLD_SRC / 'spouting-flange-unit-crafted-surface.glb', 118000),
    'world-spouting-crossbeam-unit': (WORLD_SRC / 'spouting-crossbeam-unit-crafted-surface.glb', 92000),
    'world-spouting-column-unit': (WORLD_SRC / 'spouting-column-unit-crafted-surface.glb', 65000),
    'world-factory-concrete-unit': (
        WORLD_SRC / 'factory-concrete-unit-authored-vertex-colour-tripo-finish.glb',
        18200,
    ),
    'world-factory-steel-unit': (WORLD_SRC / 'factory-steel-unit-crafted-surface.glb', 21000),
    'world-station-wall-unit': (
        WORLD_SRC / 'station-wall-unit-authored-vertex-colour-tripo-finish.glb',
        19200,
    ),
    'world-station-roof-unit': (WORLD_SRC / 'station-roof-unit-crafted-surface.glb', 18200),
    'world-oak-trunk-unit': (WORLD_SRC / 'oak-trunk-unit-crafted-surface.glb', 69000),
    'world-oak-canopy-unit': (
        WORLD_SRC / 'oak-canopy-unit-authored-vertex-colour-tripo-finish.glb',
        28800,
    ),
    'world-park-canopy-zero-unit': (
        WORLD_SRC / 'park-canopy-zero-unit-authored-vertex-colour-tripo-finish.glb',
        30800,
    ),
    'world-pine-canopy-unit': (
        WORLD_SRC / 'pine-canopy-unit-authored-vertex-colour-tripo-finish.glb',
        31800,
    ),
}

AUTHORED_EXACT_IDS = {
    'world-yard-access-node-body',
    'world-yard-manifest-body',
    'world-wheel-chock-body',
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
    micro_amp: float = 0.020,
    crevice_amp: float = 0.18,
    contrast_amp: float = 0.08,
    seed: int = 1201,
    aniso: tuple[float, float] = (24.0, 24.0),
) -> np.ndarray:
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
    return np.stack(
        [np.ones((h, w), dtype=np.float32), np.clip(r_field, 0.04, 0.98), np.clip(m_field, 0.0, 0.95)],
        axis=-1,
    )


def _process_target(aid: str) -> dict:
    path, byte_cap = R12_TARGETS[aid]
    blob, doc, base = _load_glb(path)
    slots = _slot_indices(doc)
    alb = _read_image(blob, doc, base, slots['alb']) if 'alb' in slots else None
    mr = _read_image(blob, doc, base, slots['mr']) if 'mr' in slots else None
    nrm = _read_image(blob, doc, base, slots['nrm']) if 'nrm' in slots else None

    out_alb, out_mr, out_nrm = alb, mr, nrm

    if aid == 'world-yard-access-node-body':
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.016, crevice_amp=0.22, contrast_amp=0.09, seed=1201)
        nh, nw = nrm.shape[0], nrm.shape[1]
        l_up = _lum(_resize(out_alb, nw, nh))
        grain = _tiled_noise(nh, nw, 38, 38, 1202)
        detail = _height_to_normal(l_up * 0.65 + grain * 0.08, strength=2.6)
        out_nrm = _blend_normals(nrm, detail, weight=0.45)

    elif aid == 'world-yard-manifest-body':
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.016, crevice_amp=0.24, contrast_amp=0.09, seed=1205)
        nh, nw = nrm.shape[0], nrm.shape[1]
        l_up = _lum(_resize(out_alb, nw, nh))
        grain = _tiled_noise(nh, nw, 34, 34, 1206)
        detail = _height_to_normal(l_up * 0.60 + grain * 0.08, strength=2.4)
        out_nrm = _blend_normals(nrm, detail, weight=0.42)

    elif aid == 'world-wheel-chock-body':
        out_alb = _enhance_albedo_crevices(alb, micro_amp=0.020, crevice_amp=0.26, contrast_amp=0.08, seed=1209)
        nh, nw = nrm.shape[0], nrm.shape[1]
        pebble = _tiled_noise(nh, nw, 46, 46, 1210)
        detail = _height_to_normal(pebble * 0.14, strength=2.2)
        out_nrm = _blend_normals(nrm, detail, weight=0.35)

    elif aid == 'world-dock-bumper-rubber':
        # Heavy vulcanized black rubber dock cushion (replaces glossy r=0.53, ns=0.20).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        yy, _ = np.mgrid[0:nh, 0:nw].astype(np.float32)
        ribs = 0.50 * np.sin((yy / nh) * 2.0 * np.pi * 12.0)
        pebble = 0.65 * _tiled_noise(nh, nw, 38, 38, 1215) + 0.35 * _tiled_noise(nh, nw, 76, 76, 1216)
        detail = _height_to_normal(ribs * 0.22 + pebble * 0.14, strength=3.0)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.76)

        mh, mw = 128, 128
        scuff = _tiled_noise(mh, mw, 14, 14, 1217)
        out_mr = _make_mr(mh, mw, np.clip(0.84 + scuff * 0.04, 0.76, 0.92), np.zeros((mh, mw), dtype=np.float32))

    elif aid in ('world-machine-mill-unit', 'world-machine-sifter-unit', 'world-machine-packer-unit'):
        # Core mill cast-enamel / folded-steel machinery housings (01-machinery.png & 02-packing-logistics.png).
        # Fine hammer-tone cast orange peel + subtle folded sheet-panel seam lines; satin dielectric r=0.50.
        seed = {'world-machine-mill-unit': 1221, 'world-machine-sifter-unit': 1229, 'world-machine-packer-unit': 1237}[aid]
        nh, nw = 512, 512
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        peel = (
            0.55 * _tiled_noise(nh, nw, 42, 42, seed)
            + 0.30 * _tiled_noise(nh, nw, 96, 96, seed + 1)
            + 0.15 * _tiled_noise(nh, nw, 18, 18, seed + 2)
        )
        seam_x = -0.35 * np.exp(-((np.mod(xx, 128.0) - 2.0) ** 2) / 2.2)
        seam_y = -0.35 * np.exp(-((np.mod(yy, 128.0) - 2.0) ** 2) / 2.2)
        detail = _height_to_normal(peel * 0.16 + seam_x * 0.26 + seam_y * 0.26, strength=3.6)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.80)

        mh, mw = 256, 256
        wear = 0.65 * _tiled_noise(mh, mw, 14, 14, seed + 3) + 0.35 * _tiled_noise(mh, mw, 36, 36, seed + 4)
        base_r = 0.50 if aid != 'world-machine-sifter-unit' else 0.52
        out_mr = _make_mr(mh, mw, np.clip(base_r + wear * 0.045, 0.42, 0.62), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-flour-sack-unit':
        # Woven heavy canvas/burlap flour sacks (fixes mirror-wet r=0.19! Concept 02-packing-logistics.png).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        warp = np.sin((xx / nw) * 2.0 * np.pi * 42.0)
        weft = np.sin((yy / nh) * 2.0 * np.pi * 42.0)
        weave = 0.45 * (warp * np.cos((yy / nh) * np.pi * 42.0) + weft * np.cos((xx / nw) * np.pi * 42.0))
        slub = 0.55 * _tiled_noise(nh, nw, 22, 6, 1245) + 0.45 * _tiled_noise(nh, nw, 6, 22, 1246)
        crease = _tiled_noise(nh, nw, 8, 8, 1247)
        detail = _height_to_normal(weave * 0.16 + slub * 0.12 + crease * 0.18, strength=3.2)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.82)

        mh, mw = 128, 128
        dust = _tiled_noise(mh, mw, 12, 12, 1248)
        out_mr = _make_mr(mh, mw, np.clip(0.88 + dust * 0.04, 0.80, 0.96), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-spouting-flange-unit':
        # Machined galvanized steel pipe collar flange (fixes flat ns=0.20, adds turned machining + bolt bevels).
        nh, nw = 512, 512
        nrm_r = _resize(nrm, nw, nh)
        brush = 0.70 * _tiled_noise(nh, nw, 64, 14, 1251) + 0.30 * _tiled_noise(nh, nw, 120, 28, 1252)
        detail = _height_to_normal(brush * 0.18, strength=3.6)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.78)

        mh, mw = 256, 256
        w_mr = _tiled_noise(mh, mw, 24, 10, 1253)
        out_mr = _make_mr(mh, mw, np.clip(0.38 + w_mr * 0.045, 0.30, 0.48), np.clip(0.76 - w_mr * 0.04, 0.66, 0.84))

    elif aid in ('world-spouting-crossbeam-unit', 'world-spouting-column-unit', 'world-factory-steel-unit'):
        # Rolled painted structural steel beams & columns (fixes mirror-wet r=0.11..0.17!).
        seed = {
            'world-spouting-crossbeam-unit': 1261,
            'world-spouting-column-unit': 1269,
            'world-factory-steel-unit': 1277,
        }[aid]
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        mill_scale = 0.65 * _tiled_noise(nh, nw, 28, 10, seed) + 0.35 * _tiled_noise(nh, nw, 58, 22, seed + 1)
        detail = _height_to_normal(mill_scale * 0.15, strength=3.4)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.78)

        mh, mw = 128, 128
        w_mr = _tiled_noise(mh, mw, 16, 10, seed + 2)
        out_mr = _make_mr(mh, mw, np.clip(0.54 + w_mr * 0.045, 0.46, 0.64), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-factory-concrete-unit':
        # Poured architectural concrete plinths (fixes wet plastic r=0.30!).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        agg = (
            0.55 * _tiled_noise(nh, nw, 34, 34, 1281)
            + 0.30 * _tiled_noise(nh, nw, 74, 74, 1282)
            + 0.15 * _tiled_noise(nh, nw, 14, 14, 1283)
        )
        detail = _height_to_normal(agg * 0.18, strength=3.2)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.72)

        mh, mw = 128, 128
        w_mr = _tiled_noise(mh, mw, 14, 14, 1284)
        out_mr = _make_mr(mh, mw, np.clip(0.86 + w_mr * 0.04, 0.78, 0.94), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-station-wall-unit':
        # Dead Dino station exterior matte painted stucco / render (fixes glossy r=0.37!).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        stucco = 0.60 * _tiled_noise(nh, nw, 36, 36, 1287) + 0.40 * _tiled_noise(nh, nw, 76, 76, 1288)
        detail = _height_to_normal(stucco * 0.16, strength=3.0)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.68)

        mh, mw = 128, 128
        w_mr = _tiled_noise(mh, mw, 14, 14, 1289)
        out_mr = _make_mr(mh, mw, np.clip(0.80 + w_mr * 0.04, 0.72, 0.88), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-station-roof-unit':
        # Dead Dino station ribbed matte architectural sheet roof (fixes flat ndev=0.005 & glossy r=0.35!).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        _, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        ribs = 0.45 * np.sin((xx / nw) * 2.0 * np.pi * 16.0)
        grain = _tiled_noise(nh, nw, 32, 32, 1291)
        detail = _height_to_normal(ribs * 0.24 + grain * 0.10, strength=3.2)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.80)

        mh, mw = 128, 128
        w_mr = _tiled_noise(mh, mw, 14, 14, 1292)
        out_mr = _make_mr(mh, mw, np.clip(0.66 + w_mr * 0.04, 0.58, 0.76), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-oak-trunk-unit':
        # Deeply furrowed organic oak bark (fixes wet glossy bark r=0.32!).
        nh, nw = 512, 512
        nrm_r = _resize(nrm, nw, nh)
        bark = 0.65 * _tiled_noise(nh, nw, 18, 72, 1295) + 0.35 * _tiled_noise(nh, nw, 46, 136, 1296)
        detail = _height_to_normal(bark * 0.24, strength=3.6)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.58)

        mh, mw = 256, 256
        w_mr = _tiled_noise(mh, mw, 16, 40, 1297)
        out_mr = _make_mr(mh, mw, np.clip(0.88 + w_mr * 0.04, 0.80, 0.96), np.zeros((mh, mw), dtype=np.float32))

    elif aid in ('world-oak-canopy-unit', 'world-park-canopy-zero-unit', 'world-pine-canopy-unit'):
        # Matte organic deciduous/pine foliage clusters (fixes glossy plastic leaves r=0.39..0.45!).
        seed = {
            'world-oak-canopy-unit': 1301,
            'world-park-canopy-zero-unit': 1307,
            'world-pine-canopy-unit': 1313,
        }[aid]
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        leaves = 0.60 * _tiled_noise(nh, nw, 40, 40, seed) + 0.40 * _tiled_noise(nh, nw, 84, 84, seed + 1)
        detail = _height_to_normal(leaves * 0.20, strength=3.2)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.64)

        mh, mw = 128, 128
        w_mr = _tiled_noise(mh, mw, 18, 18, seed + 2)
        out_mr = _make_mr(mh, mw, np.clip(0.78 + w_mr * 0.045, 0.70, 0.88), np.zeros((mh, mw), dtype=np.float32))

    else:
        raise ValueError(f'Unknown target: {aid}')

    is_authored_exact = aid in AUTHORED_EXACT_IDS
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
    ids = [s.strip() for s in args.only.split(',') if s.strip()] if args.only else list(R12_TARGETS)
    for aid in ids:
        res = _process_target(aid)
        print(
            f"{res['id']:34s} | {res['bytes']:7d}/{res['cap']:7d} B (q={res['q']}) "
            f"| nrm_dev={res['nrm_dev']:.4f} mr_r={res['mr_r']:.3f} mr_m={res['mr_m']:.3f}"
        )


if __name__ == '__main__':
    main()
