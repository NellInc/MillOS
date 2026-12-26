import { EXTERIOR_LAYERS, POLYGON_OFFSET } from '../../constants/renderLayers';
import React, { useEffect, useLayoutEffect, useMemo } from 'react';
import { useTexture } from '@react-three/drei';
import { DistanceLod } from '../performance/DistanceLod';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createColorDataTexture } from '../../utils/textureGenerator';
import { STATION_RETAIL_ART } from '../../constants/worldAssetUrls';
import { GardenPlot as PlotGeometry } from '../garden/gardenPlot';
import { EXTERIOR_LAMP_LENS_MATERIAL, ExteriorLampPool } from '../exterior/ExteriorLighting';
import { artOn } from '../../runtime/artSwitches';
import {
  boardLine,
  rackCovers,
  SHOP_BOARDS,
  shopMachines,
  shopScreens,
  slushGlass,
  slushPool,
  slushScrew,
  type ShopKit,
} from './shopMachines';
import { TurningSlush } from './TurningSlush';

/** Authored, stationary shop dressing in station-local metres. Five merged draws,
 * including all printed goods (goods and hardware swap to a lighter far kit at
 * distance); the retained GLBs still own the fixtures' bodies.
 * Working if goods have seated bases, labels face the aisle, and every batch has
 * finite bounds. No per-frame work, canvas allocation or third-party textures.
 */
const DRINK_COLORS = ['#a74336', '#538145', '#ca8638', '#437c94'];
const PACK_COLORS = ['#b54b3a', '#b68b36', '#4f7850', '#466b83', '#8e625a'];
const TILE_SIZE = 128;
// Defined in the leaf so the startup preload can name it without this module.
export { STATION_RETAIL_ART };
/** Station-local x shifts applied to the coffee and slush appliances, their
 * GLB groups (GasStationInstanced) and every fitting authored on them here.
 * The coffee machine's back corner stood 40 x 30 cm inside the drinks cabinet
 * (the top shelf end met its top at 2.2 m); the slush machine stood 15 cm into
 * the counter end. Each now clears its neighbour by 2 cm.
 */
export const STATION_APPLIANCE_SHIFT = { coffee: 0.44, slush: -0.17 } as const;
const shiftParts = (parts: THREE.BufferGeometry[], from: number, dx: number) =>
  parts.slice(from).forEach((part) => part.translate(dx, 0, 0));
export const RETAIL_LIGHT = {
  position: [-10.6, 4.15, -1.2] as [number, number, number],
  intensity: 48,
  distance: 8.5,
  color: '#fff4e4',
};

/** One padded sRGB atlas. Coloured fruit and grain emblems are deliberate print,
 * not generated pseudo-text. The white cell supplies untextured geometry too. */
export function createRetailAtlas() {
  const size = TILE_SIZE * 4;
  const bytes = new Uint8Array(size * size * 4);
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const cream = rgb('#f1e4c5'),
    ink = rgb('#414841');
  const colors = [...DRINK_COLORS, ...PACK_COLORS].map(rgb);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const tile = Math.floor(x / TILE_SIZE) + 4 * Math.floor(y / TILE_SIZE);
      const u = (x % TILE_SIZE) / TILE_SIZE,
        v = (y % TILE_SIZE) / TILE_SIZE;
      let c = [255, 255, 255];
      if (tile > 0) {
        c = cream;
        const accent = colors[(tile - 1) % colors.length];
        if (v < 0.1 || v > 0.9 || (tile >= 5 && u < 0.12)) c = accent;
        // Fruit disc / twin grain kernels, with a green stem and leaf.
        const circle = (cx: number, cy: number, radius: number) =>
          Math.hypot(u - cx, v - cy) < radius;
        if (tile <= 9) {
          if (circle(0.5, 0.52, 0.195)) c = accent;
          if (tile === 3 && Math.abs(u - 0.5) < 0.018 && v > 0.35 && v < 0.69) c = cream;
          if (tile === 3 && Math.abs(v - 0.52) < 0.018 && u > 0.33 && u < 0.68) c = cream;
          if (tile >= 5 && (circle(0.45, 0.58, 0.062) || circle(0.56, 0.46, 0.052))) c = cream;
          if (Math.abs(u - 0.5) < 0.012 && v > 0.7 && v < 0.77) c = ink;
          if (((u - 0.56) / 0.07) ** 2 + ((v - 0.735) / 0.025) ** 2 < 1) c = rgb('#637a45');
          if (v > 0.18 && v < 0.25 && u > 0.27 && u < 0.74 && Math.floor(u * 57) % 3) c = ink;
          if (v > 0.79 && v < 0.825 && u > 0.3 && u < 0.7) c = accent;
        } else if (tile <= 12) {
          c = rgb(tile === 10 ? '#ddd0ae' : tile === 11 ? '#bccbc5' : '#d6bfa3');
          if (v > 0.75 && v < 0.88 && u > 0.08 && u < 0.92) c = ink;
          if (v > 0.28 && v < 0.7 && u > 0.08 && u < 0.92) c = colors[tile - 9];
          if (v > 0.31 && v < 0.62 && Math.abs(u - 0.52) < (v - 0.24) * 0.7) c = cream;
          if (v > 0.1 && v < 0.22 && Math.floor(v * 90) % 4 === 0 && u > 0.08 && u < 0.88) c = ink;
        } else if (tile === 13) {
          if (v > 0.35 && v < 0.65 && u > 0.22 && u < 0.76 && Math.floor(u * 28) % 3) c = ink;
        } else if (tile === 14) {
          c = rgb('#102a2e');
          // A small idle till display. Seven-segment zeroes remain dark inside.
          for (const cx of [0.25, 0.49, 0.73]) {
            if (
              (Math.abs(u - cx) < 0.074 &&
                (Math.abs(v - 0.28) < 0.025 || Math.abs(v - 0.72) < 0.025)) ||
              (Math.abs(Math.abs(u - cx) - 0.074) < 0.02 && v > 0.28 && v < 0.72)
            )
              c = rgb('#9cceb2');
          }
          if (circle(0.38, 0.26, 0.016)) c = rgb('#9cceb2');
        } else {
          c = rgb('#21352e');
          if (circle(0.5, 0.5, 0.24)) c = rgb('#c6b888');
          if (u > 0.37 && u < 0.61 && v > 0.32 && v < 0.6) c = cream;
          if (Math.abs(u - 0.47) < 0.015 && v > 0.66 && v < 0.78) c = cream;
        }
      }
      const i = (y * size + x) * 4;
      bytes.set([...c, 255], i);
    }
  const texture = createColorDataTexture(bytes, size, size);
  texture.name = 'station-retail-authored-print';
  texture.anisotropy = 4;
  return texture;
}

export function createShopFloorTexture() {
  const size = 128,
    data = new Uint8Array(size * size * 4);
  const light = [202, 191, 167],
    dark = [87, 94, 87],
    grout = [113, 111, 99];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const joint = x % 64 < 2 || y % 64 < 2;
      const c = joint ? grout : (Math.floor(x / 64) + Math.floor(y / 64)) % 2 ? dark : light;
      const grain = ((x * 13 + y * 29 + x * y) % 7) - 3;
      data.set([...c.map((v) => v + grain), 255], (y * size + x) * 4);
    }
  const texture = createColorDataTexture(data, size, size);
  texture.name = 'station-ceramic-checker';
  texture.repeat.set(7.5 / 1.2, 9.5 / 1.2);
  texture.anisotropy = 4;
  return texture;
}

const atlas = createRetailAtlas();
export const SHOP_FLOOR_MATERIAL = new THREE.MeshStandardMaterial({
  map: createShopFloorTexture(),
  roughness: 0.66,
});
const PRINT_MATERIAL = new THREE.MeshStandardMaterial({
  map: atlas,
  vertexColors: true,
  roughness: 0.48,
});
const HARDWARE_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.48,
  metalness: 0.14,
});
const SLUSH_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.28,
  metalness: 0,
});
const GLASS_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#dae6e0',
  transparent: true,
  opacity: 0.14,
  roughness: 0.12,
  depthWrite: false,
});
const DISPLAY_MATERIAL = new THREE.MeshBasicMaterial({
  map: atlas,
  vertexColors: true,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.standard.factor,
  polygonOffsetUnits: POLYGON_OFFSET.standard.units,
});

type V3 = [number, number, number];

/** True only inside `buildShopFarKit`: the helpers below then drop the bevels
 * and halve the curve segments, for a kit seen from >= 21 m (see
 * `STATION_SHOP_LOD`). Every exported builder called outside it is unchanged.
 */
let farDetail = false;
const segments = (near: number) => (farDetail ? Math.max(6, Math.round(near / 2)) : near);
export function buildShopFarKit<T>(build: () => T): T {
  const previous = farDetail;
  farDetail = true;
  try {
    return build();
  } finally {
    farDetail = previous;
  }
}

/** The shop interior's level of detail, shared by the retail and souvenir kits.
 * The far kit takes over at `distance` from a kit's own centre and holds down to
 * 90% of it; the larger kit (retail) reaches 6.5 m from its centre, so far
 * stock is always >= 20 m away, where a 4 mm bevel is a fifth of a pixel at
 * 720p. The nearest benchmark camera (`overview`) is ~48 m from the shop.
 */
export const STATION_SHOP_LOD = { distance: 30, hysteresis: 0.1 } as const;
/** Centre and reach of a kit, so its LOD switches on the kit and not on the
 * station origin. Children are placed at `inverse` under a node at `centre`. */
export function shopLodFrame(parts: readonly THREE.BufferGeometry[]) {
  const bounds = new THREE.Box3();
  for (const g of parts) {
    if (!g.boundingBox) g.computeBoundingBox();
    bounds.union(g.boundingBox!);
  }
  const centre = bounds.getCenter(new THREE.Vector3());
  return {
    centre: centre.toArray() as V3,
    inverse: centre.clone().negate().toArray() as V3,
    reach: bounds.getSize(new THREE.Vector3()).length() / 2,
  };
}
/** Merged draws under an LOD must never be folded into a static batch, which
 * would draw them whatever level the LOD shows. */
export const SHOP_LOD_USER_DATA = { noStaticBatch: true } as const;

function styled(g: THREE.BufferGeometry, color: string, tile = 0) {
  const n = g.getAttribute('position').count;
  const c = new THREE.Color(color),
    data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(data, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(data, 3));
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      ((tile % 4) + 0.035 + (tile ? uv.getX(i) : 0.5) * 0.93) / 4,
      (Math.floor(tile / 4) + 0.035 + (tile ? uv.getY(i) : 0.5) * 0.93) / 4
    );
  }
  return g;
}
function joined(parts: THREE.BufferGeometry[]) {
  const plain = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const g = mergeGeometries(plain);
  new Set([...parts, ...plain]).forEach((p) => p.dispose());
  if (!g) throw new Error('Station retail geometry attributes must match');
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
function box(size: V3, at: V3, color: string, radius = 0.006) {
  return styled(
    (farDetail
      ? new THREE.BoxGeometry(...size)
      : new RoundedBoxGeometry(...size, 1, Math.min(radius, ...size.map((v) => v / 3)))
    ).translate(...at),
    color
  );
}
function lathe(profile: [number, number][], color: string, at: V3 = [0, 0, 0], around = 16) {
  return styled(
    new THREE.LatheGeometry(
      profile.map((p) => new THREE.Vector2(...p)),
      segments(around)
    ).translate(...at),
    color
  );
}
function label(w: number, h: number, at: V3, tile: number, yaw = 0) {
  return styled(new THREE.PlaneGeometry(w, h).rotateY(yaw).translate(...at), '#ffffff', tile);
}
/** F13: smooth cases, clear tanks, an open rack and words on the boards. */
const NEW_MACHINES = artOn('F13');
const shopKit = (): ShopKit => ({
  // An edge of 6 mm or less is a pixel or two from arm's length, so such a piece is a plain box.
  box: (size, at, colour, radius = 0.006) =>
    radius > 0.006
      ? box(size, at, colour, radius)
      : styled(new THREE.BoxGeometry(...size).translate(...at), colour),
  styled,
  far: farDetail,
});

export function createRetailBottleGeometry(color = DRINK_COLORS[0]) {
  // Closed underside and screw cap, round shoulders and narrow neck, 480 mm tall.
  return joined([
    lathe(
      [
        [0, 0],
        [0.087, 0],
        [0.102, 0.014],
        [0.105, 0.034],
        [0.102, 0.31],
        [0.099, 0.34],
        [0.086, 0.369],
        [0.052, 0.405],
        [0.045, 0.418],
        [0.045, 0.447],
        [0, 0.447],
      ],
      color
    ),
    lathe(
      [
        [0, 0.444],
        [0.05, 0.444],
        [0.052, 0.449],
        [0.052, 0.473],
        [0.048, 0.48],
        [0, 0.48],
      ],
      '#e5d5b0'
    ),
    lathe(
      [
        [0.046, 0.43],
        [0.052, 0.432],
        [0.052, 0.44],
        [0.046, 0.441],
      ],
      color
    ),
  ]);
}
export function createRetailPacketGeometry(color = PACK_COLORS[0], carton = false) {
  const g = farDetail
    ? new THREE.BoxGeometry(0.14, 0.3, 0.235, 1, 3, 1)
    : new THREE.BoxGeometry(0.14, 0.3, 0.235, 2, 6, 2);
  if (!carton) {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const t = Math.min(1, Math.abs(p.getY(i)) / 0.15);
      p.setX(i, p.getX(i) * (0.12 + 0.88 * Math.pow(1 - t, 0.4)));
      p.setZ(i, p.getZ(i) * (0.91 + 0.09 * t));
    }
    g.computeVertexNormals();
  }
  g.translate(0, 0.15, 0);
  return joined([
    styled(g, color),
    box([0.025, 0.012, 0.241], [0, 0.3, 0], color, 0.003),
    box([0.025, 0.01, 0.24], [0, 0.005, 0], color, 0.003),
  ]);
}
export const RETAIL_PRODUCTS = {
  bottles: [0, 1, 2, 3].flatMap((col) =>
    [0.4, 1.3, 2.2].flatMap((y) =>
      [-1, 0, 1].map((copy) => ({
        position: [-13.2 + col * 0.8 + copy * 0.215, y, -3.9] as V3,
        variant: col,
      }))
    )
  ),
  packets: [0.84, 1.64, 2.44, 3.24].flatMap((y, row) =>
    [-1.8, -0.9, 0, 0.9, 1.8].flatMap((z, col) =>
      [-1, 0, 1].map((copy) => ({
        position: [-14.65, y, z + copy * 0.25] as V3,
        variant: (col + row) % 5,
        carton: row % 2 === 1,
      }))
    )
  ),
};

function createPrintGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (const item of RETAIL_PRODUCTS.bottles) {
    parts.push(createRetailBottleGeometry(DRINK_COLORS[item.variant]).translate(...item.position));
    // Open cylindrical band over the body; UVs wrap the fruit emblem to both sides.
    const band = new THREE.CylinderGeometry(0.106, 0.106, 0.163, segments(20), 1, true);
    band
      .rotateY(Math.PI)
      .translate(0, 0.199, 0)
      .translate(...item.position);
    parts.push(styled(band, '#ffffff', item.variant + 1));
  }
  for (const item of RETAIL_PRODUCTS.packets) {
    parts.push(
      createRetailPacketGeometry(PACK_COLORS[item.variant], item.carton).translate(...item.position)
    );
    const [x, y, z] = item.position;
    const face = new THREE.PlaneGeometry(0.182, 0.211, 1, 8).rotateY(Math.PI / 2);
    const points = face.getAttribute('position');
    for (let i = 0; i < points.count; i++) {
      // Follow the six actual pouch facets, not a smooth mathematical surface
      // that can dip through them. Working if no body fragment cuts the print.
      const segment = (points.getY(i) + 0.156) / 0.05;
      const lo = Math.floor(segment),
        fraction = segment - lo;
      const facetX = (index: number) =>
        0.07 * (0.12 + 0.88 * Math.pow(Math.max(0, 1 - Math.abs(index * 0.05 - 0.15) / 0.15), 0.4));
      const x = item.carton ? 0.07 : THREE.MathUtils.lerp(facetX(lo), facetX(lo + 1), fraction);
      points.setX(i, x + 0.0015);
    }
    face.computeVertexNormals();
    parts.push(styled(face.translate(x, y + 0.156, z), '#ffffff', item.variant + 5));
  }
  for (const y of [0.84, 1.64, 2.44, 3.24])
    for (const z of [-1.8, -0.9, 0, 0.9, 1.8]) {
      parts.push(label(0.052, 0.052, [-14.477, y - 0.045, z], 13, Math.PI / 2));
    }
  for (const y of [0.375, 1.275, 2.175])
    for (const x of [-13.2, -12.4, -11.6, -10.8]) {
      parts.push(label(0.067, 0.067, [x, y, -3.623], 13));
    }
  if (NEW_MACHINES) parts.push(...rackCovers(shopKit()));
  // ART F13: goes when F13 is on for good
  for (let i = 0; i < (NEW_MACHINES ? 0 : 3); i++) {
    const y = 0.27 + i * 0.34;
    parts.push(box([0.62, 0.29, 0.027], [-10.5, y, 3.228], '#e9debf'));
    parts.push(label(0.248, 0.248, [-10.5, y, 3.244], 10 + i));
  }
  // Register operator key bank and the three-colour payment terminal.
  for (let col = 0; col < 3; col++)
    for (let row = 0; row < 3; row++) {
      const localX = -0.14 + col * 0.05;
      parts.push(
        box([0.042, 0.009, 0.037], [0, 0, 0], '#d8d3bc', 0.003)
          .rotateZ(Math.atan(0.27))
          .translate(-9 + localX, 1.2825 + localX * 0.27 + 0.007, -1.063 + row * 0.047)
      );
      parts.push(
        box(
          [0.029, 0.01, 0.027],
          [-9.045 + col * 0.045, 1.145, -0.461 + row * 0.04],
          row === 2 ? ['#b65447', '#c7af50', '#5c9362'][col] : '#c4c3b5',
          0.003
        )
      );
    }
  // Receipt leaves the register's operator side, above a real drawer seam.
  parts.push(box([0.002, 0.022, 0.19], [-9.252, 1.175, -0.96], '#171c1a', 0.0005));
  parts.push(
    styled(
      new THREE.PlaneGeometry(0.078, 0.084)
        .rotateY(-Math.PI / 2)
        .rotateZ(0.18)
        .translate(-9.276, 1.137, -0.96),
      '#e6dfc9',
      13
    )
  );
  // Coffee cup with a real open rim and dark drink below it.
  parts.push(
    lathe(
      [
        [0.052, 0.48],
        [0.071, 0.62],
        [0.075, 0.624],
        [0.074, 0.631],
        [0.068, 0.631],
        [0.063, 0.616],
        [0.048, 0.494],
      ],
      '#e8ddbf',
      [-9.47 + STATION_APPLIANCE_SHIFT.coffee, 0, -3.5]
    )
  );
  parts.push(
    styled(
      new THREE.CircleGeometry(0.063, segments(16))
        .rotateX(-Math.PI / 2)
        .translate(-9.47 + STATION_APPLIANCE_SHIFT.coffee, 0.615, -3.5),
      '#493425'
    )
  );
  // Rounded food ends, resting on stainless rollers instead of hovering in a box.
  // Each lies in the trough between two rollers (centres z -0.71 + 0.084 i,
  // radius 0.022, axis y 1.1): troughs at z -0.668, -0.5 and -0.332, where a
  // 0.038 m sausage touching both rollers centres at y 1.1 + 0.0428. At z
  // +-0.15 and y 1.15 two of them sat half on a roller crown (rt6-base).
  // A full grill, one in every trough (2026-12-09: three sausages in a
  // six-roller grill read as a toast rack, station-shop rt6). Each is a
  // slightly different cook, with the scorch bands the rollers leave and a
  // darker underside, so they read as food rather than three orange pills.
  const cooks = ['#a65a37', '#b8693f', '#9b4f30', '#b06240', '#a35835'];
  [-0.168, -0.084, 0, 0.084, 0.168].forEach((z, k) => {
    const sausage = styled(
      new THREE.CapsuleGeometry(0.037, 0.33, farDetail ? 2 : 6, segments(12))
        .rotateZ(Math.PI / 2)
        .translate(-10, 1.1428, -0.5 + z),
      cooks[k]
    );
    if (!farDetail) scorchSausage(sausage, -0.5 + z);
    parts.push(sausage);
  });
  const geometry = joined(parts);
  // ImageTexture rows run top to bottom; the original DataTexture helper runs
  // bottom to top. Reverse tile rows, preserve each label's upright local V.
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const v = uv.getY(i) * 4,
      row = Math.floor(v);
    uv.setY(i, (3 - row + (v - row)) / 4);
  }
  return geometry;
}

/** Roller scorch bands round a sausage lying along x, and a shaded underside. */
function scorchSausage(g: THREE.BufferGeometry, z: number) {
  const pos = g.getAttribute('position'),
    col = g.getAttribute('color');
  for (let i = 0; i < pos.count; i++) {
    const across = Math.atan2(pos.getY(i) - 1.1428, pos.getZ(i) - z);
    const band = Math.pow(Math.max(0, Math.cos(across * 3)), 6) * 0.32;
    const under = Math.max(0, -(pos.getY(i) - 1.1428) / 0.037) * 0.18;
    const f = 1 - band - under;
    col.setXYZ(i, col.getX(i) * f, col.getY(i) * f, col.getZ(i) * f);
  }
}

function createHardwareGeometry() {
  const p: THREE.BufferGeometry[] = [],
    metal = '#b6bcb3',
    black = '#29322e',
    orange = '#a4522f';
  const b = (s: V3, a: V3, c = metal, r = 0.006) => p.push(box(s, a, c, r));
  // Fridge service grille, door rails, hinges and shelf lips, inside the old shell.
  for (let i = 0; i < 5; i++)
    b([3.72, 0.025, 0.055], [-12, 0.105 + i * 0.047, -3.567], black, 0.003);
  for (const x of [-13.89, -12.045, -11.955, -10.11])
    b([0.035, 2.47, 0.035], [x, 1.605, -3.557], metal, 0.003);
  for (const x of [-13.91, -10.09])
    for (const y of [0.55, 2.62]) b([0.058, 0.14, 0.043], [x, y, -3.544], metal, 0.006);
  for (const y of [0.375, 1.275, 2.175]) b([3.77, 0.064, 0.018], [-12, y, -3.638], metal, 0.004);
  // Shelf leading edges and vertical dividers are furniture, all below goods.
  for (const y of [0.8, 1.6, 2.4, 3.2]) b([0.024, 0.055, 5.47], [-14.492, y, 0], '#a28f6a', 0.002);
  for (const z of [-2.72, 2.72]) b([0.07, 3.24, 0.065], [-14.94, 1.7, z], '#67563c');
  // Counter fronts: inset panels, kick rail and a narrow rounded working edge.
  b([0.055, 0.085, 2.46], [-8.232, 0.115, -1], black);
  for (const z of [-1.79, -1, -0.21]) {
    b([0.035, 0.62, 0.024], [-8.237, 0.56, z], '#3e3830', 0.003);
    b([0.028, 0.026, 0.72], [-8.239, 0.86, z], '#8b7655', 0.003);
  }
  b([0.025, 0.044, 2.53], [-8.208, 1.025, -1], metal);
  // Magazine display ledges support all three visible issues.
  // ART F13: goes when F13 is on for good
  if (!NEW_MACHINES)
    for (let i = 0; i < 3; i++) b([0.66, 0.022, 0.078], [-10.5, 0.118 + i * 0.34, 3.24], '#aa9670');
  const coffeeStart = p.length;
  // Coffee fascia, dosing head, drip grille and seated cup platform, facing +X.
  // The delivered housing owns the actual recessed bay; don't cover it with
  // a flat opaque fascia. Working if the spouts remain in front of that recess.
  b([0.16, 0.055, 0.4], [-9.49, 0.455, -3.5], metal);
  for (let i = 0; i < 7; i++)
    b([0.146, 0.007, 0.017], [-9.49, 0.487, -3.66 + i * 0.053], black, 0.001);
  b([0.13, 0.11, 0.19], [-9.53, 0.95, -3.5], metal);
  for (const z of [-3.545, -3.455])
    p.push(
      lathe(
        [
          [0, 0.845],
          [0.015, 0.845],
          [0.015, 0.905],
          [0, 0.905],
        ],
        metal,
        [-9.48, 0, z],
        8
      )
    );
  for (let i = 0; i < 7; i++)
    b([0.013, 0.018, 0.38], [-9.589, 0.125 + i * 0.035, -3.5], black, 0.001);
  for (const z of [-3.64, -3.36]) b([0.025, 0.045, 0.045], [-9.567, 1.23, z], '#d4cbb3');
  for (const z of [-3.84, -3.16]) b([0.025, 1.88, 0.018], [-9.597, 1.1, z], metal, 0.003);
  shiftParts(p, coffeeStart, STATION_APPLIANCE_SHIFT.coffee);
  // Till drawer seam and side vents sit below the sloping operator deck.
  b([0.004, 0.011, 0.35], [-9.252, 1.095, -1], black, 0.001);
  b([0.008, 0.017, 0.1], [-9.257, 1.082, -1], metal, 0.002);
  for (let i = 0; i < 5; i++)
    b([0.13, 0.006, 0.003], [-9.01, 1.112 + i * 0.018, -1.202], black, 0.001);
  const slushStart = p.length;
  // Twin cylindrical slush hoppers, domed lids, collars and tapered tap heads.
  for (const x of [-10.15, -9.85]) {
    // ART F13: goes when F13 is on for good
    if (!NEW_MACHINES) {
      p.push(
        lathe(
          [
            [0, 1.595],
            [0.137, 1.595],
            [0.137, 1.617],
            [0.125, 1.646],
            [0.085, 1.665],
            [0, 1.673],
          ],
          black,
          [x, 0, -1.9]
        )
      );
      p.push(
        lathe(
          [
            [0.119, 1.014],
            [0.128, 1.014],
            [0.128, 1.05],
            [0.119, 1.05],
          ],
          metal,
          [x, 0, -1.9]
        )
      );
      // Top collar on the glass rim (1.587), under the lid skirt (1.595). With
      // only the 0.14-opacity bowl between them the lid read as floating over
      // the hopper (rt6-base station-shop).
      p.push(
        lathe(
          [
            [0.119, 1.57],
            [0.128, 1.57],
            [0.128, 1.597],
            [0.119, 1.597],
          ],
          metal,
          [x, 0, -1.9]
        )
      );
    }
    b([0.098, 0.12, 0.094], [x, 0.833, -1.707], black, 0.02);
    // Chrome dispensing nozzle collar and articulated slush tap handle.
    p.push(
      lathe(
        [
          [0, 0.742],
          [0.014, 0.742],
          [0.018, 0.775],
          [0.024, 0.785],
          [0, 0.785],
        ],
        metal,
        [x, 0, -1.705],
        8
      )
    );
    b([0.05, 0.13, 0.027], [x, 0.927, -1.653], '#cbbd9c', 0.012);
    b([0.038, 0.022, 0.044], [x, 0.87, -1.662], metal, 0.004);
  }
  b([0.66, 0.075, 0.24], [-10, 0.684, -1.76], black, 0.012);
  for (let i = 0; i < 10; i++)
    b([0.027, 0.009, 0.21], [-10.28 + i * 0.062, 0.726, -1.76], metal, 0.002);
  shiftParts(p, slushStart, STATION_APPLIANCE_SHIFT.slush);
  // The grill used to float at y=.7. This toe-recessed cupboard seats it on the floor.
  if (NEW_MACHINES) p.push(...shopMachines(shopKit()));
  else {
    // ART F13: goes when F13 is on for good
    b([0.58, 0.59, 0.47], [-10, 0.405, -0.5], orange, 0.013);
    b([0.51, 0.1, 0.4], [-10, 0.13, -0.5], black);
    b([0.016, 0.39, 0.012], [-9.703, 0.413, -0.5], black, 0.002);
    b([0.03, 0.07, 0.017], [-9.697, 0.56, -0.51], metal);
  }
  // Roller-grill front control strip and twin heat-regulator knobs facing the customer aisle.
  b([0.022, 0.075, 0.42], [-9.71, 0.755, -0.5], black, 0.003);
  for (const dz of [-0.11, 0.11]) {
    const knob = lathe(
      [
        [0, 0],
        [0.022, 0],
        [0.022, 0.024],
        [0.016, 0.028],
        [0, 0.028],
      ],
      metal,
      [0, 0, 0],
      10
    );
    knob.rotateZ(-Math.PI / 2).translate(-9.698, 0.755, -0.5 + dz);
    p.push(knob);
  }
  for (let i = 0; i < 6; i++) {
    const roller = lathe(
      [
        [0, -0.245],
        [0.022, -0.245],
        [0.022, 0.245],
        [0, 0.245],
      ],
      metal,
      [0, 0, 0],
      10
    );
    roller.rotateZ(Math.PI / 2).translate(-10, 1.1, -0.71 + i * 0.084);
    p.push(roller);
  }
  for (const x of [-10.28, -9.72]) b([0.018, 0.315, 0.02], [x, 1.2575, -0.7], metal, 0.003);
  for (const z of [-0.71, -0.29]) b([0.57, 0.012, 0.015], [-10, 1.411, z], metal, 0.002);
  // Interior skirting and the existing orange/charcoal identity continue inside.
  for (const z of [-4.79, 4.79]) {
    if (z < 0) b([7.57, 0.115, 0.034], [-12, 0.145, z], black, 0.003);
    else for (const x of [-14.22, -9.78]) b([3.13, 0.115, 0.034], [x, 0.145, z], black, 0.003);
    b([7.57, 0.15, 0.026], [-12, 3.71, z], orange, 0.002);
    b([7.57, 0.065, 0.028], [-12, 3.55, z], black, 0.002);
  }
  b([0.034, 0.115, 9.51], [-15.78, 0.145, 0], black, 0.003);
  b([0.034, 0.15, 9.51], [-15.78, 3.71, 0], orange, 0.002);
  b([0.035, 0.065, 9.51], [-15.78, 3.55, 0], black, 0.002);
  // Recessed ceiling cassette replaces the previous floating bright slab.
  b([1.62, 0.12, 1.62], [-12, 4.49, 0], black, 0.01);
  for (const x of [-12.77, -11.23]) b([0.032, 0.025, 1.54], [x, 4.418, 0], metal);

  // Retro Dead Dino self-serve coffee & tea bar, wall menu board, checkout pastry display,
  // receipt printer, nested emerald shopping baskets & folded wet-floor sign (04-station-interior.png).
  // All coordinates stay strictly inside x in (-15.78, -8.25), y in (0.09, 4.40), z in (-4.75, +4.75)
  // and > 1.3 m clear of the side entrance opening ray at x = -12.
  const emerald = '#194a3b';
  const cream = '#ece3ce';
  const woodWarm = '#8c643c';
  const brass = '#c29b42';
  const pastryTan = '#c98842';
  const icingPink = '#d67c8c';
  const safetyYellow = '#e2a922';

  // 1. Self-serve emerald & cream coffee bar cabinet tucked against bare left-rear wall ([-15.22, 0.09..1.05, +3.65])
  b([0.84, 0.9, 1.52], [-15.22, 0.54, 3.65], emerald, 0.008);
  b([0.9, 0.06, 1.58], [-15.2, 1.02, 3.65], woodWarm, 0.006);
  // Twin insulated stainless thermal coffee urns (regular black cap + decaf orange cap)
  for (const [uz, capCol] of [
    [3.22, black],
    [3.62, orange],
  ] as const) {
    p.push(
      lathe(
        [
          [0, 1.05],
          [0.13, 1.05],
          [0.135, 1.48],
          [0.11, 1.52],
          [0, 1.52],
        ],
        metal,
        [-15.24, 0, uz],
        12
      )
    );
    b([0.09, 0.08, 0.09], [-15.24, 1.55, uz], capCol, 0.004);
    b([0.1, 0.03, 0.03], [-15.08, 1.18, uz], black, 0.002); // pouring spigot
  }
  // Stacked takeaway paper coffee cups & lid organizer beside urns (z = 4.12)
  b([0.28, 0.24, 0.42], [-15.18, 1.17, 4.12], black, 0.004);
  for (const cz of [4.0, 4.24] as const) {
    p.push(
      lathe(
        [
          [0, 1.29],
          [0.042, 1.29],
          [0.056, 1.48],
          [0, 1.48],
        ],
        cream,
        [-15.18, 0, cz],
        10
      )
    );
  }
  // Framed retro emerald & cream wall menu board mounted above coffee bar ([-15.72, 2.38, +3.65])
  b([0.05, 0.92, 1.42], [-15.72, 2.38, 3.65], black, 0.004);
  b([0.04, 0.8, 1.3], [-15.695, 2.38, 3.65], emerald, 0.002);
  b([0.03, 0.14, 1.18], [-15.68, 2.66, 3.65], orange, 0.002);
  // ART F13: the bars that stand for words go when F13 is on for good, here and below.
  for (const my of NEW_MACHINES ? [] : ([2.46, 2.3, 2.14] as const)) {
    b([0.025, 0.045, 1.02], [-15.68, my, 3.65], cream, 0.002);
  }

  // 2. Checkout counter impulse-buy wooden pastry tray with glazed donuts & thermal receipt printer
  // seated cleanly on counter top (`y = 1.0`, `x = -8.98`, `z = -1.62` clear of register at `z = -1.0`)
  b([0.38, 0.04, 0.48], [-8.98, 1.02, -1.64], woodWarm, 0.004);
  b([0.4, 0.022, 0.5], [-8.98, 1.045, -1.64], brass, 0.003);
  for (const [dx, dz, glaze] of [
    [-0.08, -1.76, icingPink],
    [0.08, -1.64, '#5a3924'],
    [-0.06, -1.5, cream],
  ] as const) {
    p.push(
      styled(
        new THREE.TorusGeometry(0.055, 0.024, 6, 10)
          .rotateX(Math.PI / 2)
          .translate(-8.98 + dx, 1.08, dz),
        pastryTan
      )
    );
    p.push(
      styled(
        new THREE.TorusGeometry(0.052, 0.015, 6, 10)
          .rotateX(Math.PI / 2)
          .translate(-8.98 + dx, 1.094, dz),
        glaze
      )
    );
  }
  // Thermal receipt printer with paper tongue beside register (`[-8.96, 1.07, -1.32]`)
  b([0.16, 0.12, 0.18], [-8.96, 1.06, -1.32], black, 0.004);
  b([0.09, 0.08, 0.014], [-8.96, 1.15, -1.32], cream, 0.002);

  // 3. Nested stack of three dark-emerald shopping baskets (`[-14.22, 0.09..0.52, +3.72]`)
  // and properly leaned yellow A-frame wet-floor sign (`[-13.48, 0.09..0.64, +4.22]`, clear of x = -12 door)
  for (let k = 0; k < 3; k += 1) {
    const by = 0.19 + k * 0.11;
    b([0.44, 0.18, 0.3], [-14.22, by, 3.72], emerald, 0.005);
    b([0.46, 0.03, 0.32], [-14.22, by + 0.09, 3.72], brass, 0.003);
  }
  for (const s of [-1, 1] as const) {
    p.push(
      styled(
        new THREE.BoxGeometry(0.28, 0.54, 0.028)
          .rotateX(-s * 0.22)
          .translate(-13.48, 0.35, 4.22 + s * 0.06),
        safetyYellow
      )
    );
  }
  // Top hinge crest & dark warning triangle accent on wet-floor A-frame
  b([0.28, 0.036, 0.055], [-13.48, 0.615, 4.22], safetyYellow, 0.004);
  b([0.12, 0.12, 0.012], [-13.48, 0.39, 4.3], black, 0.002);

  // 4. Coir & charcoal entrance welcome mat inside side doorway (`[-12.0, 0.092, +4.04]`,
  // well south of the z = 5.3..4.5 doorway ray clearance check)
  b([1.36, 0.018, 0.68], [-12.0, 0.092, 4.04], black, 0.004);
  b([1.22, 0.022, 0.54], [-12.0, 0.095, 4.04], '#9e7a4b', 0.003);
  b([1.08, 0.024, 0.1], [-12.0, 0.097, 4.04], emerald, 0.002);

  // 5. Compact central retro bakery & road-snack promo island (`[-12.15, 0.09..1.24, -1.35]`,
  // clear of snack shelves, drinks cooler, counter, magazine rack & doorway)
  const ix = -12.15;
  const iz = -1.35;
  b([0.96, 0.08, 0.72], [ix, 0.13, iz], black, 0.004); // recessed toe-kick plinth
  b([1.02, 0.68, 0.78], [ix, 0.51, iz], emerald, 0.008); // forest-emerald cabinet body
  for (const dx of [-0.46, 0.46] as const) {
    for (const dz of [-0.34, 0.34] as const) {
      b([0.04, 0.66, 0.04], [ix + dx, 0.51, iz + dz], brass, 0.004);
    }
  }
  b([1.08, 0.06, 0.84], [ix, 0.88, iz], woodWarm, 0.008); // bevelled butcher-block oak deck
  // Two woven oak bakery baskets on deck stocked with crusty golden loaves & pretzel rolls
  for (const bx of [ix - 0.26, ix + 0.24] as const) {
    b([0.42, 0.12, 0.52], [bx, 0.97, iz + 0.04], '#7a542f', 0.006);
    b([0.38, 0.08, 0.46], [bx, 1.0, iz + 0.04], cream, 0.004); // linen basket liner
  }
  for (const [lx, lz, col] of [
    [-0.32, -0.06, pastryTan],
    [-0.2, 0.12, '#b97230'],
    [0.18, -0.08, '#c27b35'],
    [0.3, 0.1, pastryTan],
    [0.24, 0.02, '#a86429'],
  ] as const) {
    b([0.14, 0.09, 0.22], [ix + lx, 1.07, iz + lz], col, 0.036);
  }
  // Small framed retro emerald & orange tabletop bakery specials placard at back edge
  b([0.44, 0.28, 0.03], [ix, 1.1, iz - 0.32], brass, 0.004);
  b([0.38, 0.22, 0.036], [ix, 1.1, iz - 0.32], emerald, 0.002);
  b([0.32, 0.05, 0.04], [ix, 1.16, iz - 0.32], orange, 0.002);
  if (!NEW_MACHINES) b([0.28, 0.03, 0.04], [ix, 1.07, iz - 0.32], cream, 0.002);

  // 6. Countertop condiment caddy, stainless napkin dispenser & brass-lidded cookie jar
  // (seated on counter at z = -0.02 clear of register z = -1.0 & terminal z = -0.46)
  b([0.28, 0.04, 0.22], [-9.02, 1.02, -0.02], woodWarm, 0.004);
  // Red ketchup & yellow mustard squeeze bottles
  for (const [cx, cz, col] of [
    [-9.08, -0.04, '#b8352a'],
    [-8.96, -0.04, '#d8a62a'],
  ] as const) {
    p.push(
      lathe(
        [
          [0, 1.04],
          [0.034, 1.04],
          [0.036, 1.17],
          [0.018, 1.21],
          [0.008, 1.245],
          [0, 1.245],
        ],
        col,
        [cx, 0, cz],
        10
      )
    );
  }
  // Brushed stainless napkin dispenser beside condiment caddy
  b([0.14, 0.16, 0.11], [-8.84, 1.08, 0.12], metal, 0.006);
  b([0.11, 0.11, 0.116], [-8.84, 1.08, 0.12], cream, 0.002);
  // Brass-lidded cookie jar on front-right counter corner (`[-8.66, 1.02, -1.84]`)
  p.push(
    lathe(
      [
        [0, 1.0],
        [0.088, 1.0],
        [0.095, 1.19],
        [0.078, 1.22],
        [0, 1.22],
      ],
      cream,
      [-8.66, 0, -1.84],
      12
    )
  );
  p.push(
    lathe(
      [
        [0, 1.22],
        [0.082, 1.22],
        [0.075, 1.25],
        [0.025, 1.28],
        [0, 1.28],
      ],
      brass,
      [-8.66, 0, -1.84],
      12
    )
  );

  // 7. Retro framed emerald/orange/cream header fascia panel on bare upper wall above cold drinks cooler
  b([3.68, 0.36, 0.045], [-12.0, 3.24, -4.74], black, 0.004);
  b([3.56, 0.28, 0.052], [-12.0, 3.24, -4.74], emerald, 0.002);
  if (!NEW_MACHINES) b([3.4, 0.06, 0.058], [-12.0, 3.31, -4.74], orange, 0.002);
  for (const hx of NEW_MACHINES ? [] : ([-13.0, -12.0, -11.0] as const)) {
    b([0.66, 0.055, 0.058], [hx, 3.19, -4.74], cream, 0.002);
  }
  return joined(p);
}
function createGlassGeometry() {
  const p: THREE.BufferGeometry[] = NEW_MACHINES ? slushGlass(shopKit()) : [];
  // ART F13: goes when F13 is on for good
  for (const x of NEW_MACHINES ? [] : [-10.15, -9.85].map((x) => x + STATION_APPLIANCE_SHIFT.slush))
    p.push(
      styled(
        new THREE.CylinderGeometry(0.121, 0.121, 0.55, 16, 1, true).translate(x, 1.312, -1.9),
        '#ffffff'
      )
    );
  // Three panes with open customer side; no translucent solid box over the food.
  p.push(styled(new THREE.PlaneGeometry(0.56, 0.3).translate(-10, 1.26, -0.714), '#ffffff'));
  for (const x of [-10.282, -9.718])
    p.push(
      styled(
        new THREE.PlaneGeometry(0.42, 0.3)
          .rotateY(x < -10 ? -Math.PI / 2 : Math.PI / 2)
          .translate(x, 1.26, -0.5),
        '#ffffff'
      )
    );
  p.push(
    styled(
      new THREE.PlaneGeometry(0.56, 0.42).rotateX(-Math.PI / 2).translate(-10, 1.413, -0.5),
      '#ffffff'
    )
  );
  return joined(p);
}
/**
 * The auger's churn, painted into the slush: pale frozen ribbons winding up
 * the bowl. Flat pink and blue cylinders read as painted posts behind 0.14
 * glass (2026-12-09, station-shop rt6); the ribbons are what says
 * "turning ice".
 */
function churnSlush(g: THREE.BufferGeometry, x: number, pale: string) {
  const pos = g.getAttribute('position'),
    col = g.getAttribute('color'),
    ice = new THREE.Color(pale),
    c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const theta = Math.atan2(pos.getZ(i) + 1.9, pos.getX(i) - x);
    const ribbon = Math.pow(0.5 + 0.5 * Math.sin(theta * 2 + pos.getY(i) * 34), 5) * 0.7;
    c.fromArray(col.array, i * 3).lerp(ice, ribbon);
    col.setXYZ(i, c.r, c.g, c.b);
  }
  return g;
}
/** Wet bowl highlight: a bright sliver on the +x (customer) quarter of each bowl. */
function bowlGlint(x: number, start: number, width: number) {
  return styled(
    new THREE.CylinderGeometry(0.1235, 0.1235, 0.44, 3, 1, true, start, width).translate(
      x,
      1.3,
      -1.9
    ),
    '#eef4f3'
  );
}
function createSlushGeometry() {
  if (NEW_MACHINES) return joined(slushPool(shopKit()));
  // ART F13: the rest, with `churnSlush` and `bowlGlint`, goes when F13 is on for good
  const fill: [number, number][] = [
    [0, 1.042],
    [0.095, 1.042],
  ];
  for (let y = 1.064; y < 1.5; y += 0.022) fill.push([0.107, y]);
  fill.push([0.107, 1.5], [0, 1.5]);
  return joined(
    [-10.15, -9.85]
      .map((x) => x + STATION_APPLIANCE_SHIFT.slush)
      .flatMap((x, i) => [
        // Filled to just under the collar, as a running machine is: at 1.493
        // a 10 cm band of empty glass separated the slush from the lid.
        churnSlush(
          lathe(fill, i === 0 ? '#b94743' : '#407f9e', [x, 0, -1.9], 24),
          x,
          i === 0 ? '#e7b1aa' : '#b4dbe9'
        ),
        bowlGlint(x, Math.PI / 2 - 0.62, 0.11),
        bowlGlint(x, Math.PI / 2 - 0.42, 0.04),
        // The auger's chrome spindle nose standing through the frozen crown.
        lathe(
          [
            [0, 1.53],
            [0.016, 1.53],
            [0.016, 1.575],
            [0.01, 1.586],
            [0, 1.588],
          ],
          '#c9cfcc',
          [x, 0, -1.9],
          10
        ),
        // A paler frozen crown, so the contents read as ice rather than paint.
        lathe(
          [
            [0, 1.5],
            [0.107, 1.5],
            [0.107, 1.536],
            [0.09, 1.552],
            [0, 1.56],
          ],
          i === 0 ? '#e2aaa4' : '#a8d2e3',
          [x, 0, -1.9]
        ),
      ])
  );
}
export const RETAIL_GEOMETRY = {
  goods: createPrintGeometry(),
  hardware: createHardwareGeometry(),
  glass: createGlassGeometry(),
  slush: createSlushGeometry(),
  displays: joined([
    label(0.3, 0.2, [-8.739, 1.235, -1], 14, Math.PI / 2),
    label(0.36, 0.44, [-9.588 + STATION_APPLIANCE_SHIFT.coffee, 1.5, -3.5], 15, Math.PI / 2),
    ...(NEW_MACHINES ? shopScreens(shopKit()) : []),
  ]),
};
/** The two heavy draws at distance: plain boxes and halved curves (the curved
 * pack prints keep their eight rows). Glass, slush and displays are small and
 * shared by both levels. */
export const RETAIL_FAR_GEOMETRY = buildShopFarKit(() => ({
  goods: createPrintGeometry(),
  hardware: createHardwareGeometry(),
}));
export const RETAIL_LOD_FRAME = shopLodFrame([RETAIL_GEOMETRY.goods, RETAIL_GEOMETRY.hardware]);

/** Grounded retro petrol-forecourt micro-craft in station-local metres, mounted
 * outside `RETAIL_GEOMETRY` so shop-interior bounds and LOD reach stay exact.
 * Strictly dielectric (`metalness: 0`) split across matte masonry/rubber/foliage
 * and satin painted enamel, plus one south-east entry dusk bollard lens.
 */
function createForecourtHeroCraft() {
  const matte = new PlotGeometry();
  const enamel = new PlotGeometry();
  const ground = EXTERIOR_LAYERS.ground;
  const islandTop = 0.2;

  const cyl = (
    target: PlotGeometry,
    rTop: number,
    rBot: number,
    h: number,
    at: V3,
    colour: string,
    seg = 12,
    rot?: V3
  ) => {
    const geom = new THREE.CylinderGeometry(rTop, rBot, h, seg);
    if (rot) {
      if (rot[0]) geom.rotateX(rot[0]);
      if (rot[1]) geom.rotateY(rot[1]);
      if (rot[2]) geom.rotateZ(rot[2]);
    }
    geom.translate(at[0], at[1], at[2]);
    target.add(geom, colour);
  };

  const concrete = '#9c9789';
  const concreteDark = '#787368';
  const asphaltJoint = '#2b3033';
  const rubber = '#23272a';
  const ironDark = '#2d3236';
  const ironMid = '#3b4146';
  const sumpBlack = '#1a1d20';
  const soilDark = '#3b2d21';
  const emerald = '#1b4b3e';
  const terracotta = '#b95037';
  const orange = '#c8562b';
  const cream = '#efdfbe';
  const safetyYellow = '#e2a922';
  const brass = '#c29b42';
  const iceBlue = '#2a6796';
  const washBlue = '#2b6fa8';
  const timberCrate = '#9a7248';
  const barkDark = '#5e432b';
  const barkMid = '#7a593a';
  const foliageCols = ['#2d5330', '#446e3c', '#557a4c', '#375c38'] as const;
  const lavender = '#7a5fa4';
  const marigold = '#d99a26';
  const coral = '#cc5138';

  // 1. Precast concrete forecourt perimeter kerbs framing north (z = -7.12) & south (z = +7.12)
  // asphalt edges, with painted safety-yellow/charcoal entry hazard kerb blocks at the east flare.
  const southStart = -7.6;
  const southSpan = 17.2 / 9;
  for (let i = 0; i < 9; i += 1) {
    const cx = southStart + (i + 0.5) * southSpan;
    if (i === 8) {
      for (let s = 0; s < 4; s += 1) {
        const sx = southStart + i * southSpan + (s + 0.5) * (southSpan / 4);
        const col = s % 2 === 0 ? safetyYellow : rubber;
        (s % 2 === 0 ? enamel : matte).box(
          [southSpan / 4 - 0.02, 0.135, 0.24],
          [sx, ground + 0.0675, 7.12],
          col
        );
      }
    } else {
      matte.box([southSpan - 0.05, 0.13, 0.24], [cx, ground + 0.065, 7.12], concrete);
      matte.box([southSpan - 0.07, 0.024, 0.19], [cx, ground + 0.135, 7.12], '#aea89a');
    }
    if (i < 8) {
      matte.box(
        [0.05, 0.11, 0.21],
        [southStart + (i + 1) * southSpan, ground + 0.055, 7.12],
        asphaltJoint
      );
    }
  }
  const northStart = -6.8;
  const northSpan = 15.4 / 8;
  for (let i = 0; i < 8; i += 1) {
    const cx = northStart + (i + 0.5) * northSpan;
    if (i === 7) {
      for (let s = 0; s < 4; s += 1) {
        const sx = northStart + i * northSpan + (s + 0.5) * (northSpan / 4);
        const col = s % 2 === 0 ? safetyYellow : rubber;
        (s % 2 === 0 ? enamel : matte).box(
          [northSpan / 4 - 0.02, 0.135, 0.24],
          [sx, ground + 0.0675, -7.12],
          col
        );
      }
    } else {
      matte.box([northSpan - 0.05, 0.13, 0.24], [cx, ground + 0.065, -7.12], concrete);
      matte.box([northSpan - 0.07, 0.024, 0.19], [cx, ground + 0.135, -7.12], '#aea89a');
    }
    if (i < 7) {
      matte.box(
        [0.05, 0.11, 0.21],
        [northStart + (i + 1) * northSpan, ground + 0.055, -7.12],
        asphaltJoint
      );
    }
  }

  // 2. Vulcanized-rubber parking wheel stops with safety-yellow chevrons in front of the
  // north Air/Water (+5.2) & Car Vacuum (+7.45) bays and two south short-stay waiting bays.
  for (const [wx, wz] of [
    [5.2, -6.58],
    [7.45, -6.58],
    [1.2, 6.54],
    [3.8, 6.54],
  ] as const) {
    matte.box([1.42, 0.055, 0.15], [wx, ground + 0.0275, wz], rubber);
    matte.box([1.36, 0.048, 0.105], [wx, ground + 0.078, wz], rubber);
    for (const dx of [-0.42, 0, 0.42] as const) {
      enamel.box([0.18, 0.052, 0.112], [wx + dx, ground + 0.079, wz], safetyYellow);
    }
    for (const dx of [-0.56, 0.56] as const) {
      cyl(matte, 0.018, 0.018, 0.018, [wx + dx, ground + 0.105, wz], ironMid, 8);
    }
  }

  // 3. Underground fuel-tanker fill-point concrete apron & triple color-coded cast-iron
  // inspection manholes (`[+8.45, ground, -4.85]`, low-profile drive-over pad in foreground).
  const tx = 8.45;
  const tz = -4.85;
  matte.box([2.38, 0.018, 1.1], [tx, ground + 0.009, tz], ironDark);
  matte.box([2.32, 0.024, 1.04], [tx, ground + 0.012, tz], '#8c887d');
  for (const dx of [-1.06, 1.06] as const) {
    for (const dz of [-0.43, 0.43] as const) {
      enamel.box([0.14, 0.028, 0.14], [tx + dx, ground + 0.014, tz + dz], safetyYellow);
    }
  }
  for (const [mx, ringCol] of [
    [tx - 0.7, terracotta],
    [tx, emerald],
    [tx + 0.7, brass],
  ] as const) {
    cyl(matte, 0.28, 0.29, 0.022, [mx, ground + 0.026, tz], ironDark, 16);
    cyl(enamel, 0.245, 0.245, 0.026, [mx, ground + 0.029, tz], ringCol, 16);
    cyl(matte, 0.2, 0.2, 0.03, [mx, ground + 0.031, tz], ironMid, 16);
    matte.box([0.34, 0.008, 0.022], [mx, ground + 0.048, tz], ironDark);
    matte.box([0.022, 0.008, 0.34], [mx, ground + 0.048, tz], ironDark);
  }
  matte.box([0.24, 0.02, 0.2], [tx, ground + 0.028, tz + 0.37], ironDark);
  enamel.box([0.1, 0.024, 0.06], [tx, ground + 0.03, tz + 0.37], safetyYellow);

  // 4. Recessed cast-iron forecourt linear slot-drainage channel across canopy east drip-line
  // (`x = +7.55`, `z in [-3.40, +3.40]`, flush 1.6 cm drive-over drain).
  const drX = 7.55;
  matte.box([0.045, 0.016, 6.84], [drX - 0.105, ground + 0.008, 0], concrete);
  matte.box([0.045, 0.016, 6.84], [drX + 0.105, ground + 0.008, 0], concrete);
  matte.box([0.17, 0.01, 6.8], [drX, ground + 0.005, 0], sumpBlack);
  matte.box([0.016, 0.016, 6.8], [drX - 0.068, ground + 0.009, 0], ironMid);
  matte.box([0.016, 0.016, 6.8], [drX + 0.068, ground + 0.009, 0], ironMid);
  for (let i = 0; i < 28; i += 1) {
    const gz = -3.24 + i * 0.24;
    matte.box([0.155, 0.015, 0.055], [drX, ground + 0.01, gz], ironMid);
  }

  // 5. Safety-yellow & matte-charcoal tubular pump-island nose crash bollards (`x = +-5.36, z = +-0.88`)
  // and heavy vulcanized-rubber island-end kerb bumpers (`x = +-5.055, z = 0`).
  for (const sideX of [-1, 1] as const) {
    const bx = sideX * 5.36;
    for (const bz of [-0.88, 0.88] as const) {
      matte.box([0.24, 0.032, 0.24], [bx, ground + 0.016, bz], rubber);
      for (const ox of [-0.085, 0.085] as const) {
        for (const oz of [-0.085, 0.085] as const) {
          matte.box([0.026, 0.018, 0.026], [bx + ox, ground + 0.038, bz + oz], ironMid);
        }
      }
      cyl(enamel, 0.068, 0.074, 0.76, [bx, ground + 0.41, bz], safetyYellow, 12);
      cyl(matte, 0.074, 0.074, 0.082, [bx, ground + 0.52, bz], rubber, 12);
      cyl(matte, 0.074, 0.074, 0.082, [bx, ground + 0.67, bz], rubber, 12);
      cyl(matte, 0.056, 0.068, 0.042, [bx, ground + 0.81, bz], rubber, 12);
      cyl(matte, 0.036, 0.056, 0.022, [bx, ground + 0.84, bz], emerald, 12);
    }
    const kx = sideX * 5.055;
    matte.box([0.11, 0.14, 1.24], [kx, ground + 0.11, 0], rubber);
    for (const sz of [-0.36, 0, 0.36] as const) {
      enamel.box([0.118, 0.095, 0.14], [kx, ground + 0.11, sz], safetyYellow);
    }
  }

  // 6. Twin retro matte-charcoal & satin-orange squeegee / disposable-glove service valets
  // bolted cleanly between each back-to-back fuel pump pair (`x = +-3.0, z = 0`, `y = 0.20`).
  for (const vx of [-3.0, 3.0] as const) {
    matte.box([0.38, 0.035, 0.38], [vx, islandTop + 0.0175, 0], rubber);
    matte.box([0.3, 0.62, 0.3], [vx, islandTop + 0.345, 0], ironDark);
    enamel.box([0.34, 0.14, 0.34], [vx, islandTop + 0.72, 0], orange);
    enamel.box([0.31, 0.03, 0.31], [vx, islandTop + 0.805, 0], cream);
    for (const faceZ of [-1, 1] as const) {
      enamel.box([0.22, 0.22, 0.03], [vx, islandTop + 0.48, faceZ * 0.155], cream);
      matte.box([0.15, 0.04, 0.036], [vx, islandTop + 0.45, faceZ * 0.158], rubber);
      enamel.box([0.2, 0.04, 0.034], [vx, islandTop + 0.555, faceZ * 0.158], orange);
    }
    // Side screenwash bucket cradle + angled rubber-blade squeegee on +X cheek
    matte.box([0.16, 0.22, 0.24], [vx + 0.21, islandTop + 0.64, 0], ironDark);
    enamel.box([0.12, 0.02, 0.2], [vx + 0.21, islandTop + 0.745, 0], washBlue);
    cyl(
      enamel,
      0.012,
      0.012,
      0.44,
      [vx + 0.22, islandTop + 0.88, 0.02],
      cream,
      8,
      [0.14, 0, -0.18]
    );
    matte.box([0.035, 0.042, 0.2], [vx + 0.26, islandTop + 1.09, 0.05], rubber);
  }

  // 7a. Classic steel-mesh propane-cylinder exchange cage flush against right shopfront glazing
  // (`[-7.44, ground, -2.95]`, clear of kickplate, -4.2 pot, column [-6,-4] & checkout counter).
  const px = -7.44;
  const pz = -2.95;
  matte.box([0.7, 0.08, 1.16], [px, ground + 0.04, pz], concrete);
  matte.box([0.64, 0.035, 1.1], [px, ground + 0.095, pz], ironDark);
  matte.box([0.62, 0.035, 1.08], [px, ground + 0.65, pz], ironDark);
  matte.box([0.68, 0.045, 1.14], [px, ground + 1.26, pz], ironDark);
  matte.box([0.02, 1.14, 1.08], [px - 0.31, ground + 0.67, pz], ironDark);
  for (const ox of [-0.3, 0.3] as const) {
    for (const oz of [-0.53, 0.53] as const) {
      matte.box([0.045, 1.18, 0.045], [px + ox, ground + 0.67, pz + oz], ironDark);
    }
  }
  // Front (+X) steel-mesh cage bars, central hinged stile & brass padlock
  for (let k = 0; k < 7; k += 1) {
    const bz = pz - 0.45 + k * 0.15;
    matte.box([0.016, 1.14, 0.016], [px + 0.31, ground + 0.67, bz], ironMid);
  }
  for (const hy of [0.36, 0.65, 0.96] as const) {
    matte.box([0.018, 0.018, 1.08], [px + 0.31, ground + hy, pz], ironMid);
  }
  matte.box([0.028, 1.14, 0.032], [px + 0.32, ground + 0.67, pz], ironDark);
  enamel.box([0.04, 0.06, 0.042], [px + 0.34, ground + 0.72, pz], brass);
  // Side (+-Z) mesh bars
  for (const sideZ of [-1, 1] as const) {
    const sz = pz + sideZ * 0.53;
    for (const ox of [-0.15, 0, 0.15] as const) {
      matte.box([0.016, 1.14, 0.016], [px + ox, ground + 0.67, sz], ironMid);
    }
    for (const hy of [0.38, 0.94] as const) {
      matte.box([0.6, 0.018, 0.018], [px, ground + hy, sz], ironMid);
    }
  }
  // Retro terracotta & cream upper fascia header facing +X
  enamel.box([0.06, 0.2, 1.12], [px + 0.31, ground + 1.38, pz], terracotta);
  enamel.box([0.068, 0.13, 0.96], [px + 0.315, ground + 1.38, pz], cream);
  if (!NEW_MACHINES) matte.box([0.074, 0.038, 0.68], [px + 0.318, ground + 1.38, pz], ironDark);
  // 6 grounded LPG gas cylinders (3 lower deck, 3 upper deck)
  for (const [tierIdx, yBase] of [
    [0, ground + 0.112],
    [1, ground + 0.668],
  ] as const) {
    for (let c = 0; c < 3; c += 1) {
      const cz = pz - 0.33 + c * 0.33;
      const bodyCol = (c + tierIdx) % 2 === 0 ? cream : orange;
      cyl(matte, 0.11, 0.115, 0.03, [px, yBase + 0.015, cz], ironDark, 12);
      cyl(enamel, 0.13, 0.13, 0.33, [px, yBase + 0.195, cz], bodyCol, 12);
      cyl(enamel, 0.065, 0.13, 0.055, [px, yBase + 0.388, cz], bodyCol, 12);
      cyl(matte, 0.072, 0.072, 0.05, [px, yBase + 0.435, cz], ironDark, 10);
      cyl(enamel, 0.032, 0.032, 0.016, [px, yBase + 0.455, cz], brass, 8);
    }
  }

  // 7b. Retro cream & terracotta forecourt ice-chest & stacked timber kindling crates
  // flush against south shopfront glazing (`[-7.44, ground, +2.85]`, clear of +4.2 pot & column).
  const ix = -7.44;
  const iz = 2.85;
  matte.box([0.68, 0.08, 1.34], [ix, ground + 0.04, iz + 0.03], concrete);
  enamel.box([0.62, 0.1, 0.84], [ix, ground + 0.13, iz - 0.16], emerald);
  enamel.box([0.6, 0.66, 0.82], [ix, ground + 0.51, iz - 0.16], cream);
  enamel.box([0.64, 0.075, 0.86], [ix, ground + 0.875, iz - 0.16], terracotta);
  enamel.box([0.025, 0.21, 0.72], [ix + 0.305, ground + 0.56, iz - 0.16], iceBlue);
  if (!NEW_MACHINES) enamel.box([0.03, 0.055, 0.54], [ix + 0.308, ground + 0.56, iz - 0.16], cream);
  matte.box([0.045, 0.036, 0.24], [ix + 0.32, ground + 0.81, iz - 0.16], ironDark);
  // Two stacked slatted timber kindling crates beside the ice chest (3 cm gap from lid)
  for (let tier = 0; tier < 2; tier += 1) {
    const cy = ground + 0.21 + tier * 0.28;
    const kz = iz + 0.47;
    matte.box([0.52, 0.24, 0.34], [ix, cy, kz], timberCrate);
    for (const [ox, oz, logCol] of [
      [-0.14, -0.07, barkDark],
      [0.0, 0.06, barkMid],
      [0.14, -0.04, barkDark],
      [-0.06, 0.02, barkMid],
      [0.08, 0.07, barkDark],
    ] as const) {
      cyl(matte, 0.046, 0.048, 0.22, [ix + ox, cy + 0.06, kz + oz], logCol, 7);
    }
  }

  // 8. Two raised retro emerald & terracotta forecourt verge botanical planter beds
  // with multi-cluster faceted Dodecahedron/Icosahedron shrubs, 5-sided lavender cones
  // and faceted blooms over proud dark loam (zero smooth spheres).
  const addPlanterBed = (bedX: number, bedZ: number, bedW: number, bedD: number, seed: number) => {
    matte.box([bedW + 0.14, 0.14, bedD + 0.14], [bedX, ground + 0.07, bedZ], concreteDark);
    enamel.box([bedW, 0.2, bedD], [bedX, ground + 0.22, bedZ], emerald);
    enamel.box([bedW + 0.1, 0.06, bedD + 0.1], [bedX, ground + 0.34, bedZ], terracotta);
    matte.box([bedW - 0.16, 0.065, bedD - 0.16], [bedX, ground + 0.355, bedZ], soilDark);
    const count = Math.max(5, Math.round(bedW * 2));
    for (let k = 0; k < count; k += 1) {
      const lx = bedX + (k / (count - 1) - 0.5) * (bedW - 0.56);
      for (const row of [-1, 1] as const) {
        const lz = bedZ + row * (bedD * 0.21) + ((k + seed) % 2 === 0 ? 0.035 : -0.035);
        const r = 0.21 + ((k + seed + (row > 0 ? 1 : 0)) % 3) * 0.04;
        const bush =
          (k + (row > 0 ? 1 : 0)) % 2 === 0
            ? new THREE.DodecahedronGeometry(r, 0)
            : new THREE.IcosahedronGeometry(r, 0);
        bush
          .scale(1.18, 0.78, 1.12)
          .rotateY(k * 0.9 + seed + row)
          .translate(lx, ground + 0.49 + ((k + (row > 0 ? 1 : 0)) % 2) * 0.045, lz);
        matte.add(bush, foliageCols[(k + seed + (row > 0 ? 2 : 0)) % foliageCols.length]);
      }
      const lzMid = bedZ + ((k + seed) % 2 === 0 ? -0.09 : 0.09);
      if (k % 2 === 0) {
        for (const [ox, oz] of [
          [-0.075, 0.055],
          [0.075, -0.045],
          [0, 0.1],
        ] as const) {
          matte.add(
            new THREE.ConeGeometry(0.036, 0.27, 5)
              .rotateZ(ox * 1.4)
              .translate(lx + ox, ground + 0.68, lzMid + oz),
            lavender
          );
        }
      } else {
        for (const [ox, oy, oz] of [
          [-0.085, 0.64, 0.045],
          [0.085, 0.67, -0.04],
          [0, 0.69, 0.055],
        ] as const) {
          matte.add(
            new THREE.DodecahedronGeometry(0.054, 0).translate(lx + ox, ground + oy, lzMid + oz),
            k % 3 === 1 ? marigold : coral
          );
        }
      }
    }
  };
  addPlanterBed(7.25, 8.85, 3.15, 1.02, 2);
  addPlanterBed(-5.35, -8.35, 2.65, 0.96, 5);

  // 8c. Matching dark-emerald south-east entry dusk bollard lamp (`[+9.55, ground, +8.65]`)
  const bLampX = 9.55;
  const bLampZ = 8.65;
  matte.box([0.22, 0.04, 0.22], [bLampX, ground + 0.02, bLampZ], rubber);
  cyl(enamel, 0.08, 0.095, 0.76, [bLampX, ground + 0.42, bLampZ], emerald, 10);
  cyl(enamel, 0.095, 0.095, 0.06, [bLampX, ground + 0.98, bLampZ], emerald, 10);

  // ============================================================================
  // 9. Retro Dead Dino Shop Interior Micro-Craft (Station-local, mounted inside
  // FORECOURT_HERO_CRAFT so RETAIL_GEOMETRY bounds/LOD contracts stay untouched).
  // Floor datum y = 0.08, counter top y = 1.045, ceiling y = 4.41.
  // ============================================================================
  const shopFloor = 0.08;
  const counterTop = 1.045;
  const oakWarm = '#8f673f';
  const oakDark = '#6a4a2b';
  const kraftPaper = '#c9a675';
  const slateBoard = '#232b29';
  const stainlessSatin = '#b8beb8';
  const pastryGold = '#cb8b42';
  const pastryCrust = '#a66227';
  const icingPink = '#d87e8e';
  const cocoaDark = '#4e3120';
  const cobaltBlue = '#2c5d8f';
  const crimsonPack = '#b43b30';
  const mintGreen = '#3e7a4d';
  const mustardPack = '#d89f2a';

  // 9a. Ribbed dark-charcoal rubber floor mats: counter-front queue mat (`[-9.02, 0.08, +1.08]`),
  // central beverage/bakery aisle anti-fatigue runner (`[-11.35, 0.08, +0.48]`), and inner
  // doorway scraper mat (`[-12.0, 0.08, +3.42]`, clear of existing welcome mat at z = 3.70..4.38).
  const addRibbedFloorMat = (
    mx: number,
    mz: number,
    mw: number,
    md: number,
    ribCount: number,
    borderCol: string
  ) => {
    matte.box([mw, 0.014, md], [mx, shopFloor + 0.007, mz], rubber);
    const frameW = 0.036;
    matte.box([mw - 0.04, 0.004, frameW], [mx, shopFloor + 0.016, mz - md / 2 + 0.045], borderCol);
    matte.box([mw - 0.04, 0.004, frameW], [mx, shopFloor + 0.016, mz + md / 2 - 0.045], borderCol);
    matte.box([frameW, 0.004, md - 0.14], [mx - mw / 2 + 0.045, shopFloor + 0.016, mz], borderCol);
    matte.box([frameW, 0.004, md - 0.14], [mx + mw / 2 - 0.045, shopFloor + 0.016, mz], borderCol);
    const innerSpan = md - 0.2;
    for (let r = 0; r < ribCount; r += 1) {
      const rz = mz - innerSpan / 2 + (ribCount > 1 ? (r / (ribCount - 1)) * innerSpan : 0);
      matte.box([mw - 0.18, 0.005, 0.022], [mx, shopFloor + 0.0165, rz], '#2e3336');
    }
  };
  addRibbedFloorMat(-9.02, 1.08, 1.48, 0.72, 9, emerald);
  addRibbedFloorMat(-11.35, 0.48, 1.8, 0.78, 10, terracotta);
  addRibbedFloorMat(-12.0, 3.42, 1.36, 0.42, 6, emerald);

  // 9b. Counter-front 3-tier retro impulse candy, chocolate & travel-snacks merchandiser rack
  // seated solidly on floor flush against the bare +Z checkout counter face (`[-9.02, 0.08, +0.44]`,
  // top y = 0.916 cleanly below the y = 0.995 counter lip overhang, clear of storefront glass).
  const crX = -9.02;
  const crZ = 0.44;
  matte.box([1.12, 0.08, 0.28], [crX, shopFloor + 0.04, crZ], rubber);
  enamel.box([0.04, 0.8, 0.3], [crX - 0.56, shopFloor + 0.4, crZ], emerald);
  enamel.box([0.04, 0.8, 0.3], [crX + 0.56, shopFloor + 0.4, crZ], emerald);
  enamel.box([1.1, 0.78, 0.024], [crX, shopFloor + 0.41, crZ - 0.14], emerald);
  matte.box([1.18, 0.036, 0.33], [crX, shopFloor + 0.818, crZ], oakWarm);
  enamel.box([1.08, 0.072, 0.022], [crX, shopFloor + 0.765, crZ + 0.152], orange);
  enamel.box([0.84, 0.026, 0.026], [crX, shopFloor + 0.765, crZ + 0.155], cream);
  const rackShelfYs = [shopFloor + 0.16, shopFloor + 0.38, shopFloor + 0.6] as const;
  for (let s = 0; s < rackShelfYs.length; s += 1) {
    const sy = rackShelfYs[s];
    matte.box([1.08, 0.024, 0.27], [crX, sy, crZ + 0.008], oakWarm);
    enamel.box([1.08, 0.016, 0.012], [crX, sy + 0.024, crZ + 0.14], brass);
    const deckTop = sy + 0.012;
    if (s === 2) {
      // Top tier: 6 colorful chocolate-bar display cartons & foil candy bars
      const barCols = [crimsonPack, mustardPack, cobaltBlue, mintGreen, cocoaDark, orange] as const;
      for (let bIdx = 0; bIdx < 6; bIdx += 1) {
        const bx = crX - 0.425 + bIdx * 0.17;
        enamel.box([0.135, 0.055, 0.17], [bx, deckTop + 0.0275, crZ + 0.01], barCols[bIdx]);
        enamel.box([0.115, 0.022, 0.016], [bx, deckTop + 0.03, crZ + 0.098], cream);
        for (let k = 0; k < 2; k += 1) {
          const bar = new THREE.BoxGeometry(0.052, 0.095, 0.022)
            .rotateX(-0.24)
            .translate(bx - 0.03 + k * 0.06, deckTop + 0.068, crZ - 0.025);
          enamel.add(bar, k === 0 ? barCols[(bIdx + 2) % barCols.length] : cream);
        }
      }
    } else if (s === 1) {
      // Middle tier: 5 rows of retro mint tins, chewing-gum packs & caramel pouches
      const tinCols = [emerald, cobaltBlue, terracotta, mustardPack, crimsonPack] as const;
      for (let tIdx = 0; tIdx < 5; tIdx += 1) {
        const tx = crX - 0.4 + tIdx * 0.2;
        enamel.box([0.15, 0.095, 0.16], [tx, deckTop + 0.0475, crZ + 0.01], tinCols[tIdx]);
        enamel.box([0.125, 0.032, 0.166], [tx, deckTop + 0.055, crZ + 0.01], cream);
        enamel.box([0.08, 0.018, 0.17], [tx, deckTop + 0.055, crZ + 0.01], orange);
      }
    } else {
      // Bottom tier: 4 road-trip trail-mix / pretzel snack boxes & bottled travel drinks
      const boxCols = [kraftPaper, emerald, terracotta, cobaltBlue] as const;
      for (let kIdx = 0; kIdx < 4; kIdx += 1) {
        const kx = crX - 0.375 + kIdx * 0.25;
        matte.box([0.19, 0.13, 0.17], [kx, deckTop + 0.065, crZ + 0.01], boxCols[kIdx]);
        enamel.box([0.15, 0.048, 0.176], [kx, deckTop + 0.072, crZ + 0.01], cream);
        enamel.box([0.11, 0.018, 0.18], [kx, deckTop + 0.072, crZ + 0.01], boxCols[(kIdx + 2) % 4]);
      }
    }
  }

  // 9c. Countertop Wooden Bakery Pastry Display Tray with Curved Brass Frame, Croissants &
  // Glazed Donuts on the bare north counter end (`[-8.98, 1.045, -2.11]`, clear of cookie jar &
  // donut tray at z >= -1.94).
  const ptX = -8.98;
  const ptZ = -2.11;
  for (const fx of [-0.3, 0.3] as const) {
    for (const fz of [-0.1, 0.1] as const) {
      matte.box([0.03, 0.008, 0.03], [ptX + fx, counterTop + 0.004, ptZ + fz], rubber);
    }
  }
  matte.box([0.68, 0.026, 0.26], [ptX, counterTop + 0.021, ptZ], oakWarm);
  matte.box([0.62, 0.005, 0.21], [ptX, counterTop + 0.0365, ptZ], cream);
  enamel.box([0.68, 0.055, 0.016], [ptX, counterTop + 0.062, ptZ - 0.124], emerald);
  // Open-front curved brass canopy arch frame ribs
  for (const ax of [ptX - 0.32, ptX + 0.32] as const) {
    enamel.box([0.016, 0.15, 0.016], [ax, counterTop + 0.109, ptZ - 0.118], brass);
    enamel.box([0.016, 0.1, 0.016], [ax, counterTop + 0.084, ptZ + 0.118], brass);
    enamel.beam([ax, counterTop + 0.18, ptZ - 0.118], [ax, counterTop + 0.235, ptZ], 0.015, brass);
    enamel.beam([ax, counterTop + 0.132, ptZ + 0.118], [ax, counterTop + 0.235, ptZ], 0.015, brass);
  }
  enamel.box([0.66, 0.016, 0.016], [ptX, counterTop + 0.235, ptZ], brass);
  const trayDeck = counterTop + 0.039;
  // 3 sculpted golden croissants (3-lobe curved pastry segments)
  for (let c = 0; c < 3; c += 1) {
    const cx = ptX - 0.2 + c * 0.155;
    const cz = ptZ - 0.01 + (c % 2 === 0 ? 0.018 : -0.016);
    const yaw = (c - 1) * 0.22;
    matte.add(
      new THREE.CylinderGeometry(0.026, 0.026, 0.055, 7)
        .rotateZ(Math.PI / 2)
        .rotateY(yaw)
        .scale(1.0, 0.82, 1.0)
        .translate(cx, trayDeck + 0.021, cz),
      pastryGold
    );
    for (const side of [-1, 1] as const) {
      matte.add(
        new THREE.CylinderGeometry(0.011, 0.024, 0.044, 7)
          .rotateZ(side * (Math.PI / 2))
          .rotateY(yaw + side * 0.45)
          .scale(1.0, 0.78, 1.0)
          .translate(cx + side * 0.036, trayDeck + 0.017, cz + 0.014),
        pastryCrust
      );
    }
  }
  // 2 glazed donuts (pink icing & dark chocolate icing with cream drizzle)
  for (const [dx, dz, glazeCol] of [
    [0.21, -0.045, icingPink],
    [0.23, 0.05, cocoaDark],
  ] as const) {
    matte.add(
      new THREE.TorusGeometry(0.036, 0.016, 7, 12)
        .rotateX(Math.PI / 2)
        .translate(ptX + dx, trayDeck + 0.016, ptZ + dz),
      pastryGold
    );
    enamel.add(
      new THREE.TorusGeometry(0.034, 0.01, 7, 12)
        .rotateX(Math.PI / 2)
        .translate(ptX + dx, trayDeck + 0.026, ptZ + dz),
      glazeCol
    );
    for (let sp = 0; sp < 4; sp += 1) {
      const ang = sp * (Math.PI / 2) + 0.35;
      enamel.box(
        [0.012, 0.005, 0.006],
        [ptX + dx + Math.cos(ang) * 0.034, trayDeck + 0.035, ptZ + dz + Math.sin(ang) * 0.034],
        cream,
        ang
      );
    }
  }
  // Brass pastry tongs resting along front-right tray lip
  enamel.box([0.12, 0.006, 0.008], [ptX + 0.02, trayDeck + 0.004, ptZ + 0.088], brass, 0.08);
  enamel.box([0.12, 0.006, 0.008], [ptX + 0.02, trayDeck + 0.004, ptZ + 0.1], brass, -0.06);

  // 9d. Low-profile Countertop Mini Impulse Chocolate-Bar & Gum Rack (`[-8.44, 1.045, -0.48]`,
  // max y = 1.185 so it stays >10 cm below the camera sightline to the register LED screen)
  // plus Retro Highway-Map Leaflet Stand (`[-8.42, 1.045, +0.08]`, clear of Dino plush tray).
  const mrX = -8.44;
  const mrZ = -0.48;
  enamel.box([0.22, 0.022, 0.28], [mrX, counterTop + 0.011, mrZ], emerald);
  enamel.box([0.018, 0.115, 0.28], [mrX - 0.1, counterTop + 0.068, mrZ], emerald);
  enamel.box([0.022, 0.036, 0.26], [mrX - 0.1, counterTop + 0.122, mrZ], orange);
  enamel.box([0.024, 0.014, 0.19], [mrX - 0.1, counterTop + 0.122, mrZ], cream);
  enamel.box([0.014, 0.055, 0.28], [mrX + 0.005, counterTop + 0.044, mrZ], emerald);
  const miniCols = [crimsonPack, mustardPack, cobaltBlue, mintGreen] as const;
  for (let row = 0; row < 2; row += 1) {
    const rx = mrX - 0.042 + row * 0.086;
    const baseY = counterTop + 0.056 - row * 0.014;
    for (let col = 0; col < 4; col += 1) {
      const rz = mrZ - 0.093 + col * 0.062;
      const bar = new THREE.BoxGeometry(0.018, 0.072, 0.046)
        .rotateZ(-0.26)
        .translate(rx, baseY, rz);
      enamel.add(bar, miniCols[(col + row * 2) % miniCols.length]);
      const band = new THREE.BoxGeometry(0.021, 0.02, 0.038)
        .rotateZ(-0.26)
        .translate(rx, baseY + 0.006, rz);
      enamel.add(band, cream);
    }
  }
  // Countertop highway-map leaflet stand beside Dino plush (`[-8.42, 1.045, +0.08]`)
  const lfX = -8.42;
  const lfZ = 0.08;
  matte.box([0.13, 0.016, 0.15], [lfX, counterTop + 0.008, lfZ], oakDark);
  enamel.box([0.014, 0.12, 0.13], [lfX - 0.054, counterTop + 0.072, lfZ], brass);
  for (let b = 0; b < 3; b += 1) {
    const bro = new THREE.BoxGeometry(0.012, 0.135, 0.095)
      .rotateZ(-0.18 - b * 0.05)
      .translate(lfX - 0.028 + b * 0.028, counterTop + 0.082, lfZ + (b - 1) * 0.012);
    enamel.add(bro, [emerald, terracotta, mustardPack][b]);
  }

  // 9e. Right-Side Coffee & Slushie Bar Condiment Pedestal with Revolving 4-Stack Cup & Lid
  // Dispenser Carousel, Sugar/Stirrer Caddy & Folded Napkin Stack (`[-8.95, 0.08, -2.82]`,
  // tucked cleanly between coffee machine z <= -3.20 and checkout counter z >= -2.30),
  // PLUS matching sugar/stirrer caddy & lid stack on the left self-serve coffee bar (`[-14.88, 1.05]`).
  const cbX = -8.95;
  const cbZ = -2.82;
  matte.box([0.48, 0.08, 0.48], [cbX, shopFloor + 0.04, cbZ], rubber);
  enamel.box([0.52, 0.84, 0.52], [cbX, shopFloor + 0.5, cbZ], emerald);
  enamel.box([0.53, 0.06, 0.53], [cbX, shopFloor + 0.78, cbZ], orange);
  matte.box([0.56, 0.04, 0.56], [cbX, shopFloor + 0.94, cbZ], oakWarm);
  const cbTop = shopFloor + 0.96; // 1.04 m
  // Revolving 4-stack cup & lid carousel (`[-9.04, 1.04, -2.90]`)
  const carX = cbX - 0.09;
  const carZ = cbZ - 0.08;
  cyl(matte, 0.155, 0.16, 0.024, [carX, cbTop + 0.012, carZ], rubber, 14);
  cyl(enamel, 0.014, 0.014, 0.39, [carX, cbTop + 0.215, carZ], brass, 8);
  cyl(enamel, 0.026, 0.026, 0.024, [carX, cbTop + 0.415, carZ], brass, 10);
  // 2 tall nested takeaway coffee cup stacks with kraft sleeves + 2 charcoal/orange lid stacks
  for (const [ox, oz, isCups, accentCol] of [
    [-0.072, -0.068, true, kraftPaper],
    [0.072, -0.068, true, emerald],
    [-0.072, 0.068, false, rubber],
    [0.072, 0.068, false, orange],
  ] as const) {
    const sx = carX + ox;
    const sz = carZ + oz;
    if (isCups) {
      cyl(matte, 0.044, 0.032, 0.13, [sx, cbTop + 0.089, sz], cream, 12);
      cyl(matte, 0.041, 0.036, 0.055, [sx, cbTop + 0.092, sz], accentCol, 12);
      for (let tier = 0; tier < 6; tier += 1) {
        const ry = cbTop + 0.162 + tier * 0.038;
        cyl(matte, 0.046, 0.043, 0.032, [sx, ry, sz], cream, 12);
        cyl(enamel, 0.048, 0.048, 0.008, [sx, ry + 0.017, sz], accentCol, 12);
      }
    } else {
      for (let lid = 0; lid < 9; lid += 1) {
        const ly = cbTop + 0.036 + lid * 0.026;
        cyl(enamel, 0.045, 0.047, 0.018, [sx, ly, sz], accentCol, 12);
      }
    }
    cyl(enamel, 0.006, 0.006, 0.36, [sx + Math.sign(ox) * 0.052, cbTop + 0.2, sz], brass, 6);
  }
  // Oak sugar-packet, creamer & wooden stirrer caddy (`[-8.81, 1.04, -2.70]`)
  const scX = cbX + 0.14;
  const scZ = cbZ + 0.12;
  matte.box([0.18, 0.055, 0.18], [scX, cbTop + 0.0275, scZ], oakDark);
  for (let pIdx = 0; pIdx < 4; pIdx += 1) {
    enamel.box(
      [0.055, 0.042, 0.014],
      [scX - 0.04, cbTop + 0.068, scZ - 0.055 + pIdx * 0.026],
      [cream, icingPink, mustardPack, cream][pIdx]
    );
  }
  for (let st = 0; st < 6; st += 1) {
    const stick = new THREE.BoxGeometry(0.007, 0.135, 0.004)
      .rotateZ((st - 2.5) * 0.05)
      .translate(
        scX + 0.045 + (st % 2) * 0.014,
        cbTop + 0.105,
        scZ - 0.03 + Math.floor(st / 2) * 0.026
      );
    matte.add(stick, kraftPaper);
  }
  // Brushed-enamel & cream folded napkin stack (`[-8.81, 1.04, -2.96]`)
  enamel.box([0.15, 0.14, 0.12], [cbX + 0.14, cbTop + 0.07, cbZ - 0.14], stainlessSatin);
  matte.box([0.12, 0.11, 0.126], [cbX + 0.14, cbTop + 0.072, cbZ - 0.14], cream);
  // Left-rear self-serve coffee bar extra sugar/stirrer caddy & lid stack (`y = 1.05` oak deck)
  const lBarTop = 1.05;
  matte.box([0.15, 0.05, 0.22], [-14.88, lBarTop + 0.025, 3.42], oakDark);
  for (let pIdx = 0; pIdx < 4; pIdx += 1) {
    enamel.box(
      [0.048, 0.038, 0.018],
      [-14.88, lBarTop + 0.062, 3.35 + pIdx * 0.045],
      [cream, icingPink, mustardPack, cream][pIdx]
    );
  }
  for (let lid = 0; lid < 6; lid += 1) {
    cyl(enamel, 0.044, 0.046, 0.016, [-14.88, lBarTop + 0.012 + lid * 0.022, 4.12], rubber, 10);
  }

  // 9f. Retro Brushed-Stainless (Dielectric Satin Grey) & Satin-Orange Shop Waste Bin with
  // Recessed Push-Flap Lid cleanly tucked beside the self-serve coffee bar & shelves
  // (`[-14.08, 0.08, +2.28]`, unobstructed from shop-interior camera, clear of shelves & endcap).
  const wbX = -14.08;
  const wbZ = 2.28;
  matte.box([0.42, 0.04, 0.42], [wbX, shopFloor + 0.02, wbZ], rubber);
  enamel.box([0.38, 0.66, 0.38], [wbX, shopFloor + 0.37, wbZ], stainlessSatin);
  enamel.box([0.39, 0.14, 0.39], [wbX, shopFloor + 0.48, wbZ], orange);
  enamel.box([0.396, 0.024, 0.396], [wbX, shopFloor + 0.4, wbZ], cream);
  enamel.box([0.4, 0.22, 0.4], [wbX, shopFloor + 0.81, wbZ], orange);
  enamel.box([0.34, 0.055, 0.34], [wbX, shopFloor + 0.945, wbZ], orange);
  // Recessed dark push-flap opening & hinged satin-grey flap facing +X toward aisle
  matte.box([0.04, 0.145, 0.25], [wbX + 0.186, shopFloor + 0.805, wbZ], sumpBlack);
  const flap = new THREE.BoxGeometry(0.014, 0.125, 0.23)
    .rotateZ(-0.2)
    .translate(wbX + 0.194, shopFloor + 0.802, wbZ);
  enamel.add(flap, stainlessSatin);
  enamel.box([0.016, 0.022, 0.14], [wbX + 0.204, shopFloor + 0.83, wbZ], cream);

  // 9g. Empty Back-Wall Shelf End Bays & Floor-Level Bulk Goods Bay (`x = -14.64`,
  // filling bare z in [-2.64, -2.18], z in [+2.18, +2.64], and floor deck under y = 0.80).
  const wallShelfYs = [0.84, 1.64, 2.44, 3.24] as const;
  const oilCols = [mustardPack, emerald, crimsonPack, cobaltBlue] as const;
  const bagCols = [mustardPack, orange, cobaltBlue, mintGreen, crimsonPack] as const;
  for (let row = 0; row < wallShelfYs.length; row += 1) {
    const sy = wallShelfYs[row];
    // -Z empty bays: motor-oil quart bottles on lower 2 shelves, retro travel mugs on upper 2 shelves
    for (let col = 0; col < 3; col += 1) {
      const bz = -2.56 + col * 0.16;
      const bx = -14.64;
      if (row < 2) {
        const bodyCol = oilCols[(col + row * 2) % oilCols.length];
        enamel.box([0.085, 0.185, 0.115], [bx, sy + 0.0925, bz], bodyCol);
        enamel.box([0.089, 0.078, 0.095], [bx, sy + 0.098, bz], cream);
        enamel.box([0.092, 0.024, 0.082], [bx, sy + 0.114, bz], orange);
        cyl(enamel, 0.018, 0.026, 0.06, [bx, sy + 0.215, bz - 0.028], bodyCol, 8);
        cyl(matte, 0.021, 0.021, 0.022, [bx, sy + 0.254, bz - 0.028], rubber, 8);
      } else {
        const mugCol = [emerald, terracotta, cream][(col + row) % 3];
        cyl(enamel, 0.048, 0.038, 0.18, [bx, sy + 0.09, bz], mugCol, 10);
        cyl(
          enamel,
          0.05,
          0.05,
          0.036,
          [bx, sy + 0.105, bz],
          mugCol === cream ? emerald : cream,
          10
        );
        cyl(matte, 0.05, 0.05, 0.026, [bx, sy + 0.193, bz], rubber, 10);
        enamel.box([0.018, 0.085, 0.026], [bx, sy + 0.1, bz + 0.052], mugCol);
      }
    }
    // +Z empty bays: colorful puff-pillow crisp & snack bags
    for (let col = 0; col < 3; col += 1) {
      const pz = 2.24 + col * 0.17;
      const px = -14.64;
      const pCol = bagCols[(col + row * 2) % bagCols.length];
      enamel.box([0.082, 0.215, 0.132], [px, sy + 0.112, pz], pCol);
      enamel.box([0.022, 0.022, 0.138], [px, sy + 0.228, pz], pCol);
      enamel.box([0.022, 0.014, 0.138], [px, sy + 0.008, pz], pCol);
      enamel.box([0.086, 0.068, 0.112], [px, sy + 0.12, pz], cream);
      enamel.box(
        [0.089, 0.022, 0.092],
        [px, sy + 0.12, pz],
        bagCols[(col + row + 3) % bagCols.length]
      );
    }
  }
  // Bottom floor-level bulk goods bay under lowest wall shelf (`y = 0.08..0.48`, `x = -14.66`)
  for (const [jz, jCol, capCol] of [
    [-2.42, washBlue, crimsonPack],
    [-2.14, washBlue, crimsonPack],
    [-1.82, mustardPack, rubber],
    [-1.54, mustardPack, rubber],
  ] as const) {
    enamel.box([0.18, 0.28, 0.22], [-14.65, shopFloor + 0.14, jz], jCol);
    enamel.box([0.184, 0.11, 0.16], [-14.65, shopFloor + 0.15, jz], cream);
    cyl(enamel, 0.028, 0.036, 0.055, [-14.65, shopFloor + 0.305, jz - 0.045], jCol, 8);
    cyl(enamel, 0.032, 0.032, 0.026, [-14.65, shopFloor + 0.345, jz - 0.045], capCol, 8);
  }
  for (const cz of [-0.96, -0.26] as const) {
    matte.box([0.36, 0.22, 0.5], [-14.66, shopFloor + 0.11, cz], timberCrate);
    matte.box([0.38, 0.032, 0.52], [-14.66, shopFloor + 0.21, cz], oakDark);
    for (const ox of [-0.08, 0.08] as const) {
      for (const oz of [-0.14, 0, 0.14] as const) {
        cyl(enamel, 0.022, 0.034, 0.1, [-14.66 + ox, shopFloor + 0.26, cz + oz], emerald, 8);
        cyl(enamel, 0.022, 0.022, 0.018, [-14.66 + ox, shopFloor + 0.318, cz + oz], brass, 8);
      }
    }
  }
  for (const [mz, mCol] of [
    [0.52, kraftPaper],
    [1.86, terracotta],
  ] as const) {
    matte.box([0.36, 0.22, 0.46], [-14.66, shopFloor + 0.11, mz], mCol);
    enamel.box([0.366, 0.065, 0.36], [-14.66, shopFloor + 0.115, mz], cream);
    matte.box([0.34, 0.18, 0.42], [-14.66, shopFloor + 0.31, mz], emerald);
    enamel.box([0.346, 0.055, 0.32], [-14.66, shopFloor + 0.315, mz], orange);
  }

  // 9h. Gondola Endcap Floor Crates & Clip-Strip, Bakery Island Front Wainscoting, and
  // Magazine Rack +X Side Postcard & Highway-Map Pocket Rack.
  // Floor-level slatted crates tucked cleanly under the green snack endcap (`y = 0.08..0.34`)
  for (const ez of [0.8, 1.3] as const) {
    matte.box([0.36, 0.21, 0.4], [-13.35, shopFloor + 0.105, ez], timberCrate);
    matte.box([0.38, 0.028, 0.42], [-13.35, shopFloor + 0.2, ez], oakDark);
    for (const ox of [-0.08, 0.08] as const) {
      for (const oz of [-0.09, 0.09] as const) {
        cyl(
          enamel,
          0.036,
          0.036,
          0.11,
          [-13.35 + ox, shopFloor + 0.245, ez + oz],
          ox > 0 === oz > 0 ? crimsonPack : cobaltBlue,
          8
        );
      }
    }
  }
  // Hanging metal clip-strip with 5 bright mini snack pouches anchored to +Z cheek of snack endcap
  matte.box([0.016, 0.84, 0.016], [-13.1, 1.0, 1.668], ironDark);
  for (const cy of [0.87, 1.27] as const) {
    enamel.box([0.02, 0.02, 0.03], [-13.1, cy, 1.655], brass);
  }
  for (let p = 0; p < 5; p += 1) {
    enamel.box(
      [0.032, 0.115, 0.072],
      [-13.09, 0.64 + p * 0.175, 1.678],
      bagCols[p % bagCols.length]
    );
    enamel.box([0.036, 0.035, 0.056], [-13.09, 0.645 + p * 0.175, 1.678], cream);
  }
  // Bakery island +Z front framed wainscoting panel & 3 hanging kraft bakery bags
  const biX = -12.15;
  const biFaceZ = -0.952;
  matte.box([0.82, 0.54, 0.018], [biX, 0.51, biFaceZ], oakWarm);
  matte.box([0.74, 0.46, 0.022], [biX, 0.51, biFaceZ + 0.004], cream);
  enamel.box([0.76, 0.022, 0.024], [biX, 0.68, biFaceZ + 0.018], brass);
  for (const dx of [-0.22, 0, 0.22] as const) {
    matte.box([0.145, 0.22, 0.024], [biX + dx, 0.55, biFaceZ + 0.028], kraftPaper);
    enamel.box([0.11, 0.04, 0.028], [biX + dx, 0.59, biFaceZ + 0.029], emerald);
  }
  // Magazine rack bare +X foreground cheek: emerald-backed 3-tier brass postcard & map rack
  const mgX = -10.085;
  const mgZ = 3.0;
  enamel.box([0.018, 0.78, 0.28], [mgX, 0.72, mgZ], emerald);
  for (let tier = 0; tier < 3; tier += 1) {
    const ty = 0.44 + tier * 0.24;
    enamel.box([0.052, 0.016, 0.25], [mgX + 0.028, ty, mgZ], brass);
    enamel.box([0.012, 0.075, 0.25], [mgX + 0.052, ty + 0.036, mgZ], brass);
    for (const dz of [-0.062, 0.062] as const) {
      const card = new THREE.BoxGeometry(0.01, 0.14, 0.096)
        .rotateZ(-0.12)
        .translate(mgX + 0.032, ty + 0.08, mgZ + dz);
      enamel.add(
        card,
        [terracotta, cobaltBlue, mustardPack, emerald, orange, crimsonPack][
          tier * 2 + (dz > 0 ? 1 : 0)
        ]
      );
      const trim = new THREE.BoxGeometry(0.012, 0.045, 0.076)
        .rotateZ(-0.12)
        .translate(mgX + 0.035, ty + 0.095, mgZ + dz);
      enamel.add(trim, cream);
    }
  }

  // 9i. Framed Retro Chalkboard Coffee & Specials Menu Board on the bare cream upper-right wall
  // above the espresso machine (`[-9.18, 2.76, -4.74]`), plus Two Hanging Emerald & Orange Aisle
  // Category Blade Signs suspended from ceiling `y = 4.41` (`[-13.40, 3.88, +1.05]` and
  // `[-11.85, 3.88, -1.35]`, visible in the upper glass pane above the horizontal mullion).
  const cbBoardX = -9.18;
  const cbBoardY = 2.76;
  const cbBoardZ = -4.765;
  matte.box([1.38, 0.94, 0.05], [cbBoardX, cbBoardY, cbBoardZ], oakWarm);
  matte.box([1.26, 0.82, 0.028], [cbBoardX, cbBoardY, cbBoardZ + 0.022], slateBoard);
  enamel.box([1.2, 0.13, 0.016], [cbBoardX, cbBoardY + 0.3, cbBoardZ + 0.036], orange);
  // F13: the menu, the hanging signs and the gas cage say what they are for.
  if (NEW_MACHINES) for (const line of SHOP_BOARDS) matte.add(boardLine(line), line.colour);
  // ART F13: the bars that stood for words go when F13 is on for good, here and on both signs below.
  if (!NEW_MACHINES)
    enamel.box([0.82, 0.045, 0.02], [cbBoardX, cbBoardY + 0.3, cbBoardZ + 0.04], cream);
  for (const rowIdx of NEW_MACHINES ? [] : ([0, 1, 2, 3] as const)) {
    const ly = cbBoardY + 0.12 - rowIdx * 0.135;
    matte.box([0.44, 0.026, 0.012], [cbBoardX - 0.3, ly, cbBoardZ + 0.038], cream);
    matte.box([0.14, 0.026, 0.012], [cbBoardX + 0.04, ly, cbBoardZ + 0.038], safetyYellow);
    matte.box([0.36, 0.026, 0.012], [cbBoardX + 0.36, ly, cbBoardZ + 0.038], cream);
  }
  matte.box([1.34, 0.034, 0.076], [cbBoardX, cbBoardY - 0.455, cbBoardZ + 0.035], oakDark);
  for (const [cx, col] of [
    [-0.36, cream],
    [-0.26, safetyYellow],
    [-0.17, icingPink],
  ] as const) {
    enamel.box(
      [0.055, 0.014, 0.014],
      [cbBoardX + cx, cbBoardY - 0.43, cbBoardZ + 0.054],
      col,
      0.25
    );
  }
  matte.box([0.12, 0.034, 0.042], [cbBoardX + 0.34, cbBoardY - 0.422, cbBoardZ + 0.05], oakWarm);

  // Hanging Aisle Category Sign 1 (Snacks & Provisions, facing +X over snack endcap)
  const hs1X = -13.4;
  const hs1Y = 3.88;
  const hs1Z = 1.05;
  for (const dz of [-0.42, 0.42] as const) {
    cyl(matte, 0.011, 0.011, 0.38, [hs1X, 4.22, hs1Z + dz], ironDark, 8);
    matte.box([0.05, 0.02, 0.05], [hs1X, 4.4, hs1Z + dz], ironDark);
  }
  enamel.box([0.045, 0.34, 1.18], [hs1X, hs1Y, hs1Z], emerald);
  enamel.box([0.052, 0.026, 1.2], [hs1X, hs1Y + 0.172, hs1Z], brass);
  enamel.box([0.052, 0.026, 1.2], [hs1X, hs1Y - 0.172, hs1Z], brass);
  if (!NEW_MACHINES) {
    enamel.box([0.052, 0.095, 1.1], [hs1X, hs1Y + 0.088, hs1Z], orange);
    enamel.box([0.056, 0.042, 0.86], [hs1X, hs1Y - 0.055, hs1Z], cream);
  }

  // Hanging Aisle Category Sign 2 (Fresh Coffee & Bakery, facing +Z over bakery island)
  const hs2X = -11.85;
  const hs2Y = 3.88;
  const hs2Z = -1.35;
  for (const dx of [-0.38, 0.38] as const) {
    cyl(matte, 0.011, 0.011, 0.38, [hs2X + dx, 4.22, hs2Z], ironDark, 8);
    matte.box([0.05, 0.02, 0.05], [hs2X + dx, 4.4, hs2Z], ironDark);
  }
  enamel.box([1.06, 0.34, 0.045], [hs2X, hs2Y, hs2Z], emerald);
  enamel.box([1.08, 0.026, 0.052], [hs2X, hs2Y + 0.172, hs2Z], brass);
  enamel.box([1.08, 0.026, 0.052], [hs2X, hs2Y - 0.172, hs2Z], brass);
  if (!NEW_MACHINES) {
    enamel.box([0.98, 0.095, 0.052], [hs2X, hs2Y + 0.088, hs2Z], orange);
    enamel.box([0.78, 0.042, 0.056], [hs2X, hs2Y - 0.055, hs2Z], cream);
  }

  const lens = new THREE.CylinderGeometry(0.072, 0.072, 0.16, 10).translate(
    bLampX,
    ground + 0.88,
    bLampZ
  );
  lens.computeBoundingBox();
  lens.computeBoundingSphere();

  return {
    matte: matte.finish(),
    enamel: enamel.finish(),
    lens,
  };
}

const FORECOURT_HERO_CRAFT = createForecourtHeroCraft();
const FORECOURT_HERO_MATTE_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.86,
  metalness: 0,
});
const FORECOURT_HERO_ENAMEL_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.46,
  metalness: 0,
});

const SLUSH_SCREWS = NEW_MACHINES ? ([0, 1] as const).map((i) => slushScrew(shopKit(), i)) : [];

export const StationRetailDetails = React.memo(() => {
  const texture = useTexture(STATION_RETAIL_ART);
  useLayoutEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
  }, [texture]);
  const print = useMemo(() => {
    const m = PRINT_MATERIAL.clone();
    m.map = texture;
    return m;
  }, [texture]);
  useEffect(() => () => print.dispose(), [print]);
  return (
    <group name="station-authored-retail">
      <DistanceLod
        name="station-retail-lod"
        position={RETAIL_LOD_FRAME.centre}
        distances={[0, STATION_SHOP_LOD.distance]}
        hysteresis={STATION_SHOP_LOD.hysteresis}
        userData={SHOP_LOD_USER_DATA}
      >
        {[RETAIL_GEOMETRY, RETAIL_FAR_GEOMETRY].map((kit, far) => (
          <group
            key={far}
            name={far ? 'station-retail-far' : 'station-retail-near'}
            position={RETAIL_LOD_FRAME.inverse}
          >
            <mesh
              name={far ? 'station-retail-far-goods' : 'station-retail-goods'}
              geometry={kit.goods}
              material={print}
              castShadow
              receiveShadow
            />
            <mesh
              name={far ? 'station-retail-far-hardware' : 'station-retail-hardware'}
              geometry={kit.hardware}
              material={HARDWARE_MATERIAL}
              castShadow
              receiveShadow
            />
            {!far && NEW_MACHINES && (
              <TurningSlush screws={SLUSH_SCREWS} material={SLUSH_MATERIAL} />
            )}
          </group>
        ))}
      </DistanceLod>
      <mesh
        name="station-retail-slush"
        geometry={RETAIL_GEOMETRY.slush}
        material={SLUSH_MATERIAL}
        receiveShadow
      />
      <mesh
        name="station-retail-glass"
        geometry={RETAIL_GEOMETRY.glass}
        material={GLASS_MATERIAL}
      />
      <mesh
        name="station-retail-displays"
        geometry={RETAIL_GEOMETRY.displays}
        material={DISPLAY_MATERIAL}
      />
      <mesh
        name="station-forecourt-hero-matte"
        geometry={FORECOURT_HERO_CRAFT.matte}
        material={FORECOURT_HERO_MATTE_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="station-forecourt-hero-enamel"
        geometry={FORECOURT_HERO_CRAFT.enamel}
        material={FORECOURT_HERO_ENAMEL_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="station-forecourt-hero-dusk-lens"
        geometry={FORECOURT_HERO_CRAFT.lens}
        material={EXTERIOR_LAMP_LENS_MATERIAL}
        userData={{ noStaticBatch: true }}
        dispose={null}
      />
      <group position={[9.55, 0.04, 8.65]}>
        <ExteriorLampPool radius={3.6} />
      </group>
      <pointLight
        name="station-interior-fixture-light"
        {...RETAIL_LIGHT}
        decay={2}
        castShadow={false}
      />
    </group>
  );
});
StationRetailDetails.displayName = 'StationRetailDetails';
