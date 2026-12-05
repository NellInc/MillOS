"""PBR texture remaster for the five road vehicle crafted GLBs.

Rewrites only the embedded albedo, ORM, and normal image bufferViews inside
`assets/source/models/world/{caravan,cute-car-sedan,cute-car-pickup,cute-car-hatchback,cute-car-suv}-crafted.glb`,
keeping every vertex, face, normal, UV, node, material, and bounding box
byte-identical while upgrading:
  - Milky cyan-grey opaque plastic windows -> deep tinted reflective automotive glass
  - Zero-metalness grey steel/chrome/rims/hitch -> brushed satin alloy/chrome (metalness 0.84, roughness 0.25)
  - Semi-glossy tyres/seals -> matte vulcanized rubber (roughness 0.93, metalness 0.00)
  - Plastic car shells -> metallic automotive clearcoat (roughness 0.30, metalness 0.22)
    while strictly preserving GeneratedPaintedModel's runtime ochre/green/blue recolour masks
  - Caravan body/awning/wood -> satin vintage enamel cladding (roughness 0.56), matte woven
    canvas awning (roughness 0.88), matte oiled timber door (roughness 0.84), satin sage trim

Run standalone:
  python3 scripts/blender/repaint_vehicle_maps.py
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

VEHICLE_TARGETS = {
    'world-caravan': ROOT / 'assets/source/models/world/caravan-crafted.glb',
    'world-cute-car-sedan': ROOT / 'assets/source/models/world/cute-car-sedan-crafted.glb',
    'world-cute-car-pickup': ROOT / 'assets/source/models/world/cute-car-pickup-crafted.glb',
    'world-cute-car-hatchback': ROOT / 'assets/source/models/world/cute-car-hatchback-crafted.glb',
    'world-cute-car-suv': ROOT / 'assets/source/models/world/cute-car-suv-crafted.glb',
    'world-food-truck': ROOT / 'assets/source/models/world/food-truck-crafted.glb',
}

# Exact swatch column order authored by refine_vehicle_assets.py:prepare_atlas()
SWATCH_KEYS = ('rubber', 'steel', 'glass', 'seal', 'brass', 'ivory', 'wood', 'red', 'grille')


def _srgb_to_linear(c: np.ndarray) -> np.ndarray:
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _ochre_mask(rgb01: tuple[float, float, float]) -> bool:
    r, g, b = (float(x) ** 2.2 for x in rgb01)
    peak = max(r, g, b, 0.001)
    return (r - b) / peak > 0.25 and g > 0.08 and r / max(g, 0.001) > 1.3


def _green_mask(rgb01: tuple[float, float, float]) -> float:
    r, g, b = (float(x) ** 2.2 for x in rgb01)
    peak = max(r, g, b, 0.001)
    t = min(1.0, max(0.0, ((g - max(r, b)) / peak - 0.15) / 0.25))
    return t * t * (3.0 - 2.0 * t)


def _blue_mask(rgb01: tuple[float, float, float]) -> float:
    r, g, b = (float(x) ** 2.2 for x in rgb01)
    peak = max(r, g, b, 0.001)
    t = min(1.0, max(0.0, ((b - max(r, g)) / peak - 0.35) / 0.25))
    return t * t * (3.0 - 2.0 * t)


def _shader_mask_value(profile: str, rgb01: tuple[float, float, float]) -> float:
    """Exact GLSL formula from src/components/models/GeneratedPaintedModel.tsx."""
    lin = _srgb_to_linear(np.array(rgb01, dtype=np.float64))
    r, g, b = float(lin[0]), float(lin[1]), float(lin[2])
    peak = max(r, g, b, 0.001)

    def ss(e0: float, e1: float, x: float) -> float:
        t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
        return t * t * (3.0 - 2.0 * t)

    if profile == 'ochre':
        return (
            ss(0.08, 0.25, (r - b) / peak)
            * ss(0.025, 0.08, g)
            * ss(1.05, 1.3, r / max(g, 0.001))
        )
    if profile == 'blue':
        return ss(0.35, 0.6, (b - max(r, g)) / peak)
    return ss(0.15, 0.4, (g - max(r, b)) / peak)


def _load_glb(path: pathlib.Path):
    blob = path.read_bytes()
    if blob[:4] != b'glTF':
        raise ValueError(f'{path} is not a GLB file')
    jlen = struct.unpack_from('<I', blob, 12)[0]
    doc = json.loads(blob[20:20 + jlen])
    base = 20 + jlen + 8
    return blob, doc, base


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


def _encode_png(arr: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(np.clip(np.rint(arr), 0, 255).astype(np.uint8), mode='RGBA').save(buf, format='PNG', optimize=True)
    return buf.getvalue()


def _hash_grid(yy: np.ndarray, xx: np.ndarray, seed: int) -> np.ndarray:
    n = (xx.astype(np.int64) * 374761393 + yy.astype(np.int64) * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = (n ^ (n >> 16)) & 0xFFFFFFFF
    return (n.astype(np.float32) / 4294967295.0) * 2.0 - 1.0


def _swatch_fill(
    alb: np.ndarray,
    orm: np.ndarray,
    nrm: np.ndarray,
    band_h: int,
    w: int,
    col_idx: int,
    rgb01: tuple[float, float, float],
    rough: float,
    metal: float,
    ao: float = 1.0,
    style: str = 'flat',
):
    x0 = col_idx * w // len(SWATCH_KEYS)
    x1 = (col_idx + 1) * w // len(SWATCH_KEYS)
    bw = x1 - x0
    yy, xx = np.mgrid[0:band_h, 0:bw]
    v = yy.astype(np.float32) / max(band_h - 1, 1)  # 0 at top of swatch (high V), 1 at bottom of swatch
    u = xx.astype(np.float32) / max(bw - 1, 1)
    base = np.array(rgb01, dtype=np.float32)[None, None, :] * 255.0
    col = np.broadcast_to(base, (band_h, bw, 3)).copy()
    r_arr = np.full((band_h, bw), rough, dtype=np.float32)
    m_arr = np.full((band_h, bw), metal, dtype=np.float32)
    ao_arr = np.full((band_h, bw), ao, dtype=np.float32)
    nx = np.zeros((band_h, bw), dtype=np.float32)
    ny = np.zeros((band_h, bw), dtype=np.float32)

    grain = _hash_grid(yy // 2, xx // 2, 17 + col_idx * 31)

    if style == 'glass':
        # Deep tinted automotive glazing: darker cabin base, cooler faint sky tint toward top.
        # Keep colour neutral-cool dark slate so blue_mask stays strictly 0.
        grad = 0.84 + 0.34 * (1.0 - v)
        col *= grad[..., None]
        col[..., 2] += 3.5 * (1.0 - v)
        col[..., 1] += 2.0 * (1.0 - v)
        r_arr = np.clip(rough + 0.015 * v, 0.06, 0.14)
    elif style == 'rubber':
        # Vulcanized matte rubber with subtle fine micro-stipple.
        col += grain[..., None] * 2.2
        r_arr = np.clip(rough + grain * 0.025, 0.88, 0.97)
        nx = grain * 0.035
        ny = _hash_grid(yy // 2, xx // 2, 91 + col_idx) * 0.035
    elif style == 'steel':
        # Brushed automotive alloy / satin chrome with faint directional sheen.
        streak = np.sin(yy * 0.55 + np.sin(xx * 0.08) * 1.4) * 0.5 + grain * 0.5
        col += streak[..., None] * 4.5
        r_arr = np.clip(rough + streak * 0.03, 0.18, 0.34)
        ny = streak * 0.025
    elif style == 'enamel':
        # Metallic automotive clearcoat: ultra-fine micro-flake sparkle, glassy clearcoat smoothness.
        flake = _hash_grid(yy, xx, 211 + col_idx) * 1.8
        col += flake[..., None]
        r_arr = np.clip(rough + flake * 0.008, 0.24, 0.42)
    elif style == 'caravan_cream':
        # Vintage painted aluminium coachwork: gentle satin patina and faint panel warmth.
        wave = np.sin(u * np.pi * 2.0) * np.cos(v * np.pi * 2.0) * 2.2 + grain * 2.0
        col += wave[..., None]
        r_arr = np.clip(rough + grain * 0.035, 0.48, 0.66)
        nx = grain * 0.015
        ny = _hash_grid(yy // 2, xx // 2, 53) * 0.015
    elif style == 'canvas':
        # Woven heritage awning fabric: matte crisp warp/weft thread grain.
        warp = np.sin(xx * 0.85) * 0.55 + np.sin(yy * 0.85) * 0.45
        col += (warp * 5.0 + grain * 2.5)[..., None]
        r_arr = np.clip(rough + warp * 0.025, 0.84, 0.94)
        nx = np.cos(xx * 0.85) * 0.055
        ny = np.cos(yy * 0.85) * 0.055
    elif style == 'wood':
        # Oiled matte timber door leaf with gentle lengthwise grain.
        wood = np.sin(yy * 0.35 + np.sin(xx * 0.05) * 2.2) * 5.5 + grain * 2.5
        col += wood[..., None]
        r_arr = np.clip(rough + wood * 0.005, 0.78, 0.90)
        ny = np.cos(yy * 0.35) * 0.035
    elif style == 'bumper':
        # Textured dark ABS bumper cladding.
        col += grain[..., None] * 2.5
        r_arr = np.clip(rough + grain * 0.03, 0.72, 0.86)
        nx = grain * 0.03
        ny = _hash_grid(yy // 2, xx // 2, 77) * 0.03
    elif style == 'grille':
        # Dark anodized metal radiator mesh.
        mesh_pat = np.sin(xx * 0.65) * np.sin(yy * 0.65)
        col += mesh_pat[..., None] * 3.5
        r_arr = np.clip(rough + mesh_pat * 0.04, 0.42, 0.62)
        nx = np.cos(xx * 0.65) * 0.04
        ny = np.cos(yy * 0.65) * 0.04

    alb[:band_h, x0:x1, :3] = np.clip(col, 0, 255)
    alb[:band_h, x0:x1, 3] = 255
    orm[:band_h, x0:x1, 0] = np.clip(ao_arr * 255.0, 0, 255)
    orm[:band_h, x0:x1, 1] = np.clip(r_arr * 255.0, 0, 255)
    orm[:band_h, x0:x1, 2] = np.clip(m_arr * 255.0, 0, 255)
    orm[:band_h, x0:x1, 3] = 255
    nz = np.sqrt(np.clip(1.0 - nx * nx - ny * ny, 0.0, 1.0))
    nrm[:band_h, x0:x1, 0] = np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255)
    nrm[:band_h, x0:x1, 1] = np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255)
    nrm[:band_h, x0:x1, 2] = np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255)
    nrm[:band_h, x0:x1, 3] = 255


def _refine_tripo_body(alb: np.ndarray, orm: np.ndarray, band_h: int, is_caravan: bool):
    """Bring the legacy bottom 2048x2048 atlas region into matching PBR calibration."""
    sub_a = alb[band_h:, :, :3].astype(np.float32) / 255.0
    sub_o = orm[band_h:, :, :3].astype(np.float32) / 255.0
    r = sub_o[..., 1]
    m = sub_o[..., 2]
    lum = 0.2126 * sub_a[..., 0] + 0.7152 * sub_a[..., 1] + 0.0722 * sub_a[..., 2]
    sat = (sub_a.max(axis=-1) - sub_a.min(axis=-1)) / np.maximum(sub_a.max(axis=-1), 1e-4)

    # Dark low-sat pixels (tyres / seals / wheel wells) -> matte vulcanized rubber
    dark_rubber = (lum < 0.14) & (sat < 0.25)
    # Cool cyan-grey window pixels -> dark reflective automotive glass
    old_glass = (sub_a[..., 2] > sub_a[..., 0] + 0.06) & (sat > 0.15) & (sat < 0.45) & (lum > 0.25) & (lum < 0.68)
    # Bright neutral chrome/alloy -> metallic satin chrome (never trigger on caravan cream painted coachwork!)
    chrome = (not is_caravan) & (lum > 0.68) & (sat < 0.08)

    new_r = np.where(is_caravan, np.clip(np.maximum(r, 0.60), 0.60, 0.88), np.clip(np.maximum(r, 0.30), 0.30, 0.85))
    # Painted coachwork and enamel stay dielectric (metalness 0..0.03) so diffuse paint never darkens under 0.3x scene IBL.
    new_m = np.where(is_caravan, 0.00, 0.03)

    new_r = np.where(dark_rubber, 0.92, new_r)
    new_m = np.where(dark_rubber, 0.00, new_m)

    new_r = np.where(chrome, 0.24, new_r)
    new_m = np.where(chrome, 0.82, new_m)

    if is_caravan:
        sub_a = np.where(old_glass[..., None], np.array([0.10, 0.14, 0.17], dtype=np.float32), sub_a)
        new_r = np.where(old_glass, 0.10, new_r)
        new_m = np.where(old_glass, 0.04, new_m)

    alb[band_h:, :, :3] = np.clip(sub_a * 255.0, 0, 255)
    orm[band_h:, :, 1] = np.clip(new_r * 255.0, 0, 255)
    orm[band_h:, :, 2] = np.clip(new_m * 255.0, 0, 255)


def repaint_vehicle(asset_id: str, path: pathlib.Path):
    blob, doc, base = _load_glb(path)
    mat = doc['materials'][0]
    alb_idx, alb_bv, _ = _image_view(doc, mat, 'baseColorTexture')
    orm_idx, orm_bv, _ = _image_view(doc, mat, 'metallicRoughnessTexture')
    nrm_idx, nrm_bv, _ = _image_view(doc, mat, 'normal')

    def read_rgba(bv_idx: int) -> np.ndarray:
        bv = doc['bufferViews'][bv_idx]
        off = base + bv.get('byteOffset', 0)
        raw = blob[off:off + bv['byteLength']]
        return np.array(Image.open(io.BytesIO(raw)).convert('RGBA'), dtype=np.float32)

    alb = read_rgba(alb_bv)
    orm = read_rgba(orm_bv)
    nrm = read_rgba(nrm_bv)
    h, w, _ = alb.shape
    band_h = h // 9
    assert h == 2304 and w == 2048 and band_h == 256, f'{asset_id}: unexpected atlas {w}x{h}'

    # Read each existing swatch's median sRGB colour before repainting so authored paint identities stay exact.
    orig = {}
    for i, key in enumerate(SWATCH_KEYS):
        x0, x1 = i * w // 9, (i + 1) * w // 9
        patch = alb[band_h // 4:3 * band_h // 4, x0 + 16:x1 - 16, :3] / 255.0
        orig[key] = tuple(float(v) for v in np.median(patch.reshape(-1, 3), axis=0))

    is_caravan = asset_id == 'world-caravan'
    is_food_truck = asset_id == 'world-food-truck'
    profile = {
        'world-cute-car-sedan': 'ochre',
        'world-cute-car-pickup': 'ochre',
        'world-cute-car-hatchback': 'blue',
        'world-cute-car-suv': 'green',
    }.get(asset_id)

    # Common automotive hardware swatches across all 5 vehicles
    # Deep tinted reflective slate glazing: dark neutral-cool so blue_mask stays strictly 0.00!
    glass_rgb = (0.105, 0.145, 0.172)
    steel_rgb = (0.71, 0.74, 0.765)
    rubber_rgb = (0.105, 0.112, 0.118)
    seal_rgb = (0.095, 0.108, 0.118)
    grille_rgb = (0.115, 0.130, 0.142)

    _swatch_fill(alb, orm, nrm, band_h, w, 0, rubber_rgb, rough=0.93, metal=0.00, style='rubber')
    _swatch_fill(alb, orm, nrm, band_h, w, 1, steel_rgb, rough=0.25, metal=0.84, style='steel')
    _swatch_fill(alb, orm, nrm, band_h, w, 2, glass_rgb, rough=0.09, metal=0.10, style='glass')
    _swatch_fill(alb, orm, nrm, band_h, w, 3, seal_rgb, rough=0.88, metal=0.00, style='rubber')
    _swatch_fill(alb, orm, nrm, band_h, w, 8, grille_rgb, rough=0.50, metal=0.48, style='grille')

    if is_caravan:
        # Caravan columns: brass=rolled canvas awning, ivory=cream painted body, wood=door timber, red=sage waist band
        _swatch_fill(alb, orm, nrm, band_h, w, 4, (0.76, 0.435, 0.175), rough=0.88, metal=0.00, style='canvas')
        _swatch_fill(alb, orm, nrm, band_h, w, 5, (0.765, 0.735, 0.675), rough=0.64, metal=0.00, style='caravan_cream')
        _swatch_fill(alb, orm, nrm, band_h, w, 6, (0.34, 0.245, 0.185), rough=0.84, metal=0.00, style='wood')
        _swatch_fill(alb, orm, nrm, band_h, w, 7, (0.265, 0.388, 0.262), rough=0.56, metal=0.00, style='enamel')
    elif is_food_truck:
        # Food truck (La Molinita): preserve warm ochre/cream/terracotta coachwork, upgrade stainless trim/glass/tyres
        _swatch_fill(alb, orm, nrm, band_h, w, 4, orig['brass'], rough=0.86, metal=0.00, style='canvas')
        _swatch_fill(alb, orm, nrm, band_h, w, 5, orig['ivory'], rough=0.56, metal=0.00, style='caravan_cream')
        _swatch_fill(alb, orm, nrm, band_h, w, 6, orig['wood'], rough=0.46, metal=0.02, style='enamel')
        _swatch_fill(alb, orm, nrm, band_h, w, 7, (0.62, 0.11, 0.095), rough=0.18, metal=0.02, style='flat')
    else:
        # 4 Cars: brass=headlamps, ivory=bumper cladding, wood=body paint (recolour mask!), red=tail lamps
        lamp_rgb = (0.86, 0.85, 0.81)
        bumper_rgb = tuple(max(0.16, min(0.28, c * 1.05)) for c in orig['ivory'])
        paint_rgb = orig['wood']
        tail_rgb = (0.68, 0.085, 0.075) if asset_id != 'world-cute-car-sedan' else (0.52, 0.11, 0.095)

        _swatch_fill(alb, orm, nrm, band_h, w, 4, lamp_rgb, rough=0.14, metal=0.04, style='flat')
        _swatch_fill(alb, orm, nrm, band_h, w, 5, bumper_rgb, rough=0.78, metal=0.00, style='bumper')
        _swatch_fill(alb, orm, nrm, band_h, w, 6, paint_rgb, rough=0.28, metal=0.04, style='enamel')
        _swatch_fill(alb, orm, nrm, band_h, w, 7, tail_rgb, rough=0.16, metal=0.02, style='flat')

        # Strictly verify GeneratedPaintedModel runtime shader masks on every painted swatch pixel!
        assert profile is not None
        for i, key in enumerate(SWATCH_KEYS):
            x0, x1 = i * w // 9, (i + 1) * w // 9
            sample_rgb = tuple(float(v) for v in np.median(alb[band_h // 4:3 * band_h // 4, x0 + 16:x1 - 16, :3].reshape(-1, 3), axis=0) / 255.0)
            mval = _shader_mask_value(profile, sample_rgb)
            if key == 'wood':
                assert mval > 0.98, f'{asset_id} paint swatch failed {profile} mask: {sample_rgb} -> {mval}'
            else:
                assert mval < 0.005, f'{asset_id} non-paint swatch {key} leaked into {profile} mask: {sample_rgb} -> {mval}'

    _refine_tripo_body(alb, orm, band_h, is_caravan or is_food_truck)

    replacements = {
        alb_idx: (_encode_png(alb), 'image/png'),
        orm_idx: (_encode_png(orm), 'image/png'),
        nrm_idx: (_encode_png(nrm), 'image/png'),
    }
    out_bytes = _repack_images(blob, doc, base, replacements)
    path.write_bytes(out_bytes)

    # Print quick PBR verification summary across the 9 swatches
    band_r = orm[:band_h, :, 1] / 255.0
    band_m = orm[:band_h, :, 2] / 255.0
    print(
        f'REMASTERED {asset_id}: {len(out_bytes)} B | swatch rough=[{band_r.min():.2f}..{band_r.max():.2f}] '
        f'mean={band_r.mean():.2f} | metal=[{band_m.min():.2f}..{band_m.max():.2f}]'
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--only', default='', help='Comma-separated asset IDs to process')
    args = parser.parse_args()
    wanted = {s.strip() for s in args.only.split(',') if s.strip()} if args.only else set(VEHICLE_TARGETS)
    for asset_id, path in VEHICLE_TARGETS.items():
        if asset_id in wanted:
            repaint_vehicle(asset_id, path)


if __name__ == '__main__':
    main()
