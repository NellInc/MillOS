import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FLOOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import {
  FLOUR_SACK_PRINT_GEOMETRY,
  FLOUR_STRIPE_MATERIAL,
  PALLET_SACK_LAYOUT,
  getFlourPalletGeometry,
  getFlourSackGeometry,
  getFlourSackMaterial,
} from '../../utils/flourSacks';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import { applyWorldSurface, resolveBatchSurfaceProfile } from '../../utils/worldSurface';
import { StaticMeshBatch } from '../performance/StaticMeshBatch';
import { floorOn } from '../../constants/floorFinish';
import { millOn } from '../../constants/millFinish';
import { HallBacks } from './hallBacks';
import { LOAD_SCALE, PALLET_HEIGHT, PalletJack, SpillKit, LoadFilm } from '../props/LoadingProps';
import { artOn } from '../../runtime/artSwitches';
import { MILL_BANKS_ON } from '../../constants/millBank';
import { HallStoredSacks } from './HallStoredSacks';
import { PackingFlour } from './PackingFlour';
import { WRAPPER_TABLE_TOP } from './hallSackPlan';
import {
  HALL_CABLE_TRAYS,
  HALL_COLUMN_RISERS,
  HALL_CONDUIT_DROPS,
  HALL_DUST,
  HALL_HOSES,
  HALL_MCC_CONDUITS,
  HALL_PALLET_PILES,
  HALL_PROP_SIZE,
  HALL_PROPS,
  HALL_SACK_STACKS,
  type HallCableTray,
  type HallColumnRiser,
  type HallConduitBank,
  type HallConduitDrop,
  type HallDustPatch,
  type HallHose,
  type HallProp,
} from './hallDressingLayout';

/** What the hall shows from behind and from below (`hallBacks.tsx`). ART finMills: goes, as true. */
const HALL_BACKS = millOn(9);

/** The mill's one printed sack on every stored pallet (`hallSackPlan.ts`). */
const PRINTED_SACKS = artOn('B2');

/**
 * THE HALL'S WORKING FLOOR (`hallDressingLayout.ts` says where, and why there).
 *
 * Draw-call budget. The carts, rack, cradle, reels, hoses, cable tray and
 * conduits are plain opaque meshes under one `StaticMeshBatch`, which merges
 * them into a handful of draws and finishes every output with
 * `applyBatchWorldSurface`. Two things stay outside it on purpose:
 *   - the sack stacks are three `InstancedMesh`es (timber, sacks, print) for
 *     every pallet in the hall. They share `getFlourSackMaterial()` with the
 *     yard and the packing cell; outside the batcher nobody restyles that
 *     shared material in place.
 *   - the dust is one `InstancedMesh` of a lit, transparent decal: transparent
 *     materials never batch.
 */

// ---------------------------------------------------------------------------
// Materials (plain sources: the batcher picks each output's finish)
// ---------------------------------------------------------------------------

const CART_PAINT = new THREE.MeshStandardMaterial({
  name: 'hall-cart-paint',
  color: '#2d5b8a',
  roughness: 0.42,
  metalness: 0.04,
});
const RACK_PAINT = new THREE.MeshStandardMaterial({
  name: 'hall-rack-upright',
  color: '#27508a',
  roughness: 0.42,
  metalness: 0.04,
});
const RACK_BEAM = new THREE.MeshStandardMaterial({
  name: 'hall-rack-beam',
  color: '#cf6a22',
  roughness: 0.4,
  metalness: 0.04,
});
const GALVANISED = new THREE.MeshStandardMaterial({
  name: 'hall-galvanised',
  color: '#9aa1a5',
  roughness: 0.34,
  metalness: 0.78,
  envMapIntensity: 1.05,
});
/**
 * Column riser trunking: orange PVC-coated steel, a dielectric. Galvanised at
 * metalness 0.75 it mirrored the PMREM sky indoors (the only environment there
 * is), a lilac-to-blue sliver down the near gable column (final5 med-1830
 * interior), and against the white silos behind the east glazing a grey
 * trunking vanished (rubric item 10). The lid is a shade lighter, so the
 * trunking reads as a box with a cover rather than one flat strip.
 * ART A15: painted with the column it is screwed to; the orange goes when A15
 * is on for good.
 */
export const HALL_TRUNKING_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'hall-riser-trunking',
  color: artOn('A15') ? '#4a626c' : '#d9762f',
  roughness: 0.55,
  metalness: 0,
});
export const HALL_TRUNKING_LID_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'hall-riser-trunking-lid',
  color: artOn('A15') ? '#587079' : '#e6874a',
  roughness: 0.5,
  metalness: 0,
});
const DARK_STEEL = new THREE.MeshStandardMaterial({
  name: 'hall-dark-steel',
  color: '#30363b',
  roughness: 0.54,
  metalness: 0.08,
});
const ROLL_STEEL = new THREE.MeshStandardMaterial({
  name: 'hall-roll-steel',
  color: '#c4c9cc',
  roughness: 0.22,
  metalness: 0.9,
  envMapIntensity: 1.18,
});
const RUBBER = new THREE.MeshStandardMaterial({
  name: 'hall-rubber',
  color: '#1d1f21',
  roughness: 0.82,
});
const HOSE_RUBBER = new THREE.MeshStandardMaterial({
  name: 'hall-air-hose',
  color: '#b0382a',
  roughness: 0.78,
});
const TOOLBOX = new THREE.MeshStandardMaterial({
  name: 'hall-toolbox',
  color: '#b5352b',
  roughness: 0.32,
  metalness: 0.05,
});
const CARDBOARD = new THREE.MeshStandardMaterial({
  name: 'hall-cardboard',
  color: '#a8865c',
  roughness: 0.9,
});
const BIN_BLUE = new THREE.MeshStandardMaterial({
  name: 'hall-parts-bin-blue',
  color: '#2f6fae',
  roughness: 0.44,
});
const BIN_YELLOW = new THREE.MeshStandardMaterial({
  name: 'hall-parts-bin-yellow',
  color: '#d8a62a',
  roughness: 0.44,
});
const GEARBOX_GREY = new THREE.MeshStandardMaterial({
  name: 'hall-gearbox-grey',
  color: '#6f7a80',
  roughness: 0.4,
  metalness: 0.08,
});
const CRADLE_PAINT = new THREE.MeshStandardMaterial({
  name: 'hall-roll-cradle',
  color: '#c99d2b',
  roughness: 0.44,
  metalness: 0.04,
});
const BRASS = new THREE.MeshStandardMaterial({
  name: 'hall-hose-coupling',
  color: '#b08a3e',
  roughness: 0.28,
  metalness: 0.85,
  envMapIntensity: 1.05,
});
const ISOLATOR_GREY = new THREE.MeshStandardMaterial({
  name: 'hall-isolator',
  color: '#8c9296',
  roughness: 0.42,
  metalness: 0.05,
});
const ISOLATOR_HANDLE = new THREE.MeshStandardMaterial({
  name: 'hall-isolator-handle',
  color: '#c7372b',
  roughness: 0.36,
});
const CABLE = new THREE.MeshStandardMaterial({
  name: 'hall-cable-bundle',
  color: '#202326',
  roughness: 0.75,
});
/** RAL 7035 light grey: the usual switchgear enclosure. */
const MCC_CABINET = new THREE.MeshStandardMaterial({
  name: 'hall-mcc-cabinet',
  color: '#c3c6c2',
  roughness: 0.44,
  metalness: 0.04,
});
const MCC_DOOR = new THREE.MeshStandardMaterial({
  name: 'hall-mcc-door',
  color: '#b4b8b4',
  roughness: 0.4,
  metalness: 0.04,
});
const PILOT_GREEN = new THREE.MeshStandardMaterial({
  name: 'hall-pilot-green',
  color: '#2f9e4f',
  roughness: 0.3,
});
const WARNING_YELLOW = new THREE.MeshStandardMaterial({
  name: 'hall-warning-label',
  color: '#e2b52c',
  roughness: 0.6,
});
const WRAPPER_BLUE = new THREE.MeshStandardMaterial({
  name: 'hall-wrapper-frame',
  color: '#2c5d8f',
  roughness: 0.4,
  metalness: 0.05,
});
/** Stretch film over a load: pale, a little glossy, opaque at this distance. */
const STRETCH_FILM = new THREE.MeshStandardMaterial({
  name: 'hall-stretch-film',
  color: '#d6dadc',
  roughness: 0.18,
  metalness: 0,
});
const BIN_GREEN = new THREE.MeshStandardMaterial({
  name: 'hall-wheelie-bin-green',
  color: '#346641',
  roughness: 0.46,
});
const BIN_WHEELIE_BLUE = new THREE.MeshStandardMaterial({
  name: 'hall-wheelie-bin-blue',
  color: '#2e5f8c',
  roughness: 0.46,
});

function createWheelieBinBodyGeometry(): THREE.BufferGeometry {
  // Tapered 240 L HDPE wheelie bin body (bottom 0.48 x 0.56 m, top 0.56 x 0.68 m, height 0.90 m).
  const body = new THREE.BoxGeometry(0.56, 0.88, 0.68, 1, 4, 1);
  const pos = body.getAttribute('position');
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i);
    const t = (y + 0.44) / 0.88;
    const scaleX = THREE.MathUtils.lerp(0.84, 1.0, t);
    const scaleZ = THREE.MathUtils.lerp(0.82, 1.0, t);
    pos.setX(i, pos.getX(i) * scaleX);
    pos.setZ(i, pos.getZ(i) * scaleZ);
  }
  body.translate(0, 0.51, 0);
  body.computeVertexNormals();
  const parts: THREE.BufferGeometry[] = [
    body,
    // Stepped comb-lift upper rim collar
    new RoundedBoxGeometry(0.59, 0.065, 0.72, 1, 0.012).translate(0, 0.945, 0.005),
    // Moulded front vertical stiffening ribs
    new RoundedBoxGeometry(0.032, 0.64, 0.028, 1, 0.006).translate(-0.14, 0.54, 0.315),
    new RoundedBoxGeometry(0.032, 0.64, 0.028, 1, 0.006).translate(0.14, 0.54, 0.315),
    // Side stiffening ribs
    new RoundedBoxGeometry(0.026, 0.62, 0.04, 1, 0.006).translate(-0.268, 0.54, 0.04),
    new RoundedBoxGeometry(0.026, 0.62, 0.04, 1, 0.006).translate(0.268, 0.54, 0.04),
  ];
  const plain = parts.map((part) => {
    const g = part.index ? part.toNonIndexed() : part;
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    }
    return g;
  });
  const merged = mergeGeometries(plain);
  new Set([...parts, ...plain]).forEach((part) => part.dispose());
  if (!merged) throw new Error('Wheelie bin body merge failed');
  return merged;
}

function createWheelieBinLidGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Overhanging lid skirt
    new RoundedBoxGeometry(0.61, 0.045, 0.75, 1, 0.012).translate(0, 1.005, 0.01),
    // Raised sloped crown deck
    new RoundedBoxGeometry(0.54, 0.042, 0.66, 1, 0.014).translate(0, 1.04, -0.01),
    // Front lift lip handle
    new RoundedBoxGeometry(0.24, 0.022, 0.045, 1, 0.006).translate(0, 1.015, 0.385),
    // Rear hinge knuckles
    new RoundedBoxGeometry(0.06, 0.045, 0.055, 1, 0.008).translate(-0.19, 1.0, -0.36),
    new RoundedBoxGeometry(0.06, 0.045, 0.055, 1, 0.008).translate(0.19, 1.0, -0.36),
  ];
  const plain = parts.map((part) => {
    const g = part.index ? part.toNonIndexed() : part;
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    }
    return g;
  });
  const merged = mergeGeometries(plain);
  new Set([...parts, ...plain]).forEach((part) => part.dispose());
  if (!merged) throw new Error('Wheelie bin lid merge failed');
  return merged;
}

const WHEELIE_BIN_BODY = createWheelieBinBodyGeometry();
const WHEELIE_BIN_LID = createWheelieBinLidGeometry();

// Sack stacks: the same pallet, sack and print geometry as every other load.
const PALLET_TIMBER = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'hall-pallet-timber',
    color: '#8d6d48',
    roughness: 0.78,
  }),
  'masonry',
  { grime: 0.12, edge: 0, indoorBounce: 0.85, lichen: 0 }
);
// The shared pallet's timbers carry their own tone as a vertex colour; the
// plain timber block above has none, so the two cannot share one material.
const PALLET_BOARDS = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'hall-pallet-boards',
    color: '#8d6d48',
    roughness: 0.78,
    vertexColors: true,
  }),
  'masonry',
  { grime: 0.12, edge: 0, indoorBounce: 0.85, lichen: 0 }
);
/** The hall stacks' print alpha test: the pallet loads' 0.08 (0.3 broke the strokes). */
export const SACK_INK_ALPHA_TEST = 0.08;
const SACK_INK = FLOUR_STRIPE_MATERIAL.clone();
SACK_INK.name = 'hall-sack-ink';
// A darker ink (2026-12-11): '#39352d' sat too close to the cloth under the
// indoor bounce and "MillOS" read as a smudge in `milling` (D-141). Still
// blended: cut opaque at 0.3 (r5-noon) the strokes broke into black blobs at
// the stacks' distance, because the print's mips thin the letters' alpha.
SACK_INK.color.set('#211e19');
SACK_INK.alphaTest = SACK_INK_ALPHA_TEST;
SACK_INK.transparent = true;

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
/** Unit cylinder along +X. */
const ROD_X = new THREE.CylinderGeometry(1, 1, 1, 18).rotateZ(Math.PI / 2);
/** Unit cylinder along +Y. */
const ROD_Y = new THREE.CylinderGeometry(1, 1, 1, 12);
const CASTER = new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12).rotateX(Math.PI / 2);
/** A hose's sides and its steps along: fewer with the banks (B11), which need the triangles.
 * ART B11: the right-hand values, here and on the reel, go when B11 is on for good. */
const HOSE_SIDES = MILL_BANKS_ON ? 5 : 8;
const HOSE_STEPS = MILL_BANKS_ON ? 8 : 12;
/** A hose coil hung or wound in the local YZ plane. */
const HOSE_COIL = new THREE.TorusGeometry(0.24, 0.045, HOSE_SIDES, MILL_BANKS_ON ? 20 : 28).rotateY(
  Math.PI / 2
);
/** The reel's axle, hub, swivel and knob. */
const HOSE_ROD = MILL_BANKS_ON
  ? new THREE.CylinderGeometry(1, 1, 1, 10).rotateZ(Math.PI / 2)
  : ROD_X;
const HANGING_COIL = new THREE.TorusGeometry(0.2, 0.02, 6, 24).rotateY(Math.PI / 2);

type V3 = readonly [number, number, number];

const Part: React.FC<{
  material: THREE.Material;
  position: V3;
  scale: V3;
  geometry?: THREE.BufferGeometry;
}> = ({ material, position, scale, geometry = UNIT_BOX }) => (
  <mesh
    geometry={geometry}
    material={material}
    position={position as [number, number, number]}
    scale={scale as [number, number, number]}
    castShadow
    receiveShadow
  />
);

// ---------------------------------------------------------------------------
// Props (local frame: y = 0 on the surface, long axis along x)
// ---------------------------------------------------------------------------

/** Formed tool case in the existing red-body and dark-fittings slots.
 * Working if feet/lid meet their supports and the carry loop is genuinely open,
 * inside the retained cart envelope with no extra mesh or material slot.
 */
function createCartToolbox() {
  const body: THREE.BufferGeometry[] = [
    new RoundedBoxGeometry(0.488, 0.16, 0.244, 1, 0.008).translate(0, 0.09, 0),
  ];
  for (const x of [-0.17, 0.17])
    for (const z of [-0.08, 0.08])
      body.push(new THREE.BoxGeometry(0.055, 0.012, 0.046).translate(x, 0.006, z));
  const loop = new THREE.Shape();
  loop.moveTo(-0.078, 0.186);
  loop.lineTo(0.078, 0.186);
  loop.lineTo(0.078, 0.2605);
  loop.lineTo(-0.078, 0.2605);
  loop.closePath();
  const opening = new THREE.Path();
  opening.moveTo(-0.064, 0.202);
  opening.lineTo(-0.064, 0.2485);
  opening.lineTo(0.064, 0.2485);
  opening.lineTo(0.064, 0.202);
  opening.closePath();
  loop.holes.push(opening);
  const fittings = [
    new RoundedBoxGeometry(0.5, 0.018, 0.256, 1, 0.004).translate(0, 0.179, 0),
    new THREE.ExtrudeGeometry(loop, {
      depth: 0.016,
      steps: 1,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.002,
      bevelThickness: 0.002,
      curveSegments: 1,
    }).translate(0, 0, -0.008),
    ...[-0.16, 0.16].map((x) =>
      new THREE.BoxGeometry(0.036, 0.042, 0.011).translate(x, 0.169, 0.1245)
    ),
  ];
  const finish = (parts: THREE.BufferGeometry[]) => {
    const plain = parts.map((part) => (part.index ? part.toNonIndexed() : part));
    const geometry = mergeGeometries(plain);
    new Set([...parts, ...plain]).forEach((part) => part.dispose());
    if (!geometry) throw new Error('Cart toolbox geometry attributes must match');
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  };
  return { body: finish(body), fittings: finish(fittings) };
}
const CART_TOOLBOX = createCartToolbox();

function mergeHallParts(parts: THREE.BufferGeometry[], label: string): THREE.BufferGeometry {
  const plain = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const geometry = mergeGeometries(plain);
  new Set([...parts, ...plain]).forEach((part) => part.dispose());
  if (!geometry) throw new Error(`${label} geometry attributes must match`);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Unit-normalised [-0.5..0.5] open-fronted industrial small-parts hopper bin.
 * Preserves exact 1x1x1 bounds so PartsRack and MaintenanceCart drop it in
 * with zero mesh-count or bounding-box drift.
 */
function createHopperBinUnit(): THREE.BufferGeometry {
  return mergeHallParts(
    [
      // Base floor
      new THREE.BoxGeometry(1, 0.12, 1).translate(0, -0.44, 0),
      // Rear wall
      new THREE.BoxGeometry(1, 0.88, 0.1).translate(0, 0.06, -0.45),
      // Left and right side walls
      new THREE.BoxGeometry(0.1, 0.88, 0.9).translate(-0.45, 0.06, 0.05),
      new THREE.BoxGeometry(0.1, 0.88, 0.9).translate(0.45, 0.06, 0.05),
      // Lower front hopper lip (top half open into bin cavity)
      new THREE.BoxGeometry(0.8, 0.42, 0.1).translate(0, -0.17, 0.45),
      // Rolled front lip ledge & rear stacking flange
      new THREE.BoxGeometry(1, 0.07, 0.14).translate(0, 0.05, 0.43),
      new THREE.BoxGeometry(1, 0.08, 0.14).translate(0, 0.46, -0.43),
      // Front label-clip side rails
      new THREE.BoxGeometry(0.05, 0.24, 0.03).translate(-0.26, -0.2, 0.485),
      new THREE.BoxGeometry(0.05, 0.24, 0.03).translate(0.26, -0.2, 0.485),
    ],
    'Hopper bin'
  );
}

/** Unit-normalised [-0.5..0.5] folded-flap corrugated spares carton with packing tape. */
function createCartonUnit(): THREE.BufferGeometry {
  return mergeHallParts(
    [
      // Main corrugated carcass with recessed top flap seam (BoxGeometry stays within cart tri budget)
      new THREE.BoxGeometry(0.992, 0.94, 0.992).translate(0, -0.03, 0),
      // Twin top folding flaps with a light-catching centre seam gap
      new THREE.BoxGeometry(0.486, 0.048, 0.996).translate(-0.257, 0.466, 0),
      new THREE.BoxGeometry(0.486, 0.048, 0.996).translate(0.257, 0.466, 0),
      // Raised centre packing tape strip sealing the flap seam
      new THREE.BoxGeometry(0.16, 0.022, 1.0).translate(0, 0.489, 0),
      // Side carry-slot reinforcement ribs
      new THREE.BoxGeometry(0.016, 0.12, 0.28).translate(-0.492, 0.12, 0),
      new THREE.BoxGeometry(0.016, 0.12, 0.28).translate(0.492, 0.12, 0),
    ],
    'Spares carton'
  );
}

/** Unit-normalised [-0.5..0.5] cast-iron ribbed reduction gearbox with mounting feet & shafts. */
function createGearboxUnit(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Twin cast base mounting feet
    new THREE.BoxGeometry(1.0, 0.12, 0.26).translate(0, -0.44, -0.35),
    new THREE.BoxGeometry(1.0, 0.12, 0.26).translate(0, -0.44, 0.35),
    // Main cast-iron bevelled housing
    new RoundedBoxGeometry(0.72, 0.72, 0.72, 1, 0.05).translate(0, -0.06, 0),
    // Cooling fins around the casting
    ...[-0.24, -0.08, 0.08, 0.22].map((y) =>
      new THREE.BoxGeometry(0.84, 0.045, 0.78).translate(0, y, 0)
    ),
    // Front output bearing housing collar & protruding shaft
    new THREE.CylinderGeometry(0.22, 0.24, 0.12, 14).rotateX(Math.PI / 2).translate(0, -0.06, 0.39),
    new THREE.CylinderGeometry(0.085, 0.085, 0.14, 12)
      .rotateX(Math.PI / 2)
      .translate(0, -0.06, 0.43),
    // Side input motor flange
    new THREE.CylinderGeometry(0.2, 0.2, 0.12, 14).rotateZ(Math.PI / 2).translate(-0.42, 0.04, 0),
    // Top oil breather & lifting lug reaching y = +0.5
    new THREE.CylinderGeometry(0.08, 0.09, 0.18, 12).translate(0, 0.39, 0),
    new THREE.BoxGeometry(0.18, 0.12, 0.06).translate(0, 0.44, 0),
  ];
  return mergeHallParts(parts, 'Spare gearbox');
}

/** Sculpted rotary T-handle disconnect switch for MCC starter doors (centred at origin). */
function createIsolatorSwitch(): THREE.BufferGeometry {
  return mergeHallParts(
    [
      // Recessed escutcheon collar
      new THREE.CylinderGeometry(0.032, 0.036, 0.012, 16)
        .rotateX(Math.PI / 2)
        .translate(0, 0, -0.008),
      // Rotary spindle boss
      new THREE.CylinderGeometry(0.014, 0.016, 0.018, 12)
        .rotateX(Math.PI / 2)
        .translate(0, 0, 0.004),
      // Ergonomic chamfered selector lever rotated to ON (25 deg)
      new RoundedBoxGeometry(0.022, 0.092, 0.018, 1, 0.004)
        .translate(0, 0.014, 0.015)
        .rotateZ(-0.42),
    ],
    'MCC isolator switch'
  );
}

/** Circular collared pilot-lamp lens & bezel for MCC starter doors. */
const PILOT_BEZEL = new THREE.CylinderGeometry(0.02, 0.022, 0.009, 14).rotateX(Math.PI / 2);
const PILOT_LENS = new THREE.SphereGeometry(0.014, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(
  Math.PI / 2
);
const MCC_ESCUTCHEON = new RoundedBoxGeometry(0.092, 0.092, 0.008, 1, 0.002);
const MCC_LOUVRE_VENT = mergeHallParts(
  Array.from({ length: 4 }, (_, i) =>
    new THREE.BoxGeometry(0.5, 0.012, 0.014).rotateX(0.45).translate(0, -0.027 + i * 0.018, 0.004)
  ),
  'MCC louvre vent'
);
const HOSE_REEL_FRAME = mergeHallParts(
  [
    // Base gusset rail
    new THREE.BoxGeometry(0.04, 0.04, 0.42).translate(0, 0.04, 0),
    // Twin A-frame angled legs meeting at the axle boss
    new THREE.BoxGeometry(0.036, 0.46, 0.045).rotateX(0.32).translate(0, 0.24, -0.105),
    new THREE.BoxGeometry(0.036, 0.46, 0.045).rotateX(-0.32).translate(0, 0.24, 0.105),
    // Axle bearing boss
    new THREE.CylinderGeometry(0.055, 0.055, 0.046, 16).rotateZ(Math.PI / 2).translate(0, 0.45, 0),
  ],
  'Hose reel A-frame'
);
const HOSE_DRUM_FLANGE = new THREE.CylinderGeometry(
  0.285,
  0.285,
  0.016,
  MILL_BANKS_ON ? 20 : 24
).rotateZ(Math.PI / 2);

/** Braced A-frame industrial trestle with twin V-notch roll cradles for RollCradle. */
const CRADLE_STAND = mergeHallParts(
  [
    // Wide flanged baseplate with end gusset pads
    new THREE.BoxGeometry(0.14, 0.036, 0.86).translate(0, 0.018, 0),
    // Splayed A-frame steel legs at front and back
    new THREE.BoxGeometry(0.055, 0.4, 0.055).rotateX(0.18).translate(0, 0.21, -0.31),
    new THREE.BoxGeometry(0.055, 0.4, 0.055).rotateX(-0.18).translate(0, 0.21, 0.31),
    // Horizontal cross-tie brace between legs
    new THREE.BoxGeometry(0.045, 0.045, 0.56).translate(0, 0.18, 0),
    // Top saddle support beam
    new THREE.BoxGeometry(0.11, 0.055, 0.78).translate(0, 0.405, 0),
    // Outer & centre V-notch roll cradle cheeks keeping both rolls locked at z = +-0.15
    new THREE.BoxGeometry(0.115, 0.095, 0.06).rotateX(-0.42).translate(0, 0.455, -0.275),
    new THREE.BoxGeometry(0.115, 0.095, 0.06).rotateX(0.42).translate(0, 0.455, 0.275),
    new THREE.BoxGeometry(0.115, 0.085, 0.085).translate(0, 0.45, 0),
  ],
  'Roll cradle stand'
);

/** Real slatted 1.2 x 1.0 m industrial timber pallet with fork tunnels for PalletWrapper. */
const WRAPPED_PALLET_TIMBER = mergeHallParts(
  [
    // 5 top deck boards
    ...[-0.4, -0.2, 0, 0.2, 0.4].map((z) =>
      new THREE.BoxGeometry(1.2, 0.024, 0.14).translate(0, 0.128, z)
    ),
    // 9 corner/centre stringer blocks creating authentic forklift tunnels
    ...[-0.51, 0, 0.51].flatMap((x) =>
      [-0.41, 0, 0.41].map((z) => new THREE.BoxGeometry(0.14, 0.092, 0.14).translate(x, 0.07, z))
    ),
    // 3 bottom runner skids
    ...[-0.41, 0, 0.41].map((z) => new THREE.BoxGeometry(1.2, 0.024, 0.14).translate(0, 0.012, z)),
  ],
  'Slatted timber pallet'
);

/** Contoured 5-course stacked flour-sack load inside the PalletWrapper turntable. */
const WRAPPED_LOAD_SACKS = mergeHallParts(
  Array.from({ length: 5 }, (_, tier) => {
    const y = 0.24 + tier * 0.285;
    const even = tier % 2 === 0;
    const boxes: THREE.BufferGeometry[] = [];
    if (even) {
      for (const z of [-0.24, 0.24])
        for (const x of [-0.27, 0.27])
          boxes.push(new RoundedBoxGeometry(0.51, 0.26, 0.44, 1, 0.045).translate(x, y, z));
    } else {
      for (const x of [-0.34, 0, 0.34])
        for (const z of [-0.23, 0.23])
          boxes.push(new RoundedBoxGeometry(0.32, 0.26, 0.44, 1, 0.045).translate(x, y, z));
    }
    return boxes;
  }).flat(),
  'Wrapped load sacks'
);

/** Translucent vertical stretch-film wrap sleeve around the stacked pallet load. */
const WRAPPED_LOAD_SLEEVE = new RoundedBoxGeometry(1.1, 1.46, 0.94, 2, 0.06).translate(0, 0.96, 0);

/** Slotted dual-channel vertical mast with bolted base gussets & top pulley crown. */
const WRAPPER_MAST = mergeHallParts(
  [
    // Heavy bolted base footplate & twin gussets
    new THREE.BoxGeometry(0.74, 0.08, 0.56).translate(0, 0.04, -1.04),
    new THREE.BoxGeometry(0.06, 0.32, 0.22).translate(-0.22, 0.22, -0.96),
    new THREE.BoxGeometry(0.06, 0.32, 0.22).translate(0.22, 0.22, -0.96),
    // Twin vertical C-channel rails flanking the recessed drive-chain slot
    new THREE.BoxGeometry(0.11, 2.52, 0.34).translate(-0.145, 1.32, -1.15),
    new THREE.BoxGeometry(0.11, 2.52, 0.34).translate(0.145, 1.32, -1.15),
    new THREE.BoxGeometry(0.18, 2.52, 0.08).translate(0, 1.32, -1.28),
    // Top pulley crown housing & flange cap
    new THREE.BoxGeometry(0.46, 0.14, 0.44).translate(0, 2.59, -1.14),
    new THREE.BoxGeometry(0.36, 0.08, 0.24).translate(0, 2.68, -1.15),
  ],
  'Pallet wrapper mast'
);

/** Pre-stretch film carriage with cantilevered upper/lower roll brackets & guide frame. */
const WRAPPER_CARRIAGE = mergeHallParts(
  [
    // Main carriage chassis riding the mast channels
    new THREE.BoxGeometry(0.38, 0.46, 0.18).translate(0, 1.15, -0.92),
    // Upper & lower cantilevered film-spindle yoke arms
    new THREE.BoxGeometry(0.34, 0.045, 0.24).translate(0, 1.41, -0.78),
    new THREE.BoxGeometry(0.34, 0.045, 0.24).translate(0, 0.89, -0.78),
    // Side pre-stretch roller guard plate
    new THREE.BoxGeometry(0.03, 0.56, 0.2).translate(-0.17, 1.15, -0.78),
  ],
  'Pre-stretch film carriage'
);

const WRAPPED_SACK_MAT = new THREE.MeshStandardMaterial({
  name: 'hall-wrapped-flour-sack',
  color: '#cfc7b4',
  roughness: 0.88,
  metalness: 0.0,
});

const WRAPPED_FILM_SHEEN = new THREE.MeshStandardMaterial({
  name: 'hall-stretch-film-sheen',
  color: '#dce8ee',
  roughness: 0.15,
  metalness: 0.05,
  transparent: true,
  opacity: 0.34,
  depthWrite: false,
});

const HOPPER_BIN_UNIT = createHopperBinUnit();
const CARTON_UNIT = createCartonUnit();
const GEARBOX_UNIT = createGearboxUnit();
const ISOLATOR_SWITCH = createIsolatorSwitch();

/** Two-shelf maintenance trolley with a toolbox on top; push handle at +x. */
export const MaintenanceCart: React.FC = () => (
  <>
    {[-0.4, 0.4].flatMap((x) =>
      [-0.2, 0.2].map((z) => (
        <group key={`${x}:${z}`}>
          <mesh geometry={CASTER} material={RUBBER} position={[x, 0.06, z]} />
          <Part material={DARK_STEEL} position={[x, 0.14625, z]} scale={[0.05, 0.0725, 0.06]} />
        </group>
      ))
    )}
    {[-0.48, 0.48].flatMap((x) =>
      [-0.255, 0.255].map((z) => (
        <Part
          key={`${x}:${z}`}
          material={CART_PAINT}
          position={[x, 0.5, z]}
          scale={[0.035, 0.68, 0.035]}
        />
      ))
    )}
    {[0.2, 0.82].map((y) => (
      <group key={y}>
        <Part material={CART_PAINT} position={[0, y, 0]} scale={[1, 0.035, 0.55]} />
        {[-0.265, 0.265].map((z) => (
          <Part key={z} material={CART_PAINT} position={[0, y + 0.04, z]} scale={[1, 0.06, 0.02]} />
        ))}
      </group>
    ))}
    {[-0.2, 0.2].map((z) => (
      <Part key={z} material={CART_PAINT} position={[0.53, 0.96, z]} scale={[0.03, 0.26, 0.03]} />
    ))}
    <Part material={RUBBER} position={[0.545, 1.08, 0]} scale={[0.04, 0.04, 0.46]} />
    <Part
      geometry={CART_TOOLBOX.body}
      material={TOOLBOX}
      position={[-0.15, 0.8375, 0]}
      scale={[1, 1, 1]}
    />
    <Part
      geometry={CART_TOOLBOX.fittings}
      material={DARK_STEEL}
      position={[-0.15, 0.8375, 0]}
      scale={[1, 1, 1]}
    />
    <Part
      geometry={CARTON_UNIT}
      material={CARDBOARD}
      position={[-0.25, 0.33, 0.02]}
      scale={[0.32, 0.22, 0.34]}
    />
    <Part
      geometry={HOPPER_BIN_UNIT}
      material={BIN_YELLOW}
      position={[0.2, 0.3, -0.02]}
      scale={[0.26, 0.16, 0.36]}
    />
  </>
);

/** Two-bay steel shelving: spare rolls, bins, gearboxes, boxed parts; a hose hung on its end. */
const PartsRack: React.FC = () => {
  const levels = [0.12, 0.8, 1.48];
  return (
    <>
      {[-1.8, 0, 1.8].flatMap((x) =>
        [-0.27, 0.27].map((z) => (
          <Part
            key={`${x}:${z}`}
            material={RACK_PAINT}
            position={[x, 1.1, z]}
            scale={[0.07, 2.2, 0.07]}
          />
        ))
      )}
      {[-1.8, 1.8].flatMap((x) =>
        [0.45, 1.85].map((y) => (
          <Part
            key={`${x}:${y}`}
            material={RACK_PAINT}
            position={[x, y, 0]}
            scale={[0.04, 0.04, 0.5]}
          />
        ))
      )}
      {[...levels, 2.15].flatMap((y) =>
        [-0.27, 0.27].map((z) => (
          <Part
            key={`${y}:${z}`}
            material={RACK_BEAM}
            position={[0, y, z]}
            scale={[3.53, 0.09, 0.05]}
          />
        ))
      )}
      {levels.map((y) => (
        <Part
          key={y}
          material={GALVANISED}
          position={[0, y + 0.0575, 0]}
          scale={[3.53, 0.025, 0.5]}
        />
      ))}
      {/* Bottom: a pair of spare mill rolls with their journals, and boxed bearings. */}
      {[-0.13, 0.13].map((z) => (
        <group key={z}>
          <Part
            geometry={ROD_X}
            material={ROLL_STEEL}
            position={[-0.9, 0.195 + 0.125, z]}
            scale={[1.1, 0.125, 0.125]}
          />
          <Part
            geometry={ROD_X}
            material={DARK_STEEL}
            position={[-0.9, 0.32, z]}
            scale={[1.5, 0.05, 0.05]}
          />
        </group>
      ))}
      {[0.45, 0.95, 1.4].map((x, i) => (
        <Part
          key={x}
          geometry={CARTON_UNIT}
          material={CARDBOARD}
          position={[x, 0.195 + 0.16 + i * 0.02, 0]}
          scale={[0.42, 0.32 + i * 0.04, 0.42]}
        />
      ))}
      {/* Middle: open-fronted small-parts hopper bins, then finned cast-iron gearboxes. */}
      {[-1.6, -1.3, -1.0, -0.7, -0.4].map((x, i) => (
        <Part
          key={x}
          geometry={HOPPER_BIN_UNIT}
          material={i % 2 ? BIN_YELLOW : BIN_BLUE}
          position={[x, 0.875 + 0.09, 0.02]}
          scale={[0.26, 0.18, 0.4]}
        />
      ))}
      {[0.45, 0.95, 1.45].map((x) => (
        <Part
          key={x}
          geometry={GEARBOX_UNIT}
          material={GEARBOX_GREY}
          position={[x, 0.875 + 0.15, 0]}
          scale={[0.36, 0.3, 0.38]}
        />
      ))}
      {/* Top: folded-flap boxed spares of mixed sizes. */}
      {[
        [-1.45, 0.5, 0.26],
        [-0.85, 0.56, 0.36],
        [-0.25, 0.4, 0.22],
        [0.55, 0.7, 0.3],
        [1.35, 0.6, 0.42],
      ].map(([x, w, h]) => (
        <Part
          key={x}
          geometry={CARTON_UNIT}
          material={CARDBOARD}
          position={[x, 1.555 + h / 2, 0]}
          scale={[w, h, 0.44]}
        />
      ))}
      <mesh
        geometry={HANGING_COIL}
        material={HOSE_RUBBER}
        position={[1.87, 1.45, 0]}
        receiveShadow
      />
    </>
  );
};

/** Spare roll pair cradled in braced A-frame V-notch steel stands with stepped journals. */
const RollCradle: React.FC = () => (
  <>
    {[-0.45, 0.45].map((x) => (
      <Part
        key={x}
        geometry={CRADLE_STAND}
        material={CRADLE_PAINT}
        position={[x, 0, 0]}
        scale={[1, 1, 1]}
      />
    ))}
    {[-0.15, 0.15].map((z) => (
      <group key={z}>
        {/* Main polished chilled-iron mill roll barrel */}
        <Part
          geometry={ROD_X}
          material={ROLL_STEEL}
          position={[0, 0.555, z]}
          scale={[1.22, 0.125, 0.125]}
        />
        {/* Stepped dark-steel bearing shoulders & end drive journals */}
        <Part
          geometry={ROD_X}
          material={DARK_STEEL}
          position={[0, 0.555, z]}
          scale={[1.36, 0.088, 0.088]}
        />
        <Part
          geometry={ROD_X}
          material={DARK_STEEL}
          position={[0, 0.555, z]}
          scale={[1.56, 0.052, 0.052]}
        />
      </group>
    ))}
  </>
);

/** Floor-standing hose reel with A-frame stands, flanged drum, brass swivel union & crank. */
const HoseReel: React.FC = () => (
  <>
    <Part material={CART_PAINT} position={[0, 0.02, 0]} scale={[0.56, 0.04, 0.5]} />
    {[-0.2, 0.2].map((x) => (
      <Part
        key={x}
        geometry={HOSE_REEL_FRAME}
        material={CART_PAINT}
        position={[x, 0, 0]}
        scale={[1, 1, 1]}
      />
    ))}
    {/* Circular flanged drum side discs + central steel hub */}
    {[-0.16, 0.16].map((x) => (
      <Part
        key={`flange-${x}`}
        geometry={HOSE_DRUM_FLANGE}
        material={DARK_STEEL}
        position={[x, 0.45, 0]}
        scale={[1, 1, 1]}
      />
    ))}
    <Part
      geometry={HOSE_ROD}
      material={DARK_STEEL}
      position={[0, 0.45, 0]}
      scale={[0.45, 0.045, 0.045]}
    />
    <Part
      geometry={HOSE_ROD}
      material={DARK_STEEL}
      position={[0, 0.45, 0]}
      scale={[0.32, 0.175, 0.175]}
    />
    {/* Brass inlet swivel union on left axle */}
    <Part
      geometry={HOSE_ROD}
      material={BRASS}
      position={[-0.245, 0.45, 0]}
      scale={[0.075, 0.032, 0.032]}
    />
    <mesh geometry={HOSE_COIL} material={HOSE_RUBBER} position={[-0.08, 0.45, 0]} />
    <mesh geometry={HOSE_COIL} material={HOSE_RUBBER} position={[0.08, 0.45, 0]} />
    {/* Offset rewind crank arm & rubber knob on right axle */}
    <Part material={DARK_STEEL} position={[0.245, 0.45, 0.085]} scale={[0.022, 0.032, 0.18]} />
    <Part
      geometry={HOSE_ROD}
      material={RUBBER}
      position={[0.295, 0.45, 0.16]}
      scale={[0.095, 0.022, 0.022]}
    />
  </>
);

const MCC_SECTION = 0.8;
const MCC_SECTIONS = 5;
const MCC_BUCKETS = [0.27, 0.71, 1.15, 1.59] as const;

/**
 * Motor-control centre: five 0.8 m sections on a channel plinth, each with
 * four withdrawable starter buckets behind their own doors (recessed escutcheon,
 * sculpted rotary disconnect switch and circular collared pilot lamp), angled
 * louvred top vents, a gland box on top, and warning plaques on the end doors.
 */
const MotorControlCentre: React.FC = () => {
  const length = MCC_SECTION * MCC_SECTIONS;
  return (
    <>
      <Part material={DARK_STEEL} position={[0, 0.05, 0]} scale={[length, 0.1, 0.56]} />
      {Array.from({ length: MCC_SECTIONS }, (_, i) => {
        const x = -length / 2 + MCC_SECTION * (i + 0.5);
        return (
          <group key={i}>
            <Part
              material={MCC_CABINET}
              position={[x, 1.15, 0]}
              scale={[MCC_SECTION - 0.008, 2.1, 0.6]}
            />
            {MCC_BUCKETS.map((y) => (
              <group key={y}>
                <Part
                  material={MCC_DOOR}
                  position={[x, y + 0.2, 0.306]}
                  scale={[0.72, 0.4, 0.012]}
                />
                {/* Recessed dark isolator escutcheon backing plate */}
                <Part
                  geometry={MCC_ESCUTCHEON}
                  material={DARK_STEEL}
                  position={[x + 0.24, y + 0.22, 0.314]}
                  scale={[1, 1, 1]}
                />
                {/* Sculpted rotary disconnect T-handle */}
                <Part
                  geometry={ISOLATOR_SWITCH}
                  material={ISOLATOR_HANDLE}
                  position={[x + 0.24, y + 0.22, 0.324]}
                  scale={[1, 1, 1]}
                />
                {/* Circular collared pilot-lamp bezel & domed green lens */}
                <Part
                  geometry={PILOT_BEZEL}
                  material={DARK_STEEL}
                  position={[x - 0.24, y + 0.32, 0.315]}
                  scale={[1, 1, 1]}
                />
                <Part
                  geometry={PILOT_LENS}
                  material={PILOT_GREEN}
                  position={[x - 0.24, y + 0.32, 0.318]}
                  scale={[1, 1, 1]}
                />
              </group>
            ))}
            {/* Angled multi-slat louvred vent across the top of each section. */}
            <Part
              geometry={MCC_LOUVRE_VENT}
              material={DARK_STEEL}
              position={[x, 2.12, 0.305]}
              scale={[1, 1, 1]}
            />
          </group>
        );
      })}
      {[-1, 1].map((side) => (
        <Part
          key={side}
          material={WARNING_YELLOW}
          position={[side * (length / 2 - MCC_SECTION / 2), 1.93, 0.316]}
          scale={[0.14, 0.12, 0.008]}
        />
      ))}
      <Part material={DARK_STEEL} position={[0, 2.25, -0.02]} scale={[length - 0.1, 0.1, 0.46]} />
    </>
  );
};

const WRAPPER_TURNTABLE_GEO = new THREE.CylinderGeometry(0.9, 0.92, 0.08, 40);
const WRAPPER_RIM_GEO = new THREE.CylinderGeometry(0.9, 0.9, 0.004, 40, 1, true);

/** Real slatted timber pallet, its 5-tier load and the film sleeve round them. */
// ART B2: goes when B2 is on for good, with its geometry and materials
const WrappedBoxLoad: React.FC = () => (
  <>
    <Part
      geometry={WRAPPED_PALLET_TIMBER}
      material={PALLET_TIMBER}
      position={[0, 0.08, 0]}
      scale={[1, 1, 1]}
    />
    <Part
      geometry={WRAPPED_LOAD_SACKS}
      material={WRAPPED_SACK_MAT}
      position={[0, 0.08, 0]}
      scale={[1, 1, 1]}
    />
    <mesh
      geometry={WRAPPED_LOAD_SLEEVE}
      material={WRAPPED_FILM_SHEEN}
      position={[0, 0.08, 0]}
      renderOrder={2}
    />
  </>
);

/**
 * Turntable stretch wrapper with a multi-tier flour-sack pallet load wrapped in
 * glossy stretch film, dual-channel blue mast with pulley crown, pre-stretch
 * roller film carriage, and angled operator HMI console with shrouded E-stop.
 */
const PalletWrapper: React.FC = () => (
  <>
    {/* Chamfered turntable platter, yellow safety perimeter stripe & front access ramp lip */}
    <mesh
      position={[0, 0.04, 0]}
      geometry={WRAPPER_TURNTABLE_GEO}
      material={DARK_STEEL}
      receiveShadow
      dispose={null}
    />
    <mesh
      position={[0, 0.082, 0]}
      geometry={WRAPPER_RIM_GEO}
      material={WARNING_YELLOW}
      receiveShadow
      dispose={null}
    />
    <Part material={DARK_STEEL} position={[0, 0.025, 0.94]} scale={[0.96, 0.05, 0.2]} />
    {/* Dual-channel mast + base gussets + top pulley crown */}
    <Part geometry={WRAPPER_MAST} material={WRAPPER_BLUE} position={[0, 0, 0]} scale={[1, 1, 1]} />
    {/* Pre-stretch yellow film carriage, twin chrome rollers, film roll & cardboard core */}
    <Part
      geometry={WRAPPER_CARRIAGE}
      material={WARNING_YELLOW}
      position={[0, 0, 0]}
      scale={[1, 1, 1]}
    />
    <Part
      geometry={ROD_Y}
      material={STRETCH_FILM}
      position={[0.04, 1.15, -0.74]}
      scale={[0.068, 0.46, 0.068]}
    />
    <Part
      geometry={ROD_Y}
      material={CARDBOARD}
      position={[0.04, 1.15, -0.74]}
      scale={[0.032, 0.52, 0.032]}
    />
    {[-0.08, -0.13].map((rx) => (
      <Part
        key={rx}
        geometry={ROD_Y}
        material={ROLL_STEEL}
        position={[rx, 1.15, -0.72]}
        scale={[0.02, 0.49, 0.02]}
      />
    ))}
    {/* Operator HMI console: steel enclosure, dark touchscreen bezel, green start & shrouded E-stop */}
    <Part material={MCC_CABINET} position={[0.36, 1.32, -1.14]} scale={[0.32, 0.44, 0.22]} />
    <Part material={DARK_STEEL} position={[0.36, 1.4, -1.025]} scale={[0.22, 0.16, 0.014]} />
    <Part
      geometry={PILOT_BEZEL}
      material={DARK_STEEL}
      position={[0.29, 1.21, -1.025]}
      scale={[1, 1, 1]}
    />
    <Part
      geometry={PILOT_LENS}
      material={PILOT_GREEN}
      position={[0.29, 1.21, -1.022]}
      scale={[1, 1, 1]}
    />
    <Part material={WARNING_YELLOW} position={[0.42, 1.21, -1.025]} scale={[0.075, 0.075, 0.012]} />
    <Part
      geometry={ROD_X}
      material={ISOLATOR_HANDLE}
      position={[0.42, 1.21, -1.0]}
      scale={[0.045, 0.024, 0.024]}
    />
    {PRINTED_SACKS ? (
      // The load itself stands with the hall's others (`hallSackPlan.ts`).
      <LoadFilm position={[0, WRAPPER_TABLE_TOP, 0]} />
    ) : (
      <WrappedBoxLoad />
    )}
  </>
);

/** Two 240 L wheelie bins, tapered ribbed shells, contoured hinged lids, handles and axle wheels at -z. */
const WasteBins: React.FC = () => (
  <>
    {[
      [-0.32, BIN_GREEN],
      [0.32, BIN_WHEELIE_BLUE],
    ].map(([x, material]) => (
      <group key={x as number} position={[x as number, 0, 0]}>
        <mesh
          geometry={WHEELIE_BIN_BODY}
          material={material as THREE.Material}
          castShadow
          receiveShadow
        />
        <mesh geometry={WHEELIE_BIN_LID} material={material as THREE.Material} receiveShadow />
        {/* Rear push bar and side brackets */}
        <Part
          geometry={ROD_X}
          material={DARK_STEEL}
          position={[0, 0.99, -0.4]}
          scale={[0.48, 0.018, 0.018]}
        />
        {[-0.21, 0.21].map((hx) => (
          <Part
            key={hx}
            material={DARK_STEEL}
            position={[hx, 0.99, -0.37]}
            scale={[0.025, 0.03, 0.06]}
          />
        ))}
        {/* Steel rear axle + rubber tyres */}
        <Part
          geometry={ROD_X}
          material={DARK_STEEL}
          position={[0, 0.1, -0.29]}
          scale={[0.5, 0.014, 0.014]}
        />
        {[-0.24, 0.24].map((wx) => (
          <mesh
            key={wx}
            geometry={CASTER}
            material={RUBBER}
            position={[wx, 0.1, -0.29]}
            rotation={[0, Math.PI / 2, 0]}
            scale={[1.65, 1.65, 1.3]}
          />
        ))}
      </group>
    ))}
  </>
);

/** Standing steel shopfloor packing-manifest lectern with lower binder shelf & clipboard. */
const ManifestDesk: React.FC = () => (
  <>
    {/* Rubber levelling feet & four square steel corner legs */}
    {[-0.36, 0.36].map((x) =>
      [-0.28, 0.28].map((z) => (
        <React.Fragment key={`${x}-${z}`}>
          <Part material={RUBBER} position={[x, 0.02, z]} scale={[0.07, 0.04, 0.07]} />
          <Part
            material={DARK_STEEL}
            position={[x, z < 0 ? 0.59 : 0.52, z]}
            scale={[0.045, z < 0 ? 1.1 : 0.96, 0.045]}
          />
        </React.Fragment>
      ))
    )}
    {/* Lower steel binder shelf & perimeter lip */}
    <Part material={CART_PAINT} position={[0, 0.36, 0]} scale={[0.76, 0.036, 0.58]} />
    <Part material={DARK_STEEL} position={[0, 0.39, -0.28]} scale={[0.76, 0.05, 0.02]} />
    {/* Three ring binders & spare yellow safety helmet resting on lower shelf */}
    <Part material={BIN_BLUE} position={[-0.24, 0.51, -0.04]} scale={[0.075, 0.26, 0.24]} />
    <Part material={TOOLBOX} position={[-0.14, 0.51, -0.04]} scale={[0.075, 0.26, 0.24]} />
    <Part material={WARNING_YELLOW} position={[-0.04, 0.51, -0.04]} scale={[0.075, 0.26, 0.24]} />
    <Part
      geometry={ROD_Y}
      material={BIN_YELLOW}
      position={[0.2, 0.45, 0.02]}
      scale={[0.13, 0.14, 0.15]}
    />
    {/* Upper steel lockable drawer cabinet under sloping lectern top */}
    <Part material={CART_PAINT} position={[0, 0.92, 0]} scale={[0.78, 0.22, 0.6]} />
    <Part material={DARK_STEEL} position={[0, 0.92, 0.308]} scale={[0.66, 0.14, 0.014]} />
    <Part material={GALVANISED} position={[0, 0.94, 0.325]} scale={[0.16, 0.024, 0.024]} />
    {/* Slanted writing surface, yellow pencil/paper stop lip, clipboard & batch log sheets */}
    <group position={[0, 1.09, 0.01]} rotation={[0.24, 0, 0]}>
      <Part material={CART_PAINT} position={[0, 0, 0]} scale={[0.82, 0.032, 0.66]} />
      <Part material={WARNING_YELLOW} position={[0, 0.028, 0.315]} scale={[0.82, 0.036, 0.024]} />
      <Part material={DARK_STEEL} position={[-0.14, 0.024, 0.02]} scale={[0.28, 0.016, 0.38]} />
      <Part material={MCC_CABINET} position={[-0.14, 0.036, 0.03]} scale={[0.23, 0.012, 0.32]} />
      <Part material={GALVANISED} position={[-0.14, 0.044, -0.14]} scale={[0.1, 0.02, 0.03]} />
      <Part material={MCC_CABINET} position={[0.2, 0.028, -0.02]} scale={[0.24, 0.028, 0.31]} />
      <Part material={TOOLBOX} position={[0.22, 0.03, 0.22]} scale={[0.15, 0.022, 0.024]} />
    </group>
  </>
);

/** Wheeled manual stretch-film dispenser stand & sack-stitching twine caddy. */
const WrapDispenser: React.FC = () => (
  <>
    {/* Four rubber castors & heavy-duty dark steel wheeled base plate */}
    {[-0.24, 0.24].map((x) =>
      [-0.24, 0.24].map((z) => (
        <mesh key={`${x}-${z}`} geometry={CASTER} material={RUBBER} position={[x, 0.06, z]} />
      ))
    )}
    <Part material={DARK_STEEL} position={[0, 0.14, 0]} scale={[0.62, 0.05, 0.62]} />
    <Part material={WARNING_YELLOW} position={[0, 0.14, 0.315]} scale={[0.62, 0.042, 0.018]} />
    {/* Vertical chrome spindle mandrel & two stacked stretch-film rolls */}
    <Part
      geometry={ROD_Y}
      material={ROLL_STEEL}
      position={[-0.08, 0.8, 0]}
      scale={[0.028, 1.32, 0.028]}
    />
    <Part
      geometry={ROD_Y}
      material={DARK_STEEL}
      position={[-0.08, 0.2, 0]}
      scale={[0.14, 0.06, 0.14]}
    />
    <Part
      geometry={ROD_Y}
      material={STRETCH_FILM}
      position={[-0.08, 0.56, 0]}
      scale={[0.115, 0.56, 0.115]}
    />
    <Part
      geometry={ROD_Y}
      material={CART_PAINT}
      position={[-0.08, 0.87, 0]}
      scale={[0.128, 0.045, 0.128]}
    />
    <Part
      geometry={ROD_Y}
      material={STRETCH_FILM}
      position={[-0.08, 1.14, 0]}
      scale={[0.105, 0.44, 0.105]}
    />
    <Part
      geometry={ROD_Y}
      material={DARK_STEEL}
      position={[-0.08, 1.4, 0]}
      scale={[0.075, 0.055, 0.075]}
    />
    {/* Rear push-handle frame & side sack-twine / sewing-gun caddy tray */}
    {[-0.24, 0.24].map((z) => (
      <Part key={z} material={CART_PAINT} position={[0.25, 0.62, z]} scale={[0.036, 0.96, 0.036]} />
    ))}
    <Part material={DARK_STEEL} position={[0.25, 1.1, 0]} scale={[0.04, 0.04, 0.52]} />
    <Part material={CART_PAINT} position={[0.16, 0.66, 0]} scale={[0.22, 0.04, 0.48]} />
    {/* Twine spools & red hand-held bag-stitching tool on the side caddy */}
    <Part
      geometry={ROD_Y}
      material={MCC_CABINET}
      position={[0.16, 0.78, -0.14]}
      scale={[0.068, 0.19, 0.068]}
    />
    <Part
      geometry={ROD_Y}
      material={MCC_CABINET}
      position={[0.16, 0.78, 0.02]}
      scale={[0.068, 0.19, 0.068]}
    />
    <Part material={TOOLBOX} position={[0.16, 0.75, 0.16]} scale={[0.16, 0.13, 0.1]} />
  </>
);

/** Five-drawer crimson rolling millwright tool chest with top workmat & calibration gauges. */
const ToolCabinet: React.FC = () => (
  <>
    {[-0.32, 0.32].map((x) =>
      [-0.18, 0.18].map((z) => (
        <mesh key={`${x}-${z}`} geometry={CASTER} material={RUBBER} position={[x, 0.06, z]} />
      ))
    )}
    {/* Main crimson steel carcass & protective dark-rubber corner bumpers */}
    <Part material={TOOLBOX} position={[0, 0.51, 0]} scale={[0.78, 0.78, 0.48]} />
    <Part material={RUBBER} position={[0, 0.912, 0]} scale={[0.76, 0.024, 0.46]} />
    {/* Five recessed drawer fronts with brushed-steel full-width handles */}
    {[0.2, 0.34, 0.49, 0.65, 0.8].map((y, i) => (
      <React.Fragment key={y}>
        <Part
          material={TOOLBOX}
          position={[0, y, 0.246]}
          scale={[0.68, i < 2 ? 0.12 : 0.105, 0.016]}
        />
        <Part material={GALVANISED} position={[0, y + 0.036, 0.26]} scale={[0.62, 0.018, 0.014]} />
      </React.Fragment>
    ))}
    {/* Side tubular push-handle */}
    {[-0.14, 0.14].map((z) => (
      <Part key={z} material={DARK_STEEL} position={[0.42, 0.82, z]} scale={[0.07, 0.026, 0.026]} />
    ))}
    <Part material={DARK_STEEL} position={[0.45, 0.82, 0]} scale={[0.028, 0.028, 0.32]} />
    {/* Calibration feeler-gauge box, brass micrometer block & yellow torque wrench on workmat */}
    <Part material={DARK_STEEL} position={[-0.2, 0.955, -0.04]} scale={[0.22, 0.06, 0.16]} />
    <Part material={BRASS} position={[-0.2, 0.992, -0.04]} scale={[0.14, 0.018, 0.08]} />
    <Part material={GALVANISED} position={[0.14, 0.936, 0.06]} scale={[0.32, 0.024, 0.036]} />
    <Part material={WARNING_YELLOW} position={[0.26, 0.938, 0.06]} scale={[0.11, 0.03, 0.042]} />
  </>
);

/** Brushed-steel flour-quality test-sieve & sample-jar QC stand on the milling pad. */
const SampleStation: React.FC = () => (
  <>
    {[-0.35, 0.35].map((x) =>
      [-0.24, 0.24].map((z) => (
        <React.Fragment key={`${x}-${z}`}>
          <Part material={RUBBER} position={[x, 0.02, z]} scale={[0.065, 0.04, 0.065]} />
          <Part material={DARK_STEEL} position={[x, 0.46, z]} scale={[0.042, 0.84, 0.042]} />
        </React.Fragment>
      ))
    )}
    {/* Lower sample-crate shelf & brushed-steel QC worktop with raised splash rim */}
    <Part material={DARK_STEEL} position={[0, 0.28, 0]} scale={[0.74, 0.035, 0.52]} />
    <Part material={BIN_BLUE} position={[-0.17, 0.41, 0]} scale={[0.28, 0.22, 0.38]} />
    <Part material={BIN_YELLOW} position={[0.17, 0.41, 0]} scale={[0.28, 0.22, 0.38]} />
    <Part material={GALVANISED} position={[0, 0.9, 0]} scale={[0.8, 0.045, 0.58]} />
    <Part material={GALVANISED} position={[0, 0.97, -0.28]} scale={[0.8, 0.1, 0.02]} />
    {/* Three nested brass bolting test-sieves stacked on left side of bench */}
    {[0.96, 1.025, 1.09].map((y) => (
      <Part
        key={y}
        geometry={ROD_Y}
        material={BRASS}
        position={[-0.2, y, -0.02]}
        scale={[0.125, 0.058, 0.125]}
      />
    ))}
    {/* Three glass-white flour sample jars with blue/yellow/red batch caps & scoop */}
    {[
      [0.06, BIN_BLUE],
      [0.19, BIN_YELLOW],
      [0.31, TOOLBOX],
    ].map(([x, capMat]) => (
      <React.Fragment key={x as number}>
        <Part
          geometry={ROD_Y}
          material={MCC_CABINET}
          position={[x as number, 1.005, -0.06]}
          scale={[0.045, 0.15, 0.045]}
        />
        <Part
          geometry={ROD_Y}
          material={capMat as THREE.Material}
          position={[x as number, 1.095, -0.06]}
          scale={[0.048, 0.032, 0.048]}
        />
      </React.Fragment>
    ))}
    <Part material={ROLL_STEEL} position={[0.16, 0.945, 0.16]} scale={[0.22, 0.03, 0.075]} />
  </>
);

const PlacedProp: React.FC<{ prop: HallProp }> = ({ prop }) => {
  const position: [number, number, number] = [prop.x, prop.baseY, prop.z];
  switch (prop.kind) {
    case 'palletJack':
      return <PalletJack position={position} rotation={prop.rotation} />;
    case 'spillKit':
      return <SpillKit position={position} rotation={prop.rotation} />;
    default:
      return (
        <group position={position} rotation={[0, prop.rotation, 0]}>
          {prop.kind === 'cart' && <MaintenanceCart />}
          {prop.kind === 'partsRack' && <PartsRack />}
          {prop.kind === 'rollCradle' && <RollCradle />}
          {prop.kind === 'hoseReel' && <HoseReel />}
          {prop.kind === 'mcc' && <MotorControlCentre />}
          {prop.kind === 'palletWrapper' && <PalletWrapper />}
          {prop.kind === 'wasteBins' && <WasteBins />}
          {prop.kind === 'manifestDesk' && <ManifestDesk />}
          {prop.kind === 'wrapDispenser' && <WrapDispenser />}
          {prop.kind === 'toolCabinet' && <ToolCabinet />}
          {prop.kind === 'sampleStation' && <SampleStation />}
        </group>
      );
  }
};

/** A hose lying on its surface, ending in a brass coupling. */
const Hose: React.FC<{ hose: HallHose }> = ({ hose }) => {
  const { tube, coupling } = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(
      hose.points.map((p) => new THREE.Vector3(...p)),
      false,
      'centripetal'
    );
    const end = curve.getPointAt(1);
    const tangent = curve.getTangentAt(1);
    const object = new THREE.Object3D();
    object.position.copy(end).addScaledVector(tangent, 0.05);
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    return {
      tube: new THREE.TubeGeometry(
        curve,
        hose.points.length * HOSE_STEPS,
        hose.radius,
        HOSE_SIDES,
        false
      ),
      coupling: { position: object.position.toArray(), quaternion: object.quaternion.clone() },
    };
  }, [hose]);
  useEffect(() => () => tube.dispose(), [tube]);
  return (
    <>
      <mesh geometry={tube} material={HOSE_RUBBER} receiveShadow />
      <mesh
        geometry={ROD_Y}
        material={BRASS}
        position={coupling.position}
        quaternion={coupling.quaternion}
        scale={[0.03, 0.1, 0.03]}
      />
    </>
  );
};

/** Ladder tray: two side rails, rungs every 0.3 m, two cable bundles, post brackets. */
const CableTray: React.FC<{ tray: HallCableTray }> = ({ tray }) => {
  const length = Math.abs(tray.toX - tray.fromX);
  const cx = (tray.fromX + tray.toX) / 2;
  const half = tray.width / 2;
  const rungs = Math.floor(length / 0.3);
  return (
    <>
      {[-half, half].map((dz) => (
        <Part
          key={dz}
          material={GALVANISED}
          position={[cx, tray.y + tray.railHeight / 2, tray.z + dz]}
          scale={[length, tray.railHeight, 0.012]}
        />
      ))}
      {Array.from({ length: rungs + 1 }, (_, i) => (
        <Part
          key={i}
          material={GALVANISED}
          position={[Math.min(tray.fromX, tray.toX) + (i * length) / rungs, tray.y + 0.01, tray.z]}
          scale={[0.03, 0.02, tray.width]}
        />
      ))}
      {/* ART finMills: the two boxes go when finMills is on for good */}
      {!HALL_BACKS &&
        [-0.1, 0.09].map((dz, i) => (
          <Part
            key={dz}
            material={CABLE}
            position={[cx, tray.y + 0.02 + 0.03, tray.z + dz]}
            scale={[length - 0.1, 0.06, i ? 0.16 : 0.18]}
          />
        ))}
      {tray.bracketX.map((x) => {
        const reach = tray.z + half + 0.02 - tray.postFaceZ;
        return (
          <group key={x}>
            <Part
              material={DARK_STEEL}
              position={[x - 0.11, tray.y - 0.025, tray.postFaceZ + reach / 2]}
              scale={[0.05, 0.05, reach]}
            />
            <Part
              material={DARK_STEEL}
              position={[x - 0.11, tray.y - 0.05, tray.postFaceZ + 0.02]}
              scale={[0.06, 0.1, 0.04]}
            />
          </group>
        );
      })}
    </>
  );
};

/** Conduit down a post face to a local isolator with a red handle. */
const ConduitDrop: React.FC<{ drop: HallConduitDrop }> = ({ drop }) => {
  const box = drop.isolator;
  const face = drop.z - drop.radius;
  const bodyDepth = box.depth - 0.04;
  return (
    <>
      <Part
        geometry={ROD_Y}
        material={GALVANISED}
        position={[drop.x, (drop.bottomY + drop.topY) / 2, drop.z]}
        scale={[drop.radius, drop.topY - drop.bottomY, drop.radius]}
      />
      <Part
        material={ISOLATOR_GREY}
        position={[drop.x, drop.bottomY - box.height / 2, face + bodyDepth / 2]}
        scale={[box.width, box.height, bodyDepth]}
      />
      <Part
        material={ISOLATOR_HANDLE}
        position={[drop.x + box.width / 4, drop.bottomY - box.height / 2, face + bodyDepth + 0.02]}
        scale={[0.05, 0.14, 0.04]}
      />
    </>
  );
};

/** An MCC's feeders: conduits from its gland box straight up into the tray. */
const ConduitBank: React.FC<{ bank: HallConduitBank }> = ({ bank }) => (
  <>
    {bank.xs.map((x) => (
      <Part
        key={x}
        geometry={ROD_Y}
        material={GALVANISED}
        position={[x, (bank.bottomY + bank.topY) / 2, bank.z]}
        scale={[bank.radius, bank.topY - bank.bottomY, bank.radius]}
      />
    ))}
  </>
);

/**
 * Trunking up a column's hall face, a junction box at its foot and conduits
 * from the box to the slab. Built in the column's frame (local +z into the
 * hall, +x across the face) and turned onto it.
 */
const ColumnRiser: React.FC<{ riser: HallColumnRiser }> = ({ riser }) => {
  const [nx, nz] = riser.normal;
  const yaw = Math.atan2(nx, nz);
  const face = riser.faceOffset;
  const run = riser.topY - riser.bottomY;
  const { box } = riser;
  const boxBottom = riser.bottomY - box.height;
  return (
    <group position={[riser.columnX, 0, riser.columnZ]} rotation={[0, yaw, 0]}>
      <Part
        material={HALL_TRUNKING_MATERIAL}
        position={[0, riser.bottomY + run / 2, face + riser.depth / 2]}
        scale={[riser.width, run, riser.depth]}
      />
      {/* Cover strip: the lid stands a few mm proud, so the trunking reads as a box. */}
      <Part
        material={HALL_TRUNKING_LID_MATERIAL}
        position={[0, riser.bottomY + run / 2, face + riser.depth + 0.004]}
        scale={[riser.width * 0.84, run, 0.008]}
      />
      {/* Couplers between the 3 m sections: grey sleeves 15 mm proud all round,
          so a run reads as jointed trunking even edge-on. */}
      {riser.couplers.map((y) => (
        <Part
          key={y}
          material={ISOLATOR_GREY}
          position={[0, y, face + (riser.depth + 0.015) / 2]}
          scale={[riser.width + 0.03, 0.06, riser.depth + 0.015]}
        />
      ))}
      <Part
        material={ISOLATOR_GREY}
        position={[0, riser.bottomY - box.height / 2, face + box.depth / 2]}
        scale={[box.width, box.height, box.depth]}
      />
      {riser.conduits.map((x) => (
        <Part
          key={x}
          geometry={ROD_Y}
          material={GALVANISED}
          position={[x, boxBottom / 2, face + riser.conduitRadius + 0.01]}
          scale={[riser.conduitRadius, boxBottom, riser.conduitRadius]}
        />
      ))}
    </group>
  );
};

// ---------------------------------------------------------------------------
// Instanced sack stacks
// ---------------------------------------------------------------------------

const PALLET_LIFT = PALLET_HEIGHT / 2;

interface SackMatrices {
  readonly pallets: THREE.Matrix4[];
  readonly sacks: THREE.Matrix4[];
}

/** Every pallet and every sack in the hall, as world matrices. */
export function buildHallSackMatrices(): SackMatrices {
  const pallets: THREE.Matrix4[] = [];
  const sacks: THREE.Matrix4[] = [];
  const base = (x: number, y: number, z: number, rotation: number) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation),
      new THREE.Vector3(1, 1, 1)
    );
  const load = new THREE.Matrix4().compose(
    new THREE.Vector3(0, PALLET_LIFT, 0),
    new THREE.Quaternion(),
    new THREE.Vector3(LOAD_SCALE, LOAD_SCALE, LOAD_SCALE)
  );
  for (const stack of HALL_SACK_STACKS) {
    const onPallet = base(stack.x, stack.baseY, stack.z, stack.rotation).multiply(load);
    pallets.push(onPallet.clone());
    for (const bag of PALLET_SACK_LAYOUT.slice(0, stack.courses * 2)) {
      sacks.push(
        onPallet
          .clone()
          .multiply(
            new THREE.Matrix4().compose(
              new THREE.Vector3(...bag.position),
              new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bag.rotationY),
              new THREE.Vector3(...bag.scale)
            )
          )
      );
    }
  }
  for (const pile of HALL_PALLET_PILES)
    for (let i = 0; i < pile.count; i += 1)
      pallets.push(
        base(
          pile.x + Math.sin(i * 2.3) * 0.025,
          pile.baseY + PALLET_LIFT + i * PALLET_HEIGHT,
          pile.z + Math.cos(i * 1.7) * 0.02,
          pile.rotation + Math.sin(i * 1.3) * 0.02
        ).multiply(new THREE.Matrix4().makeScale(LOAD_SCALE, LOAD_SCALE, LOAD_SCALE))
      );
  return { pallets, sacks };
}

const InstancedSet: React.FC<{
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrices: readonly THREE.Matrix4[];
  castShadow?: boolean;
  name: string;
}> = ({ geometry, material, matrices, castShadow = true, name }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [matrices]);
  if (matrices.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      name={name}
      args={[geometry, material, matrices.length]}
      matrixAutoUpdate={false}
      castShadow={castShadow}
      receiveShadow
    />
  );
};

const HallSackStacks: React.FC = () => {
  const { pallets, sacks } = useMemo(buildHallSackMatrices, []);
  const { pallet } = getFlourPalletGeometry();
  return (
    <group name="hall-sack-stacks">
      <InstancedSet
        name="hall-pallets"
        geometry={pallet}
        material={PALLET_BOARDS}
        matrices={pallets}
      />
      <InstancedSet
        name="hall-sacks"
        geometry={getFlourSackGeometry()}
        material={getFlourSackMaterial()}
        matrices={sacks}
      />
      <InstancedSet
        name="hall-sack-print"
        geometry={FLOUR_SACK_PRINT_GEOMETRY}
        material={SACK_INK}
        matrices={sacks}
        castShadow={false}
      />
    </group>
  );
};

// ---------------------------------------------------------------------------
// Dust decals
// ---------------------------------------------------------------------------

const DUST_TEXTURE_SIZE = 128;

const hash2 = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const valueNoise = (x: number, y: number) => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
};
const fbm = (x: number, y: number) => {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  for (let octave = 0; octave < 5; octave += 1) {
    value += valueNoise(x * frequency, y * frequency) * amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return value / 0.96875;
};

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * The dust's coverage mask: settled flour, not a glow. Drift streaks
 * (stretched noise along one direction, the way air carries flour off a
 * machine) and cloudy break-up cut a thickness field, which is then
 * thresholded over a short span, so the edge is ragged drift and bare floor
 * rather than an oval that fades. Fine grain inside keeps the cover from
 * reading as a flat sheet.
 *
 * The thickness field depends on the patch. An open patch (under a sifter, a
 * spill) is thickest at its centre. A patch with a `hole` is a machine's ring:
 * thickest at the foot of the base plate and thinning outward over the ring,
 * which is where flour actually lies round a machine; the hole itself is
 * empty (and has no geometry, `buildDustPatchGeometry`).
 *
 * Written to R, G and B because three reads `alphaMap.g`; a mask in R alone
 * would multiply the decal's alpha by zero.
 */
export function createDustMask(size = DUST_TEXTURE_SIZE, shape?: HallDustPatch): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const driftX = 0.8;
  const driftZ = 0.6;
  const hole = shape?.hole;
  const beside = hole ? shape.width / 2 - hole.halfX : 0;
  const before = hole ? shape.depth / 2 - hole.halfZ : 0;
  const reach = beside > 0 ? Math.min(beside, before) : before;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size - 0.5;
      const v = (y + 0.5) / size - 0.5;
      const i = (y * size + x) * 4;
      let thickness: number;
      if (hole && shape) {
        const px = u * shape.width;
        const pz = v * shape.depth;
        const dx = Math.max(Math.abs(px) - hole.halfX, 0);
        const dz = Math.max(Math.abs(pz) - hole.halfZ, 0);
        if (dx === 0 && dz === 0) {
          data[i + 3] = 255;
          continue;
        }
        // Metres out from the plate, warped so the ring's outline wanders.
        const out = Math.hypot(dx, dz) + 0.3 * reach * (fbm(u * 4 + 5.2, v * 4 + 1.7) - 0.5);
        thickness = 1 - smoothstep(0.05 * reach, 0.95 * reach, out);
      } else {
        const wu = u + 0.16 * (fbm(u * 3 + 5.2, v * 3 + 1.7) - 0.5);
        const wv = v + 0.16 * (fbm(u * 3 + 9.4, v * 3 + 3.3) - 0.5);
        thickness = 1 - smoothstep(0.35, 1.05, Math.hypot(wu, wv) * 2);
      }
      const along = u * driftX + v * driftZ;
      const across = -u * driftZ + v * driftX;
      const streak = fbm(along * 2.5 + 3.1, across * 16 + 7.7);
      const cloud = fbm(u * 7 + 2.2, v * 7 + 4.4);
      const field = thickness * 0.9 + (streak - 0.5) * 0.9 + (cloud - 0.5) * 0.6;
      const cover = smoothstep(0.32, 0.46, field);
      const grain = 0.6 + 0.4 * fbm(u * 24 + 0.7, v * 24 + 6.1);
      // Whatever the noise does, the quad's own edge is never drawn.
      const border = Math.min(1, (0.5 - Math.max(Math.abs(u), Math.abs(v))) / 0.12);
      const value = Math.round(255 * Math.min(1, cover * grain * border));
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  return data;
}

const dustMaskTexture = (shape?: HallDustPatch) => {
  const texture = createLinearDataTexture(
    createDustMask(DUST_TEXTURE_SIZE, shape),
    DUST_TEXTURE_SIZE,
    DUST_TEXTURE_SIZE
  );
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  return texture;
};

/**
 * Settled flour: lit matter (it darkens with the slab at night), never written
 * to depth. A FILM of flour on concrete, not flour in a sack: at full cover it
 * lifts the pad's ~0.27 linear albedo by under a fifth.
 *
 * It used to lift it by half (0.66 x '#c0b9aa'). Measured on a35d5b7e with the
 * decal toggled in one page load, the patches raised the pad 1.47x at noon and
 * 1.51x at 22:00. Noon hid that under its sun patches and shadows; the even
 * night fill showed every patch as a pale blotch.
 */
export const HALL_DUST_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'hall-flour-dust',
  color: '#b8b4aa',
  roughness: 0.95,
  metalness: 0,
  alphaMap: dustMaskTexture(),
  transparent: true,
  opacity: 0.26,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.standard.factor,
  polygonOffsetUnits: POLYGON_OFFSET.standard.units,
});

/**
 * Before the interior rig's additive floor light pools (`floorEffects`), which
 * share the decal's height: a pool then adds its light over dust and slab
 * alike, instead of the sort order deciding per frame which one it brightens.
 */
export const HALL_DUST_RENDER_ORDER = RENDER_ORDER.floorDeposits;

const FLAT_PLANE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/**
 * One patch's decal in its own frame (metres, y = 0, centred on the patch).
 * An open patch is the unit plane; a machine's is a rectangle with the base
 * plate cut out of it, so no fragment of the decal lies under the plate for
 * the polygon offset to pull through its foot. UVs span the whole patch either
 * way, so the mask reads the same.
 */
export function buildDustPatchGeometry(patch: HallDustPatch): THREE.BufferGeometry {
  const hole = patch.hole;
  if (!hole) return FLAT_PLANE.clone().scale(patch.width, 1, patch.depth);
  const w = patch.width / 2;
  const d = patch.depth / 2;
  const sheet = (from: number, to: number) =>
    new THREE.Shape([
      new THREE.Vector2(-w, from),
      new THREE.Vector2(w, from),
      new THREE.Vector2(w, to),
      new THREE.Vector2(-w, to),
    ]);
  const outline = hole.halfX < w ? [sheet(-d, d)] : [sheet(-d, -hole.halfZ), sheet(hole.halfZ, d)];
  if (hole.halfX < w)
    outline[0].holes.push(
      new THREE.Path([
        new THREE.Vector2(-hole.halfX, -hole.halfZ),
        new THREE.Vector2(-hole.halfX, hole.halfZ),
        new THREE.Vector2(hole.halfX, hole.halfZ),
        new THREE.Vector2(hole.halfX, -hole.halfZ),
      ])
    );
  const geometry = new THREE.ShapeGeometry(outline);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i += 1)
    uv.setXY(i, position.getX(i) / patch.width + 0.5, position.getY(i) / patch.depth + 0.5);
  // Shape space (x, y) -> floor (x, -z): faces up, like the rotated plane.
  return geometry.rotateX(-Math.PI / 2);
}

/** Patches that can share one decal: open patches, and one set per machine ring. */
function dustSets(): { key: string; patches: HallDustPatch[] }[] {
  const sets = new Map<string, HallDustPatch[]>();
  for (const patch of HALL_DUST) {
    // ART B4: `PackingFlour` lies there instead; the packers' rings go when B4 is on for good.
    if (artOn('B4') && patch.source.startsWith('packer')) continue;
    const key = patch.hole
      ? `ring:${patch.width}:${patch.depth}:${patch.hole.halfX}:${patch.hole.halfZ}`
      : 'open';
    sets.set(key, [...(sets.get(key) ?? []), patch]);
  }
  return [...sets].map(([key, patches]) => ({ key, patches }));
}

const DustSet: React.FC<{ setKey: string; patches: readonly HallDustPatch[] }> = ({
  setKey,
  patches,
}) => {
  const { geometry, material, matrices } = useMemo(() => {
    const ring = patches[0].hole ? patches[0] : null;
    const setMaterial = ring ? HALL_DUST_MATERIAL.clone() : HALL_DUST_MATERIAL;
    if (ring) setMaterial.alphaMap = dustMaskTexture(ring);
    return {
      // A ring is built at its own size; open patches scale the unit plane.
      geometry: ring ? buildDustPatchGeometry(ring) : FLAT_PLANE,
      material: setMaterial,
      matrices: patches.map((patch) =>
        new THREE.Matrix4().compose(
          new THREE.Vector3(patch.x, patch.baseY + FLOOR_LAYERS.puddle, patch.z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), patch.rotation),
          ring ? new THREE.Vector3(1, 1, 1) : new THREE.Vector3(patch.width, 1, patch.depth)
        )
      ),
    };
  }, [patches]);
  useEffect(
    () => () => {
      if (geometry !== FLAT_PLANE) geometry.dispose();
      if (material !== HALL_DUST_MATERIAL) {
        material.alphaMap?.dispose();
        material.dispose();
      }
    },
    [geometry, material]
  );
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [matrices]);
  return (
    <instancedMesh
      ref={ref}
      name={setKey === 'open' ? 'hall-flour-dust' : 'hall-flour-dust-ring'}
      args={[geometry, material, matrices.length]}
      matrixAutoUpdate={false}
      renderOrder={HALL_DUST_RENDER_ORDER}
      receiveShadow
    />
  );
};

/** One decal draw for the open patches and one per machine ring size (mills, packers). */
const HallDust: React.FC = () => {
  const sets = useMemo(dustSets, []);
  return (
    <group name="hall-flour-dust-sets">
      {sets.map(({ key, patches }) => (
        <DustSet key={key} setKey={key} patches={patches} />
      ))}
      {artOn('B4') && <PackingFlour />}
    </group>
  );
};

// ---------------------------------------------------------------------------
// Contact shadow under loads
// ---------------------------------------------------------------------------

/** Metres the soft footprint spreads past a load's own plan on every side. */
export const HALL_CONTACT_SPREAD = 0.22;
const CONTACT_TEXTURE_SIZE = 64;

/**
 * Occlusion falloff for a unit footprint: opaque over the inner rectangle the
 * load stands on, easing to nothing at the quad's edge. The quad is the plan
 * grown by HALL_CONTACT_SPREAD, so `inner` is the plan's share of it.
 */
function createContactMask(size: number, innerX: number, innerZ: number): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = Math.abs((x + 0.5) / size - 0.5) * 2;
      const v = Math.abs((y + 0.5) / size - 0.5) * 2;
      const dx = Math.max(0, (u - innerX) / Math.max(1e-3, 1 - innerX));
      const dz = Math.max(0, (v - innerZ) / Math.max(1e-3, 1 - innerZ));
      const t = Math.min(1, Math.hypot(dx, dz));
      // Darkest at the contact line, most of it gone within a third of the
      // spread: occlusion, not a mat laid under the load (groupA-after3).
      const falloff = (1 - t) * (1 - t) * (1 - t);
      const i = (y * size + x) * 4;
      // three reads `alphaMap.g`, as for the dust mask: the value goes in RGB
      // (a linear texture, so no transfer function bends the falloff).
      const value = Math.round(255 * falloff);
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  return data;
}

/**
 * runtime-triage-20261106 / groupA-after2 packing: the pallet stacks "sit on
 * the slab with little or no AO footprint, so they read as scattered stickers".
 * The sun shadow falls to one side and the medium tier runs no SSAO, so the
 * ground under and around a load stayed as bright as open floor.
 *
 * A shadow blob is absence of light, not paint, so it stays unlit (CLAUDE.md:
 * light sources and shadow blobs are basic materials). Never written to depth,
 * one instanced draw for every pallet footprint in the hall, ordered with the
 * settled flour it may meet.
 */
const contactMaskTexture = (() => {
  const pallet = HALL_PROP_SIZE.pallet;
  const texture = createLinearDataTexture(
    createContactMask(
      CONTACT_TEXTURE_SIZE,
      pallet.halfX / (pallet.halfX + HALL_CONTACT_SPREAD),
      pallet.halfZ / (pallet.halfZ + HALL_CONTACT_SPREAD)
    ),
    CONTACT_TEXTURE_SIZE,
    CONTACT_TEXTURE_SIZE
  );
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  return texture;
})();

export const HALL_CONTACT_MATERIAL = new THREE.MeshBasicMaterial({
  name: 'hall-contact-shadow',
  color: '#000000',
  alphaMap: contactMaskTexture,
  transparent: true,
  opacity: 0.34,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.standard.factor,
  polygonOffsetUnits: POLYGON_OFFSET.standard.units,
});

/** Every pallet footprint on the floor: loaded stacks and empty piles. */
export function hallContactShadowMatrices(): THREE.Matrix4[] {
  const pallet = HALL_PROP_SIZE.pallet;
  const up = new THREE.Vector3(0, 1, 0);
  return [...HALL_SACK_STACKS, ...HALL_PALLET_PILES].map((load) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(load.x, load.baseY + FLOOR_LAYERS.puddle, load.z),
      new THREE.Quaternion().setFromAxisAngle(up, load.rotation),
      new THREE.Vector3(
        2 * (pallet.halfX + HALL_CONTACT_SPREAD),
        1,
        2 * (pallet.halfZ + HALL_CONTACT_SPREAD)
      )
    )
  );
}

const HallContactShadows: React.FC = () => {
  const matrices = useMemo(hallContactShadowMatrices, []);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [matrices]);
  return (
    <instancedMesh
      ref={ref}
      name="hall-contact-shadows"
      args={[FLAT_PLANE, HALL_CONTACT_MATERIAL, matrices.length]}
      matrixAutoUpdate={false}
      renderOrder={HALL_DUST_RENDER_ORDER}
    />
  );
};

// ---------------------------------------------------------------------------

function applyIndoorBatchWorldSurface(
  target: THREE.Material,
  source: THREE.Material
): string | null {
  const profile = resolveBatchSurfaceProfile(source);
  if (!profile) return null;
  applyWorldSurface(target, profile, {
    indoorBounce: 0.85,
    ...(profile === 'masonry' ? { lichen: 0 } : {}),
  });
  return profile;
}

export const HallDressing: React.FC<{ revision: string | number | boolean }> = ({ revision }) => (
  <group name="hall-dressing">
    <StaticMeshBatch
      name="hall-dressing"
      revision={revision}
      surface={applyIndoorBatchWorldSurface}
    >
      <group name="hall-dressing-static">
        {HALL_PROPS.map((prop) => (
          <PlacedProp key={prop.id} prop={prop} />
        ))}
        {HALL_HOSES.map((hose) => (
          <Hose key={hose.id} hose={hose} />
        ))}
        {HALL_CABLE_TRAYS.map((tray) => (
          <CableTray key={tray.id} tray={tray} />
        ))}
        {HALL_CONDUIT_DROPS.map((drop) => (
          <ConduitDrop key={drop.id} drop={drop} />
        ))}
        {HALL_MCC_CONDUITS.map((bank) => (
          <ConduitBank key={bank.id} bank={bank} />
        ))}
        {HALL_BACKS && <HallBacks />}
        {HALL_COLUMN_RISERS.map((riser) => (
          <ColumnRiser key={riser.id} riser={riser} />
        ))}
      </group>
    </StaticMeshBatch>
    {/* ART B2: HallSackStacks goes when B2 is on for good */}
    {PRINTED_SACKS ? <HallStoredSacks palletMaterial={PALLET_BOARDS} /> : <HallSackStacks />}
    {/* ART finFloor: goes when finFloor is on for good (`floorContacts.ts`) */}
    {!floorOn(1) && <HallContactShadows />}
    <HallDust />
  </group>
);
