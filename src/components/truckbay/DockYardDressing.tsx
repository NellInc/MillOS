import React, { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  DockBoard,
  EmptyPalletStack,
  FlourLoad,
  PALLET_HEIGHT,
  PALLET_TIMBER_WEATHERED,
  PalletJack,
  SpillKit,
  WheelChocks,
} from '../props/LoadingProps';
import { getFlourPalletGeometry } from '../../utils/flourSacks';
import { applyWorldSurface } from '../../utils/worldSurface';
import {
  groundStain,
  paintRibbon,
  weatherGeometry,
  wearHash,
  wornBox,
  type WornPaint,
} from '../props/wornPaint';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { EXTERIOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { artOn } from '../../runtime/artSwitches';
import { keepInsideTheEdge } from '../../shaders/insideTheEdge';
import { yardStock } from './yardStock';
import { shippingLaneDistance } from './yardGroundLayout';
import { ParkedTrailers, type ParkedTrailerPlacement } from './OptimizedTruckBay';
import {
  APRON_CAR_BAYS,
  APRON_CORNER_BOLLARDS,
  APRON_LEG_PLATE,
  APRON_PALLET_HATCH,
  APRON_STAGING_BAYS,
  APRON_WHEEL_STOP,
  APRON_WHEEL_STOPS,
  DOCK_APRON_ITEMS,
  DOCK_ISLAND_BOLLARDS,
  DOCK_ISLAND_ITEMS,
  DOCK_PALLET_ISLAND,
  READER_ISLAND,
  READER_ISLAND_BOLLARDS,
  WEST_APRON_BAY_CENTRES,
  WEST_APRON_BAYS,
  WEST_APRON_PALLET_STACKS,
  WEST_APRON_SKIP,
  WEST_APRON_TRAILERS,
  YARD_DRAIN_END_GULLIES,
  YARD_GULLIES,
  YARD_GULLY_SIZE,
  YARD_TRENCH_DRAINS,
  YARD_TRENCH_DRAIN_WIDTH,
  type DockDressingItem,
} from './dockYardDressingLayout';
import { WEST_TRACKS } from '../../constants/westYardLayout';
import { builderSkip } from './builderSkip';
import { mastFeet } from './mastFeet';

// Finishes by matter (2026-12-11): matt painted concrete for kerb and slab,
// gloss enamel on the steel bollards, black moulded caps, collars and base
// rings, a matt retroreflective band. They were all near 0.4 satin, and the
// caps a dark half-metal.
const KERB = applyWorldSurface(
  new THREE.MeshStandardMaterial({ color: '#c9a43a', roughness: 0.93, metalness: 0 }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const SLAB = applyWorldSurface(
  new THREE.MeshStandardMaterial({ color: '#9c968b', roughness: 0.92, metalness: 0 }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
// The paint colour rides the vertex colour (white here), so the worn post
// (`frmPropWear`) and the plain one share this material.
const BOLLARD_PAINT = '#d6a51f';
const BOLLARD = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.22,
    metalness: 0,
  }),
  'painted',
  { weatherWet: true }
);
const BOLLARD_CAP = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: '#25292c',
    roughness: 0.62,
    metalness: 0,
  }),
  'vehicle',
  { weatherWet: true }
);
// White retroreflective band, capped at the albedo ceiling.
const BOLLARD_BAND = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: '#d6d6d1',
    roughness: 0.6,
    metalness: 0,
  }),
  'signage',
  { weatherWet: true }
);

/** Merges parts down to position, normal and (when every part has one) colour, for one draw. */
function mergePlain(parts: THREE.BufferGeometry[], name: string): THREE.BufferGeometry {
  const keep = parts.every((g) => g.getAttribute('color'))
    ? ['position', 'normal', 'color']
    : ['position', 'normal'];
  const plain = parts.map((g) => {
    const p = g.index ? g.toNonIndexed() : g;
    for (const key of Object.keys(p.attributes)) if (!keep.includes(key)) p.deleteAttribute(key);
    return p;
  });
  const merged = mergeGeometries(plain, false);
  new Set([...parts, ...plain]).forEach((g) => g.dispose());
  if (!merged) throw new Error(`Could not merge ${name}`);
  merged.name = name;
  merged.computeBoundingSphere();
  return merged;
}

/** Paints every vertex of `g` one colour. */
function tint(g: THREE.BufferGeometry, hex: string | THREE.Color): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const colours = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colours, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return g;
}

/**
 * Each corner bollard as three merged parts, one per material, drawn as
 * three instanced meshes (twenty separate meshes before, 2026-12-11).
 */
const BOLLARD_PAINT_GEOMETRY = mergePlain(
  [tint(new THREE.CylinderGeometry(0.11, 0.11, 1.06, 18).translate(0, 0.53, 0), BOLLARD_PAINT)],
  'dock-bollard-post'
);
/**
 * The post as it looks after a few winters (`frmPropWear`): paint knocked
 * through to dark steel, most often at bumper height, and road dirt up the
 * foot. Ten rings so a chip is a few centimetres, not the whole post. Each
 * bollard is turned to its own yaw, so no two show the same chips.
 */
const BOLLARD_PAINT_WORN_GEOMETRY = mergePlain(
  [
    weatherGeometry(new THREE.CylinderGeometry(0.11, 0.11, 1.06, 18, 10).translate(0, 0.53, 0), {
      colour: BOLLARD_PAINT,
      wear: '#4f4b45',
      chips: 0.16,
      grime: 0.5,
      grimeHeight: 0.32,
      seed: 4,
    }),
  ],
  'dock-bollard-post-worn'
);
const BOLLARD_STEEL_GEOMETRY = mergePlain(
  [
    new THREE.CylinderGeometry(0.16, 0.165, 0.028, 16).translate(0, 0.014, 0),
    new THREE.CylinderGeometry(0.114, 0.114, 0.075, 18).translate(0, 0.88, 0),
    new THREE.SphereGeometry(0.11, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.06, 0),
  ],
  'dock-bollard-steel'
);
const BOLLARD_BAND_GEOMETRY = mergePlain(
  [new THREE.CylinderGeometry(0.114, 0.114, 0.075, 18).translate(0, 0.74, 0)],
  'dock-bollard-band'
);

interface KerbedIsland {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly kerbWidth: number;
  readonly kerbHeight: number;
  readonly slabTop: number;
}

/**
 * The slab and kerb are solids standing on the apron with their bases a
 * little below it, so nothing of them is coplanar with the ground.
 */
const ISLAND_BASE = -0.05;
/**
 * An island's kerb as true-metre rounded blocks: four butt-jointed unit boxes
 * stretched to length read as raw boxes with knife edges in logistics-close
 * (2026-12-11). Precast kerbs have a rolled arris; 40 mm catches a highlight
 * two or three pixels wide at that range.
 */
const KERB_ARRIS = 0.04;
function kerbParts(island: KerbedIsland): THREE.BufferGeometry[] {
  const width = island.maxX - island.minX;
  const depth = island.maxZ - island.minZ;
  const cx = (island.minX + island.maxX) / 2;
  const cz = (island.minZ + island.maxZ) / 2;
  const k = island.kerbWidth;
  const h = island.kerbHeight - ISLAND_BASE;
  const y = (ISLAND_BASE + island.kerbHeight) / 2;
  // The long runs take the corners; the short runs stop 3 mm short of them,
  // so no two end faces lie on one plane.
  const runs: [number, number, number, number][] = [
    [cx, island.minZ + k / 2, width, k],
    [cx, island.maxZ - k / 2, width, k],
    [island.minX + k / 2, cz, k, depth - 2 * k - 0.006],
    [island.maxX - k / 2, cz, k, depth - 2 * k - 0.006],
  ];
  return runs.map(([x, z, w, d]) =>
    new RoundedBoxGeometry(w, h, d, 2, Math.min(KERB_ARRIS, k / 2 - 0.01)).translate(x, y, z)
  );
}
function slabPart(island: KerbedIsland): THREE.BufferGeometry {
  const k = island.kerbWidth;
  return new THREE.BoxGeometry(
    island.maxX - island.minX - 2 * k + 0.02,
    island.slabTop - ISLAND_BASE,
    island.maxZ - island.minZ - 2 * k + 0.02
  ).translate(
    (island.minX + island.maxX) / 2,
    (ISLAND_BASE + island.slabTop) / 2,
    (island.minZ + island.maxZ) / 2
  );
}
const KERB_GEOMETRY = mergePlain(kerbParts(DOCK_PALLET_ISLAND), 'dock-island-kerb');
const SLAB_GEOMETRY = mergePlain([slabPart(DOCK_PALLET_ISLAND)], 'dock-island-slab');
const READER_KERB_GEOMETRY = mergePlain(kerbParts(READER_ISLAND), 'reader-island-kerb');
const READER_SLAB_GEOMETRY = mergePlain([slabPart(READER_ISLAND)], 'reader-island-slab');
const ALL_BOLLARDS = [...DOCK_ISLAND_BOLLARDS, ...READER_ISLAND_BOLLARDS, ...APRON_CORNER_BOLLARDS];
const YARD_BOLLARD_COUNT = DOCK_ISLAND_BOLLARDS.length + READER_ISLAND_BOLLARDS.length;

/** The yard dressing that fills the empty apron; 0 takes it all out (`dockYardDressingLayout`). */
visualTerm('frmYardDressing');
/** Worn edges and dirt on the yard's props, and the grit bin and pillar's form (round 3, #5). */
visualTerm('frmPropWear');
/** Worn bays, a car park, staging bays, tyre marks and oil on the open apron (round 3, #5). */
visualTerm('frmApronWork');

// HELD OFF (2026-12-11, `shade`, `sh9`): the west apron's trailer row stands
// 8-20 m up-sun of the hall's front-west corner at 17.25 (sun 8.7 degrees,
// azimuth -61). Their 4.9 m bodies shade 30 m of floor inside the glazing, so
// `milling` at dusk lost its sunlit bar stripes (near-floor patch 88/91/92
// against 123/110/98 at base3) and two blind readers chose base3. 1 puts the
// row back. To keep it, move it out of the band the low sun crosses on its way
// to the front-west glazing: from (-40..-30, 46..50) about 32 m toward
// (-0.88, 0.48), which takes in x -68 to -40 and z 50 to 66.
visualTerm('frmApronTrailers').value = 0;

const WEST_APRON_PLACEMENTS: readonly ParkedTrailerPlacement[] = WEST_APRON_TRAILERS.map(
  ({ x, z, rotation, accent }) => ({ position: [x, 0, z] as const, rotation, accent })
);

/**
 * Flat yard furniture as one lit, biased decal draw, in draw order: bay lines,
 * then each trench drain's steel frame, its dark slot and its cross bars, then
 * each gully's frame, slot and bars. With depth writes off, later triangles
 * in the one draw land on top of earlier ones.
 */
function yardFlatGeometry(withBayLines: boolean): THREE.BufferGeometry {
  const y = EXTERIOR_LAYERS.groundOverlay;
  const parts: THREE.BufferGeometry[] = [];
  const quad = (x: number, z: number, w: number, d: number, yaw: number, hex: string) =>
    parts.push(
      tint(
        new THREE.PlaneGeometry(w, d)
          .rotateX(-Math.PI / 2)
          .rotateY(yaw)
          .translate(x, y, z),
        hex
      )
    );
  const B = WEST_APRON_BAYS;
  if (withBayLines) {
    for (const x of B.xs) quad(x, (B.z0 + B.z1) / 2, 0.15, B.z1 - B.z0, 0, '#d8d1bc');
    quad(
      (B.xs[0] + B.xs[B.xs.length - 1]) / 2,
      B.z0,
      B.xs[0] - B.xs[B.xs.length - 1] + 0.15,
      0.15,
      0,
      '#d8d1bc'
    );
  }
  const W = YARD_TRENCH_DRAIN_WIDTH;
  // ART endGround: the galvanised tones go when endGround is on for good. Old iron: bright
  // bars over a black slot were a row of dashes from the main view.
  const [frame, slot, bar] = artOn('endGround')
    ? ['#575a59', '#303333', '#5c5f5d']
    : ['#7b8082', '#2a2d2f', '#8a8f90'];
  for (const { from, to } of YARD_TRENCH_DRAINS) {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dz, dx);
    const cx = (from[0] + to[0]) / 2;
    const cz = (from[1] + to[1]) / 2;
    // Galvanised grate: grey frame, bars 0.045 m wide every 0.1 m, so the
    // dark slot shows only between them. With thin dark bars over a black
    // slot the run read from `overview` as a black cable (round 3, c6-noon).
    quad(cx, cz, length, W, yaw, frame);
    quad(cx, cz, length - 0.06, W - 0.09, yaw, slot);
    const bars = Math.floor(length / 0.1);
    for (let i = 1; i < bars; i++) {
      const t = i / bars - 0.5;
      quad(cx + dx * t, cz + dz * t, 0.045, W - 0.09, yaw, bar);
    }
  }
  const G = YARD_GULLY_SIZE;
  for (const [x, z] of [...YARD_GULLIES, ...YARD_DRAIN_END_GULLIES]) {
    quad(x, z, G, G, 0, '#5d6264');
    quad(x, z, G - 0.08, G - 0.08, 0, '#17191a');
    for (let i = -3; i <= 3; i++) quad(x + i * 0.055, z, 0.022, G - 0.08, 0, '#4a4f51');
  }
  return mergePlain(parts, 'yard-flat-furniture');
}
const YARD_FLAT_GEOMETRY = yardFlatGeometry(true);
/** With `frmApronWork` the bay lines are worn paint in `APRON_PAINT_GEOMETRY` instead. */
const YARD_FLAT_NO_BAYS_GEOMETRY = yardFlatGeometry(false);
const YARD_FLAT_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'yard-flat-furniture',
  color: '#ffffff',
  vertexColors: true,
  roughness: 0.62,
  metalness: 0,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
  polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
});

/**
 * WORN PAINT, TYRE MARKS AND OIL ON THE OPEN APRON (`frmApronWork`), one
 * transparent, lit draw with no texture: every mark is a ribbon cut into short
 * pieces whose alpha is hashed per vertex, so paint reads worn in patches and
 * a tyre mark fades along its length. Layout in `dockYardDressingLayout.ts`.
 */
type XZ = readonly [number, number];
function ribbon(
  parts: THREE.BufferGeometry[],
  points: readonly XZ[],
  width: number,
  hex: string,
  alphaAt: (t: number, i: number) => number
) {
  parts.push(paintRibbon(points, width, hex, alphaAt, EXTERIOR_LAYERS.groundOverlay));
}
/** Points every `step` metres along a straight run. */
function run(from: XZ, to: XZ, step = 0.3): XZ[] {
  const n = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / step));
  return Array.from({ length: n + 1 }, (_, i) => [
    from[0] + ((to[0] - from[0]) * i) / n,
    from[1] + ((to[1] - from[1]) * i) / n,
  ]);
}
/** A quadratic curve through `mid`'s pull, sampled about every 0.4 m. */
function curve(a: XZ, mid: XZ, b: XZ): XZ[] {
  const n = Math.max(
    2,
    Math.round(
      (Math.hypot(mid[0] - a[0], mid[1] - a[1]) + Math.hypot(b[0] - mid[0], b[1] - mid[1])) / 0.4
    )
  );
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return [
      u * u * a[0] + 2 * u * t * mid[0] + t * t * b[0],
      u * u * a[1] + 2 * u * t * mid[1] + t * t * b[1],
    ];
  });
}
/** Worn paint: most pieces near full, some rubbed to a ghost. */
const worn = (strength: number, seed: number) => (_t: number, i: number) => {
  const r = wearHash(seed, i * 0.71, strength);
  return strength * (r < 0.18 ? 0.25 + r : 0.72 + 0.28 * r);
};
/** A soft-edged stain: a fan whose rim is ragged and clear. */
function stain(
  parts: THREE.BufferGeometry[],
  x: number,
  z: number,
  radius: number,
  alpha: number,
  hex = '#141310'
) {
  parts.push(groundStain(x, z, radius, alpha, hex, EXTERIOR_LAYERS.groundOverlay));
}

export const APRON_PAINT_GEOMETRY = (() => {
  const parts: THREE.BufferGeometry[] = [];
  const white = '#d8d1bc';
  const yellow = '#d6ac34';
  const tyre = '#1b1a18';
  // West apron trailer bays: the bay lines and back bar, worn.
  const B = WEST_APRON_BAYS;
  // A line ends where its concrete does: the westmost ran out over the yard tractor's tarmac.
  const lineEnd = (x: number) => {
    if (!artOn('endYard')) return B.z1; // ART endYard: goes when endYard is on for good.
    let z: number = B.z1;
    while (z > B.z0 + 1 && shippingLaneDistance(x, z) < 0.3) z -= 0.1;
    return z;
  };
  B.xs.forEach((x, i) =>
    ribbon(parts, run([x, B.z0], [x, lineEnd(x)]), 0.15, white, worn(0.9, 11 + i))
  );
  ribbon(
    parts,
    run([B.xs[0] + 0.075, B.z0], [B.xs[B.xs.length - 1] - 0.075, B.z0]),
    0.15,
    white,
    worn(0.9, 17)
  );
  WEST_APRON_BAY_CENTRES.forEach((c, i) => {
    // Oil under the tractor's sump when it dropped the trailer, and drips
    // from the trailer's tandem.
    stain(parts, c + 0.1, 55.2 + i * 0.4, 0.8, 0.32);
    stain(parts, c - 0.3, 61.8 - i * 0.3, 0.55, 0.22);
    for (const side of [-1, 1]) {
      const x = c + side * 0.95;
      // Trailer tyres scrubbed in the bay, and the arc of a unit backing out
      // and swinging east, starting past the drain.
      ribbon(parts, run([x, 59.5], [x, 65.2], 0.4), 0.26, tyre, (t) => 0.1 + 0.12 * t);
      ribbon(
        parts,
        curve([x, 67.7], [x + 0.2, 72.4], [x + 5.6, 74.2]),
        0.28,
        tyre,
        (t) => 0.28 * (1 - t) + 0.04
      );
    }
  });
  // Staff car park: bay dividers, a back line, oil in the middle of each bay.
  const C = APRON_CAR_BAYS;
  for (let k = 0; k <= C.count; k++) {
    const x = C.x0 + k * C.pitch;
    ribbon(parts, run([x, C.z0], [x, C.z1]), 0.12, white, worn(0.85, 31 + k));
  }
  ribbon(parts, run([C.x0, C.z0], [C.x0 + C.count * C.pitch, C.z0]), 0.12, white, worn(0.85, 39));
  for (let k = 0; k < C.count; k++)
    if (k !== 2) stain(parts, C.x0 + (k + 0.5) * C.pitch, C.z0 + 1.8 + 0.2 * k, 0.32, 0.26);
  // Truck staging bays behind the legend: lines, a stop bar, tracks and oil.
  const S = APRON_STAGING_BAYS;
  S.xs
    .slice(0, -1)
    .forEach((x, i) => ribbon(parts, run([x, S.z0], [x, S.z1]), 0.15, white, worn(0.85, 41 + i)));
  ribbon(parts, run([S.xs[0], S.z0], [S.xs[S.xs.length - 1], S.z0]), 0.3, white, worn(0.8, 45));
  S.xs.slice(0, -1).forEach((x, i) => {
    const c = (x + S.xs[i + 1]) / 2;
    stain(parts, c + 0.05, S.z0 + 3.3 + i * 0.5, 0.7, 0.3);
    stain(parts, c - 0.1, S.z0 + 8.2 - i * 0.6, 0.45, 0.2);
    for (const side of [-1, 1])
      ribbon(
        parts,
        run([c + side * 0.95, S.z0 + 1.2], [c + side * 0.95 + 0.15, S.z1]),
        0.26,
        tyre,
        (t) => 0.2 * (1 - t) + 0.05
      );
  });
  // The pallet store's forklift area: a yellow border and 45-degree hatching.
  const H = APRON_PALLET_HATCH;
  const corners: XZ[] = [
    [H.minX, H.minZ],
    [H.maxX, H.minZ],
    [H.maxX, H.maxZ],
    [H.minX, H.maxZ],
    [H.minX, H.minZ],
  ];
  for (let i = 0; i < 4; i++)
    ribbon(parts, run(corners[i], corners[i + 1]), 0.12, yellow, worn(0.9, 51 + i));
  for (let k = H.minX - H.maxZ + 0.6; k < H.maxX - H.minZ; k += 0.75) {
    // The segment of x - z = k inside the box.
    const z0 = Math.max(H.minZ, H.minX - k);
    const z1 = Math.min(H.maxZ, H.maxX - k);
    if (z1 - z0 > 0.2)
      ribbon(parts, run([k + z0, z0], [k + z1, z1]), 0.1, yellow, worn(0.8, 61 + k));
  }
  // The forklift's ways round the west yard's boxes. ART endYard: the test goes when it is on.
  if (artOn('endYard')) {
    WEST_TRACKS.forEach(([a, pull, b], i) => {
      const way = curve(a, pull, b);
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const long = Math.hypot(dx, dz);
      for (const side of [-0.52, 0.52])
        ribbon(
          parts,
          way.map(([x, z]): XZ => [x - (dz / long) * side, z + (dx / long) * side]),
          0.24,
          tyre,
          (t, k) =>
            0.24 *
            Math.sin(Math.PI * Math.min(1, t * 1.6 + 0.12)) *
            (0.7 + 0.3 * wearHash(i, k, side))
        );
    });
    for (const [x, z, r] of [
      [-58.1, 48.3, 0.6],
      [-52.7, 44.6, 0.45],
      [-58.3, 24.1, 0.7],
      [-55.9, 6.6, 0.5],
    ])
      stain(parts, x, z, r, 0.26);
  }
  return mergePlain(parts, 'apron-worn-paint');
})();
const APRON_PAINT_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'apron-worn-paint',
  color: '#ffffff',
  vertexColors: true,
  transparent: true,
  roughness: 0.75,
  metalness: 0,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
  polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
});

// endGround: a painted line a long way off is a line, not black and white dots.
if (artOn('endGround')) keepInsideTheEdge(APRON_PAINT_MATERIAL);

/** Wheel stops and landing-leg plates: worn, and none over 0.1 m tall. */
const APRON_SOLID_GEOMETRY = (() => {
  const parts: THREE.BufferGeometry[] = [];
  const [w, h, d] = APRON_WHEEL_STOP.size;
  APRON_WHEEL_STOPS.forEach(([x, z], i) =>
    parts.push(
      wornBox([w, h, d], {
        colour: '#c9a43a',
        wear: '#9c968b',
        chips: 0.45,
        grime: 0.4,
        grimeHeight: 0.12,
        chamfer: 0.03,
        seed: 20 + i,
      }).translate(x, EXTERIOR_LAYERS.ground + h / 2, z)
    )
  );
  const P = APRON_LEG_PLATE;
  WEST_APRON_BAY_CENTRES.forEach((c, i) => {
    for (const side of [-1, 1])
      parts.push(
        wornBox([P.size, 0.025, P.size], {
          colour: '#4d4f4e',
          wear: '#6b4a32',
          chips: 0.5,
          grime: 0.2,
          chamfer: 0.008,
          seed: 30 + i * 2 + side,
        }).translate(c + side * P.offset, EXTERIOR_LAYERS.ground + 0.0125, P.z)
      );
  });
  return mergePlain(parts, 'apron-solids');
})();

/**
 * An open builder's skip: a steel tub flaring out to an angled rim, its
 * long ends raked, lifting lugs on the sides; painted green over rust,
 * stained darker toward the ground. Local metres, floor on y 0.
 */
function yardFurnitureGeometry(worn: boolean): THREE.BufferGeometry {
  const { length, width } = WEST_APRON_SKIP;
  const h = 1.35;
  let parts: THREE.BufferGeometry[] = [];
  // A four-sided frustum: a cylinder of four sides turned 45 degrees,
  // stretched to the skip's proportions. Unshared, so its faces shade flat.
  const tub = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2 * 0.78, 1, 4, 3, true)
    .rotateY(Math.PI / 4)
    .scale(length, h, width)
    .translate(0, h / 2, 0)
    .toNonIndexed();
  tub.computeVertexNormals();
  const p = tub.getAttribute('position');
  const colours = new Float32Array(p.count * 3);
  const paint = new THREE.Color('#47603f');
  const rust = new THREE.Color('#5e4630');
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h;
    c.copy(rust)
      .lerp(paint, Math.min(1, 0.35 + t * 1.2))
      .toArray(colours, i * 3);
  }
  tub.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  parts.push(tub);
  parts.push(
    tint(
      new THREE.BoxGeometry(length * 0.78 - 0.02, 0.04, width * 0.78 - 0.02).translate(0, 0.03, 0),
      '#3d3528'
    )
  );
  // Rim: a square tube round the top edge.
  for (const side of [-1, 1]) {
    parts.push(
      tint(
        new THREE.BoxGeometry(length + 0.08, 0.09, 0.09).translate(0, h, (side * width) / 2),
        '#3e5437'
      )
    );
    parts.push(
      tint(
        new THREE.BoxGeometry(0.09, 0.09, width + 0.08).translate((side * length) / 2, h, 0),
        '#3e5437'
      )
    );
    // Lifting lugs on each side, near the ends.
    for (const end of [-1, 1])
      parts.push(
        tint(
          new THREE.BoxGeometry(0.12, 0.22, 0.12).translate(
            end * length * 0.32,
            h * 0.72,
            side * (width * 0.46 + 0.06)
          ),
          '#2c2f30'
        )
      );
  }
  // ART endYard: all of the box above goes when endYard is on for good (`builderSkip.ts`).
  if (artOn('endYard')) {
    parts.forEach((g) => g.dispose());
    parts = builderSkip(length, width);
  }
  const { x, z, rotation } = WEST_APRON_SKIP;
  for (const g of parts) g.rotateY(rotation).translate(x, EXTERIOR_LAYERS.ground, z);
  // On the reader island, between its bollards, what such an island carries:
  // a yellow grit bin with a ridged lid and a green feeder pillar. Built in
  // world metres so they share the skip's draw.
  const I = READER_ISLAND;
  const cx = (I.minX + I.maxX) / 2;
  const top = I.slabTop;
  if (worn) parts.push(...wornGritBin(cx, top, 99.25), ...wornFeederPillar(cx, top, 101.0));
  else
    parts.push(
      tint(
        new RoundedBoxGeometry(0.7, 0.6, 1.0, 2, 0.05).translate(cx, top + 0.3, 99.25),
        '#c99a24'
      ),
      tint(
        new RoundedBoxGeometry(0.76, 0.12, 1.06, 2, 0.04)
          .rotateZ(0.12)
          .translate(cx, top + 0.66, 99.25),
        '#b8891d'
      ),
      tint(
        new RoundedBoxGeometry(0.36, 1.2, 0.62, 2, 0.03).translate(cx, top + 0.6, 101.0),
        '#3b5640'
      ),
      tint(new THREE.BoxGeometry(0.4, 0.05, 0.66).translate(cx, top + 1.225, 101.0), '#2f4533')
    );
  if (artOn('endYard')) parts.push(...mastFeet(tint));
  return mergePlain(parts, worn ? 'yard-steel-furniture-worn' : 'yard-steel-furniture');
}

/**
 * A moulded grit bin as the councils buy them (`frmPropWear`): a hopper
 * flaring to a thick rim, a lid with a raised panel sloping to the front,
 * hinge knuckles at the back and a hasp at the front, on two skids. Yellow
 * GRP scuffs pale rather than chipping; road dirt climbs the foot. Long side
 * toward +x, where the shipping camera stands.
 */
function wornGritBin(x: number, top: number, z: number): THREE.BufferGeometry[] {
  const yellow: WornPaint = {
    colour: '#c99a24',
    wear: '#ddcfa4',
    chips: 0.35,
    grime: 0.55,
    grimeHeight: 0.28,
    chamfer: 0.03,
    seed: 1,
  };
  const dark = '#2a2b28';
  const lid = (g: THREE.BufferGeometry, y: number) => g.rotateZ(-0.05).translate(x, top + y, z);
  return [
    ...[-0.22, 0.22].map((dx) =>
      wornBox([0.08, 0.04, 0.86], { colour: dark, chips: 0, grime: 0.3 }).translate(
        x + dx,
        top + 0.02,
        z
      )
    ),
    wornBox([0.62, 0.56, 0.92], yellow, 0.04, 1.1).translate(x, top + 0.32, z),
    wornBox(
      [0.74, 0.05, 1.07],
      { ...yellow, colour: '#b8891d', chamfer: 0.015, seed: 2 },
      0.6
    ).translate(x, top + 0.625, z),
    lid(wornBox([0.76, 0.06, 1.08], { ...yellow, chamfer: 0.025, grime: 0, seed: 3 }), 0.68),
    lid(
      wornBox([0.5, 0.035, 0.8], {
        ...yellow,
        colour: '#c4951f',
        chamfer: 0.012,
        grime: 0,
        seed: 6,
      }),
      0.725
    ),
    ...[-0.3, 0.3].map((dz) =>
      tint(
        new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8)
          .rotateX(Math.PI / 2)
          .translate(x - 0.39, top + 0.66, z + dz),
        dark
      )
    ),
    tint(new THREE.BoxGeometry(0.03, 0.09, 0.07).translate(x + 0.385, top + 0.62, z), dark),
  ];
}

/**
 * A green feeder pillar (`frmPropWear`): a cabinet on a concrete root plinth
 * under an overhanging lid, a door on each long face with three hinges, a
 * handle and a lock, and a louvred vent at the top of each door. The paint is
 * chipped to grey primer on the edges and dirtied up the foot.
 */
function wornFeederPillar(x: number, top: number, z: number): THREE.BufferGeometry[] {
  const green: WornPaint = {
    colour: '#3b5640',
    wear: '#8d918c',
    chips: 0.35,
    grime: 0.45,
    grimeHeight: 0.4,
    chamfer: 0.012,
    seed: 5,
  };
  const steel = '#25292b';
  const parts: THREE.BufferGeometry[] = [
    wornBox([0.46, 0.12, 0.72], {
      colour: '#8f8b83',
      wear: '#aaa69d',
      chips: 0.2,
      grime: 0.35,
      chamfer: 0.02,
      seed: 7,
    }).translate(x, top + 0.06, z),
    wornBox([0.34, 1.06, 0.6], green, 0.12).translate(x, top + 0.65, z),
    wornBox([0.42, 0.05, 0.68], { ...green, colour: '#2f4533', grime: 0, seed: 8 }, 1.18).translate(
      x,
      top + 1.205,
      z
    ),
    wornBox([0.3, 0.03, 0.56], { ...green, colour: '#334b38', grime: 0, seed: 9 }, 1.23).translate(
      x,
      top + 1.245,
      z
    ),
  ];
  for (const side of [-1, 1]) {
    const face = x + side * 0.17;
    parts.push(
      wornBox(
        [0.012, 0.92, 0.5],
        { ...green, colour: '#3f5c45', chamfer: 0.004, seed: 10 + side },
        0.19
      ).translate(face + side * 0.006, top + 0.65, z)
    );
    for (const y of [0.3, 0.65, 1.0])
      parts.push(
        tint(
          new THREE.CylinderGeometry(0.011, 0.011, 0.07, 6).translate(
            face + side * 0.014,
            top + y,
            z - 0.255
          ),
          steel
        )
      );
    parts.push(
      tint(
        new THREE.BoxGeometry(0.018, 0.15, 0.026).translate(
          face + side * 0.02,
          top + 0.62,
          z + 0.2
        ),
        steel
      ),
      tint(
        new THREE.CylinderGeometry(0.016, 0.016, 0.02, 10)
          .rotateZ(Math.PI / 2)
          .translate(face + side * 0.02, top + 0.76, z + 0.2),
        '#a3a7a6'
      )
    );
    for (let k = 0; k < 4; k++)
      parts.push(
        tint(
          new THREE.BoxGeometry(0.01, 0.014, 0.3).translate(
            face + side * 0.016,
            top + 0.98 + k * 0.032,
            z + 0.02
          ),
          '#22312a'
        )
      );
  }
  return parts;
}

const SKIP_GEOMETRY = yardFurnitureGeometry(false);
const SKIP_WORN_GEOMETRY = yardFurnitureGeometry(true);
const SKIP_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'yard-skip-paint',
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.62,
    metalness: 0,
    side: THREE.DoubleSide,
  }),
  'painted',
  { weatherWet: true }
);

/** The pallet store, one instanced draw: each stack slightly out of square. */
const WEST_PALLET_COUNT = WEST_APRON_PALLET_STACKS.reduce((n, s) => n + s.count, 0);
const PALLET_SCALE = 1.4;

/** ART finYard: no flour waits in the open. */
const YARD_STOCK = artOn('finYard')
  ? yardStock([
      ...DOCK_ISLAND_ITEMS.map((item) => ({ item, y: DOCK_PALLET_ISLAND.slabTop })),
      ...DOCK_APRON_ITEMS.map((item) => ({ item, y: EXTERIOR_LAYERS.ground })),
    ])
  : null;

/** Which flour each waiting load is, by item id; strong white unless it says. */
const YARD_LOAD_FLOUR: Readonly<Record<string, 'community' | 'cornmeal'>> = {
  'load-waiting-b': 'community',
  'lane-load-b': 'cornmeal',
};

const DressingItem: React.FC<{ item: DockDressingItem; y: number }> = ({ item, y }) => {
  const position: [number, number, number] = [item.at[0], y, item.at[1]];
  switch (item.kind) {
    case 'load':
      // ART finYard: goes when finYard is on for good (`yardStock.ts` stands in its place).
      return artOn('finYard') ? null : (
        <FlourLoad
          position={position}
          rotation={item.rotation}
          product={YARD_LOAD_FLOUR[item.id]}
        />
      );
    case 'palletStack':
      return (
        <EmptyPalletStack
          position={position}
          rotation={item.rotation}
          count={item.count ?? 6}
          weathered
        />
      );
    case 'palletJack':
      return <PalletJack position={position} rotation={item.rotation} />;
    case 'wheelChocks':
      return <WheelChocks position={position} rotation={item.rotation} />;
    case 'dockBoard':
      return <DockBoard position={position} rotation={item.rotation} />;
    case 'spillKit':
      return <SpillKit position={position} rotation={item.rotation} />;
  }
};

/**
 * The shipping yard's working dressing (`dockYardDressingLayout.ts`): a kerbed pallet
 * island in the middle of the trucks' turning loop, loads waiting east of the
 * inbound lane, and (`frmYardDressing`) the reader island, drains and the
 * west apron's trailer row, skip and pallet store. World coordinates; mount
 * at the TruckBay root.
 */
export const DockYardDressing: React.FC = () => {
  const island = DOCK_PALLET_ISLAND;
  const paint = useRef<THREE.InstancedMesh>(null);
  const steel = useRef<THREE.InstancedMesh>(null);
  const band = useRef<THREE.InstancedMesh>(null);
  const pallets = useRef<THREE.InstancedMesh>(null);
  const extra = useRef<THREE.Group>(null);
  const trailers = useRef<THREE.Group>(null);
  const apron = useRef<THREE.Group>(null);
  const flat = useRef<THREE.Mesh>(null);
  const furniture = useRef<THREE.Mesh>(null);
  const { pallet } = getFlourPalletGeometry();

  useLayoutEffect(() => {
    const scratch = new THREE.Matrix4();
    const meshes = [paint.current, steel.current, band.current];
    const yardOn = () => visualTerm('frmYardDressing').value > 0.5;
    const apronOn = () => yardOn() && visualTerm('frmApronWork').value > 0.5;
    const placeBollards = () => {
      // Worn, each post turns to its own yaw so no two show the same chips.
      const wornOn = visualTerm('frmPropWear').value > 0.5;
      for (const mesh of meshes) {
        if (!mesh) continue;
        ALL_BOLLARDS.forEach(([x, z], index) => {
          const top =
            index < DOCK_ISLAND_BOLLARDS.length
              ? island.kerbHeight
              : index < YARD_BOLLARD_COUNT
                ? READER_ISLAND.slabTop
                : EXTERIOR_LAYERS.ground;
          scratch.makeRotationY(wornOn ? index * 2.39 : 0).setPosition(x, top, z);
          mesh.setMatrixAt(index, scratch);
        });
        mesh.count = apronOn()
          ? ALL_BOLLARDS.length
          : yardOn()
            ? YARD_BOLLARD_COUNT
            : DOCK_ISLAND_BOLLARDS.length;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
      if (paint.current)
        paint.current.geometry = wornOn ? BOLLARD_PAINT_WORN_GEOMETRY : BOLLARD_PAINT_GEOMETRY;
      if (furniture.current)
        furniture.current.geometry = wornOn ? SKIP_WORN_GEOMETRY : SKIP_GEOMETRY;
    };
    const stacks = pallets.current;
    if (stacks) {
      const o = new THREE.Object3D();
      let i = 0;
      for (const s of WEST_APRON_PALLET_STACKS)
        for (let k = 0; k < s.count; k++, i++) {
          o.position.set(
            s.x + Math.sin(k * 2.3) * 0.025,
            EXTERIOR_LAYERS.ground + 0.06 * PALLET_SCALE + k * PALLET_HEIGHT,
            s.z + Math.cos(k * 1.7) * 0.02
          );
          o.rotation.set(0, s.rotation + Math.sin(k * 1.3) * 0.02, 0);
          o.scale.setScalar(PALLET_SCALE);
          o.updateMatrix();
          stacks.setMatrixAt(i, o.matrix);
        }
      stacks.instanceMatrix.needsUpdate = true;
      stacks.computeBoundingSphere();
    }
    const stopDressing = onVisualTerm('frmYardDressing', (value) => {
      if (extra.current) extra.current.visible = value > 0.5;
      placeBollards();
    });
    const stopWear = onVisualTerm('frmPropWear', placeBollards);
    const stopApron = onVisualTerm('frmApronWork', (value) => {
      const on = value > 0.5;
      if (apron.current) apron.current.visible = on;
      if (flat.current)
        flat.current.geometry = on ? YARD_FLAT_NO_BAYS_GEOMETRY : YARD_FLAT_GEOMETRY;
      placeBollards();
    });
    const stopTrailers = onVisualTerm('frmApronTrailers', (value) => {
      if (trailers.current) trailers.current.visible = value > 0.5;
    });
    return () => {
      stopDressing();
      stopTrailers();
      stopWear();
      stopApron();
    };
  }, [island.kerbHeight]);

  return (
    <group name="dock-yard-dressing">
      <mesh name="dock-island-slab" geometry={SLAB_GEOMETRY} material={SLAB} receiveShadow />
      <mesh name="dock-island-kerb" geometry={KERB_GEOMETRY} material={KERB} receiveShadow />
      <instancedMesh
        ref={paint}
        name="dock-island-bollard-posts"
        args={[BOLLARD_PAINT_GEOMETRY, BOLLARD, ALL_BOLLARDS.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={steel}
        name="dock-island-bollard-steel"
        args={[BOLLARD_STEEL_GEOMETRY, BOLLARD_CAP, ALL_BOLLARDS.length]}
        receiveShadow
      />
      <instancedMesh
        ref={band}
        name="dock-island-bollard-bands"
        args={[BOLLARD_BAND_GEOMETRY, BOLLARD_BAND, ALL_BOLLARDS.length]}
      />
      {DOCK_ISLAND_ITEMS.map((item) => (
        <DressingItem key={item.id} item={item} y={island.slabTop} />
      ))}
      {DOCK_APRON_ITEMS.map((item) => (
        <DressingItem key={item.id} item={item} y={EXTERIOR_LAYERS.ground} />
      ))}
      {YARD_STOCK && (
        <mesh
          name="yard-stock"
          geometry={YARD_STOCK}
          material={SKIP_MATERIAL}
          castShadow
          receiveShadow
          dispose={null}
        />
      )}
      {/* Kept out of `authored-truck-yard`'s static batch: a batched copy is
          made once at load, so the terms below (frmYardDressing, frmPropWear's
          geometry swap, frmApronWork) would stop reaching what is drawn. */}
      <group ref={extra} name="yard-apron-dressing" userData={{ noStaticBatch: true }}>
        <mesh
          name="reader-island-slab"
          geometry={READER_SLAB_GEOMETRY}
          material={SLAB}
          receiveShadow
        />
        <mesh
          name="reader-island-kerb"
          geometry={READER_KERB_GEOMETRY}
          material={KERB}
          receiveShadow
        />
        <mesh
          ref={flat}
          name="yard-flat-furniture"
          geometry={YARD_FLAT_GEOMETRY}
          material={YARD_FLAT_MATERIAL}
          renderOrder={RENDER_ORDER.floorMarkings}
          receiveShadow
        />
        <mesh
          ref={furniture}
          name="yard-steel-furniture"
          geometry={SKIP_GEOMETRY}
          material={SKIP_MATERIAL}
          castShadow
          receiveShadow
        />
        <instancedMesh
          ref={pallets}
          name="west-apron-pallet-store"
          args={[pallet, PALLET_TIMBER_WEATHERED, WEST_PALLET_COUNT]}
          castShadow
          receiveShadow
        />
        <group ref={trailers} name="west-apron-trailers">
          <ParkedTrailers placements={WEST_APRON_PLACEMENTS} />
        </group>
        <group ref={apron} name="apron-work">
          <mesh
            name="apron-worn-paint"
            geometry={APRON_PAINT_GEOMETRY}
            material={APRON_PAINT_MATERIAL}
            renderOrder={RENDER_ORDER.floorMarkings + 1}
            receiveShadow
          />
          <mesh
            name="apron-solids"
            geometry={APRON_SOLID_GEOMETRY}
            material={SKIP_MATERIAL}
            castShadow
            receiveShadow
          />
        </group>
      </group>
    </group>
  );
};
