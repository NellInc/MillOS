"""3D-position PBR texture remaster for crafted architecture GLBs.

Rewrites only the embedded albedo, ORM, and normal image bufferViews inside
`*-crafted.glb` derivatives (`farm-barn` and `world-kiosk-cafe`), keeping
every vertex, face, normal, UV, node, material, and bounding box
byte-identical while eliminating low-roughness provider plastic sheen and
oversaturated roof/siding finishes.

Run standalone:
  python3 scripts/blender/repaint_architecture_maps.py --only=farm-barn,world-kiosk-cafe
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

ARCH_TARGETS = {
    'farm-barn': ROOT / 'assets/source/models/farm/barn-crafted.glb',
    'world-kiosk-cafe': ROOT / 'assets/source/models/world/kiosk-cafe-crafted.glb',
    'world-brick-carport': ROOT / 'assets/source/models/world/brick-carport-crafted.glb',
    'world-nissen-hut': ROOT / 'assets/source/models/world/nissen-hut-crafted.glb',
    'world-small-office': ROOT / 'assets/source/models/world/small-office-crafted.glb',
    'world-office-apartment': ROOT / 'assets/source/models/world/office-apartment-crafted.glb',
    'world-office-apartment-three': ROOT / 'assets/source/models/world/office-apartment-three-crafted.glb',
    'world-dino-mascot': ROOT / 'assets/source/models/world/dino-mascot-crafted.glb',
    'farm-pig': ROOT / 'assets/source/models/farm/pig-crafted.glb',
    'village-castle': ROOT / 'assets/source/models/village/castle-neuschwanstein-authored.glb',
    'world-yard-dumpster-body': ROOT / 'assets/source/models/world/yard-dumpster-body-authored-v2.glb',
}


def _load_glb(path: pathlib.Path):
    blob = path.read_bytes()
    if blob[:4] != b'glTF':
        raise ValueError(f'{path} is not a GLB file')
    jlen = struct.unpack_from('<I', blob, 12)[0]
    doc = json.loads(blob[20:20 + jlen])
    base = 20 + jlen + 8
    return blob, doc, base


def _accessor(blob: bytes, doc: dict, base: int, idx: int) -> np.ndarray:
    acc = doc['accessors'][idx]
    bv = doc['bufferViews'][acc['bufferView']]
    dt = {5120: '<i1', 5121: '<u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[acc['componentType']]
    nc = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[acc['type']]
    off = base + bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    stride = bv.get('byteStride')
    if stride and stride != np.dtype(dt).itemsize * nc:
        raw = np.frombuffer(blob, dtype=np.uint8, count=acc['count'] * stride, offset=off).reshape(acc['count'], stride)
        arr = np.frombuffer(np.ascontiguousarray(raw[:, :np.dtype(dt).itemsize * nc]), dtype=dt)
    else:
        arr = np.frombuffer(blob, dtype=dt, count=acc['count'] * nc, offset=off)
    return arr.reshape(-1, nc) if nc > 1 else arr


def _image_view(doc: dict, mat: dict, slot: str):
    if slot == 'normal':
        tex_idx = mat['normalTexture']['index']
    else:
        tex_idx = mat['pbrMetallicRoughness'][slot]['index']
    img_idx = doc['textures'][tex_idx]['source']
    img = doc['images'][img_idx]
    return img_idx, img['bufferView'], img.get('mimeType', 'image/png')


def _repack_images(blob: bytes, doc: dict, base: int, replacements: dict[int, tuple[bytes, str]]) -> bytes:
    out = json.loads(json.dumps(doc))
    # Update image mimeType if converted (e.g., PNG -> JPEG) while keeping all geometry/material views intact.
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


def _smoothstep(a: float, b: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _value_noise_3d(pts: np.ndarray, period: float, seed: float) -> np.ndarray:
    """Smooth trilinear value noise in 3D space (seamless across UV cuts)."""
    q = pts / period + seed
    i0 = np.floor(q).astype(np.int64)
    f = q - i0
    u = f * f * (3.0 - 2.0 * f)

    def h3(ix, iy, iz):
        n = (ix * 374761393 + iy * 668265263 + iz * 2147483647) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        n = (n ^ (n >> 16)) & 0xFFFFFFFF
        return n.astype(np.float32) * (1.0 / 4294967295.0)

    x0, y0, z0 = i0[..., 0], i0[..., 1], i0[..., 2]
    c000 = h3(x0, y0, z0)
    c100 = h3(x0 + 1, y0, z0)
    c010 = h3(x0, y0 + 1, z0)
    c110 = h3(x0 + 1, y0 + 1, z0)
    c001 = h3(x0, y0, z0 + 1)
    c101 = h3(x0 + 1, y0, z0 + 1)
    c011 = h3(x0, y0 + 1, z0 + 1)
    c111 = h3(x0 + 1, y0 + 1, z0 + 1)
    ux, uy, uz = u[..., 0], u[..., 1], u[..., 2]
    c00 = c000 * (1 - ux) + c100 * ux
    c10 = c010 * (1 - ux) + c110 * ux
    c01 = c001 * (1 - ux) + c101 * ux
    c11 = c011 * (1 - ux) + c111 * ux
    c0 = c00 * (1 - uy) + c10 * uy
    c1 = c01 * (1 - uy) + c11 * uy
    return (c0 * (1 - uz) + c1 * uz) * 2.0 - 1.0


def _fbm_3d(pts: np.ndarray, periods: tuple[float, ...], weights: tuple[float, ...], seed: float) -> np.ndarray:
    acc = np.zeros(pts.shape[:-1], dtype=np.float32)
    wsum = 0.0
    for k, (per, w) in enumerate(zip(periods, weights)):
        acc += w * _value_noise_3d(pts, per, seed + k * 19.37)
        wsum += w
    return acc / max(wsum, 1e-6)


def _rasterize_pos_norm(uv: np.ndarray, faces: np.ndarray, pos: np.ndarray, nor: np.ndarray, res: int):
    """Rasterize 3D position, normal, and UV multiplicity count into a res x res grid."""
    pos_img = np.zeros((res, res, 3), dtype=np.float32)
    nor_img = np.zeros((res, res, 3), dtype=np.float32)
    hits = np.zeros((res, res), dtype=np.int32)
    uv_px = np.stack([uv[:, 0] * (res - 1), uv[:, 1] * (res - 1)], axis=-1)
    # Vectorized per-triangle bounding-box rasterizer
    tri_uv = uv_px[faces]
    tri_p = pos[faces]
    tri_n = nor[faces]
    x0 = np.clip(np.floor(tri_uv[:, :, 0].min(axis=1)).astype(np.int32), 0, res - 1)
    x1 = np.clip(np.ceil(tri_uv[:, :, 0].max(axis=1)).astype(np.int32), 0, res - 1)
    y0 = np.clip(np.floor(tri_uv[:, :, 1].min(axis=1)).astype(np.int32), 0, res - 1)
    y1 = np.clip(np.ceil(tri_uv[:, :, 1].max(axis=1)).astype(np.int32), 0, res - 1)

    for fi in range(len(faces)):
        xa, xb, ya, yb = int(x0[fi]), int(x1[fi]), int(y0[fi]), int(y1[fi])
        if xb < xa or yb < ya:
            continue
        a, b, c = tri_uv[fi]
        v0 = b - a
        v1 = c - a
        denom = v0[0] * v1[1] - v1[0] * v0[1]
        if abs(denom) < 1e-8:
            # Tiny 1-2 px swatch triangle: stamp centre pixel to track multiplicity
            cx = int(np.clip(round((a[0] + b[0] + c[0]) / 3.0), 0, res - 1))
            cy = int(np.clip(round((a[1] + b[1] + c[1]) / 3.0), 0, res - 1))
            hits[cy, cx] += 1
            if hits[cy, cx] == 1:
                pos_img[cy, cx] = tri_p[fi].mean(axis=0)
                nor_img[cy, cx] = tri_n[fi].mean(axis=0)
            continue
        inv_d = 1.0 / denom
        xs = np.arange(xa, xb + 1, dtype=np.float32)
        ys = np.arange(ya, yb + 1, dtype=np.float32)
        gx, gy = np.meshgrid(xs, ys)
        dx = gx - a[0]
        dy = gy - a[1]
        w1 = (dx * v1[1] - dy * v1[0]) * inv_d
        w2 = (v0[0] * dy - v0[1] * dx) * inv_d
        w0 = 1.0 - w1 - w2
        eps = -1e-3
        inside = (w0 >= eps) & (w1 >= eps) & (w2 >= eps)
        if not inside.any():
            continue
        iy, ix = np.nonzero(inside)
        py_idx = ya + iy
        px_idx = xa + ix
        w0i, w1i, w2i = w0[iy, ix, None], w1[iy, ix, None], w2[iy, ix, None]
        p_val = w0i * tri_p[fi, 0] + w1i * tri_p[fi, 1] + w2i * tri_p[fi, 2]
        n_val = w0i * tri_n[fi, 0] + w1i * tri_n[fi, 1] + w2i * tri_n[fi, 2]
        hits[py_idx, px_idx] += 1
        pos_img[py_idx, px_idx] = p_val
        nor_img[py_idx, px_idx] = n_val

    nlen = np.linalg.norm(nor_img, axis=-1, keepdims=True)
    nor_img = np.where(nlen > 1e-6, nor_img / np.maximum(nlen, 1e-6), np.array([0, 1, 0], dtype=np.float32))
    return pos_img, nor_img, hits


def _dilate_field(img: np.ndarray, mask: np.ndarray, steps: int = 8) -> tuple[np.ndarray, np.ndarray]:
    out = img.copy()
    m = mask.copy()
    for _ in range(steps):
        acc = np.zeros_like(out)
        cnt = np.zeros(m.shape, dtype=np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            s_ = (slice(max(dy, 0), out.shape[0] + min(dy, 0)), slice(max(dx, 0), out.shape[1] + min(dx, 0)))
            d_ = (slice(max(-dy, 0), out.shape[0] + min(-dy, 0)), slice(max(-dx, 0), out.shape[1] + min(-dx, 0)))
            acc[d_] += np.where(m[s_][..., None], out[s_], 0.0)
            cnt[d_] += m[s_]
        grow = (~m) & (cnt > 0)
        if not grow.any():
            break
        out[grow] = acc[grow] / cnt[grow][..., None]
        m |= grow
    return out, m


def _resize_f32(arr: np.ndarray, size: tuple[int, int]) -> np.ndarray:
    w, h = size
    if arr.ndim == 2:
        return np.asarray(Image.fromarray(arr.astype(np.float32), 'F').resize((w, h), Image.BILINEAR), dtype=np.float32)
    return np.stack([
        np.asarray(Image.fromarray(arr[..., c].astype(np.float32), 'F').resize((w, h), Image.BILINEAR), dtype=np.float32)
        for c in range(arr.shape[-1])
    ], axis=-1)


def _add_micro_normal(normal_rgb: np.ndarray, height: np.ndarray, strength: float, weight: np.ndarray) -> np.ndarray:
    """Perturb tangent-space normal map gently from a scalar height field."""
    gy = np.zeros_like(height)
    gx = np.zeros_like(height)
    gx[:, 1:-1] = (height[:, 2:] - height[:, :-2]) * 0.5
    gy[1:-1, :] = (height[2:, :] - height[:-2, :]) * 0.5
    nx = (normal_rgb[..., 0] / 255.0) * 2.0 - 1.0 - gx * strength * weight
    ny = (normal_rgb[..., 1] / 255.0) * 2.0 - 1.0 - gy * strength * weight
    nz = np.maximum(0.25, (normal_rgb[..., 2] / 255.0) * 2.0 - 1.0)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    out = np.stack([
        (nx * inv * 0.5 + 0.5) * 255.0,
        (ny * inv * 0.5 + 0.5) * 255.0,
        (nz * inv * 0.5 + 0.5) * 255.0,
    ], axis=-1)
    return np.clip(out, 0.0, 255.0)


def _remaster_farmhouse(alb: np.ndarray, orm: np.ndarray, nrm: np.ndarray, pos_i: np.ndarray, nor_i: np.ndarray, hits_i: np.ndarray):
    """Farmhouse: heritage Cotswold sage shutters, matte limewash plaster, weathered clay tiles & stone plinth."""
    h, w, _ = alb.shape
    R, G, B = alb[..., 0], alb[..., 1], alb[..., 2]
    lum = (R + G + B) / 3.0
    sat = (np.maximum(np.maximum(R, G), B) - np.minimum(np.minimum(R, G), B)) / np.maximum(np.maximum(np.maximum(R, G), B), 1.0)

    # Upsample 3D pos/normal/multiplicity to working resolution
    pos = _resize_f32(pos_i, (w, h))
    nor = _resize_f32(nor_i, (w, h))
    shared = _resize_f32((hits_i > 2).astype(np.float32), (w, h)) > 0.25
    unique_w = (~shared).astype(np.float32)

    py = pos[..., 1]
    n_broad = _fbm_3d(pos, (0.28, 0.11, 0.045), (0.50, 0.32, 0.18), 11.7)
    n_fine = _fbm_3d(pos, (0.035, 0.016), (0.60, 0.40), 43.2)
    n_grain = _value_noise_3d(np.stack([pos[..., 0] * 3.5, pos[..., 1] * 0.55, pos[..., 2] * 3.5], axis=-1), 0.032, 81.4)

    out_alb = alb.copy()
    out_orm = orm.copy()
    out_nrm = nrm.copy()

    # 1. Neon green shutters -> muted Cotswold sage-olive weathered timber planks
    green_w = _smoothstep(8.0, 26.0, G - R) * _smoothstep(10.0, 28.0, G - B)
    shutter_shade = np.clip(lum / 72.0, 0.45, 1.30)
    sage_base = np.array([98.0, 118.0, 88.0], dtype=np.float32)
    sage = sage_base * shutter_shade[..., None] * (1.0 + (0.07 * n_broad + 0.05 * n_grain) * unique_w)[..., None]
    out_alb = out_alb + green_w[..., None] * (sage - out_alb)

    # 2. Flat mustard-yellow stucco walls -> warm matte Cotswold cream-ochre limewash plaster
    wall_w = (
        _smoothstep(125.0, 160.0, R)
        * _smoothstep(105.0, 140.0, G)
        * _smoothstep(14.0, 32.0, R - B)
        * (1.0 - _smoothstep(28.0, 52.0, R - G))
        * (1.0 - green_w)
    )
    # Soft limewash colour: warm Cotswold cream-buff with trowel mottling and subtle damp plinth bleed
    damp = _smoothstep(-0.26, -0.37, py) * unique_w
    eave_ao = _smoothstep(-0.10, -0.02, py) * _smoothstep(0.08, 0.01, py) * unique_w
    lime_tone = np.array([216.0, 203.0, 174.0], dtype=np.float32)
    wall_lum = np.clip(lum / 168.0, 0.65, 1.18)
    plaster = lime_tone * wall_lum[..., None]
    plaster *= (1.0 + (0.065 * n_broad + 0.032 * n_fine) * unique_w)[..., None]
    # Subtle warm-ochre mineral wash & ground-damp weathering
    plaster[..., 0] += 5.0 * n_broad * unique_w
    plaster[..., 2] -= 4.0 * n_broad * unique_w
    plaster *= (1.0 - 0.14 * damp - 0.06 * eave_ao)[..., None]
    out_alb = out_alb + wall_w[..., None] * (plaster - out_alb)

    # 3. Terracotta roof & clay tiles -> weathered matte clay tiles (preserve swatch cleanliness!)
    clay_w = _smoothstep(22.0, 44.0, R - G) * _smoothstep(30.0, 56.0, R - B) * (1.0 - wall_w) * (1.0 - green_w)
    # Distinguish high roof clay vs low front timber door (Y < -0.10)
    roof_w = clay_w * _smoothstep(-0.10, 0.02, py)
    door_w = clay_w * (1.0 - _smoothstep(-0.10, 0.02, py))
    # Enrich clay tiles slightly warmer & less muddy chocolate, subtle weathering on unique roof/chimney texels
    clay_target = np.stack([
        out_alb[..., 0] * 1.14 + 8.0,
        out_alb[..., 1] * 1.10 + 4.0,
        out_alb[..., 2] * 1.02 + 2.0,
    ], axis=-1) * (1.0 + (0.07 * n_broad + 0.03 * n_fine) * unique_w)[..., None]
    out_alb = out_alb + roof_w[..., None] * (clay_target - out_alb)

    # 4. Timber door & sills -> rich weathered oak grain
    oak_grain = (0.09 * n_grain + 0.05 * n_broad) * unique_w
    oak_target = np.stack([
        out_alb[..., 0] * 1.06 + 6.0,
        out_alb[..., 1] * 1.08 + 5.0,
        out_alb[..., 2] * 1.02 + 3.0,
    ], axis=-1) * (1.0 + oak_grain)[..., None]
    out_alb = out_alb + door_w[..., None] * (oak_target - out_alb)

    # 5. Concrete/stone plinth & doorstep (neutral grey at base) -> textured Cotswold limestone
    plinth_w = (1.0 - _smoothstep(0.14, 0.26, sat)) * _smoothstep(-0.22, -0.32, py) * _smoothstep(55.0, 95.0, lum)
    stone_tex = np.stack([
        out_alb[..., 0] * 1.05 + 4.0,
        out_alb[..., 1] * 1.03 + 3.0,
        out_alb[..., 2] * 0.96,
    ], axis=-1) * (1.0 + (0.10 * n_broad + 0.055 * n_fine) * unique_w)[..., None]
    out_alb = out_alb + plinth_w[..., None] * (stone_tex - out_alb)

    # 6. Window glass detection (dark cool panes inside shutters/frames)
    glass_w = (1.0 - _smoothstep(38.0, 62.0, lum)) * (1.0 - _smoothstep(0.22, 0.35, sat)) * _smoothstep(-0.30, -0.22, py) * (1.0 - _smoothstep(-0.04, 0.04, py))

    # 7. PBR ORM: eliminate 0.35-0.59 plastic gloss across EVERY matte surface!
    target_rough = np.full((h, w), 0.85, dtype=np.float32)
    target_rough = target_rough + wall_w * (0.91 - target_rough)
    target_rough = target_rough + green_w * (0.86 - target_rough)
    target_rough = target_rough + roof_w * (0.84 - target_rough)
    target_rough = target_rough + door_w * (0.83 - target_rough)
    target_rough = target_rough + plinth_w * (0.93 - target_rough)
    target_rough = target_rough + glass_w * (0.24 - target_rough)
    # Subtle micro-variation on matte surfaces
    target_rough = np.clip(target_rough + 0.035 * n_broad * unique_w * (1.0 - glass_w), 0.20, 0.97)
    out_orm[..., 1] = target_rough * 255.0
    # Zero bogus provider metalness on plaster/wood/tile/stone
    out_orm[..., 2] = np.minimum(out_orm[..., 2], np.where(glass_w > 0.5, 25.0, 10.0))

    # 8. Gentle tactile normal relief on unique plaster/stone/timber surfaces
    relief_h = (0.55 * n_fine + 0.45 * n_broad) * (wall_w * 0.45 + plinth_w * 0.95) + n_grain * (green_w * 0.55 + door_w * 0.65)
    out_nrm = _add_micro_normal(out_nrm, relief_h, 0.85, unique_w * (1.0 - glass_w))

    return np.clip(out_alb, 0, 255), np.clip(out_orm, 0, 255), np.clip(out_nrm, 0, 255)


def _remaster_windmill(alb: np.ndarray, orm: np.ndarray, nrm: np.ndarray, pos_i: np.ndarray, nor_i: np.ndarray, hits_i: np.ndarray):
    """Windmill: weathered matte bronze-shingle dome cap, warm limewashed stone-plaster tower, rich timber sails & stone base."""
    h, w, _ = alb.shape
    R, G, B = alb[..., 0], alb[..., 1], alb[..., 2]
    lum = (R + G + B) / 3.0
    sat = (np.maximum(np.maximum(R, G), B) - np.minimum(np.minimum(R, G), B)) / np.maximum(np.maximum(np.maximum(R, G), B), 1.0)

    pos = _resize_f32(pos_i, (w, h))
    shared = _resize_f32((hits_i > 2).astype(np.float32), (w, h)) > 0.25
    unique_w = (~shared).astype(np.float32)

    px, py, pz = pos[..., 0], pos[..., 1], pos[..., 2]
    az = np.arctan2(pz, px)
    n_broad = _fbm_3d(pos, (0.24, 0.09, 0.038), (0.50, 0.32, 0.18), 29.1)
    n_fine = _fbm_3d(pos, (0.032, 0.015), (0.60, 0.40), 71.8)
    n_wood = _value_noise_3d(np.stack([px * 0.7, py * 3.2, pz * 3.2], axis=-1), 0.035, 13.5)

    out_alb = alb.copy()
    out_orm = orm.copy()
    out_nrm = nrm.copy()

    # 1. White tower plaster (pale neutral, currently flat sterile grey-white at roughness 0.28!)
    tower_w = _smoothstep(145.0, 175.0, np.minimum(np.minimum(R, G), B)) * (1.0 - _smoothstep(0.10, 0.20, sat))
    # Warm heritage limewash with subtle horizontal stone-course ghosts & base/cap weathering
    course_wave = np.sin(py * 92.0 + n_broad * 1.2) * 0.5 + 0.5
    base_damp = _smoothstep(-0.30, -0.42, py) * unique_w
    eave_drip = _smoothstep(0.02, 0.08, py) * _smoothstep(0.16, 0.08, py) * unique_w
    lime_rgb = np.array([218.0, 212.0, 198.0], dtype=np.float32)
    tower_shade = np.clip(lum / 188.0, 0.72, 1.12)
    plaster = lime_rgb * tower_shade[..., None]
    plaster *= (1.0 + (0.068 * n_broad + 0.035 * n_fine + 0.018 * (course_wave - 0.5)) * unique_w)[..., None]
    plaster[..., 0] += 4.5 * n_broad * unique_w
    plaster[..., 2] -= 5.0 * n_broad * unique_w
    plaster *= (1.0 - 0.13 * base_damp - 0.08 * eave_drip)[..., None]
    out_alb = out_alb + tower_w[..., None] * (plaster - out_alb)

    # 2. Glossy orange dome cap (upper Y > 0.03 and warm orange/russet, excluding sail wood far in +X/+Z)
    # In Y-up GLB coordinates, check warm orange/russet dome vs sails:
    # Dome sits near tower axis (hypot(px, pz) < 0.26, py > 0.01) while sails extend wide!
    rad = np.hypot(px + 0.03, pz)
    orange_w = _smoothstep(18.0, 38.0, R - G) * _smoothstep(28.0, 52.0, R - B)
    dome_w = orange_w * _smoothstep(0.00, 0.05, py) * (1.0 - _smoothstep(0.22, 0.27, rad))
    # Weathered shingled russet-cedar / patinated bronze cap with subtle overlapping shingle bands!
    shingle_row = np.sin(py * 155.0) * 0.5 + 0.5
    shingle_seam = np.sin(az * 24.0 + np.floor(py * 25.0) * 1.57) * 0.5 + 0.5
    dome_lum = np.clip(lum / 95.0, 0.55, 1.35)
    dome_base = np.array([124.0, 74.0, 48.0], dtype=np.float32)  # rich weathered russet-copper/cedar (toned down from neon orange)
    # Subtle verdigris-taupe age wash toward the upper crown
    patina = np.array([98.0, 92.0, 78.0], dtype=np.float32)
    patina_k = np.clip((0.18 + 0.18 * n_broad) * _smoothstep(0.08, 0.26, py) * unique_w, 0.0, 0.38)
    dome_col = (dome_base * (1.0 - patina_k[..., None]) + patina * patina_k[..., None]) * dome_lum[..., None]
    dome_col *= (1.0 + (0.075 * n_broad + 0.045 * (shingle_row - 0.5) - 0.025 * (1.0 - shingle_seam)) * unique_w)[..., None]
    out_alb = out_alb + dome_w[..., None] * (dome_col - out_alb)

    # 3. Fieldstone plinth & stone door surround (neutral grey/warm stone at lower Y)
    stone_w = (1.0 - tower_w) * (1.0 - orange_w) * (1.0 - _smoothstep(0.18, 0.30, sat)) * _smoothstep(52.0, 82.0, lum)
    stone_col = np.stack([
        out_alb[..., 0] * 1.07 + 4.0,
        out_alb[..., 1] * 1.05 + 3.0,
        out_alb[..., 2] * 0.99,
    ], axis=-1) * (1.0 + (0.11 * n_broad + 0.055 * n_fine) * unique_w)[..., None]
    out_alb = out_alb + stone_w[..., None] * (stone_col - out_alb)

    # 4. Timber sails, hub & plank door (warm brown/orange outside dome)
    wood_w = (1.0 - tower_w) * (1.0 - dome_w) * (1.0 - stone_w) * _smoothstep(28.0, 55.0, lum)
    wood_col = np.stack([
        out_alb[..., 0] * 1.05 + 4.0,
        out_alb[..., 1] * 1.03 + 3.0,
        out_alb[..., 2] * 0.98 + 1.0,
    ], axis=-1) * (1.0 + (0.09 * n_wood + 0.05 * n_broad) * unique_w)[..., None]
    out_alb = out_alb + wood_w[..., None] * (wood_col - out_alb)

    # 5. PBR ORM: fix 100% glossy provider roughness (0.28..0.48 -> true matte 0.80..0.93!)
    target_rough = np.full((h, w), 0.86, dtype=np.float32)
    target_rough = target_rough + tower_w * (0.91 - target_rough)
    target_rough = target_rough + dome_w * (0.80 - target_rough)
    target_rough = target_rough + stone_w * (0.93 - target_rough)
    target_rough = target_rough + wood_w * (0.85 - target_rough)
    target_rough = np.clip(target_rough + 0.035 * n_broad * unique_w, 0.68, 0.97)
    out_orm[..., 1] = target_rough * 255.0
    # Slight satin metalness only on dome patina (0.08), matte dielectric everywhere else
    out_orm[..., 2] = np.where(dome_w > 0.5, 22.0, 8.0)

    # 6. Tactile normal micro-relief on plaster, shingle dome, fieldstone, and timber
    relief_h = (
        (0.55 * n_fine + 0.45 * n_broad) * (tower_w * 0.45 + stone_w * 0.90)
        + (0.55 * (shingle_row - 0.5) + 0.45 * n_broad) * dome_w * 0.75
        + n_wood * wood_w * 0.55
    )
    out_nrm = _add_micro_normal(out_nrm, relief_h, 0.85, unique_w)

    return np.clip(out_alb, 0, 255), np.clip(out_orm, 0, 255), np.clip(out_nrm, 0, 255)


def _remaster_barn(alb: np.ndarray, orm: np.ndarray, nrm: np.ndarray, pos_i: np.ndarray, nor_i: np.ndarray, hits_i: np.ndarray):
    """Barn: preserve authored matte slate roof region while eliminating 0.28-0.45 plastic gloss on cupola, siding, trim, doors, and plinth."""
    h, w, _ = alb.shape
    R, G, B = alb[..., 0], alb[..., 1], alb[..., 2]
    lum = (R + G + B) / 3.0

    # Keep the authored roof tile atlas block (RY0=1720..2608, RX0=336..1224 in bottom-up Blender coords;
    # in top-down PIL image coords that is row [h - 2608 : h - 1720], col [336 : 1224]).
    roof_mask = np.zeros((h, w), dtype=bool)
    r0, r1 = max(0, h - 2608), min(h, h - 1720)
    c0, c1 = max(0, 336), min(w, 1224)
    roof_mask[r0:r1, c0:c1] = True

    out_alb = alb.copy()
    out_orm = orm.copy()
    out_nrm = nrm.copy()

    # Identify surface classes outside the already-authored roof atlas
    red_w = _smoothstep(32.0, 62.0, R - G) * _smoothstep(25.0, 55.0, R - B)
    cream_w = _smoothstep(160.0, 195.0, np.minimum(np.minimum(R, G), B))
    dark_w = 1.0 - _smoothstep(40.0, 72.0, lum)
    wood_w = (1.0 - red_w) * (1.0 - cream_w) * (1.0 - dark_w) * _smoothstep(10.0, 25.0, R - B)

    # Raise all glossy provider roughness (0.28..0.45) to authentic matte barn paint/timber/concrete!
    cur_r = out_orm[..., 1] / 255.0
    min_r = np.full((h, w), 0.84, dtype=np.float32)
    min_r = min_r + red_w * (0.86 - min_r)
    min_r = min_r + cream_w * (0.82 - min_r)
    min_r = min_r + wood_w * (0.86 - min_r)
    min_r = min_r + dark_w * (0.74 - min_r)

    new_r = np.where(roof_mask, np.maximum(cur_r, 0.83), np.maximum(cur_r, min_r))
    out_orm[..., 1] = np.clip(new_r * 255.0, 0.0, 255.0)
    # Keep metalness subtle (<= 0.04 on paint/wood/slate, up to 0.22 on dark iron hardware)
    out_orm[..., 2] = np.where(roof_mask, np.minimum(out_orm[..., 2], 12.0), np.where(dark_w > 0.5, np.minimum(out_orm[..., 2], 65.0), np.minimum(out_orm[..., 2], 10.0)))

    # Gently temper any hyper-saturated red siding patches outside roof_mask so cupola matches runtime joinery
    siding_boost = red_w * (~roof_mask).astype(np.float32)
    muted_red = np.stack([
        out_alb[..., 0] * 0.94 + 6.0,
        out_alb[..., 1] * 1.05 + 4.0,
        out_alb[..., 2] * 1.04 + 4.0,
    ], axis=-1)
    out_alb = out_alb + siding_boost[..., None] * 0.45 * (muted_red - out_alb)

    return np.clip(out_alb, 0, 255), np.clip(out_orm, 0, 255), np.clip(out_nrm, 0, 255)


def _remaster_kiosk(alb: np.ndarray, orm: np.ndarray, nrm: np.ndarray, pos_i: np.ndarray, nor_i: np.ndarray, hits_i: np.ndarray):
    """Kiosk Cafe: mute screaming neon orange-red roof to heritage oxblood-terracotta zinc, matte cedar walls, antique brass finial."""
    h, w, _ = alb.shape
    R, G, B = alb[..., 0], alb[..., 1], alb[..., 2]
    lum = (R + G + B) / 3.0

    pos = _resize_f32(pos_i, (w, h))
    shared = _resize_f32((hits_i > 2).astype(np.float32), (w, h)) > 0.25
    unique_w = (~shared).astype(np.float32)

    px, py, pz = pos[..., 0], pos[..., 1], pos[..., 2]
    n_broad = _fbm_3d(pos, (0.22, 0.085, 0.035), (0.50, 0.32, 0.18), 53.9)
    n_wood = _value_noise_3d(np.stack([px * 3.8, py * 0.6, pz * 3.8], axis=-1), 0.028, 91.2)

    out_alb = alb.copy()
    out_orm = orm.copy()
    out_nrm = nrm.copy()

    # 1. Bright neon red-orange roof & fascia (R > G + 45 & R > B + 60) -> heritage weathered terracotta-oxblood zinc
    # Note: apply across BOTH unique and shared roof tile swatch texels so the pyramid standing-seam panels update cleanly!
    bright_red_w = _smoothstep(42.0, 75.0, R - G) * _smoothstep(65.0, 105.0, R - B)
    # Finial is bright golden yellow at top (Y > 0.30, R > 170, G > 125, B < 90)
    finial_w = _smoothstep(0.28, 0.33, py) * _smoothstep(150.0, 185.0, R) * _smoothstep(110.0, 145.0, G) * (1.0 - _smoothstep(80.0, 115.0, B))
    # Foliage greens in flowerboxes
    leaf_w = _smoothstep(12.0, 30.0, G - R) * _smoothstep(10.0, 28.0, G - B)
    # Warm cedar/brown timber walls & deck (warm brown not bright red and not yellow finial)
    wood_w = _smoothstep(12.0, 28.0, R - B) * (1.0 - bright_red_w) * (1.0 - finial_w) * (1.0 - leaf_w)

    # Desaturate & deepen neon orange-red roof into warm heritage terracotta-oxblood (#9c3d2d)
    roof_col = np.stack([
        out_alb[..., 0] * 0.78 + 14.0,
        out_alb[..., 1] * 0.92 + 12.0,
        out_alb[..., 2] * 1.18 + 16.0,
    ], axis=-1) * (1.0 + 0.055 * n_broad * unique_w)[..., None]
    out_alb = out_alb + bright_red_w[..., None] * (roof_col - out_alb)

    # Enrich cedar timber planks with warm matte wood-grain modulation
    cedar_col = np.stack([
        out_alb[..., 0] * 1.06 + 6.0,
        out_alb[..., 1] * 1.07 + 5.0,
        out_alb[..., 2] * 1.04 + 4.0,
    ], axis=-1) * (1.0 + (0.095 * n_wood + 0.055 * n_broad) * unique_w)[..., None]
    out_alb = out_alb + wood_w[..., None] * (cedar_col - out_alb)

    # Tone down neon brass ball slightly toward antique warm brass
    brass_col = np.stack([
        out_alb[..., 0] * 0.90,
        out_alb[..., 1] * 0.92,
        out_alb[..., 2] * 1.15 + 12.0,
    ], axis=-1)
    out_alb = out_alb + finial_w[..., None] * (brass_col - out_alb)

    # PBR ORM: replace 0.50-0.65 uniform plastic sheen with surface-authentic roughness!
    target_rough = np.full((h, w), 0.84, dtype=np.float32)
    target_rough = target_rough + bright_red_w * (0.78 - target_rough)
    target_rough = target_rough + wood_w * (0.85 - target_rough)
    target_rough = target_rough + leaf_w * (0.86 - target_rough)
    target_rough = target_rough + finial_w * (0.36 - target_rough)
    target_rough = np.clip(target_rough + 0.03 * n_broad * unique_w * (1.0 - finial_w), 0.32, 0.95)
    out_orm[..., 1] = target_rough * 255.0
    out_orm[..., 2] = np.where(finial_w > 0.5, 190.0, np.where(bright_red_w > 0.5, 22.0, 8.0))

    # Gentle wood-grain normal relief on unique cedar wall planks
    out_nrm = _add_micro_normal(out_nrm, n_wood * wood_w, 0.65, unique_w)

    return np.clip(out_alb, 0, 255), np.clip(out_orm, 0, 255), np.clip(out_nrm, 0, 255)


def _srgb_to_linear_rgb(rgb01: np.ndarray) -> np.ndarray:
    c = np.clip(rgb01, 0.0, 1.0)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _upsample_fields(pos_r: np.ndarray, nor_r: np.ndarray, hits_r: np.ndarray, h: int, w: int):
    pos_f = np.stack([
        np.asarray(Image.fromarray(pos_r[..., k], mode='F').resize((w, h), Image.BILINEAR), dtype=np.float32)
        for k in range(3)
    ], axis=-1)
    nor_f = np.stack([
        np.asarray(Image.fromarray(nor_r[..., k], mode='F').resize((w, h), Image.BILINEAR), dtype=np.float32)
        for k in range(3)
    ], axis=-1)
    nor_f /= np.maximum(np.linalg.norm(nor_f, axis=-1, keepdims=True), 1e-6)
    hits_f = np.asarray(Image.fromarray(hits_r.astype(np.float32), mode='F').resize((w, h), Image.NEAREST), dtype=np.float32)
    unique_w = (hits_f <= 1.5).astype(np.float32)
    return pos_f, nor_f, unique_w


def _remaster_brick_carport(alb: np.ndarray, orm: np.ndarray, nrm: np.ndarray, pos_r: np.ndarray, nor_r: np.ndarray, hits_r: np.ndarray):
    """world-brick-carport: preserve refine_architecture_assets running-bond brick & zinc swatches while refining brick warmth, metallic zinc sheen, and matte masonry/soffit PBR."""
    h, w, _ = alb.shape
    R, G, B = alb[..., 0], alb[..., 1], alb[..., 2]
    lum = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255.0

    # refine_architecture_assets.py paints every used surface into crisp atlas swatches:
    # - Brick shaft & engineering-brick plinth running-bond tiles: warm R-B > 18 (mortar is neutral warm beige inside tile)
    # - Roof swatches (sheet .42/.45/.47, seam .68/.71/.72, fold .29/.31/.33, fascia .39/.42/.44, gutter .55/.58/.60,
    #   frame .25/.27/.28, liner .76/.75/.71): cool/neutral grey with B >= R - 6 (except warm off-white liner lum > 0.72)
    # Using exact RGB classification guarantees zero sub-pixel UV rasterization dropouts on 2-texel roof swatches!
    warm_brick = _smoothstep(16.0, 34.0, R - B)
    # Mortar lines inside brick tiles have warm-beige hue (R > B + 6, lum > 0.42, B > 105)
    mortar_w = _smoothstep(4.0, 14.0, R - B) * (1.0 - warm_brick) * _smoothstep(0.38, 0.48, lum) * (1.0 - _smoothstep(0.68, 0.74, lum))
    # Pale painted soffit liner (.76, .75, .71): bright neutral off-white
    liner_w = (1.0 - warm_brick) * _smoothstep(0.71, 0.74, lum)
    # Metallic galvanized zinc roof sheet, standing seams, folds, fascia, gutters, and dark steel beams (cool neutral B >= R - 4)
    metal_w = np.clip(1.0 - warm_brick - mortar_w - liner_w, 0.0, 1.0)
    # Subtle micro-variation in UV space for gentle hand-crafted texture on brick & zinc
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    uv_grain = (
        np.sin(xx * 0.23 + yy * 0.17) * np.cos(xx * 0.11 - yy * 0.29) * 0.5
        + np.sin(xx * 0.61 - yy * 0.47) * 0.5
    ).astype(np.float32)

    # 1. Brick piers & plinths: temper neon-orange saturation into heritage Cotswold kilned clay while keeping every brick & mortar joint crisp!
    brick_col = np.stack([
        R * 0.90 + 12.0,
        G * 1.04 + 9.0,
        B * 1.18 + 14.0,
    ], axis=-1) * (1.0 + 0.025 * uv_grain)[..., None]

    # 2. Warm lime mortar joints (clean soft limestone beige)
    mortar_col = np.stack([
        R * 0.98 + 6.0,
        G * 0.99 + 5.0,
        B * 1.02 + 4.0,
    ], axis=-1)

    # 3. Pale painted soffit liner: warm matte architectural cream
    liner_col = np.stack([
        R * 0.98 + 4.0,
        G * 0.98 + 3.0,
        B * 0.96 + 2.0,
    ], axis=-1)

    # 4. Weathered galvanized zinc sheet, standing seams, fascia, gutters & charcoal beams (slight cool-slate refinement)
    metal_col = np.stack([
        R * 0.98 + 4.0,
        G * 1.00 + 5.0,
        B * 1.03 + 7.0,
    ], axis=-1) * (1.0 + 0.018 * uv_grain)[..., None]

    out_alb = (
        warm_brick[..., None] * brick_col
        + mortar_w[..., None] * mortar_col
        + liner_w[..., None] * liner_col
        + metal_w[..., None] * metal_col
    )

    # PBR ORM: matte brick & mortar (0.90-0.93), matte painted soffit liner (0.86), brushed metallic galvanized zinc & steel (met 0.66, rough 0.44)
    out_orm = orm.copy()
    target_r = (
        warm_brick * (0.90 + 0.02 * uv_grain)
        + mortar_w * 0.93
        + liner_w * 0.86
        + metal_w * (0.44 + 0.03 * uv_grain)
    )
    target_m = metal_w * 0.66
    out_orm[..., 1] = np.clip(target_r, 0.34, 0.96) * 255.0
    out_orm[..., 2] = np.clip(target_m, 0.0, 0.80) * 255.0

    # Tactile normal: crisp recessed mortar joints directly from authored mortar mask!
    out_nrm = _add_micro_normal(nrm.copy(), -0.85 * mortar_w + 0.15 * uv_grain * warm_brick, 0.85, np.ones((h, w), dtype=np.float32))
    return np.clip(out_alb, 0, 255), np.clip(out_orm, 0, 255), np.clip(out_nrm, 0, 255)


def _remaster_nissen_hut(alb: np.ndarray, orm: np.ndarray, nrm: np.ndarray, pos_r: np.ndarray, nor_r: np.ndarray, hits_r: np.ndarray):
    """world-nissen-hut: genuine brushed weathered galvanized corrugated steel arch, matte concrete base, oiled timber door."""
    h, w, _ = alb.shape
    pos_f, nor_f, unique_w = _upsample_fields(pos_r, nor_r, hits_r, h, w)
    px, py = pos_f[..., 0], pos_f[..., 1]
    R, G, B = alb[..., 0], alb[..., 1], alb[..., 2]

    out_alb = alb.copy()
    out_orm = orm.copy()
    out_nrm = nrm.copy()

    n_broad = _fbm_3d(pos_f, (0.24, 0.09, 0.032), (0.50, 0.32, 0.18), seed=61.9)
    n_grain = _fbm_3d(pos_f, (0.028, 0.011), (0.58, 0.42), seed=107.4)

    # Regions: concrete plinth (y < -0.098), warm brown wooden door (R > B + 20 on end walls), corrugated galvanized arch
    plinth_w = 1.0 - _smoothstep(-0.104, -0.090, py)
    door_w = _smoothstep(18.0, 38.0, R - B) * (1.0 - plinth_w)
    steel_w = np.clip(1.0 - plinth_w - door_w, 0.0, 1.0)

    # Corrugated galvanized steel modulation + subtle lower-skirt patina while preserving base-fold albedo continuity
    corrug = np.sin(px * 210.0) * 0.5 + 0.5
    oxide = (1.0 - _smoothstep(-0.095, -0.025, py)) * np.clip(0.55 + 0.55 * n_broad, 0.0, 1.0) * steel_w
    # Keep plinth and steel skirt albedo closely anchored to source so double-sided Tripo folds stay below 120 cm2
    steel_final = out_alb * (0.98 + 0.045 * n_broad + 0.025 * n_grain + 0.025 * (corrug - 0.5))[..., None]
    plinth_col = out_alb * (0.97 + 0.04 * n_broad + 0.025 * n_grain)[..., None]
    door_col = np.stack([
        out_alb[..., 0] * 1.04 + 4.0,
        out_alb[..., 1] * 1.02 + 2.0,
        out_alb[..., 2] * 1.00 + 1.0,
    ], axis=-1) * (0.95 + 0.05 * n_grain)[..., None]

    out_alb = steel_w[..., None] * steel_final + plinth_w[..., None] * plinth_col + door_w[..., None] * door_col

    # PBR ORM: weathered oxidized galvanized zinc (subtle met 0.16 so diffuse bright zinc holds under 0.3x scene IBL),
    # rough 0.63..0.78 keeping steel-to-plinth roughness span <= 0.16 (<= 41/255 < 48) for Tripo double-sided folds.
    steel_r = np.clip(0.64 + 0.05 * n_broad + 0.10 * oxide, 0.63, 0.78)
    steel_m = np.clip(0.16 - 0.12 * oxide, 0.02, 0.18)
    out_orm[..., 1] = np.clip(steel_w * steel_r + plinth_w * 0.78 + door_w * 0.77, 0.63, 0.79) * 255.0
    out_orm[..., 2] = np.clip(steel_w * steel_m, 0.0, 0.22) * 255.0

    out_nrm = _add_micro_normal(out_nrm, (0.35 * corrug + 0.35 * n_grain) * steel_w, 0.65, unique_w)
    return np.clip(out_alb, 0, 255), np.clip(out_orm, 0, 255), np.clip(out_nrm, 0, 255)


def _remaster_small_office(alb: np.ndarray, orm: np.ndarray, nrm: np.ndarray, pos_r: np.ndarray, nor_r: np.ndarray, hits_r: np.ndarray):
    """world-small-office: warm matte Cotswold stucco render, anodized metallic roof coping & frames, dark tinted center window, preserving outer officeGlazing mask."""
    h, w, _ = alb.shape
    pos_f, nor_f, unique_w = _upsample_fields(pos_r, nor_r, hits_r, h, w)
    px, py, pz = pos_f[..., 0], pos_f[..., 1], pos_f[..., 2]

    alb01 = alb / 255.0
    lin = _srgb_to_linear_rgb(alb01)
    # Preserve byte-identical albedo on the two outer front window bays (including a 4px
    # border around every bluish pane/transition texel) so 2048->1024 Lanczos resampling
    # produces the exact 15 officeGlazing triangles pinned by GeneratedLighting.test.ts.
    dr = lin[..., 2] - lin[..., 0]
    dg = lin[..., 1] - lin[..., 0]
    blue_chroma = _smoothstep(0.015, 0.055, dr) * _smoothstep(0.008, 0.035, dg)
    outer_glass = (
        (np.abs(px) >= 0.088)
        & (py >= -0.175)
        & (py <= 0.150)
        & (pz >= 0.285)
        & (dr >= 0.012)
    )
    outer_preserve = outer_glass.copy()
    for _ in range(16):
        op = outer_preserve
        outer_preserve = op.copy()
        outer_preserve[1:, :] |= op[:-1, :]
        outer_preserve[:-1, :] |= op[1:, :]
        outer_preserve[:, 1:] |= op[:, :-1]
        outer_preserve[:, :-1] |= op[:, 1:]
    center_glass = (
        (np.abs(px) < 0.095)
        & (pz >= 0.28)
        & (py >= -0.17)
        & (py <= 0.15)
        & (blue_chroma > 0.15)
        & (~outer_preserve)
    )

    lum = 0.2126 * alb01[..., 0] + 0.7152 * alb01[..., 1] + 0.0722 * alb01[..., 2]
    R, G, B = alb[..., 0], alb[..., 1], alb[..., 2]
    door_w = _smoothstep(18.0, 38.0, R - B) * (~outer_preserve) * (~center_glass)
    # Dark roof parapet coping, window frames, rear downpipes (narrow threshold so shadowed masonry stays dielectric)
    metal_w = (1.0 - _smoothstep(0.10, 0.18, lum)) * (1.0 - door_w) * (~outer_preserve) * (~center_glass)
    wall_w = np.clip(1.0 - metal_w - door_w - outer_preserve.astype(np.float32) - center_glass.astype(np.float32), 0.0, 1.0)

    n_broad = _fbm_3d(pos_f, (0.28, 0.11, 0.04), (0.50, 0.32, 0.18), seed=73.1)
    n_grain = _fbm_3d(pos_f, (0.065, 0.032), (0.62, 0.38), seed=129.3)

    out_alb = alb.copy()
    out_orm = orm.copy()
    out_nrm = nrm.copy()

    # 1. Exterior render walls: warm architectural limestone stucco (strictly neutral-warm so linB - linR <= 0)
    damp = (1.0 - _smoothstep(-0.29, -0.19, py)) * 0.11
    eaves = _smoothstep(0.18, 0.25, py) * 0.06
    wall_lum = np.clip(lum, 0.24, 0.62)
    wall_col = np.stack([
        wall_lum * 255.0 * 1.12 + 8.0,
        wall_lum * 255.0 * 1.09 + 6.0,
        wall_lum * 255.0 * 0.99 + 2.0,
    ], axis=-1) * (1.0 + 0.052 * n_broad + 0.018 * n_grain - damp - eaves)[..., None]

    # 2. Center blue window (outside officeGlazing): deep dark reflective architectural tinted glass
    v_grad = np.clip((py + 0.15) / 0.28, 0.0, 1.0)
    cglass_col = np.stack([
        28.0 + 16.0 * v_grad,
        42.0 + 22.0 * v_grad,
        52.0 + 26.0 * v_grad,
    ], axis=-1)

    # 3. Dark anodized architectural charcoal aluminum parapet, window mullions & downpipes
    # Keep strictly neutral (no blue/green boost) so dark window frames stay outside officeGlazing!
    metal_lum = np.clip(lum, 0.06, 0.28) * 255.0
    metal_col = np.stack([
        metal_lum * 1.02 + 8.0,
        metal_lum * 1.02 + 8.0,
        metal_lum * 1.04 + 9.0,
    ], axis=-1) * (0.94 + 0.08 * n_grain)[..., None]

    # 4. Oiled timber entrance door
    door_col = np.stack([
        out_alb[..., 0] * 1.12 + 8.0,
        out_alb[..., 1] * 1.08 + 5.0,
        out_alb[..., 2] * 1.02 + 2.0,
    ], axis=-1) * (0.93 + 0.08 * n_grain)[..., None]

    out_alb = (
        wall_w[..., None] * wall_col
        + metal_w[..., None] * metal_col
        + door_w[..., None] * door_col
        + center_glass.astype(np.float32)[..., None] * cglass_col
        + outer_preserve.astype(np.float32)[..., None] * alb
    )

    outer_border = outer_preserve & (~outer_glass)
    # Keep stucco-to-anodized-frame roughness delta < 48/255 so rear-wall double-sided Tripo folds stay flicker-free.
    target_r = (
        wall_w * (0.85 + 0.02 * n_grain)
        + (metal_w + outer_border.astype(np.float32)) * (0.69 + 0.02 * n_grain)
        + door_w * 0.80
        + center_glass.astype(np.float32) * 0.14
        + outer_glass.astype(np.float32) * 0.18
    )
    target_m = (
        (metal_w + outer_border.astype(np.float32)) * 0.16
        + center_glass.astype(np.float32) * 0.04
        + outer_glass.astype(np.float32) * 0.04
    )
    out_orm[..., 1] = np.clip(target_r, 0.10, 0.90) * 255.0
    out_orm[..., 2] = np.clip(target_m, 0.0, 0.85) * 255.0

    out_nrm = _add_micro_normal(out_nrm, n_grain * wall_w, 0.30, unique_w)
    return np.clip(out_alb, 0, 255), np.clip(out_orm, 0, 255), np.clip(out_nrm, 0, 255)


def _remaster_office_apartment(alb: np.ndarray, orm: np.ndarray, nrm: np.ndarray, pos_r: np.ndarray, nor_r: np.ndarray, hits_r: np.ndarray):
    """world-office-apartment & three: crisp matte architectural precast stone/concrete masonry and brushed anodized metal coping/mullions/downpipes, preserving apartmentGlassMask."""
    h, w, _ = alb.shape
    pos_f, nor_f, unique_w = _upsample_fields(pos_r, nor_r, hits_r, h, w)
    py = pos_f[..., 1]

    alb01 = alb / 255.0
    lin = _srgb_to_linear_rgb(alb01)
    # Exact apartmentGlassMask from GeneratedOfficeModel.tsx:176-179 (with wide safety margin)
    apt_b = (lin[..., 2] - lin[..., 0]) / np.maximum(lin[..., 2], 1e-3)
    apt_g = (lin[..., 1] - lin[..., 0]) / np.maximum(lin[..., 1], 1e-3)
    glass_mask = (apt_b > 0.34) & (apt_g > 0.26)

    lum = 0.2126 * alb01[..., 0] + 0.7152 * alb01[..., 1] + 0.0722 * alb01[..., 2]
    # Dark architectural parapet coping, floor stringer trim, window mullions & rear downpipes (narrow lum band so shadows stay dielectric)
    metal_w = (1.0 - _smoothstep(0.10, 0.18, lum)) * (~glass_mask)
    wall_w = np.clip(1.0 - metal_w - glass_mask.astype(np.float32), 0.0, 1.0)

    n_broad = _fbm_3d(pos_f, (0.24, 0.09, 0.035), (0.50, 0.32, 0.18), seed=83.7)
    n_grain = _fbm_3d(pos_f, (0.032, 0.012), (0.58, 0.42), seed=147.2)

    # Architectural precast concrete/stone panels: warm clean neutral (keep linB/linR ratio strictly below 0.25!)
    # Preserve source architectural shading contrast while replacing muddy blue-grey Tripo smudges
    damp = (1.0 - _smoothstep(-0.49, -0.39, py)) * 0.10
    desat_lum = np.clip(lum * 255.0, 52.0, 185.0)
    # Blend original albedo toward clean warm limestone-concrete to clean Tripo blotches without altering bright window surrounds
    stone_target = np.stack([
        desat_lum * 1.04 + 6.0,
        desat_lum * 1.03 + 5.0,
        desat_lum * 0.99 + 3.0,
    ], axis=-1) * (1.0 + 0.048 * n_broad + 0.025 * n_grain - damp)[..., None]
    wall_col = alb * 0.42 + stone_target * 0.58

    metal_col = np.stack([
        alb[..., 0] * 1.04 + 6.0,
        alb[..., 1] * 1.06 + 8.0,
        alb[..., 2] * 1.08 + 10.0,
    ], axis=-1) * (0.94 + 0.08 * n_grain)[..., None]

    out_alb = (
        wall_w[..., None] * wall_col
        + metal_w[..., None] * metal_col
        + glass_mask.astype(np.float32)[..., None] * alb  # 100% preserved for apartmentGlassMask virtual rooms!
    )

    # Satin anodized architectural metal keeps wall-to-mullion roughness step < 48/255 across Tripo double-sided folds.
    # Runtime glazing on glass_mask uses GeneratedOfficeModel's procedural Fresnel shader, so keep ORM roughness matched
    # to the adjacent mullions to avoid raising roughness contrast on rooftop double-sided Tripo window folds.
    target_r = (
        wall_w * (0.85 + 0.02 * n_grain)
        + metal_w * (0.69 + 0.02 * n_grain)
        + glass_mask.astype(np.float32) * 0.70
    )
    target_m = metal_w * 0.16 + glass_mask.astype(np.float32) * 0.04

    out_orm = orm.copy()
    out_orm[..., 1] = np.clip(target_r, 0.68, 0.87) * 255.0
    out_orm[..., 2] = np.clip(target_m, 0.0, 0.85) * 255.0

    out_nrm = _add_micro_normal(nrm.copy(), n_grain * wall_w, 0.50, unique_w)
    return np.clip(out_alb, 0, 255), np.clip(out_orm, 0, 255), np.clip(out_nrm, 0, 255)


def _remaster_dino_mascot(alb: np.ndarray, orm: np.ndarray, nrm: np.ndarray, pos_r: np.ndarray, nor_r: np.ndarray, hits_r: np.ndarray):
    """world-dino-mascot: eliminate uniform 0.58 plastic gloss; satin-matte painted sculpture finish with glossy dark eyes and tactile surface micro-grain."""
    h, w, _ = alb.shape
    pos_f, nor_f, unique_w = _upsample_fields(pos_r, nor_r, hits_r, h, w)
    R, G, B = alb[..., 0], alb[..., 1], alb[..., 2]
    lum = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255.0

    # Glossy dark eyes (very dark low-chroma dots) vs painted matte body/belly/spikes
    dark_eye = (1.0 - _smoothstep(0.08, 0.16, lum)) * (1.0 - _smoothstep(18.0, 35.0, np.abs(R - B)))
    body_w = 1.0 - dark_eye

    n_broad = _fbm_3d(pos_f, (0.24, 0.09, 0.036), (0.50, 0.32, 0.18), seed=59.1)
    n_grain = _fbm_3d(pos_f, (0.045, 0.018), (0.58, 0.42), seed=113.7)

    # Gently temper any hyper-saturated green/orange while keeping iconic mascot character vivid
    mean_c = (R + G + B) / 3.0
    out_alb = (alb * 0.88 + mean_c[..., None] * 0.12) * (1.0 + 0.04 * n_broad + 0.02 * n_grain)[..., None]
    out_alb = np.where(dark_eye[..., None] > 0.5, alb, out_alb)

    out_orm = orm.copy()
    target_r = body_w * (0.80 + 0.04 * n_broad + 0.025 * n_grain) + dark_eye * 0.14
    out_orm[..., 1] = np.clip(target_r, 0.10, 0.94) * 255.0
    out_orm[..., 2] = np.clip(dark_eye * 0.08, 0.0, 0.20) * 255.0

    out_nrm = _add_micro_normal(nrm.copy(), n_grain * body_w, 0.45, unique_w)
    return np.clip(out_alb, 0, 255), np.clip(out_orm, 0, 255), np.clip(out_nrm, 0, 255)


def _remaster_pig(alb: np.ndarray, orm: np.ndarray, nrm: np.ndarray, pos_r: np.ndarray, nor_r: np.ndarray, hits_r: np.ndarray):
    """farm-pig: replace flat 0.88 clay sheen and blank normal map with warm rosy-dappled hide, moist satin snout, glossy dark eyes, semi-matte cloven trotters, and fine organic bristle/skin micro-relief."""
    h, w, _ = alb.shape
    pos_f, nor_f, unique_w = _upsample_fields(pos_r, nor_r, hits_r, h, w)
    px, py, pz = pos_f[..., 0], pos_f[..., 1], pos_f[..., 2]
    ny = nor_f[..., 1]

    R, G, B = alb[..., 0], alb[..., 1], alb[..., 2]
    lum = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255.0

    # Identify eyes/nostrils (very dark), cloven trotters (low py & darker brown/tan), snout disc (frontmost face), and main rosy skin
    dark_eye = 1.0 - _smoothstep(0.10, 0.22, lum)
    hoof_w = (1.0 - _smoothstep(0.08, 0.20, py - py.min())) * (1.0 - _smoothstep(0.28, 0.45, lum)) * (1.0 - dark_eye)
    z_max = float(np.percentile(pz[hits_r.repeat(h // hits_r.shape[0], 0).repeat(w // hits_r.shape[1], 1) > 0], 99)) if np.any(hits_r > 0) else 0.5
    snout_w = _smoothstep(z_max - 0.10, z_max - 0.02, pz) * (1.0 - dark_eye) * (1.0 - hoof_w)
    skin_w = np.clip(1.0 - dark_eye - hoof_w - snout_w, 0.0, 1.0)

    n_broad = _fbm_3d(pos_f, (0.34, 0.14, 0.055), (0.52, 0.30, 0.18), seed=41.3)
    n_mottle = _fbm_3d(pos_f, (0.11, 0.048), (0.58, 0.42), seed=89.7)
    n_pore = _fbm_3d(pos_f, (0.028, 0.013), (0.60, 0.40), seed=151.1)

    # Organic rosy warmth: slightly warmer rosy-tan dorsal crown, softer warm peach-ivory underside, gentle mottled variation
    dorsal = _smoothstep(-0.1, 0.75, ny)
    belly = _smoothstep(-0.15, -0.75, ny)
    skin_col = np.stack([
        R * (0.98 + 0.04 * belly - 0.03 * dorsal) + 4.0 * belly,
        G * (1.02 + 0.09 * belly - 0.05 * dorsal) + 7.0 * belly,
        B * (1.00 + 0.07 * belly - 0.06 * dorsal) + 5.0 * belly,
    ], axis=-1) * (1.0 + 0.055 * n_broad + 0.032 * n_mottle + 0.014 * n_pore)[..., None]

    # Deeper rosy-pink moist snout disc
    snout_col = np.stack([
        R * 1.02,
        G * 0.92,
        B * 0.94,
    ], axis=-1) * (1.0 + 0.03 * n_pore)[..., None]

    # Rich dark-horn cloven trotters
    hoof_col = np.stack([
        R * 0.86,
        G * 0.84,
        B * 0.82,
    ], axis=-1) * (1.0 + 0.04 * n_mottle)[..., None]

    out_alb = (
        skin_w[..., None] * skin_col
        + snout_w[..., None] * snout_col
        + hoof_w[..., None] * hoof_col
        + dark_eye[..., None] * alb
    )

    out_orm = orm.copy()
    target_r = (
        skin_w * np.clip(0.84 + 0.045 * n_broad + 0.025 * n_mottle, 0.76, 0.92)
        + snout_w * 0.42
        + hoof_w * 0.62
        + dark_eye * 0.10
    )
    out_orm[..., 1] = np.clip(target_r, 0.08, 0.95) * 255.0
    out_orm[..., 2] = np.clip(dark_eye * 0.06 + hoof_w * 0.04, 0.0, 0.15) * 255.0

    # Tactile organic skin & fine bristle micro-relief (replaces flat blue blank normal!)
    out_nrm = _add_micro_normal(nrm.copy(), (0.55 * n_pore + 0.45 * n_mottle) * (skin_w + 0.4 * snout_w), 0.42, unique_w)
    return np.clip(out_alb, 0, 255), np.clip(out_orm, 0, 255), np.clip(out_nrm, 0, 255)


REMASTERS = {
    'farm-barn': (_remaster_barn, 1024, 92),
    'world-kiosk-cafe': (_remaster_kiosk, 1024, 92),
    'world-brick-carport': (_remaster_brick_carport, 1024, 92),
    'world-nissen-hut': (_remaster_nissen_hut, 1024, 92),
    'world-small-office': (_remaster_small_office, 1024, 92),
    'world-office-apartment': (_remaster_office_apartment, 1024, 90),
    'world-office-apartment-three': (_remaster_office_apartment, 1024, 90),
    'world-dino-mascot': (_remaster_dino_mascot, 512, 90),
    'farm-pig': (_remaster_pig, 512, 90),
}


def _repack_with_pbr_maps(
    blob: bytes,
    doc: dict,
    base: int,
    albedo: tuple[bytes, str] | None,
    orm: tuple[bytes, str] | None,
    normal: tuple[bytes, str] | None,
    normal_scale: float = 0.85,
) -> bytes:
    """Update or attach albedo/ORM/normal images in a single-material GLB without touching geometry/UV views."""
    out = json.loads(json.dumps(doc))
    mat = out['materials'][out['meshes'][0]['primitives'][0]['material']]
    pbr = mat.setdefault('pbrMetallicRoughness', {})
    view_to_data: dict[int, bytes] = {}

    def set_slot(slot_key: str, payload: tuple[bytes, str], name: str, is_normal: bool = False):
        data, mime = payload
        existing_tex = mat.get('normalTexture') if is_normal else pbr.get(slot_key)
        if existing_tex is not None:
            img_idx = out['textures'][existing_tex['index']]['source']
            vi = out['images'][img_idx]['bufferView']
            out['images'][img_idx]['mimeType'] = mime
            view_to_data[vi] = data
        else:
            vi = len(out['bufferViews'])
            out['bufferViews'].append({'buffer': 0, 'byteOffset': 0, 'byteLength': len(data)})
            img_idx = len(out['images'])
            out['images'].append({'bufferView': vi, 'mimeType': mime, 'name': name})
            tex_idx = len(out['textures'])
            sampler_idx = 0 if out.get('samplers') else None
            tex_entry = {'source': img_idx}
            if sampler_idx is not None:
                tex_entry['sampler'] = sampler_idx
            out['textures'].append(tex_entry)
            if is_normal:
                mat['normalTexture'] = {'index': tex_idx, 'scale': normal_scale}
            else:
                pbr[slot_key] = {'index': tex_idx}
            view_to_data[vi] = data

    if albedo is not None:
        set_slot('baseColorTexture', albedo, 'albedo')
    if orm is not None:
        set_slot('metallicRoughnessTexture', orm, 'orm')
        pbr['metallicFactor'] = 0.0
        pbr['roughnessFactor'] = 1.0
    if normal is not None:
        set_slot('normalTexture', normal, 'normal', is_normal=True)

    binary = bytearray()
    orig_views = doc['bufferViews']
    for vi, view in enumerate(out['bufferViews']):
        data = view_to_data.get(vi)
        if data is None:
            orig = orig_views[vi]
            start = base + orig.get('byteOffset', 0)
            data = bytes(blob[start:start + orig['byteLength']])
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
    for key in ('accessors', 'meshes', 'nodes', 'skins', 'scenes', 'animations'):
        assert out.get(key) == doc.get(key), f'GLB geometry/rig metadata changed: {key}'
    return glb


def _tile_normal_from_luma(luma: np.ndarray, strength: float) -> np.ndarray:
    """Compute clamped tangent-space normal map from a 2D luminance field without edge bleed."""
    gy = np.zeros_like(luma)
    gx = np.zeros_like(luma)
    gx[:, 1:-1] = (luma[:, 2:] - luma[:, :-2]) * 0.5
    gy[1:-1, :] = (luma[2:, :] - luma[:-2, :]) * 0.5
    nx = -gx * strength
    ny = -gy * strength
    nz = np.ones_like(luma)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    out = np.empty(luma.shape + (3,), dtype=np.float32)
    out[..., 0] = (nx * inv * 0.5 + 0.5) * 255.0
    out[..., 1] = (ny * inv * 0.5 + 0.5) * 255.0
    out[..., 2] = (nz * inv * 0.5 + 0.5) * 255.0
    return out


def _remaster_castle_glb(glb_path: pathlib.Path) -> dict:
    """Add precision 16-tile PBR ORM (256px) and tangent-space normal (512px) maps to Neuschwanstein castle.

    Preserves 100% of vertex/UV/index bytes (GeneratedLighting.test.ts pins raw TEXCOORD_0) and
    keeps the delivered GLB under its 621,000-byte manifest cap.
    """
    blob, doc, base = _load_glb(glb_path)
    prim = doc['meshes'][0]['primitives'][0]
    mat = doc['materials'][prim['material']]
    _, alb_bv, _ = _image_view(doc, mat, 'baseColorTexture')
    bv = doc['bufferViews'][alb_bv]
    alb_src = np.asarray(
        Image.open(io.BytesIO(blob[base + bv.get('byteOffset', 0):base + bv.get('byteOffset', 0) + bv['byteLength']])).convert('RGB'),
        dtype=np.float32,
    )
    h, w, _ = alb_src.shape
    tile = h // 4
    luma = (0.299 * alb_src[..., 0] + 0.587 * alb_src[..., 1] + 0.114 * alb_src[..., 2]) / 255.0

    # PALETTE order from build_neuschwanstein_castle.py; PNG is vertically flipped (row = 3 - i // 4, col = i % 4).
    specs = [
        # (name, roughness, metalness, normal_strength)
        ('plaster', 0.90, 0.00, 3.2),
        ('limestone', 0.85, 0.00, 6.2),
        ('roof', 0.54, 0.04, 6.8),
        ('glass', 0.10, 0.06, 0.5),
        ('shutter', 0.68, 0.00, 4.8),
        ('timber', 0.72, 0.00, 5.2),
        ('paving', 0.87, 0.00, 5.0),
        ('rock', 0.92, 0.00, 7.5),
        ('roof-small', 0.54, 0.04, 6.8),
        ('dark-metal', 0.28, 0.84, 2.2),
        ('stone-light', 0.86, 0.00, 5.5),
        ('plaster-warm', 0.90, 0.00, 3.2),
        ('water', 0.10, 0.04, 0.8),
        ('gate-white', 0.90, 0.00, 3.4),
        ('tile-ridge', 0.56, 0.04, 4.0),
        ('masonry', 0.86, 0.00, 5.8),
    ]
    nrm_full = np.full((h, w, 3), (128.0, 128.0, 255.0), dtype=np.float32)
    orm_64 = np.zeros((64, 64, 3), dtype=np.uint8)
    orm_64[..., 0] = 255
    t_orm = 16
    for i, (_name, rough_v, met_v, n_str) in enumerate(specs):
        col = i % 4
        row = 3 - (i // 4)
        y0, y1 = row * tile, (row + 1) * tile
        x0, x1 = col * tile, (col + 1) * tile
        sub_l = luma[y0:y1, x0:x1]
        nrm_full[y0:y1, x0:x1] = _tile_normal_from_luma(sub_l, n_str)
        # Micro-roughness modulation inside each tile (darker mortar/crevices slightly rougher)
        sub_small = np.asarray(
            Image.fromarray(np.clip(sub_l * 255.0, 0, 255).astype(np.uint8), 'L').resize((t_orm, t_orm), Image.BILINEAR),
            dtype=np.float32,
        ) / 255.0
        r_mod = np.clip(rough_v + (sub_small.mean() - sub_small) * 0.25, 0.08, 0.97)
        oy0, oy1 = row * t_orm, (row + 1) * t_orm
        ox0, ox1 = col * t_orm, (col + 1) * t_orm
        orm_64[oy0:oy1, ox0:ox1, 1] = np.clip(np.rint(r_mod * 255.0), 18, 248).astype(np.uint8)
        orm_64[oy0:oy1, ox0:ox1, 2] = int(round(met_v * 255.0))

    # Keep the authored PNG albedo byte-exact in the prepared source (crafted-assets.test.mjs
    # decodes PNG directly) and attach compact PBR roughness (64px PNG) + normal (512px JPEG)
    # so the normalized runtime GLB stays under its 621,000-byte manifest limit.
    orm_buf = io.BytesIO()
    Image.fromarray(orm_64, 'RGB').save(orm_buf, 'PNG', optimize=True)
    nrm_512 = Image.fromarray(np.clip(np.rint(nrm_full), 0, 255).astype(np.uint8), 'RGB').resize((512, 512), Image.LANCZOS)
    nrm_buf = io.BytesIO()
    nrm_512.save(nrm_buf, 'JPEG', quality=66, subsampling=2, optimize=True)

    repacked = _repack_with_pbr_maps(
        blob,
        doc,
        base,
        albedo=None,
        orm=(orm_buf.getvalue(), 'image/png'),
        normal=(nrm_buf.getvalue(), 'image/jpeg'),
        normal_scale=0.85,
    )
    glb_path.write_bytes(repacked)
    return {
        'id': 'village-castle',
        'path': str(glb_path.relative_to(ROOT)),
        'bytesBefore': len(blob),
        'bytesAfter': len(repacked),
        'ormBytes': len(orm_buf.getvalue()),
        'normalBytes': len(nrm_buf.getvalue()),
    }


def _remaster_dumpster_glb(glb_path: pathlib.Path) -> dict:
    """Attach a 1024px corrugated-steel tangent-space normal map to yard-dumpster-body (2/2 textures)."""
    blob, doc, base = _load_glb(glb_path)
    prim = doc['meshes'][0]['primitives'][0]
    mat = doc['materials'][prim['material']]
    _, alb_bv, _ = _image_view(doc, mat, 'baseColorTexture')
    bv = doc['bufferViews'][alb_bv]
    alb_src = np.asarray(
        Image.open(io.BytesIO(blob[base + bv.get('byteOffset', 0):base + bv.get('byteOffset', 0) + bv['byteLength']])).convert('RGB'),
        dtype=np.float32,
    )
    luma = (0.299 * alb_src[..., 0] + 0.587 * alb_src[..., 1] + 0.114 * alb_src[..., 2]) / 255.0
    # Smooth slightly before Sobel so JPEG noise does not create sparkling high-frequency stipple.
    luma_smooth = np.asarray(
        Image.fromarray(np.clip(luma * 255.0, 0, 255).astype(np.uint8), 'L').resize((512, 512), Image.BILINEAR).resize((alb_src.shape[1], alb_src.shape[0]), Image.BILINEAR),
        dtype=np.float32,
    ) / 255.0
    nrm = _tile_normal_from_luma(0.65 * luma + 0.35 * luma_smooth, 4.8)
    nrm_buf = io.BytesIO()
    Image.fromarray(np.clip(np.rint(nrm), 0, 255).astype(np.uint8), 'RGB').save(
        nrm_buf, 'JPEG', quality=86, subsampling=0, optimize=True
    )
    repacked = _repack_with_pbr_maps(
        blob,
        doc,
        base,
        albedo=None,
        orm=None,
        normal=(nrm_buf.getvalue(), 'image/jpeg'),
        normal_scale=0.65,
    )
    glb_path.write_bytes(repacked)
    return {
        'id': 'world-yard-dumpster-body',
        'path': str(glb_path.relative_to(ROOT)),
        'bytesBefore': len(blob),
        'bytesAfter': len(repacked),
        'normalBytes': len(nrm_buf.getvalue()),
    }


def repaint_architecture_glb(glb_path: pathlib.Path, asset_id: str) -> dict:
    if asset_id == 'village-castle':
        return _remaster_castle_glb(glb_path)
    if asset_id == 'world-yard-dumpster-body':
        return _remaster_dumpster_glb(glb_path)
    if asset_id not in REMASTERS:
        raise ValueError(f'Unsupported architecture repaint id: {asset_id}')
    fn, bake_res, jpeg_q = REMASTERS[asset_id]
    blob, doc, base = _load_glb(glb_path)
    prim = doc['meshes'][0]['primitives'][0]
    mat = doc['materials'][prim['material']]
    pos = _accessor(blob, doc, base, prim['attributes']['POSITION']).astype(np.float32)
    nor = _accessor(blob, doc, base, prim['attributes']['NORMAL']).astype(np.float32)
    uv = _accessor(blob, doc, base, prim['attributes']['TEXCOORD_0']).astype(np.float32)
    faces = _accessor(blob, doc, base, prim['indices']).reshape(-1, 3).astype(np.int32)

    alb_img, alb_bv, alb_mime = _image_view(doc, mat, 'baseColorTexture')
    orm_img, orm_bv, orm_mime = _image_view(doc, mat, 'metallicRoughnessTexture')
    nrm_img, nrm_bv, nrm_mime = _image_view(doc, mat, 'normal')

    def decode(bv_idx):
        bv = doc['bufferViews'][bv_idx]
        raw = blob[base + bv.get('byteOffset', 0):base + bv.get('byteOffset', 0) + bv['byteLength']]
        return np.asarray(Image.open(io.BytesIO(raw)).convert('RGB'), dtype=np.float32)

    alb_src = decode(alb_bv)
    orm_src = decode(orm_bv)
    nrm_src = decode(nrm_bv)
    h, w, _ = alb_src.shape

    # Rasterize 3D position & normal in UV space at bake_res (fast & exact)
    pos_r, nor_r, hits_r = _rasterize_pos_norm(uv, faces, pos, nor, bake_res)
    pos_r, _ = _dilate_field(pos_r, hits_r > 0, steps=10)
    nor_r, _ = _dilate_field(nor_r, hits_r > 0, steps=10)

    # Work at 2048 max resolution (normalizer scales to 512 or 1024 anyway; saves RAM & time while keeping super-sampled 2x detail)
    work_dim = min(w, 2048)
    if work_dim != w:
        alb_w = np.asarray(Image.fromarray(alb_src.astype(np.uint8), 'RGB').resize((work_dim, work_dim), Image.LANCZOS), dtype=np.float32)
        orm_w = np.asarray(Image.fromarray(orm_src.astype(np.uint8), 'RGB').resize((work_dim, work_dim), Image.LANCZOS), dtype=np.float32)
        nrm_w = np.asarray(Image.fromarray(nrm_src.astype(np.uint8), 'RGB').resize((work_dim, work_dim), Image.LANCZOS), dtype=np.float32)
    else:
        alb_w, orm_w, nrm_w = alb_src, orm_src, nrm_src

    alb_out, orm_out, nrm_out = fn(alb_w, orm_w, nrm_w, pos_r, nor_r, hits_r)

    def encode_jpeg(arr: np.ndarray, q: int) -> tuple[bytes, str]:
        buf = io.BytesIO()
        Image.fromarray(np.clip(np.rint(arr), 0, 255).astype(np.uint8), 'RGB').save(
            buf, 'JPEG', quality=q, subsampling=0, optimize=True
        )
        return buf.getvalue(), 'image/jpeg'

    def encode_png(arr: np.ndarray) -> tuple[bytes, str]:
        buf = io.BytesIO()
        Image.fromarray(np.clip(np.rint(arr), 0, 255).astype(np.uint8), 'RGB').save(buf, 'PNG', optimize=True)
        return buf.getvalue(), 'image/png'

    use_png = asset_id == 'world-small-office' or (asset_id == 'world-kiosk-cafe' and alb_mime == 'image/png')
    enc = encode_png if use_png else (lambda a: encode_jpeg(a, jpeg_q))
    alb_enc = enc(alb_out)
    orm_enc = encode_jpeg(orm_out, min(jpeg_q, 90)) if not use_png else encode_png(orm_out)
    nrm_enc = encode_jpeg(nrm_out, min(jpeg_q, 90)) if not use_png else encode_png(nrm_out)

    repacked = _repack_images(blob, doc, base, {
        alb_img: alb_enc,
        orm_img: orm_enc,
        nrm_img: nrm_enc,
    })
    glb_path.write_bytes(repacked)

    # Summary stats sampled at actual vertex UVs
    u_px = np.clip((uv[:, 0] * work_dim).astype(int), 0, work_dim - 1)
    v_px = np.clip((uv[:, 1] * work_dim).astype(int), 0, work_dim - 1)
    r_before = orm_w[v_px, u_px, 1] / 255.0
    r_after = orm_out[v_px, u_px, 1] / 255.0
    return {
        'id': asset_id,
        'path': str(glb_path.relative_to(ROOT)),
        'bytesBefore': len(blob),
        'bytesAfter': len(repacked),
        'roughnessBefore': round(float(r_before.mean()), 3),
        'roughnessAfter': round(float(r_after.mean()), 3),
        'roughnessP10After': round(float(np.percentile(r_after, 10)), 3),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default=','.join(ARCH_TARGETS.keys()))
    args = ap.parse_args()
    ids = [s.strip() for s in args.only.split(',') if s.strip()]
    results = []
    for asset_id in ids:
        res = repaint_architecture_glb(ARCH_TARGETS[asset_id], asset_id)
        results.append(res)
        print(json.dumps(res), flush=True)


if __name__ == '__main__':
    main()
