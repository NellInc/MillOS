"""Round 13 concept-art-matched PBR & normal-atlas upgrades for the final 18 modifiable rendered world GLBs.

Completes 100% coverage of all non-pinned, rendered GLBs in MillOS:
- Parkland, birch, and pine tree trunks & canopies (6): fixes glossy/metallic bark
  (birch m=0.47, pine r=0.44) and mirror-wet birch leaves (r=0.18 -> 0.78).
- Fleet & logistics (3): truck cab satin enamel, ribbed box trailer panels, and
  micro-grained powder-coat/cast-iron relief on forklift-chassis-unit (preserving
  all authored panel seams and exact triangle correspondence with forklift.glb).
- Industrial & perimeter infrastructure (7): production galvanized grain silo shell
  (corrugated zinc spangle r=0.42, m=0.78), painted dark-steel perimeter fence posts
  and rails (fixing m=0.47 and m=0.86), grain-elevator & conveyor-bridge steel
  cladding and walkway (fixing m=0.37 and m=0.67), Dead Dino pylon pole and cream
  enamel cabinet (fixing m=0.77 and m=0.16).
- Heritage & urban masonry (2): Victorian brick railway tunnel portal (fixing glossy
  r=0.40 -> 0.86) and near-horizon city masonry (fixing wet r=0.31 -> 0.84).

Rewrites only embedded image bufferViews, preserving every vertex, triangle, normal,
UV, node, material, and bounding box byte-identically.

Run standalone:
  python3 scripts/blender/repaint_r13_world_maps.py
  python3 scripts/blender/repaint_r13_world_maps.py --only=world-machine-silo-unit
"""
from __future__ import annotations

import argparse
import io
import json
import pathlib
import struct
import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
WORLD_SRC = ROOT / 'assets/source/models/world'

# Target ID -> (preparedSource path, delivered maxFileBytes safety budget)
R13_TARGETS: dict[str, tuple[pathlib.Path, int]] = {
    # Trees (6)
    'world-park-trunk-unit': (WORLD_SRC / 'park-trunk-unit-crafted-surface.glb', 65000),
    'world-park-canopy-one-unit': (
        WORLD_SRC / 'park-canopy-one-unit-authored-vertex-colour-tripo-finish.glb',
        28500,
    ),
    'world-park-canopy-two-unit': (
        WORLD_SRC / 'park-canopy-two-unit-authored-vertex-colour-tripo-finish.glb',
        29500,
    ),
    'world-birch-trunk-unit': (WORLD_SRC / 'birch-trunk-unit-crafted-surface.glb', 63000),
    'world-birch-canopy-unit': (
        WORLD_SRC / 'birch-canopy-unit-authored-vertex-colour-tripo-finish.glb',
        31500,
    ),
    'world-pine-trunk-unit': (WORLD_SRC / 'pine-trunk-unit-crafted-surface.glb', 88000),
    # Vehicles & Fleet (3)
    'world-forklift-chassis-unit': (WORLD_SRC / 'forklift-chassis-unit-authored-v2.glb', 385000),
    'world-truck-cab-unit': (WORLD_SRC / 'truck-cab-unit-crafted-surface.glb', 142000),
    'world-truck-trailer-unit': (WORLD_SRC / 'truck-trailer-unit-crafted-surface.glb', 144000),
    # Industrial & Perimeter Infrastructure (7)
    'world-machine-silo-unit': (WORLD_SRC / 'machine-silo-unit-crafted-surface.glb', 2200000),
    'world-fence-post-unit': (WORLD_SRC / 'fence-post-unit-crafted-surface.glb', 19800),
    'world-fence-rail-unit': (WORLD_SRC / 'fence-rail-unit-crafted-surface.glb', 13200),
    'world-bridge-housing-unit': (WORLD_SRC / 'bridge-housing-unit-crafted-surface.glb', 21800),
    'world-bridge-support-unit': (WORLD_SRC / 'bridge-support-unit-crafted-surface.glb', 18000),
    'world-station-sign-pole-unit': (WORLD_SRC / 'station-sign-pole-unit-crafted-surface.glb', 98000),
    'world-station-sign-cabinet-unit': (
        WORLD_SRC / 'station-sign-cabinet-unit-crafted-surface.glb',
        19800,
    ),
    # Heritage & Urban Masonry (2)
    'world-victorian-portal-unit': (WORLD_SRC / 'victorian-portal-unit-crafted-surface.glb', 52000),
    'world-city-masonry-unit': (
        WORLD_SRC / 'city-masonry-unit-authored-vertex-colour-tripo-finish.glb',
        19000,
    ),
}

AUTHORED_EXACT_IDS = {'world-forklift-chassis-unit'}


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


def _make_mr(h: int, w: int, r_field: np.ndarray, m_field: np.ndarray) -> np.ndarray:
    return np.stack(
        [np.ones((h, w), dtype=np.float32), np.clip(r_field, 0.04, 0.98), np.clip(m_field, 0.0, 0.95)],
        axis=-1,
    )


def _process_target(aid: str) -> dict:
    path, byte_cap = R13_TARGETS[aid]
    blob, doc, base = _load_glb(path)
    slots = _slot_indices(doc)
    mr = _read_image(blob, doc, base, slots['mr']) if 'mr' in slots else None
    nrm = _read_image(blob, doc, base, slots['nrm']) if 'nrm' in slots else None

    out_mr, out_nrm = mr, nrm

    if aid == 'world-park-trunk-unit':
        nh, nw = 512, 512
        nrm_r = _resize(nrm, nw, nh)
        bark = 0.65 * _tiled_noise(nh, nw, 20, 74, 1321) + 0.35 * _tiled_noise(nh, nw, 48, 138, 1322)
        detail = _height_to_normal(bark * 0.24, strength=3.6)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.58)
        mh, mw = 256, 256
        w_mr = _tiled_noise(mh, mw, 16, 42, 1323)
        out_mr = _make_mr(mh, mw, np.clip(0.88 + w_mr * 0.04, 0.80, 0.96), np.zeros((mh, mw), dtype=np.float32))

    elif aid in ('world-park-canopy-one-unit', 'world-park-canopy-two-unit', 'world-birch-canopy-unit'):
        seed = {
            'world-park-canopy-one-unit': 1331,
            'world-park-canopy-two-unit': 1337,
            'world-birch-canopy-unit': 1343,
        }[aid]
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        freq = 48 if aid == 'world-birch-canopy-unit' else 40
        leaves = 0.60 * _tiled_noise(nh, nw, freq, freq, seed) + 0.40 * _tiled_noise(nh, nw, freq * 2, freq * 2, seed + 1)
        detail = _height_to_normal(leaves * 0.20, strength=3.2)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.64)
        mh, mw = 128, 128
        w_mr = _tiled_noise(mh, mw, 18, 18, seed + 2)
        out_mr = _make_mr(mh, mw, np.clip(0.78 + w_mr * 0.045, 0.70, 0.88), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-birch-trunk-unit':
        # Papery white birch bark with characteristic horizontal dark lenticels (fixes m=0.47!).
        nh, nw = 512, 512
        nrm_r = _resize(nrm, nw, nh)
        lenticels = 0.68 * _tiled_noise(nh, nw, 88, 16, 1351) + 0.32 * _tiled_noise(nh, nw, 150, 34, 1352)
        detail = _height_to_normal(lenticels * 0.22, strength=3.5)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.60)
        mh, mw = 256, 256
        w_mr = _tiled_noise(mh, mw, 48, 14, 1353)
        out_mr = _make_mr(mh, mw, np.clip(0.84 + w_mr * 0.045, 0.76, 0.93), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-pine-trunk-unit':
        # Scaly furrowed conifer bark (fixes glossy r=0.44!).
        nh, nw = 512, 512
        nrm_r = _resize(nrm, nw, nh)
        plates = 0.55 * _tiled_noise(nh, nw, 32, 64, 1361) + 0.45 * _tiled_noise(nh, nw, 70, 124, 1362)
        detail = _height_to_normal(plates * 0.24, strength=3.6)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.60)
        mh, mw = 256, 256
        w_mr = _tiled_noise(mh, mw, 24, 42, 1363)
        out_mr = _make_mr(mh, mw, np.clip(0.88 + w_mr * 0.04, 0.80, 0.96), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-forklift-chassis-unit':
        # Preserve every authored panel seam pixel in the 1024x1024 normal map and
        # add restrained industrial powder-coat / cast-iron micro-grain across flat plates.
        nh, nw = nrm.shape[0], nrm.shape[1]
        seam_mask = np.clip(
            1.0 - np.sqrt((nrm[..., 0] - 0.5) ** 2 + (nrm[..., 1] - 0.5) ** 2) * 14.0,
            0.0,
            1.0,
        )
        peel = (
            0.55 * _tiled_noise(nh, nw, 92, 92, 1371)
            + 0.30 * _tiled_noise(nh, nw, 196, 196, 1372)
            + 0.15 * _tiled_noise(nh, nw, 42, 42, 1373)
        )
        detail = _height_to_normal(peel * 0.11, strength=2.6)
        blended = _blend_normals(nrm, detail, weight=0.42)
        out_nrm = nrm * (1.0 - seam_mask[..., None]) + blended * seam_mask[..., None]

    elif aid == 'world-truck-cab-unit':
        # Automotive satin-gloss painted steel truck cab (clean panel seams & fine coat).
        nh, nw = 512, 512
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        peel = 0.65 * _tiled_noise(nh, nw, 64, 64, 1381) + 0.35 * _tiled_noise(nh, nw, 128, 128, 1382)
        seam_x = -0.32 * np.exp(-((np.mod(xx, 128.0) - 2.0) ** 2) / 2.0)
        seam_y = -0.32 * np.exp(-((np.mod(yy, 128.0) - 2.0) ** 2) / 2.0)
        detail = _height_to_normal(peel * 0.11 + seam_x * 0.24 + seam_y * 0.24, strength=3.4)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.76)
        mh, mw = 256, 256
        wear = _tiled_noise(mh, mw, 18, 18, 1383)
        out_mr = _make_mr(mh, mw, np.clip(0.38 + wear * 0.04, 0.30, 0.48), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-truck-trailer-unit':
        # Painted aluminium/steel box trailer with crisp vertical corrugation seams.
        nh, nw = 512, 512
        nrm_r = _resize(nrm, nw, nh)
        _, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        ribs = 0.48 * np.sin((xx / nw) * 2.0 * np.pi * 24.0)
        grain = 0.65 * _tiled_noise(nh, nw, 46, 46, 1391) + 0.35 * _tiled_noise(nh, nw, 96, 96, 1392)
        detail = _height_to_normal(ribs * 0.22 + grain * 0.12, strength=3.4)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.80)
        mh, mw = 256, 256
        wear = _tiled_noise(mh, mw, 16, 24, 1393)
        out_mr = _make_mr(mh, mw, np.clip(0.50 + wear * 0.045, 0.42, 0.60), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-machine-silo-unit':
        # Corrugated galvanized production grain silo shell (03-silos-receiving.png):
        # crisp horizontal corrugations, vertical bolted panel seams, brushed zinc spangle.
        nh, nw = 512, 512
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        corrug = 0.55 * np.sin((yy / nh) * 2.0 * np.pi * 32.0)
        v_seam = -0.40 * np.exp(-((np.mod(xx, 64.0) - 2.0) ** 2) / 1.8)
        spangle = 0.60 * _tiled_noise(nh, nw, 48, 48, 1401) + 0.40 * _tiled_noise(nh, nw, 108, 108, 1402)
        detail = _height_to_normal(corrug * 0.26 + v_seam * 0.24 + spangle * 0.14, strength=3.8)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.82)
        mh, mw = 256, 256
        zinc = 0.65 * _tiled_noise(mh, mw, 26, 26, 1403) + 0.35 * _tiled_noise(mh, mw, 64, 64, 1404)
        out_mr = _make_mr(
            mh,
            mw,
            np.clip(0.42 + zinc * 0.05, 0.33, 0.54),
            np.clip(0.78 - zinc * 0.04, 0.68, 0.86),
        )

    elif aid in ('world-fence-post-unit', 'world-fence-rail-unit'):
        # Painted slate-blue structural steel perimeter fence (fixes m=0.47 & m=0.86!).
        is_post = aid == 'world-fence-post-unit'
        seed = 1411 if is_post else 1417
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        fy, fx = (12, 34) if is_post else (34, 12)
        drawn = 0.65 * _tiled_noise(nh, nw, fy, fx, seed) + 0.35 * _tiled_noise(nh, nw, fy * 2, fx * 2, seed + 1)
        detail = _height_to_normal(drawn * 0.16, strength=3.2)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.76)
        mh, mw = 128, 128
        wear = _tiled_noise(mh, mw, 16, 16, seed + 2)
        out_mr = _make_mr(mh, mw, np.clip(0.62 + wear * 0.045, 0.54, 0.72), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-bridge-housing-unit':
        # Industrial ribbed cladding for grain elevator headhouse & enclosed conveyor gallery (fixes m=0.37!).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        _, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        ribs = 0.45 * np.sin((xx / nw) * 2.0 * np.pi * 16.0)
        grain = _tiled_noise(nh, nw, 34, 34, 1423)
        detail = _height_to_normal(ribs * 0.22 + grain * 0.12, strength=3.4)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.78)
        mh, mw = 128, 128
        wear = _tiled_noise(mh, mw, 16, 16, 1424)
        out_mr = _make_mr(mh, mw, np.clip(0.56 + wear * 0.045, 0.48, 0.66), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-bridge-support-unit':
        # Conveyor bridge steel walkway & structural girder deck (fixes m=0.67!).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        tread = 0.40 * np.sin(((xx + yy) / nw) * 2.0 * np.pi * 18.0) * np.sin(((xx - yy) / nw) * 2.0 * np.pi * 18.0)
        grain = _tiled_noise(nh, nw, 32, 32, 1429)
        detail = _height_to_normal(tread * 0.20 + grain * 0.14, strength=3.2)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.78)
        mh, mw = 128, 128
        wear = _tiled_noise(mh, mw, 16, 16, 1430)
        out_mr = _make_mr(mh, mw, np.clip(0.52 + wear * 0.045, 0.44, 0.62), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-station-sign-pole-unit':
        # Dead Dino verge pylon painted steel pole (fixes m=0.77!).
        nh, nw = 512, 512
        nrm_r = _resize(nrm, nw, nh)
        brush = 0.65 * _tiled_noise(nh, nw, 18, 56, 1435) + 0.35 * _tiled_noise(nh, nw, 38, 112, 1436)
        detail = _height_to_normal(brush * 0.16, strength=3.4)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.78)
        mh, mw = 256, 256
        wear = _tiled_noise(mh, mw, 16, 24, 1437)
        out_mr = _make_mr(mh, mw, np.clip(0.50 + wear * 0.045, 0.42, 0.60), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-station-sign-cabinet-unit':
        # Dead Dino verge pylon cream enamel cabinet (fixes m=0.16!).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        peel = _tiled_noise(nh, nw, 36, 36, 1441)
        seam_x = -0.30 * np.exp(-((np.mod(xx, 64.0) - 2.0) ** 2) / 1.8)
        seam_y = -0.30 * np.exp(-((np.mod(yy, 64.0) - 2.0) ** 2) / 1.8)
        detail = _height_to_normal(peel * 0.12 + seam_x * 0.20 + seam_y * 0.20, strength=3.2)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.78)
        mh, mw = 128, 128
        wear = _tiled_noise(mh, mw, 14, 14, 1442)
        out_mr = _make_mr(mh, mw, np.clip(0.46 + wear * 0.04, 0.38, 0.56), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-victorian-portal-unit':
        # Coarse Victorian brick railway tunnel portal (fixes glossy r=0.40!).
        nh, nw = 512, 512
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        course_h = 32.0
        brick_w = 64.0
        row_idx = np.floor(yy / course_h)
        stagger = np.mod(xx + (row_idx % 2) * (brick_w * 0.5), brick_w)
        mortar_y = -0.45 * np.exp(-((np.mod(yy, course_h) - 2.0) ** 2) / 2.2)
        mortar_x = -0.45 * np.exp(-((stagger - 2.0) ** 2) / 2.2)
        mineral = 0.60 * _tiled_noise(nh, nw, 46, 46, 1451) + 0.40 * _tiled_noise(nh, nw, 96, 96, 1452)
        detail = _height_to_normal(mortar_y * 0.28 + mortar_x * 0.28 + mineral * 0.18, strength=3.8)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.76)
        mh, mw = 256, 256
        wear = _tiled_noise(mh, mw, 20, 20, 1453)
        out_mr = _make_mr(mh, mw, np.clip(0.86 + wear * 0.04, 0.78, 0.94), np.zeros((mh, mw), dtype=np.float32))

    elif aid == 'world-city-masonry-unit':
        # Near-horizon urban masonry / brick facades (fixes mirror-wet r=0.31!).
        nh, nw = 256, 256
        nrm_r = _resize(nrm, nw, nh)
        yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
        mortar_y = -0.35 * np.exp(-((np.mod(yy, 24.0) - 1.5) ** 2) / 1.8)
        mortar_x = -0.30 * np.exp(-((np.mod(xx, 48.0) - 1.5) ** 2) / 1.8)
        mineral = 0.60 * _tiled_noise(nh, nw, 38, 38, 1461) + 0.40 * _tiled_noise(nh, nw, 80, 80, 1462)
        detail = _height_to_normal(mortar_y * 0.22 + mortar_x * 0.20 + mineral * 0.16, strength=3.2)
        out_nrm = _blend_normals(nrm_r, detail, weight=0.72)
        mh, mw = 128, 128
        wear = _tiled_noise(mh, mw, 16, 16, 1463)
        out_mr = _make_mr(mh, mw, np.clip(0.84 + wear * 0.04, 0.76, 0.92), np.zeros((mh, mw), dtype=np.float32))

    else:
        raise ValueError(f'Unknown target: {aid}')

    is_authored_exact = aid in AUTHORED_EXACT_IDS
    qualities = (86, 80, 74) if is_authored_exact else (86,)
    for q in qualities:
        replacements: dict[int, tuple[bytes, str]] = {}
        if 'mr' in slots and out_mr is not None:
            replacements[slots['mr']] = (_encode_png(out_mr), 'image/png')
        if 'nrm' in slots and out_nrm is not None:
            if is_authored_exact:
                replacements[slots['nrm']] = (_encode_png(out_nrm), 'image/png')
            else:
                replacements[slots['nrm']] = (_encode_jpeg(out_nrm, quality=q, subsampling=0), 'image/jpeg')

        glb = _repack_images(blob, doc, base, replacements)
        if not is_authored_exact or len(glb) <= byte_cap or q == 74:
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
    ids = [s.strip() for s in args.only.split(',') if s.strip()] if args.only else list(R13_TARGETS)
    for aid in ids:
        res = _process_target(aid)
        print(
            f"{res['id']:34s} | {res['bytes']:7d}/{res['cap']:7d} B (q={res['q']}) "
            f"| nrm_dev={res['nrm_dev']:.4f} mr_r={res['mr_r']:.3f} mr_m={res['mr_m']:.3f}"
        )


if __name__ == '__main__':
    main()
