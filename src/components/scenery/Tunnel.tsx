import { POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { GeneratedSurfaceMesh } from '../models/GeneratedGeometrySurface';
import { foliageJitter, InstancedTreeField, type TreeInstance } from './InstancedFoliage';
/**
 * Tunnel and Culvert Components
 *
 * For drainage passages and scenic tunnels.
 *
 * Every shape here is a shared module-level lathe built as UNIT geometry -
 * radius 1, length 1 (y in [-0.5, 0.5]) - and scaled at the mesh by the
 * component's props, the same pattern the machine bank uses in
 * `machines/CompactMachines.tsx`. That matters more than the vertex count: the
 * old components built a fresh `cylinderGeometry` and two `torusGeometry`
 * inline per rendered culvert, so the buffers multiplied with the number placed.
 * These are allocated once for the scene however many go down.
 *
 * None of these meshes carries a pointer handler or a custom raycast, so none
 * of them needs a picking proxy the way `raycastSiloShell` does.
 */

import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TUNNEL_MATERIALS, PROCEDURAL_TEXTURES } from '../../utils/sharedMaterials';
import { generateGravelPathNormal } from '../../textures/gravelPath';
import { TARMAC_NORMAL_PER_TILE, generateTarmacNormal } from '../../textures/tarmacNormal';
import { applyWorldSurface } from '../../utils/worldSurface';
import { artOn } from '../../runtime/artSwitches';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import {
  createColorDataTexture,
  createLinearDataTexture,
  hash,
} from '../../utils/textureGenerator';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { createAtmosphereState, sampleAtmosphere } from '../../simulation/atmosphere';
import { getCulvertWaterHeight } from '../../simulation/ambientWorld';
import {
  EXTERIOR_LAMP_LENS_MATERIAL,
  EXTERIOR_LAMP_LEVEL,
  ExteriorLampPool,
} from '../exterior/ExteriorLighting';
import { ROAD_WING } from '../exterior/earthFoot';
import { useTunnelHill } from '../exterior/useEarthFoot';
import { createBoreDashes, GLOOM_END, roadTunnelGloom, WALKWAY_HEIGHT } from './roadTunnelGloom';
import { ROAD_RIDGE_ON } from '../../constants/roadRidge';
import { joinRoadRidge, roadRidgeTrees, setRoadCrags } from '../exterior/roadRidge';
import { SceneText } from '../shared/SceneText';

interface TunnelProps {
  position: [number, number, number];
  rotation?: number;
  length?: number;
  radius?: number;
}

/**
 * Duplicate a profile point so the lathe shades a hard arris there.
 *
 * `THREE.LatheGeometry` gives each profile point ONE normal, averaged from the
 * two segments meeting at it, so a chamfer or a step shades as a soft bulge -
 * plastic drainpipe rather than cast concrete. Repeating the point splits the
 * normal: the degenerate ring contributes a null segment normal, which
 * LatheGeometry's normal pass carries the previous/next normal across rather
 * than averaging in (three/src/geometries/LatheGeometry.js), so each side keeps
 * its own face direction. The zero-area quads it also emits are discarded at
 * rasterisation.
 */
const arris = (points: THREE.Vector2[], hard: number[]): THREE.Vector2[] =>
  points.flatMap((p, i) => (hard.includes(i) ? [p, p.clone()] : [p]));

/**
 * Precast concrete pipe for the drainage culvert.
 *
 * Rendered at [0.6, 6, 0.6]: a 1.2 m pipe 6 m long, buried to its axis, so the
 * only thing ever drawn is a 120-degree arc standing 0.3 m proud of the farm
 * ground at walking distance. A bare cylinder there is a white tube with no
 * scale and no story. A 6 m culvert is three 2 m precast sections, and the two
 * joints between them - plus the spigot land each mouth ring seats on - are
 * what say "pipe laid in a trench" instead of "extruded plastic".
 *
 * The joint collars and the mouth lands sit AT radius 1.0 and the barrel is set
 * in to 0.945, so all three bands are bought without a millimetre of envelope
 * growth: max radius 1.0 and y in [-0.5, 0.5] are exactly the cylinder's. In
 * world terms the collars stand 33 mm proud over a 0.26 m band. Previewed
 * against a ground plane at eye height (scripts/blender/specs/culverts-tunnel.json,
 * `drainage_barrel`) at 21 mm, 33 mm and 48 mm: 21 mm washed out at distance and
 * 48 mm cost 8% of the crown height for no extra legibility.
 *
 * Segments go UP, 16 to 32, and that is a second change riding alongside the
 * profile rather than part of it, so it gets its own argument. At 16 the
 * exposed 120-degree arc is 5.3 facets wide and the crown silhouette sits
 * 11.5 mm inside its own circle - a visible polygon on a 1.2 m pipe you can
 * walk up to. 32 halves the facet and takes that to 2.9 mm. The profile is
 * where the design is; the density is what pays for standing next to it.
 */
function createDrainagePipeGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(1.0, -0.5), // mouth face - the bell ring seats on this
    new THREE.Vector2(1.0, -0.47), // spigot land, 0.18 m
    new THREE.Vector2(0.945, -0.46), // chamfer down onto the barrel
    new THREE.Vector2(0.945, -0.18867),
    new THREE.Vector2(1.0, -0.17867), // joint collar, first 2 m section
    new THREE.Vector2(1.0, -0.15467),
    new THREE.Vector2(0.945, -0.14467),
    new THREE.Vector2(0.945, 0.14467),
    new THREE.Vector2(1.0, 0.15467), // joint collar, second 2 m section
    new THREE.Vector2(1.0, 0.17867),
    new THREE.Vector2(0.945, 0.18867),
    new THREE.Vector2(0.945, 0.46),
    new THREE.Vector2(1.0, 0.47), // spigot land
    new THREE.Vector2(1.0, 0.5), // mouth face - envelope max y
  ];
  // Every interior point is a chamfer end or a collar shoulder; all of them
  // want a crisp edge, and hardening them costs normals, not silhouette.
  return new THREE.LatheGeometry(arris(profile, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), 32);
}

/**
 * Flared end section for the drainage culvert mouths.
 *
 * Replaces `TorusGeometry(radius, 0.1, 8, 16)`. A torus is a rubber gasket: a
 * circular tube of constant section wrapped round the bore. What sits on a
 * culvert mouth is a cast flared end - it grows out of the barrel, reaches its
 * full width, and stops at a squared face with a chamfered arris. Same
 * information, an order of magnitude more specific.
 *
 * Authored against the PIPE radius (bore 1.0) and scaled uniformly by it, so at
 * the shipped radius of 0.6 the outer radius is 0.700 and the axial half-extent
 * 0.100 - the torus's envelope to five decimals, unchanged.
 *
 * The sweep goes 16 to 32 with the barrel it seats on, and that is a density
 * change, named as one: a mouth ring coarser than the pipe running through it
 * reads as a hoop bolted on afterwards. The eight-point section is the design.
 */
function createCulvertEndRingGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(1.0, -0.16667), // back edge, flush with the barrel land
    new THREE.Vector2(1.035, -0.15), // flare - left smooth, it is a curve
    new THREE.Vector2(1.135, -0.09),
    new THREE.Vector2(1.16667, -0.05), // envelope max radius
    new THREE.Vector2(1.16667, 0.12), // squared outer land - the band that reads
    new THREE.Vector2(1.135, 0.16667), // chamfered arris
    new THREE.Vector2(1.0, 0.16667), // flat mouth annulus back to the bore
    new THREE.Vector2(1.0, -0.16667), // bore, closes the section
  ];
  return new THREE.LatheGeometry(arris(profile, [3, 4, 5, 6]), 32);
}

/**
 * Corrugated barrel for the metal culvert.
 *
 * A corrugated steel pipe IS its corrugation; without it the component was a
 * smooth tube distinguishable from the concrete one only by its material. The
 * profile is 18 annular corrugations sampled four times each, between smooth
 * coupling bands at both mouths - the bands are where sections are joined, and
 * they also give the mouth a clean edge instead of a ragged crest.
 *
 * Rendered at [0.6, 4, 0.6] the corrugation is 0.2 m pitch and 42 mm deep. That
 * is a 4.8:1 pitch-to-depth ratio, which is real CMP (68 x 13 mm is 5.2:1)
 * scaled up about 3x so it survives a 1.2 m pipe seen from several metres. This
 * is NOT the silo shell's banding recycled: that is a 1.2%-of-radius ripple
 * standing in for rolled sheet, ~40 shallow ridges with no mouth treatment;
 * this is a deep structural corrugation with a deliberate smooth band at each
 * end.
 *
 * Crests sit exactly at radius 1.0, so only the troughs move and the envelope
 * is the cylinder's unchanged. Segments stay at 16 - the corrugation carries
 * the read, and spending on the circumference would be the density change this
 * redesign exists to avoid.
 */
function createCorrugatedCulvertGeometry(): THREE.LatheGeometry {
  const CORRUGATIONS = 18;
  const STEPS_PER = 4;
  const DEPTH = 0.07; // 42 mm at the shipped radius
  const BAND = 0.05; // smooth coupling band at each mouth, 0.2 m

  const yFrom = -0.5 + BAND;
  const span = 1 - 2 * BAND;
  const steps = CORRUGATIONS * STEPS_PER;

  const profile: THREE.Vector2[] = [new THREE.Vector2(1, -0.5)];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const radius = 1 - (DEPTH * (1 - Math.cos(2 * Math.PI * CORRUGATIONS * t))) / 2;
    profile.push(new THREE.Vector2(radius, yFrom + span * t));
  }
  profile.push(new THREE.Vector2(1, 0.5));

  return new THREE.LatheGeometry(profile, 16);
}

/** Soffit radius of the brick arch, in half-width units - see below. */
const ARCH_INTRADOS = 0.83333;

/**
 * Brick tunnel arch: a hollow half-barrel with a voussoir ring at each mouth.
 *
 * The geometry this replaces never read as a tunnel at all, and it is worth
 * saying so plainly rather than claiming an improvement on a working thing.
 * `CylinderGeometry(width/2, width/2, length, 16, 1, true, 0, PI)` was rotated
 * [0, 0, PI/2], which lays the barrel axis along X - across the side walls and
 * the mouth keystones, which both run along Z. It was also openEnded with a
 * FrontSide material, so the soffit was backface-culled and the camera looked
 * straight through the vault.
 *
 * This is a `LatheGeometry` with `phiLength = PI` about the tunnel axis, and a
 * CLOSED profile, which buys the three things an arch is made of:
 *
 *  - a 0.13 m ring wall between an intrados at 0.83333 and an extrados at 0.92,
 *    so the soffit is a real front-facing surface you can stand under;
 *  - an archivolt at each mouth stepping out to 1.0 for the last 0.35 m, with
 *    a 0.12 m reveal so the ring OVERHANGS the recessed soffit annulus. A
 *    single flat mouth annulus was built first and rejected on the render: it
 *    reads as a washer, and the shadow line the reveal throws is the whole
 *    difference (`brick_arch_single_order` in the spec);
 *  - a springing at exactly the half width, which is why the intrados lands on
 *    0.83333: at the shipped width of 3 m the bore is 2.5 m, flush with the
 *    side walls' inner faces, and the archivolt's 1.0 is flush with their outer
 *    faces, so the lathe's open phi ends are covered by the walls.
 *
 * Segments go DOWN, 16 to 13. Thirteen is odd, so a facet is centred on the
 * apex and the crown is a stone rather than a joint, and the flat shading below
 * turns those facets into voussoirs. A 26-facet version was rendered alongside
 * and is indistinguishable at the distance a 3 m tunnel is seen from.
 *
 * `toNonIndexed().computeVertexNormals()` is the point of the low count, not an
 * afterthought: LatheGeometry's normals are smooth AROUND the sweep, so 13
 * segments would otherwise shade as a slightly polygonal smooth tube. Splitting
 * the faces is what makes them read as masonry.
 *
 * Envelope: max radius 1.0 at the springing and y in [-0.5, 0.5] are exact. The
 * apex of a 13-sided arch inscribes its circle and sits 0.73% low - 11 mm at
 * the shipped 3 m width. Nothing is positioned against the crown (the walls
 * meet the springing, the keystone is authored with it below), and the
 * component has no call sites anywhere in the app to retune - `BrickTunnel` and
 * `MetalCulvert` are exported but unused; only `DrainageCulvert` is placed, and
 * that one holds its envelope to 0.00 mm.
 */
function createBrickArchGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(ARCH_INTRADOS, 0.48), // far mouth, recessed intrados
    new THREE.Vector2(ARCH_INTRADOS, -0.48), // soffit, one straight run
    new THREE.Vector2(0.92, -0.48), // recessed annulus inside the ring
    new THREE.Vector2(0.92, -0.5), // reveal riser - the ring overhangs it
    new THREE.Vector2(1.0, -0.5), // voussoir face
    new THREE.Vector2(1.0, -0.44167), // archivolt outer land, 0.35 m
    new THREE.Vector2(0.92, -0.43), // chamfer down to the barrel extrados
    new THREE.Vector2(0.92, 0.43), // barrel extrados
    new THREE.Vector2(1.0, 0.44167),
    new THREE.Vector2(1.0, 0.5),
    new THREE.Vector2(0.92, 0.5),
    new THREE.Vector2(0.92, 0.48),
    new THREE.Vector2(ARCH_INTRADOS, 0.48), // closes the loop
  ];
  // phiStart PI/2 with the mesh rotated [PI/2, 0, 0] puts the sweep from +X
  // through +Y to -X: springing to crown to springing.
  const geometry = new THREE.LatheGeometry(profile, 13, Math.PI / 2, Math.PI).toNonIndexed();
  geometry.computeVertexNormals();
  return geometry;
}

const DRAINAGE_PIPE = createDrainagePipeGeometry();
const CULVERT_END_RING = createCulvertEndRingGeometry();
/** Open precast headwall, in pipe-radius units, with its axis along X.
 * Working if the real crown aperture remains open and concrete surrounds it.
 */
function createCulvertHeadwallGeometry(): THREE.BufferGeometry {
  const face = new THREE.Shape();
  const bore = 1.02,
    bottom = -0.4;
  const angle = Math.asin(-bottom / bore);
  face.moveTo(-2, bottom);
  face.lineTo(-2, 1.62);
  face.lineTo(2, 1.62);
  face.lineTo(2, bottom);
  face.lineTo(Math.sqrt(bore * bore - bottom * bottom), bottom);
  face.absarc(0, 0, bore, -angle, Math.PI + angle, false);
  face.closePath();
  const geometry = new THREE.ExtrudeGeometry(face, {
    depth: 0.22,
    steps: 1,
    curveSegments: 16,
    bevelEnabled: true,
    bevelSize: 0.025,
    bevelThickness: 0.025,
    bevelSegments: 1,
  });
  geometry.translate(0, 0, -0.11).rotateY(Math.PI / 2);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
export const CULVERT_HEADWALL = createCulvertHeadwallGeometry();

/** One shared open-ended roof, scaled by [length, radius, radius].
 * The old pipe stood bare above grade. This profile covers its actual circle,
 * then rolls down into the retained flat ground, without a solid end cap that
 * could plug the bore. Working if all barrel crown rays meet earth above it,
 * both mouth rays stay clear, and the skirts finish below the ground datum.
 */
function createCulvertBankGeometry(): THREE.BufferGeometry {
  const profile = [
    [-2.6, 0.45],
    [-2.1, 0.59],
    [-1.55, 0.88],
    [-1.1, 1.2],
    [-0.65, 1.48],
    [0, 1.57],
    [0.65, 1.48],
    [1.1, 1.2],
    [1.55, 0.88],
    [2.1, 0.59],
    [2.6, 0.45],
  ];
  const positions: number[] = [],
    colours: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const grass = new THREE.Color('#66734b'),
    earth = new THREE.Color('#78634a');
  for (let row = 0; row <= 8; row++) {
    const x = row / 8 - 0.5;
    for (const [z, y] of profile) {
      const crown = Math.max(0, 1 - Math.abs(z) / 2.6);
      const shoulder = Math.sin(row * 0.9) * Math.sin((row / 8) * Math.PI) * crown * 0.035;
      positions.push(x, y + shoulder, z);
      uv.push(x + 0.5, (z + 2.6) / 5.2);
      const endSoil = Math.pow(Math.abs(x) * 2, 6) * 0.8;
      const tone = 0.97 + 0.035 * Math.sin(z * 2.7 + row * 0.81);
      grass.clone().lerp(earth, endSoil).multiplyScalar(tone).toArray(colours, colours.length);
    }
  }
  const width = profile.length;
  for (let row = 0; row < 8; row++)
    for (let col = 0; col < width - 1; col++) {
      const a = row * width + col,
        b = a + width;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
export const CULVERT_BANK = createCulvertBankGeometry();
export const CULVERT_BANK_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0 }
);
const CORRUGATED_CULVERT = createCorrugatedCulvertGeometry();
const BRICK_ARCH = createBrickArchGeometry();
const _culvertAtmosphere = createAtmosphereState();
const CULVERT_BORE = new THREE.CylinderGeometry(0.89, 0.89, 1, 32, 1, true);
const CULVERT_WATER = new THREE.PlaneGeometry(1, 1);
/** Inscribed chord of the actual 32-sided .89-radius liner. The 0.5% inset
 * stays behind every facet at all rain heights instead of leaving dry side strips.
 * Working if water widens with rain and its edges remain inside the bore.
 */
export function getCulvertWaterWidth(radius: number, height: number): number {
  const bore = radius * 0.89 * Math.cos(Math.PI / 32);
  return 2 * Math.sqrt(Math.max(0, bore * bore - height * height));
}
export function updateCulvertWater(
  mesh: THREE.Mesh,
  radius: number,
  target: number,
  delta: number
) {
  mesh.position.y = THREE.MathUtils.damp(mesh.position.y, target, 3, Math.min(delta, 0.1));
  mesh.scale.y = getCulvertWaterWidth(radius, mesh.position.y);
}

const CULVERT_RIPRAP = new THREE.IcosahedronGeometry(1, 1);
const CULVERT_BORE_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#222724',
  roughness: 1,
  metalness: 0,
  side: THREE.BackSide,
});
const CULVERT_RIPRAP_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: '#77766e',
    roughness: 0.98,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0.16, weatherWet: true }
);

const CULVERT_RIPRAP_OFFSETS = [
  [-0.56, -0.7, -1.28, 0.22],
  [0.5, -0.68, -1.24, 0.18],
  [-0.7, -0.74, 1.2, 0.2],
  [0.62, -0.72, 1.26, 0.24],
] as const;

/** Perforated masonry face for the existing Victorian portal. Metres, Y up. */
export function createVictorianTunnelPortalGeometry(
  width = 14,
  height = 9,
  depth = 1.2
): THREE.ExtrudeGeometry {
  const wall = new THREE.Shape();
  wall.moveTo(-width / 2, -1);
  wall.lineTo(width / 2, -1);
  wall.lineTo(width / 2, height);
  wall.lineTo(-width / 2, height);
  wall.closePath();
  const passage = new THREE.Path();
  passage.moveTo(-4, -1);
  passage.lineTo(-4, 2.5);
  passage.absarc(0, 2.5, 4, Math.PI, 0, true);
  passage.lineTo(4, -1);
  passage.closePath();
  wall.holes.push(passage);
  const geometry = new THREE.ExtrudeGeometry(wall, {
    depth,
    bevelEnabled: false,
    curveSegments: 16,
  });
  geometry.translate(0, 0, -depth / 2);
  // Preserve the former columns' brick density, rather than stretching one
  // UV square across the whole facade or tiling it once per metre.
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 8);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Lower masonry of the barrel vault, outside the unchanged 8 m passage. */
export function createVictorianTunnelSideGeometry(length: number): THREE.BufferGeometry {
  const sides = [-4.125, 4.125].map((x) => {
    const geometry = new THREE.BoxGeometry(0.25, 2.52, length + 0.1);
    const uv = geometry.getAttribute('uv');
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i < uv.count; i += 1) {
      const span = Math.abs(normal.getX(i)) > 0.5 ? length + 0.1 : 0.25;
      uv.setXY(i, (uv.getX(i) * span) / 3, (uv.getY(i) * 2.52) / 8);
    }
    return geometry.translate(x, 1.24, 0);
  });
  const geometry = mergeGeometries(sides);
  sides.forEach((side) => side.dispose());
  if (!geometry) throw new Error('Could not assemble the Victorian tunnel side walls');
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** A box whose UVs are in metres on every face, so tiled maps keep one scale. */
function createMetricBox(width: number, height: number, depth: number): THREE.BoxGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const uv = geometry.getAttribute('uv');
  const normal = geometry.getAttribute('normal');
  for (let i = 0; i < uv.count; i += 1) {
    const [spanU, spanV] =
      Math.abs(normal.getX(i)) > 0.5
        ? [depth, height]
        : Math.abs(normal.getY(i)) > 0.5
          ? [width, depth]
          : [width, height];
    uv.setXY(i, uv.getX(i) * spanU, uv.getY(i) * spanV);
  }
  return geometry;
}

/** Road bore: 12 m between the lining walls, 7 m to the soffit. */
export const ROAD_TUNNEL_BORE = { halfWidth: 6, height: 7 } as const;

/**
 * The tunnel's own carriageway: 10 m wide, laid from `lead` metres outside the
 * portal back through the bore. The valley approach's edge lines taper onto it
 * (`exterior/tunnelApproachMarkings.ts`).
 */
export const ROAD_TUNNEL_ROAD = { width: 10, lead: 10 } as const;

/**
 * The spur that ties the hill back into the foothills.
 *
 * The 90 m hill used to end in a vertical face with open meadow behind it:
 * both bores sit in valleys of the near foothill ring, which is only 1-4 m
 * tall where the block stopped. The tail lofts the hill's own cross-section
 * back from its rear face, falling from the 15 m crown to `ROAD_TUNNEL_TAIL.endTop`
 * and narrowing, so it runs down into the rising foothill slope instead of
 * standing clear of it.
 *
 * It must be buried BEFORE the near ring's crest (about 162 m behind the
 * portal on both axes). That ring is a single inward-facing surface with no
 * back, so a flat-topped causeway long enough to meet ground at 15 m would
 * reappear above the lower range behind it.
 * Working if the tail's rear cap and end-quarter top sit beneath the
 * foothill mesh on both tunnel axes (`Tunnel.test.ts`).
 */
export const ROAD_TUNNEL_TAIL = { length: 75, endTop: 0, endWidth: 0.7 } as const;

/** Outer outline of the hill's cross-section, left bank to right bank. */
function roadTunnelHillOutline(): THREE.Vector2[] {
  // A softened crown inside the existing 44 m envelope. The front is a road
  // cutting; the shoulders roll down to grade instead of a flat grass box.
  // An exponent above one gives the toe a horizontal tangent. The old 0.45
  // made its slope unbounded at grade, leaving a steep faceted outer wall.
  // Working if the outer strip rises gently, with the same footprint and bore.
  const halfWidth = 20.7; // Inside the measured old skirt foot, x=20.7096 m.
  return Array.from({ length: 25 }, (_, index) => {
    const x = -halfWidth + (index / 24) * halfWidth * 2;
    const y = -0.5 + 15.5 * Math.pow(Math.max(0, 1 - (x / halfWidth) ** 2), 1.6);
    return new THREE.Vector2(x, y);
  });
}

// Vertex colours are linear multipliers on the shared lawn map, the same
// convention as the valley floor's ground character: rough grass drier on
// the crown and the knolls, lusher in the saddle and at the toes. The two earth ratios turn
// that lawn map into bare soil (toes) and the sawn rock of the portal
// cutting; each is the target linear albedo over the map's mean
// (about 0.12, 0.15, 0.045 linear).
const ROAD_HILL_SOIL_RATIO = [1.2, 0.68, 1.3] as const; // #6a5a45
const ROAD_HILL_ROCK_RATIO = [1.6, 0.96, 2.0] as const; // #7a6a55
const ROAD_HILL_LITTER_RATIO = [0.62, 0.55, 0.28] as const; // leaf litter
// Rough grass, a meadow one step drier than the lawn, and the lusher foot.
// Solved from the noon lake frame (render / vertex / map per channel was
// 1.29, 1.15, 2.2: the sky lights this mound's blue far more than its albedo
// says), aiming the sunlit flank at about sRGB 92,111,55.
const ROAD_HILL_ROUGH_RATIO = [0.7, 0.93, 0.35] as const;
const ROAD_HILL_FOOT_RATIO = [0.62, 0.92, 0.3] as const;

/**
 * How far (m) the crown is let down below the v0.30 envelope at (x, z): a
 * knoll-and-saddle ridge instead of one even loaf. Only ever downward, so
 * the 15 m crown, the bore and the footprint stay; zero at both rows that
 * meet a cap or the tail, and on the toes.
 */
function roadHillLetDown(x: number, z: number, heightFraction: number): number {
  const ends = THREE.MathUtils.smoothstep(-z, 4, 14) * (1 - THREE.MathUtils.smoothstep(-z, 80, 88));
  const lump = (cx: number, cz: number, sx: number, sz: number) =>
    Math.exp(-((x - cx) ** 2) / (2 * sx * sx) - (z - cz) ** 2 / (2 * sz * sz));
  const saddle = 2.4 * Math.exp(-((z + 64) ** 2) / (2 * 7 * 7));
  const eastSag = 1.6 * lump(11, -18, 6, 6);
  const westSag = 1.9 * lump(-12, -47, 7, 8);
  // Small notches that break the crest line between the knolls.
  const notches =
    1.0 * lump(-3, -27, 3.5, 4) + 0.8 * lump(4, -44, 3, 3.5) + 0.9 * lump(-2, -76, 4, 3);
  // The graded toes (the lowest tenth of the height) are left exactly as built.
  return (
    (saddle + eastSag + westSag + notches) *
    ends *
    THREE.MathUtils.smoothstep(heightFraction, 0.1, 0.6)
  );
}

function sampleRoadHillColor(
  x: number,
  y: number,
  z: number,
  cuttingWeight: number,
  target: number[],
  letDown = 0
): void {
  const undulation = Math.sin(x * 0.17 + z * 0.055) * Math.cos(z * 0.09 - x * 0.11);
  const heightFraction = THREE.MathUtils.clamp((y + 0.5) / 15.5, 0, 1);
  const crown = THREE.MathUtils.smoothstep(heightFraction, 0.55, 1);
  const toe = 1 - THREE.MathUtils.smoothstep(y, 0, 2.2);
  const lush = THREE.MathUtils.clamp(
    0.35 + 0.5 * toe + 0.3 * Math.min(1, letDown / 1.5) + 0.2 * undulation - 0.15 * crown,
    0,
    1
  );
  const soil = Math.min(0.5, toe * 0.18);
  // A slip scar on the steep west flank: bare soil going to rock at its head.
  const scar =
    Math.exp(-((x + 14.5) ** 2) / 8 - (z + 29) ** 2 / 18) *
    THREE.MathUtils.smoothstep(heightFraction, 0.25, 0.45) *
    (1 - THREE.MathUtils.smoothstep(heightFraction, 0.7, 0.85));
  const rock = Math.min(0.9, Math.max(cuttingWeight, scar * 0.85));
  const shade = 0.95 + 0.05 * Math.sin(x * 0.31 - z * 0.08);
  // A touch of leaf litter on the crest among the oaks, never above a quarter.
  const litter = 0.25 * THREE.MathUtils.smoothstep(heightFraction, 0.75, 0.95);
  for (let ch = 0; ch < 3; ch++) {
    const meadow = THREE.MathUtils.lerp(ROAD_HILL_ROUGH_RATIO[ch], ROAD_HILL_FOOT_RATIO[ch], lush);
    const grass = THREE.MathUtils.lerp(meadow, ROAD_HILL_LITTER_RATIO[ch], litter);
    const ground = THREE.MathUtils.lerp(grass, ROAD_HILL_SOIL_RATIO[ch], soil);
    target.push(THREE.MathUtils.lerp(ground, ROAD_HILL_ROCK_RATIO[ch], rock) * shade);
  }
}

function createRoadTunnelTailGeometry(start: number): THREE.BufferGeometry {
  const { length, endTop, endWidth } = ROAD_TUNNEL_TAIL;
  const front = roadTunnelHillOutline();
  const base = front[0].y;
  const top = front.reduce((max, point) => Math.max(max, point.y), -Infinity);
  const endScale = (endTop - base) / (top - base);
  const zFront = -start;
  const zBack = -start - length;
  const tailRows = 6;
  const cols = front.length;
  const positions: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const arc = [0];
  for (let i = 1; i < cols; i += 1) arc.push(arc[i - 1] + front[i].distanceTo(front[i - 1]));

  // Smooth S-curve taper (zero slope at zFront so the tail merges tangentially
  // into the hill crown with no crease, and drops deep into the foothills).
  for (let row = 0; row <= tailRows; row += 1) {
    const t = row / tailRows;
    const z = THREE.MathUtils.lerp(zFront, zBack, t);
    const smoothDrop = 1 - t * t * (3 - 2 * t);
    const heightScale = THREE.MathUtils.lerp(endScale, 1, smoothDrop);
    const widthScale = THREE.MathUtils.lerp(1, endWidth, t * t * (2 - t));
    const organic = Math.sin(t * Math.PI);
    for (let col = 0; col < cols; col += 1) {
      const point = front[col];
      const x = point.x * widthScale;
      const yBase = base + (point.y - base) * heightScale;
      const y =
        yBase +
        organic *
          Math.max(0, (yBase - base) / Math.max(1, top - base)) *
          0.35 *
          Math.sin(point.x * 0.19 + z * 0.06);
      positions.push(x, y, z);
      uvs.push(arc[col], -z);
      sampleRoadHillColor(x, y, z, 0, colours);
    }
  }
  for (let row = 0; row < tailRows; row += 1) {
    for (let col = 0; col < cols - 1; col += 1) {
      const a = row * cols + col;
      const b = a + cols;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  // Rear cap, fanned from its centre. It is buried, but a closed solid keeps
  // a low grazing view from ever seeing into the spur.
  const back = front.map(
    (point) => new THREE.Vector2(point.x * endWidth, base + (point.y - base) * endScale)
  );
  const capCentre = positions.length / 3;
  const centreY = (base + endTop) / 2;
  positions.push(0, centreY, zBack);
  uvs.push(0, centreY);
  sampleRoadHillColor(0, centreY, zBack, 0, colours);
  back.forEach((point) => {
    positions.push(point.x, point.y, zBack);
    uvs.push(point.x, point.y);
    sampleRoadHillColor(point.x, point.y, zBack, 0, colours);
  });
  for (let i = 0; i < back.length - 1; i += 1)
    indices.push(capCentre, capCentre + 1 + i, capCentre + 2 + i);
  indices.push(capCentre, capCentre + back.length, capCentre + 1);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A rounded road cutting, retaining the v0.30 bore, height and footprint.
 * The crown drifts gently along the hill and joins the same buried tail.
 * One shared metre-UV mesh, with oaks rooted on its actual surface.
 * Working if both bores remain open, the village stays clear, and the crown
 * has a graded silhouette without extra earth draw calls or texture samplers.
 */
export function createRoadTunnelHillGeometry(depth = 90): THREE.BufferGeometry {
  const coreInner = ROAD_TUNNEL_BORE.halfWidth + 0.3;
  const crown = roadTunnelHillOutline();
  // Clockwise U-shaped section, leaving the full road and lining unobstructed.
  const section = [
    ...crown,
    new THREE.Vector2(coreInner, -0.5),
    new THREE.Vector2(coreInner, ROAD_TUNNEL_BORE.height + 0.3),
    new THREE.Vector2(-coreInner, ROAD_TUNNEL_BORE.height + 0.3),
    new THREE.Vector2(-coreInner, -0.5),
  ];
  const rows = 16;
  // Retreat the grass-facing entrance into a sloped cutting. The inner lining
  // stays flush with the stone portal; nothing moves toward the approach road.
  // Working if the upper and side faces recede while the full bore stays clear.
  const entranceRetreat = (point: THREE.Vector2) =>
    Math.max(0, point.y - ROAD_TUNNEL_BORE.height - 0.3) * 1.25 +
    Math.max(0, Math.abs(point.x) - coreInner) * 0.65;
  const count = section.length;
  const positions: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const arc = [0];
  for (let i = 1; i < count; i++) arc.push(arc[i - 1] + section[i].distanceTo(section[i - 1]));
  for (let row = 0; row <= rows; row++) {
    const z = (-row / rows) * depth;
    const envelope = Math.sin((row / rows) * Math.PI) ** 2;
    const entranceBlend = Math.max(0, 1 - row / 4) ** 2;
    section.forEach((point, column) => {
      const top = column < crown.length;
      const widthDrift = top ? -0.15 * envelope * (1 + Math.sin(z * 0.065)) : 0;
      const crestDrift = top
        ? 0.35 * envelope * (0.6 + 0.4 * Math.sin(point.x * 0.23 + z * 0.045))
        : 0;
      const vx = point.x + widthDrift * (point.x / 21);
      const heightFraction = THREE.MathUtils.clamp((point.y + 0.5) / 15.5, 0, 1);
      const letDown = top ? roadHillLetDown(vx, z, heightFraction) : 0;
      const vy = point.y - crestDrift * heightFraction - letDown;
      const vz = z - (top ? entranceRetreat(point) * entranceBlend : 0);
      positions.push(vx, vy, vz);
      uvs.push(arc[column], -z);
      sampleRoadHillColor(vx, vy, vz, entranceBlend * 0.65, colours, letDown);
    });
  }
  // The buried underside must not contribute its downward normal to the
  // grassy toe. Keep the same triangles, but give each underside seam its
  // own vertices. Working if the visible toe normals stay upward at grade,
  // with the same crown, footprint, bore and single earth draw.
  const underside = positions.length / 3;
  for (let row = 0; row <= rows; row++) {
    for (const column of [0, crown.length - 1]) {
      const vertex = row * count + column;
      positions.push(...positions.slice(vertex * 3, vertex * 3 + 3));
      colours.push(...colours.slice(vertex * 3, vertex * 3 + 3));
      uvs.push(...uvs.slice(vertex * 2, vertex * 2 + 2));
    }
  }
  const vertexAt = (row: number, column: number, edge: number) => {
    if (column === 0 && edge === count - 1) return underside + row * 2;
    if (column === crown.length - 1 && edge === crown.length - 1) return underside + row * 2 + 1;
    return row * count + column;
  };
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < count; column++) {
      const next = (column + 1) % count;
      const a = vertexAt(row, column, column);
      const b = vertexAt(row + 1, column, column);
      const c = vertexAt(row + 1, next, column);
      const d = vertexAt(row, next, column);
      indices.push(a, d, b, d, c, b);
    }
  }
  // Separate cap vertices retain the portal edge; the grassy cut slopes back.
  const triangles = THREE.ShapeUtils.triangulateShape(section, []);
  for (const z of [0, -depth]) {
    const offset = positions.length / 3;
    section.forEach((point, column) => {
      const retreat = z === 0 && column < crown.length ? entranceRetreat(point) : 0;
      const vz = z - retreat;
      positions.push(point.x, point.y, vz);
      uvs.push(point.x, point.y);
      // Front portal cutting slopes into warm earth/soil around the concrete wing walls.
      sampleRoadHillColor(point.x, point.y, vz, z === 0 ? 0.85 : 0, colours);
    });
    for (const [a, b, c] of triangles) {
      const ab = section[b].clone().sub(section[a]);
      const ac = section[c].clone().sub(section[a]);
      const forward = ab.cross(ac) > 0;
      indices.push(
        offset + a,
        offset + (forward === (z === 0) ? b : c),
        offset + (forward === (z === 0) ? c : b)
      );
    }
  }
  const hill = new THREE.BufferGeometry();
  hill.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  hill.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  hill.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  hill.setIndex(indices);
  hill.computeVertexNormals();
  const tail = createRoadTunnelTailGeometry(depth);
  const geometry = mergeGeometries([hill, tail]);
  hill.dispose();
  tail.dispose();
  if (!geometry) throw new Error('Could not assemble the road tunnel hill');
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

const ROAD_TUNNEL_DEPTH = 90;
/** Shared by the road tunnels and the railway's tunnel mouths. */
export const ROAD_TUNNEL_HILL = createRoadTunnelHillGeometry(ROAD_TUNNEL_DEPTH);
// The hill's UVs are measured in metres. The shared lawn textures repeat
// 20 times over a normalized plane, which made these banks tile every 5 cm.
// Dedicated sampler transforms retain the same image and an 8 m feature period.
const roadTunnelGrass = PROCEDURAL_TEXTURES.grassColor.clone();
const roadTunnelRoughness = PROCEDURAL_TEXTURES.grassRoughness.clone();
const roadTunnelNormal = generateGravelPathNormal(512).clone();
roadTunnelGrass.repeat.set(1 / 8, 1 / 8);
roadTunnelRoughness.repeat.set(1 / 8, 1 / 8);
roadTunnelGrass.anisotropy = Math.max(roadTunnelGrass.anisotropy, 8);
roadTunnelRoughness.anisotropy = Math.max(roadTunnelRoughness.anisotropy, 8);
roadTunnelNormal.wrapS = THREE.RepeatWrapping;
roadTunnelNormal.wrapT = THREE.RepeatWrapping;
roadTunnelNormal.repeat.set(1 / 4, 1 / 4);
roadTunnelNormal.anisotropy = Math.max(roadTunnelNormal.anisotropy, 8);
export const ROAD_TUNNEL_EARTH_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    // White: the vertex colours carry the whole tint (sampleRoadHillColor).
    // '#7ab846' on top of them multiplied the olive lawn map down to a
    // near-black saturated green, the dark loaf beside the lake.
    color: '#ffffff',
    vertexColors: true,
    map: roadTunnelGrass,
    normalMap: roadTunnelNormal,
    normalScale: new THREE.Vector2(0.62, 0.62),
    roughnessMap: roadTunnelRoughness,
    roughness: 0.94,
    metalness: 0,
    envMapIntensity: 0.28,
  }),
  'vegetation',
  {
    macroPeriod: 12,
    macro: 0.24,
    mesoPeriod: 0.65,
    meso: 0.16,
    reliefMetres: 0.014,
    grime: 0,
    dust: 0,
    edge: 0,
  }
);
/**
 * The same earth once its foot runs out into the lawn (E1). It must take the light
 * the lawn beside it takes: turf, not leaves lit from behind, no gloss at a low
 * angle, and no gravel under the grass. Same pictures, same program.
 * ART E1: replaces ROAD_TUNNEL_EARTH_MATERIAL when E1 is on for good.
 */
export const FOOTED_EARTH_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    map: roadTunnelGrass,
    normalMap: roadTunnelNormal,
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughnessMap: roadTunnelRoughness,
    roughness: 0.94,
    metalness: 0,
    envMapIntensity: 0.1,
  }),
  'vegetation',
  {
    macroPeriod: 12,
    macro: 0.24,
    mesoPeriod: 0.65,
    meso: 0.16,
    reliefMetres: 0.014,
    grime: 0,
    dust: 0,
    edge: 0,
    foliageTranslucency: 0.12,
    // Puts it in the matt mineral class, whose grazing gloss is a third.
    roughBreakup: 0.08,
  }
);
// Raycast the actual loft, including the narrowing tail. This runs once for
// the common geometry, independent of the number or yaw of the portals.
export const cuttingGround = (() => {
  // Reject triangles outside the vertical ray in XZ before unpacking them.
  // No mesh sorting, UVs, shading or intersections array per sample.
  const p = ROAD_TUNNEL_HILL.getAttribute('position');
  const indices = ROAD_TUNNEL_HILL.getIndex()!.array;
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  const point = new THREE.Vector3();
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  return (x: number, z: number) => {
    ray.origin.set(x, 40, z);
    let y = -Infinity;
    for (let t = 0; t < indices.length; t += 3) {
      const i = indices[t],
        j = indices[t + 1],
        k = indices[t + 2];
      const u = p.getZ(i),
        v = p.getZ(j),
        w = p.getZ(k);
      if (z < Math.min(u, v, w) || z > Math.max(u, v, w)) continue;
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, j);
      c.fromBufferAttribute(p, k);
      if (x < Math.min(a.x, b.x, c.x) || x > Math.max(a.x, b.x, c.x)) continue;
      if (ray.intersectTriangle(a, b, c, true, point)) y = Math.max(y, point.y);
    }
    if (y === -Infinity) throw new Error('Cutting has no supporting ground');
    return y;
  };
})();

// Graded shelves of exposed gritstone. The clear ground between beds is
// also the planting envelope, so a trunk cannot run through the cliff.
const cuttingBeds = [
  [-1, 18, 7],
  [1, 19, 8],
  [-1, 32, 12],
  [1, 48, 13],
  [-1, 66, 11],
  [1, 78, 11],
  [-1, 91, 9],
  [1, 100, 7],
] as const;
const stoneFootprints: THREE.Box3[] = [];

// Each ledge has one weathered lip, a sheared face and a buried foot.
// Three six-corner rings and two caps keep the 36-triangle closed solids
// in the original single shared draw, including their undersides.
export const CUTTING_STONE = (() => {
  const vertices: number[] = [],
    colours: number[] = [],
    uv: number[] = [];
  const lichen = new THREE.Color('#7d864b');
  const tint = new THREE.Color(),
    normal = new THREE.Vector3(),
    e = new THREE.Vector3();
  // [downslope centre, fractional run, half width, fractional length, crown height]
  const slabs = [
    [10.97, -0.15, 2.84, 0.51, 2.26],
    [11.52, 0.49, 2.37, 0.47, 1.54],
    [12.51, -0.6, 2.58, 0.43, 1.41],
    [13.28, -0.08, 2.76, 0.58, 1.72],
    [15.58, -0.78, 1.85, 0.31, 1.47],
    [15.72, 0.13, 2.02, 0.28, 1.28],
    [13.91, 0.53, 2.64, 0.47, 1.33],
    [16.7, 0.52, 1.07, 0.25, 0.56],
    [16.07, -0.28, 1.73, 0.38, 0.82],
  ];
  const rim = [
    [-0.98, -0.72],
    [-0.36, -1],
    [0.87, -0.88],
    [1, 0.34],
    [0.7, 0.95],
    [-0.81, 0.87],
  ];
  for (const [i, [side, run, span]] of cuttingBeds.entries()) {
    for (const [j, [toe, along, wide, long, raise]] of slabs.entries()) {
      const key = i * slabs.length + j,
        a = key * 2.39,
        drift = Math.cos(a);
      // The fracture map steps forward downhill. Reverse and dip the beds
      // independently so the two slopes don't repeat one another's profile.
      const sense = i % 3 === 1 ? -1 : 1;
      const x = toe + 0.53 * Math.sin(i * 3.57) + 0.21 * Math.sin(key * 8.33);
      const z = -run + sense * span * (along + 0.088 * Math.sin(a * 3.12));
      const breadth = wide * (0.988 + 0.125 * drift);
      const length = span * long * (1 + 0.17 * Math.cos(key * 5.7));
      const strike = 0.168 * Math.sin(i * 1.7) - 0.038;
      const crest = cuttingGround(x * side, z) + raise + 0.4 * drift + strike * (z + run) * 0.62;
      tint.setHex([0xbbb6aa, 0xa9a08c, 0x9e9d95, 0xc0b79c, 0xa8a397][(key + i) % 5]);
      const points: THREE.Vector3[] = [],
        shade: THREE.Color[] = [];
      for (const [m, [r, t]] of rim.entries()) {
        const cut = r + 0.16 * Math.sin(a + m * 11),
          runOffset = t + 0.119 * Math.cos(a + m * 5.8);
        const joint = (0.15 + 0.35 * drift) * runOffset;
        const edge = cut * breadth + joint;
        const depth = length * runOffset + cut * 0.54 * Math.sin(key * 7);
        const y =
          crest + strike * depth - (0.17 + 0.14 * drift) * edge + 0.26 * Math.sin(m * 2 + a);
        const X = side * (x + edge),
          Z = z + depth;
        const soil = cuttingGround(X, Z);
        const base = Math.min(y - 1.44, soil - 0.75);
        const lip = 0.284 + 0.57 * (0.5 + 0.5 * Math.sin(m * 5.17 + key));
        // The joint at the grass line stays damp; outer faces bleach in the light.
        const colour =
          0.5 +
          0.39 * THREE.MathUtils.smoothstep(y - lip - soil, 0.03, 2.2) +
          0.11 * Math.cos(m * 7 + a);
        points.push(
          new THREE.Vector3(X - side * edge * 0.14, base, Z - depth * 0.06),
          new THREE.Vector3(X + 0.1 * side * drift, y - lip, Z + 0.12 * drift),
          new THREE.Vector3(
            side * (x + edge * (0.768 + 0.106 * drift + 0.085 * Math.sin(m * 1.8 + key))),
            y,
            Z - depth * (0.165 + 0.06 * drift)
          )
        );
        const moss = THREE.MathUtils.smoothstep(
          0.58 * Math.sin(3 * i + m) + 0.4 * drift,
          -0.14,
          0.92
        );
        shade.push(
          tint.clone().multiplyScalar(0.134),
          tint.clone().multiplyScalar(colour * 0.73),
          tint
            .clone()
            .lerp(lichen, moss * 0.62)
            .multiplyScalar(0.75 + 0.54 * colour)
        );
      }
      // Include the broadest root flare and a margin for the tilted trunk.
      stoneFootprints.push(new THREE.Box3().setFromPoints(points).expandByScalar(0.89));
      for (const k of [0, 2]) {
        const centre = new THREE.Vector3();
        for (let m = 0; m < 6; m++) centre.add(points[m * 3 + k]);
        centre.divideScalar(6);
        centre.y += k === 2 ? 0.11 : -0.3;
        points.push(centre);
        shade.push(tint.clone().multiplyScalar(k ? 0.944 : 0.25));
      }
      const tri = (u: number, v: number, w: number) => {
        const ids = side === 1 ? [u, v, w] : [u, w, v];
        const a = points[ids[0]],
          b = points[ids[1]],
          c = points[ids[2]];
        // Dominant face projection avoids collapsing an edge-on chip to a line.
        normal.subVectors(b, a).cross(e.subVectors(c, a));
        const top = Math.abs(normal.y) > Math.max(Math.abs(normal.x), Math.abs(normal.z));
        for (const id of ids) {
          const q = points[id];
          vertices.push(q.x, q.y, q.z);
          colours.push(shade[id].r, shade[id].g, shade[id].b);
          uv.push(
            (top || Math.abs(normal.x) > Math.abs(normal.z) ? q.z : q.x) / 7.3,
            top ? q.x / 4.6 : (q.y - q.z * strike) / 4.6
          );
        }
      };
      for (let m = 0; m < 6; m++) {
        const a = 3 * m,
          b = 3 * ((m + 1) % 6);
        tri(18, a, b);
        tri(19, b + 2, a + 2);
        for (const k of [0, 1]) {
          tri(a + k, a + k + 1, b + k + 1);
          tri(a + k, b + k + 1, b + k);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
})();

// Root the compact oak stand on the actual hill mesh. It uses the existing
// instanced foliage pipeline, two draws for all thirteen trees per hill.
export const RAIL_TUNNEL_TREES: readonly TreeInstance[] = (() => {
  const bank = new THREE.Mesh(ROAD_TUNNEL_HILL, ROAD_TUNNEL_EARTH_MATERIAL);
  bank.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  return [
    [-12, -13],
    [2, -21],
    [12, -12],
    [-8, -38],
    [10, -36],
    [-15, -55],
    [1, -49],
    [13, -58],
    [-10, -73],
    [7, -73],
    // On the tail, where it still stands clear of the foothills.
    [-9, -98],
    [6, -104],
    [-2, -112],
  ].map(([x, z], index) => {
    ray.ray.origin.set(x, 40, z);
    const hit = ray.intersectObject(bank)[0];
    if (!hit) throw new Error('Road bank tree has no supporting ground');
    return {
      position: [x, hit.point.y - 0.015, z] as [number, number, number],
      scale: 0.85 + (index % 4) * 0.1,
      type: 'oak' as const,
    };
  });
})();

export const ROAD_TUNNEL_TREES: readonly TreeInstance[] = (() => {
  return [
    [-7, -13],
    [2, -21],
    [7, -12],
    [-7, -38],
    [7, -36],
    [-14, -51],
    [1, -49],
    [7, -58],
    [-7, -73],
    [7, -73],
    // On the tail, where it still stands clear of the foothills.
    [-6.9, -98],
    [6, -104],
    [-2, -112],
  ].map(([x, z], index) => {
    return {
      position: [x, cuttingGround(x, z) - 0.015, z] as [number, number, number],
      // Taller shelter trees along the crown, wind-cut oaks below the portal.
      scale: (z > -18 ? 1.03 : 1.42) + 0.32 * Math.sin(index * 4.31 + 0.27),
      type: 'oak' as const,
    };
  });
})();

// Leave glades between the older trees. Taper each stand to young trees at
// its edge and break up the straight ridge where the railway meets the hills.
export const CUTTING_TREES: readonly TreeInstance[] = (() => {
  const trees = [...ROAD_TUNNEL_TREES];
  const centres = [
    [-5, -17, 8],
    [4, -25, 10],
    [-5, -44, 10],
    [3, -58, 12],
    [4, -69, 10],
    [-4, -86, 11],
    [4, -98, 9],
    [-7, -112, 7],
    [-1, -34, 10],
    [12, -32, 6],
    [-11, -52, 6],
    [9, -63, 6],
  ];
  for (const [i, [cx, cz, radius]] of centres.entries()) {
    for (let j = 0; j < 21; j++) {
      const a = i * 0.71 + j * 2.4;
      const r = Math.sqrt((j + 0.6) / 21);
      const x = cx + Math.cos(a) * r * radius;
      const z = cz + Math.sin(a) * r * radius * 1.35;
      if (
        Math.abs(x) > 15.8 ||
        stoneFootprints.some(
          ({ min, max }) => x >= min.x && x <= max.x && z >= min.z && z <= max.z
        ) ||
        z > -10 ||
        trees.some(({ position: [u, , v] }) => (x - u) ** 2 + (z - v) ** 2 < 3.4 ** 2)
      )
        continue;
      const y = cuttingGround(x, z);
      if (
        y < 0.5 ||
        (Math.abs(x) < ROAD_TUNNEL_BORE.halfWidth + 0.4 && y < ROAD_TUNNEL_BORE.height + 2.3)
      )
        continue;
      const pine = (j + 3 * i) % 5 < 4;
      const size = 0.5 + 0.5 * Math.sin(i * 2.3 + j * 17.58);
      trees.push({
        position: [x, y - 0.035, z],
        type: pine ? 'pine' : 'oak',
        scale: pine ? 2.57 - r * 1.03 + size * 0.6 : 1.12 + size * 0.83,
      });
    }
  }
  return trees;
})();

// Sedimentary seams cut across neighboring blocks. The same broken bed
// height drives the pale lip, dark joint and its signed tangent gradient.
function cuttingStrata() {
  const n = 192;
  const colour = new Uint8Array(n * n * 4),
    normal = new Uint8Array(n * n * 4);
  const heights = new Float32Array(n * n);
  // Interpolate periodic layers in two axes. A sine of the linear buffer
  // index used to turn the grit into diagonal stripes across every face.
  function mottling(u: number, v: number, cols: number, rows: number) {
    const x = u * cols,
      y = v * rows,
      i = Math.floor(x),
      j = Math.floor(y);
    const t = THREE.MathUtils.smoothstep(x - i, 0, 1);
    const sample = (row: number) =>
      THREE.MathUtils.lerp(hash(i % cols, row % rows), hash((i + 1) % cols, row % rows), t);
    return THREE.MathUtils.lerp(sample(j), sample(j + 1), THREE.MathUtils.smoothstep(y - j, 0, 1));
  }
  for (let row = 0; row < n; row++)
    for (let col = 0; col < n; col++) {
      const k = row * n + col,
        u = col / n,
        v = row / n;
      const mineral = mottling(u, v, 7, 10),
        scuff = mottling(u, v, 21, 39),
        fleck = mottling(u, v, 56, 62);
      const grain = hash(col, row);
      const bed = 3 * v + 0.235 * mineral + 0.076 * scuff + 0.027 * fleck;
      const d = bed - Math.round(bed);
      const split = 1 - THREE.MathUtils.smoothstep(Math.abs(d), 0.004, 0.052 + 0.082 * scuff);
      const cross = 4 * u + v + 0.42 * mottling(u, v, 6, 7) + 0.09 * scuff;
      const fissure =
        (1 - THREE.MathUtils.smoothstep(Math.abs(cross - Math.round(cross)), 0, 0.071)) *
        THREE.MathUtils.smoothstep(mineral, 0.33, 0.74);
      const lip = (1 - THREE.MathUtils.smoothstep(Math.abs(d - 0.126), 0, 0.068)) * scuff;
      const joint = Math.max(split * (0.38 + 0.62 * mottling(u, v, 4, 6)), fissure);
      const iron = THREE.MathUtils.smoothstep(mineral * 0.59 + fleck * 0.41, 0.56, 0.85);
      heights[k] =
        0.52 * joint - 0.21 * lip + 0.35 * mineral - 0.24 * scuff + 0.16 * fleck + 0.084 * grain;
      const tone =
        135 +
        61 * mineral +
        39 * scuff +
        16 * fleck +
        21 * grain +
        42 * lip -
        joint * (77 + 32 * grain);
      colour[4 * k] = Math.min(255, tone + iron * 17);
      colour[4 * k + 1] = Math.min(255, tone + 3 - iron * 6);
      colour[4 * k + 2] = THREE.MathUtils.clamp(tone + 6 - iron * 24, 0, 255);
      colour[4 * k + 3] = 255;
    }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const dx = (heights[j * n + ((i + 1) % n)] - heights[j * n + ((i + n - 1) % n)]) * 0.74;
      const dy = (heights[((j + 1) % n) * n + i] - heights[((j + n - 1) % n) * n + i]) * 1.16;
      const scale = 127 / Math.sqrt(1 + dx * dx + dy * dy);
      normal[k * 4] = 128 + scale * dx;
      normal[k * 4 + 1] = 128 + scale * dy;
      normal[k * 4 + 2] = 128 + scale;
      normal[k * 4 + 3] = 255;
    }
  }
  return {
    map: createColorDataTexture(colour, n, n),
    normalMap: createLinearDataTexture(normal, n, n),
  };
}
const cuttingMaterial = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    ...cuttingStrata(),
    vertexColors: true,
    roughness: 0.93,
    envMapIntensity: 0.55,
  }),
  'masonry',
  {
    macroPeriod: 4.5,
    macro: 0.39,
    mesoPeriod: 0.45,
    meso: 0.24,
    reliefMetres: 0.018,
    grime: 0,
    edge: 0,
  }
);

// Planting sites retain their turf datum. The trunk is a disk rather than
// a point: seat its downhill edge too. Jitter is horizontal-position only.
const rootedCopse: TreeInstance[] = CUTTING_TREES.map((tree) => {
  const [x, y, z] = tree.position;
  const r =
    (tree.type === 'pine' ? 0.24 : 0.32) *
    (tree.scale ?? 1) *
    foliageJitter(tree.position).scaleJitter;
  const foot = Math.min(
    y,
    cuttingGround(x - r, z - r),
    cuttingGround(x - r, z + r),
    cuttingGround(x + r, z - r),
    cuttingGround(x + r, z + r)
  );
  return { ...tree, position: [x, foot - 0.008, z] };
});

export const TunnelCopse = () => (
  <>
    <InstancedTreeField trees={rootedCopse} />
    <mesh
      name="cutting-gritstone"
      geometry={CUTTING_STONE}
      material={cuttingMaterial}
      castShadow
      receiveShadow
      dispose={null}
    />
  </>
);

/** endFarm: the same trees and stone, set out over the whole hillside. */
const RidgeCopse: React.FC<{ ridge: number }> = ({ ridge }) => {
  const trees = useMemo(() => roadRidgeTrees(ridge), [ridge]);
  const crags = useMemo(() => setRoadCrags(CUTTING_STONE, cuttingGround, ridge), [ridge]);
  useEffect(() => () => crags.dispose(), [crags]);
  return (
    <>
      <InstancedTreeField trees={trees} />
      <mesh
        name="cutting-gritstone"
        geometry={crags}
        material={cuttingMaterial}
        castShadow
        receiveShadow
        dispose={null}
      />
    </>
  );
};

// The shared tarmac samplers repeat 25x25 over a normalized plane, which
// stretched this 10 x 110 m road 11:1. Match TruckBay's ROAD_TARMAC_MAP texel
// scale (4 x 28 over 10 x 120 m) so the portal joins without a scale jump.
const ROAD_TUNNEL_ROAD_LENGTH = ROAD_TUNNEL_DEPTH + 20;
const roadTunnelTarmac = PROCEDURAL_TEXTURES.tarmacColor.clone();
const roadTunnelTarmacRoughness = PROCEDURAL_TEXTURES.tarmacRoughness.clone();
const roadTunnelTarmacNormal = generateTarmacNormal(512).clone();
for (const texture of [roadTunnelTarmac, roadTunnelTarmacRoughness, roadTunnelTarmacNormal]) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(10 / 2.5, ROAD_TUNNEL_ROAD_LENGTH / (120 / 28));
  texture.anisotropy = Math.max(texture.anisotropy, 8);
}
roadTunnelTarmacNormal.repeat.multiplyScalar(TARMAC_NORMAL_PER_TILE);
export const ROAD_TUNNEL_ROAD_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: roadTunnelTarmac,
    normalMap: roadTunnelTarmacNormal,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughnessMap: roadTunnelTarmacRoughness,
    roughness: 1,
    metalness: 0,
  }),
  'paving',
  { lichen: 0, weatherWet: true }
);
const ROAD_TUNNEL_VOID_MATERIAL = new THREE.MeshBasicMaterial({ color: '#030405' });
const ROAD_TUNNEL_DRAIN_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({ color: '#596064', roughness: 0.82, metalness: 0.08 }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const METAL_CULVERT_RUST_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: PROCEDURAL_TEXTURES.rust,
  transparent: true,
  opacity: 0.6,
});
// Road paint is lit (see FactoryExterior's ROAD PAINT block): an unlit line
// would glow down the dark bore at night. Matches ROAD_PAINT_YELLOW.
// ART D16: the yellow goes when D16 is on for good.
const ROAD_TUNNEL_LINE_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#d9bb3f',
  roughness: 0.78,
  metalness: 0,
  emissive: '#151004',
  emissiveIntensity: 0.2,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
  polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
});
// The valley road's own white, carried through the bore. Matches ROAD_PAINT_WHITE.
const ROAD_TUNNEL_WHITE_LINE_MATERIAL = ROAD_TUNNEL_LINE_MATERIAL.clone();
ROAD_TUNNEL_WHITE_LINE_MATERIAL.color.set('#d8d4c8');
ROAD_TUNNEL_WHITE_LINE_MATERIAL.emissive.set('#141310');
// Soot-darkened lining. Lit, because it is matter; only the far void is unlit.
const ROAD_TUNNEL_LINING_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: '#34383b',
    roughness: 0.96,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0 }
);
const ROAD_TUNNEL_LINING_WALL = new THREE.BoxGeometry(
  0.3,
  ROAD_TUNNEL_BORE.height,
  ROAD_TUNNEL_DEPTH
);
const ROAD_TUNNEL_SOFFIT = new THREE.BoxGeometry(
  ROAD_TUNNEL_BORE.halfWidth * 2,
  0.3,
  ROAD_TUNNEL_DEPTH
);
// Square concrete portal, standing 1.5 m proud of the hill face. The shared
// concrete map is 1 m per tile at metre UVs, which read as a grid of blocks;
// a 3 m tile reads as cast panels.
const roadTunnelConcrete = PROCEDURAL_TEXTURES.concreteColor.clone();
const roadTunnelConcreteRoughness = PROCEDURAL_TEXTURES.concreteRoughness.clone();
for (const texture of [roadTunnelConcrete, roadTunnelConcreteRoughness]) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1 / 3, 1 / 3);
}
const ROAD_TUNNEL_PORTAL_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: '#dfe1d9',
    map: roadTunnelConcrete,
    roughnessMap: roadTunnelConcreteRoughness,
    roughness: 0.8,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0.14, grime: 0.3, grimeHeight: 1.0, weatherWet: true }
);
const ROAD_TUNNEL_COPING_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: '#eaeae2',
    map: roadTunnelConcrete,
    roughnessMap: roadTunnelConcreteRoughness,
    roughness: 0.78,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const ROAD_TUNNEL_STEEL_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#2b3238',
  roughness: 0.42,
  metalness: 0.25,
  envMapIntensity: 1.05,
});
const ROAD_TUNNEL_BOLT_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#8f98a0',
  roughness: 0.28,
  metalness: 0.78,
  envMapIntensity: 1.05,
});

function createRoadTunnelHazardTexture(horizontal: boolean): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = horizontal ? 512 : 128;
  canvas.height = horizontal ? 64 : 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#d9a520';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#1d2226';
  const step = horizontal ? 48 : 56;
  ctx.beginPath();
  for (let i = -canvas.height; i < canvas.width + canvas.height; i += step * 2) {
    if (horizontal) {
      ctx.moveTo(i, 0);
      ctx.lineTo(i + step, 0);
      ctx.lineTo(i + step - canvas.height, canvas.height);
      ctx.lineTo(i - canvas.height, canvas.height);
    } else {
      ctx.moveTo(0, i);
      ctx.lineTo(canvas.width, i - canvas.width * 0.65);
      ctx.lineTo(canvas.width, i - canvas.width * 0.65 + step);
      ctx.lineTo(0, i + step);
    }
    ctx.closePath();
  }
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 24, 28, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createRoadTunnelHeadroomTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#e8e5d8';
  ctx.fillRect(0, 0, 512, 144);
  ctx.fillStyle = '#d9a520';
  ctx.fillRect(8, 8, 496, 128);
  ctx.fillStyle = '#1b2024';
  ctx.fillRect(18, 18, 476, 108);
  ctx.fillStyle = '#e8e5d8';
  ctx.fillRect(26, 26, 460, 92);
  ctx.fillStyle = '#171c20';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 28px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('MAX HEADROOM', 256, 52);
  ctx.font = '800 44px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('4.8 m', 256, 95);
  // Upward/downward UK clearance triangles on left and right
  for (const cx of [68, 444]) {
    ctx.beginPath();
    ctx.moveTo(cx, 38);
    ctx.lineTo(cx - 18, 66);
    ctx.lineTo(cx + 18, 66);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx, 106);
    ctx.lineTo(cx - 18, 78);
    ctx.lineTo(cx + 18, 78);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const ROAD_TUNNEL_CHEVRON_H_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: createRoadTunnelHazardTexture(true),
  roughness: 0.36,
  metalness: 0.04,
  envMapIntensity: 1.05,
});
const ROAD_TUNNEL_CHEVRON_V_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: createRoadTunnelHazardTexture(false),
  roughness: 0.36,
  metalness: 0.04,
  envMapIntensity: 1.05,
});
const ROAD_TUNNEL_SIGN_TEXTURE = createRoadTunnelHeadroomTexture();
const ROAD_TUNNEL_SIGN_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: ROAD_TUNNEL_SIGN_TEXTURE,
  emissive: '#f5ecd2',
  emissiveMap: ROAD_TUNNEL_SIGN_TEXTURE,
  emissiveIntensity: 0,
  roughness: 0.34,
  metalness: 0.04,
  envMapIntensity: 1.05,
});
const ROAD_TUNNEL_SIGN_HOOD = new THREE.BoxGeometry(3.2, 0.12, 0.24);
const ROAD_TUNNEL_SIGN_LAMP_STRIP = new THREE.BoxGeometry(2.9, 0.03, 0.08);
const ROAD_TUNNEL_UNBATCHED = { noStaticBatch: true } as const;

const ROAD_TUNNEL_POST = createMetricBox(3, ROAD_TUNNEL_BORE.height, 3);
const ROAD_TUNNEL_PLINTH = createMetricBox(3.26, 0.54, 3.26);
const ROAD_TUNNEL_HEADWALL = createMetricBox(18, 2.6, 3);
const ROAD_TUNNEL_CORNICE = createMetricBox(18.42, 0.24, 3.32);
const ROAD_TUNNEL_COPING = createMetricBox(18.8, 0.48, 3.55);
const ROAD_TUNNEL_REVEAL = createMetricBox(12.6, 0.36, 0.42);
const ROAD_TUNNEL_WING_CAP = createMetricBox(6.82, 0.24, 1.54);
const ROAD_TUNNEL_CRASH_KERB = createMetricBox(0.42, 0.34, 5.2);
/**
 * ART endFarm: the crash kerb that stood on the walkway, and broke off inside, goes when endFarm
 * is on for good. The walkway comes out to the approach kerb's end and drops to the ground there.
 */
const WALKWAY_OUT = artOn('endFarm') ? 1.7 : 0;
const WALKWAY_RAMP = (() => {
  const ramp = createMetricBox(0.58, WALKWAY_HEIGHT, 0.8);
  ramp.translate(0, WALKWAY_HEIGHT / 2, 0.4);
  const at = ramp.getAttribute('position');
  for (let i = 0; i < at.count; i++) if (at.getZ(i) > 0.4) at.setY(i, Math.min(at.getY(i), 0.01));
  ramp.computeVertexNormals();
  return ramp;
})();
const ROAD_TUNNEL_GANTRY_BEAM = new THREE.BoxGeometry(12.8, 0.32, 0.24);
const ROAD_TUNNEL_GANTRY_CHEVRON = new THREE.PlaneGeometry(12.1, 0.26);
const ROAD_TUNNEL_GANTRY_BRACKET = new THREE.BoxGeometry(0.42, 0.72, 0.28);
const ROAD_TUNNEL_SIGN_BACK = new THREE.BoxGeometry(3.72, 1.04, 0.09);
const ROAD_TUNNEL_SIGN_FACE = new THREE.PlaneGeometry(3.6, 0.94);
const ROAD_TUNNEL_PIER_BACK = new THREE.BoxGeometry(0.5, 2.04, 0.08);
const ROAD_TUNNEL_PIER_CHEVRON = new THREE.PlaneGeometry(0.44, 1.96);
const ROAD_TUNNEL_LUMINAIRE_HOOD = new THREE.BoxGeometry(1.28, 0.16, 0.34);
const ROAD_TUNNEL_LUMINAIRE_VISOR = new THREE.BoxGeometry(1.28, 0.18, 0.04);
const ROAD_TUNNEL_BEACON_HOUSING = new THREE.BoxGeometry(0.44, 0.44, 0.26);
const ROAD_TUNNEL_BEACON_VISOR = new THREE.BoxGeometry(0.48, 0.06, 0.34);
const ROAD_TUNNEL_BEACON_LENS = new THREE.BoxGeometry(0.32, 0.28, 0.05);
const ROAD_TUNNEL_BOLT_GEO = new THREE.CylinderGeometry(0.032, 0.032, 0.05, 6);
/** Battered concrete wing-wall stepping down from portal shoulder into the earth cutting. */
function createRoadTunnelWingWallGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.5);
  shape.lineTo(4.6, -0.5);
  shape.lineTo(4.6, 1.4);
  shape.lineTo(0, 6.2);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 1.35,
    steps: 1,
    bevelEnabled: true,
    bevelSize: 0.08,
    bevelThickness: 0.08,
    bevelSegments: 1,
  });
  geometry.translate(0, 0, -0.675);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
const ROAD_TUNNEL_WING_WALL = createRoadTunnelWingWallGeometry();
const ROAD_TUNNEL_LENS_GEOMETRY = new THREE.BoxGeometry(1.1, 0.22, 0.18);

/**
 * Drainage Culvert - precast concrete pipe for water drainage
 *
 * The two farm culverts are placed at radius 0.6 inside a root group of scale
 * 1, so this is a 1.2 m pipe standing at walking distance, and both are buried
 * to their axis (y = -0.3). A low earth roof covers the formerly exposed
 * 120-degree crown arc. Open headwalls frame the retained rings and back-facing
 * liner, leaving the passage clear without cutting new terrain or routes.
 *
 * The barrel's local +y end lands at world -x once rotated, so the two end
 * rings are mirrored about Z to face their own mouths.
 */
export const TUNNEL_SHARED_GEOS = {
  box: new THREE.BoxGeometry(1, 1, 1),
  plane: new THREE.PlaneGeometry(1, 1),
};

const DrainageCulvert: React.FC<TunnelProps> = React.memo(
  ({ position, rotation = 0, length = 5, radius = 0.8 }) => {
    const waterRef = useRef<THREE.Mesh>(null);
    const targetWaterHeightRef = useRef(-radius * 0.52);

    useEffect(() => {
      const updateTarget = (state: ReturnType<typeof useGameSimulationStore.getState>): void => {
        const atmosphere = sampleAtmosphere(
          state.gameDay,
          state.gameTime,
          state.weather,
          _culvertAtmosphere
        );
        targetWaterHeightRef.current = getCulvertWaterHeight(
          radius,
          atmosphere.wetness,
          atmosphere.precipitation
        );
      };
      updateTarget(useGameSimulationStore.getState());
      return useGameSimulationStore.subscribe(updateTarget);
    }, [radius]);

    useFrame((_, delta) => {
      if (!waterRef.current) return;
      if (!useGameSimulationStore.getState().isTabVisible) return;
      updateCulvertWater(waterRef.current, radius, targetWaterHeightRef.current, delta);
    });

    return (
      <group
        name={`drainage-culvert-${position[0]}-${position[2]}`}
        position={position}
        rotation={[0, rotation, 0]}
      >
        <mesh
          name="culvert-earth-cover"
          geometry={CULVERT_BANK}
          material={CULVERT_BANK_MATERIAL}
          scale={[length, radius, radius]}
          castShadow
          receiveShadow
        />
        {/* Jointed precast barrel, now seated beneath the earth roof */}
        <GeneratedSurfaceMesh
          asset="drainagePipeUnit"
          material={TUNNEL_MATERIALS.concrete}
          geometry={DRAINAGE_PIPE}
          rotation={[0, 0, Math.PI / 2]}
          scale={[radius, length, radius]}
          castShadow
          receiveShadow
        />

        {/* A dark back-facing liner makes the pipe read as a hollow bore from
            either mouth instead of a one-sided white shell. */}
        <mesh
          geometry={CULVERT_BORE}
          material={CULVERT_BORE_MATERIAL}
          rotation={[0, 0, Math.PI / 2]}
          scale={[radius, Math.max(0.1, length - radius * 0.25), radius]}
        />

        {/* Flared end sections, each facing out of its own mouth */}
        <mesh
          geometry={CULVERT_END_RING}
          position={[-length / 2, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          scale={[radius, radius, radius]}
        >
          <primitive object={TUNNEL_MATERIALS.concrete} attach="material" dispose={null} />
        </mesh>
        <mesh
          geometry={CULVERT_END_RING}
          position={[length / 2, 0, 0]}
          rotation={[0, 0, -Math.PI / 2]}
          scale={[radius, radius, radius]}
        >
          <primitive object={TUNNEL_MATERIALS.concrete} attach="material" dispose={null} />
        </mesh>

        {/* Cast headwalls, angled wing walls, and splash aprons give each mouth
            a believable load path into the embankment. */}
        {[-1, 1].map((end) => (
          <group key={`headwall-${end}`} position={[end * (length / 2 + radius * 0.13), 0, 0]}>
            <mesh
              geometry={CULVERT_HEADWALL}
              scale={[radius, radius, radius]}
              castShadow
              receiveShadow
            >
              <primitive object={TUNNEL_MATERIALS.concrete} attach="material" dispose={null} />
            </mesh>
            {[-1, 1].map((side) => (
              <mesh
                key={`wing-${side}`}
                position={[end * radius * 0.24, -radius * 0.1, side * radius * 1.2]}
                rotation={[0, side * end * 0.28, 0]}
                castShadow
                receiveShadow
                scale={[radius * 0.18, radius * 1.25, radius * 0.75]}
              >
                <primitive object={TUNNEL_SHARED_GEOS.box} attach="geometry" dispose={null} />
                <primitive object={TUNNEL_MATERIALS.concrete} attach="material" dispose={null} />
              </mesh>
            ))}
            <mesh
              position={[end * radius * 0.58, -radius * 0.69, 0]}
              receiveShadow
              scale={[radius * 1.2, radius * 0.1, radius * 2.55]}
            >
              <primitive object={TUNNEL_SHARED_GEOS.box} attach="geometry" dispose={null} />
              <primitive object={TUNNEL_MATERIALS.concrete} attach="material" dispose={null} />
            </mesh>
            {CULVERT_RIPRAP_OFFSETS.map(([x, y, z, scale], index) => (
              <mesh
                key={`riprap-${index}`}
                geometry={CULVERT_RIPRAP}
                material={CULVERT_RIPRAP_MATERIAL}
                position={[end * radius * x, radius * y, radius * z]}
                scale={[radius * scale * 1.35, radius * scale, radius * scale]}
                rotation={[index * 0.31, index * 0.67, index * 0.19]}
                castShadow
              />
            ))}
          </group>
        ))}

        {/* Water surface inside */}
        <mesh
          ref={waterRef}
          geometry={CULVERT_WATER}
          position={[0, -radius * 0.52, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[length, getCulvertWaterWidth(radius, -radius * 0.52), 1]}
          userData={{ noStaticBatch: true, dynamic: true }}
        >
          <primitive object={TUNNEL_MATERIALS.water} attach="material" dispose={null} />
        </mesh>
      </group>
    );
  }
);
DrainageCulvert.displayName = 'DrainageCulvert';

/**
 * Brick Tunnel - arched tunnel for roads or walkways
 *
 * The barrel now runs along Z, with the side walls and the mouth keystones,
 * instead of across them. The walls are set to the arch ring's own radii -
 * inner face on the intrados, outer face on the archivolt - so the ring, the
 * wall and the springing are one plane rather than three near-misses, and the
 * lathe's open phi ends sit on the wall tops where nothing can see them.
 *
 * The keystones used to float 0.75 m below the crown at the side of the barrel.
 * They now sit ON the soffit crown, project 0.12 m above the ring and 0.105 m
 * out of the mouth face, which is what a keystone does.
 */
export const BrickTunnel: React.FC<TunnelProps & { width?: number; height?: number }> = React.memo(
  ({ position, rotation = 0, length = 6, width = 3, height = 2.5 }) => {
    const half = width / 2;
    const wallThickness = half * 0.16667; // spans intrados to archivolt
    const keyW = width * 0.15;
    const keyH = width * 0.1233;
    const keyD = length * 0.0667;
    const soffitCrown = height * 0.5 + half * ARCH_INTRADOS;

    return (
      <group position={position} rotation={[0, rotation, 0]}>
        {/* Hollow voussoir arch, springing at the wall tops */}
        <mesh
          geometry={BRICK_ARCH}
          position={[0, height * 0.5, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[half, length, half]}
          castShadow
          receiveShadow
        >
          <primitive object={TUNNEL_MATERIALS.brick} attach="material" dispose={null} />
        </mesh>

        {/* Side walls - inner face on the intrados, outer on the archivolt */}
        {[-1, 1].map((side) => (
          <mesh
            key={`wall-${side}`}
            position={[side * half * 0.91667, height * 0.25, 0]}
            castShadow
            receiveShadow
            scale={[wallThickness, height * 0.5, length]}
          >
            <primitive object={TUNNEL_SHARED_GEOS.box} attach="geometry" dispose={null} />
            <primitive object={TUNNEL_MATERIALS.brick} attach="material" dispose={null} />
          </mesh>
        ))}

        {/* Keystone crowning each mouth */}
        {[-1, 1].map((side) => (
          <mesh
            key={`keystone-${side}`}
            position={[0, soffitCrown + keyH / 2, side * (length / 2 + length * 0.0175 - keyD / 2)]}
            scale={[keyW, keyH, keyD]}
          >
            <primitive object={TUNNEL_SHARED_GEOS.box} attach="geometry" dispose={null} />
            <primitive object={TUNNEL_MATERIALS.brick} attach="material" dispose={null} />
          </mesh>
        ))}
      </group>
    );
  }
);
BrickTunnel.displayName = 'BrickTunnel';

const ROAD_TUNNEL_PORTAL_CRAFT_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'road-tunnel-portal-craft',
    vertexColors: true,
    roughness: 0.56,
    metalness: 0,
  }),
  'painted',
  { weatherWet: true }
);

const ROAD_TUNNEL_LANE_GREEN_MATERIAL = new THREE.MeshBasicMaterial({
  name: 'road-tunnel-lane-green',
  color: '#2be06c',
});

function createRoadTunnelPortalCraftGeometries(): {
  craft: THREE.BufferGeometry;
  laneArrows: THREE.BufferGeometry;
  approachLenses: THREE.BufferGeometry;
} {
  const craftParts: THREE.BufferGeometry[] = [];
  const arrowParts: THREE.BufferGeometry[] = [];
  const lensParts: THREE.BufferGeometry[] = [];
  const pushTinted = (geom: THREE.BufferGeometry, hex: string) => {
    const normalized = geom.index ? geom.toNonIndexed() : geom;
    if (normalized !== geom) geom.dispose();
    const c = new THREE.Color(hex);
    const pos = normalized.getAttribute('position');
    const arr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    normalized.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    craftParts.push(normalized);
  };
  const addBox = (pos: [number, number, number], size: [number, number, number], hex: string) => {
    pushTinted(new THREE.BoxGeometry(...size).translate(...pos), hex);
  };

  const galvRail = '#9ba5ad';
  const postSteel = '#525c64';
  const darkHousing = '#1e252b';
  const sosOrange = '#d4581e';
  const sosFrame = '#2c343a';
  const sosGlass = '#c8d6df';
  const delineatorWhite = '#e8ecef';
  const delineatorRed = '#c6362b';
  const concretePad = '#7d8387';
  const kerbStone = '#6f7579';
  const grateIron = '#252b30';
  const signBlue = '#1c4d7a';
  const signAmber = '#d49a24';
  const shrubDark = '#344928';
  const shrubMid = '#445b31';
  const shrubDeep = '#293b20';

  const { halfWidth, height } = ROAD_TUNNEL_BORE;
  const roadHalf = ROAD_TUNNEL_ROAD.width / 2;

  // Twin galvanized W-beam highway approach guardrails flanking both verges (z = 1.8..13.2).
  for (const side of [-1, 1]) {
    const gx = side * (roadHalf + 0.72);
    // Upper and lower W-beam ribs + recessed center channel for authentic corrugated profile.
    addBox([gx, 0.72, 7.5], [0.09, 0.11, 11.4], galvRail);
    addBox([gx, 0.54, 7.5], [0.09, 0.11, 11.4], galvRail);
    addBox([gx + side * 0.02, 0.63, 7.5], [0.06, 0.09, 11.4], '#7c868e');
    // Flared terminal fish-tail nose at outer end (z = 13.35).
    addBox([gx + side * 0.06, 0.63, 13.35], [0.14, 0.3, 0.32], galvRail);
    // Six bolted steel I-posts + retro-reflective road delineator markers.
    for (const pz of [2.4, 4.6, 6.8, 9.0, 11.2, 13.0]) {
      addBox([gx + side * 0.07, 0.44, pz], [0.1, 0.88, 0.1], postSteel);
      addBox([gx + side * 0.07, 0.03, pz], [0.22, 0.06, 0.22], postSteel);
      addBox(
        [gx - side * 0.01, 0.84, pz],
        [0.05, 0.12, 0.09],
        side > 0 ? delineatorRed : delineatorWhite
      );
    }

    // Precast concrete approach kerbs & cast-iron storm-drain catch-basin grates along road shoulder.
    addBox([side * (roadHalf + 0.18), 0.1, 8.6], [0.28, 0.16, 13.8], kerbStone);
    for (const gz of [4.2, 8.6, 13.0]) {
      // ART endFarm: let into the road; the first of each pair, a plate laid on it, goes when it is on for good.
      const sunk = artOn('endFarm') ? 0.022 : 0;
      addBox([side * (roadHalf - 0.18), 0.082 - sunk, gz], [0.36, 0.03, 0.72], grateIron);
      for (let slot = -2; slot <= 2; slot += 1) {
        addBox(
          [side * (roadHalf - 0.18), 0.098 - sunk, gz + slot * 0.12],
          [0.3, 0.014, 0.035],
          postSteel
        );
      }
    }

    // Twin high-mast highway approach streetlamps with curved dark-steel outreach arms (z = 16.4).
    const lx = side * 8.45;
    const lz = 16.4;
    const lampColumn = '#434c54';
    addBox([lx, 0.16, lz], [0.46, 0.32, 0.46], kerbStone);
    pushTinted(new THREE.CylinderGeometry(0.08, 0.13, 5.85, 8).translate(lx, 3.22, lz), lampColumn);
    // Inspection door plate on lower column.
    addBox([lx - side * 0.11, 1.08, lz], [0.04, 0.56, 0.16], darkHousing);
    // Swept outreach bracket arm reaching inward toward the carriageway shoulder.
    const armMidX = lx - side * 0.92;
    const armTipX = lx - side * 1.82;
    pushTinted(
      new THREE.CylinderGeometry(0.048, 0.064, 1.94, 8)
        .rotateZ(side * 1.38)
        .translate(armMidX, 6.26, lz),
      lampColumn
    );
    // Aerodynamic dark-slate LED cobra luminaire head & dusk lens.
    addBox([armTipX, 6.42, lz], [0.76, 0.14, 0.32], darkHousing);
    addBox([armTipX - side * 0.08, 6.48, lz], [0.56, 0.06, 0.24], postSteel);
    lensParts.push(new THREE.BoxGeometry(0.56, 0.045, 0.22).translate(armTipX, 6.34, lz));

    // Roadside verge delineator chevron posts guiding traffic beyond guardrail (z = 15.2..20.4).
    for (const dz of [15.2, 17.8, 20.4]) {
      const dx = side * 6.55;
      addBox([dx, 0.48, dz], [0.1, 0.96, 0.07], '#cfd6db');
      addBox([dx, 0.78, dz + 0.04], [0.1, 0.18, 0.02], darkHousing);
      addBox([dx, 0.78, dz + 0.052], [0.065, 0.1, 0.015], side > 0 ? delineatorRed : signAmber);
    }

    // ART endFarm: these lumps go when endFarm is on for good; the plants are `exterior/tunnelVerge.ts`.
    if (artOn('endFarm')) continue;
    // Layered faceted roadside embankment gorse/scrub clusters & weathered verge boulders
    // softening the earth cutting skirt without smooth spheres.
    for (const [ox, oz, sc] of [
      [10.4, 6.6, 1.05],
      [11.4, 8.8, 0.94],
      [9.9, 10.9, 0.88],
      [10.9, 13.9, 0.98],
      [10.1, 16.5, 0.85],
    ] as const) {
      pushTinted(
        new THREE.DodecahedronGeometry(0.46 * sc, 0)
          .scale(1.25, 0.74, 1.12)
          .translate(side * ox, 0.28 * sc, oz),
        shrubDark
      );
      pushTinted(
        new THREE.DodecahedronGeometry(0.36 * sc, 0)
          .scale(1.15, 0.82, 1.05)
          .translate(side * (ox + 0.32), 0.32 * sc, oz - 0.22),
        shrubMid
      );
      pushTinted(
        new THREE.DodecahedronGeometry(0.3 * sc, 0)
          .scale(1.1, 0.68, 1.0)
          .translate(side * (ox - 0.34), 0.22 * sc, oz + 0.28),
        shrubDeep
      );
      // Weathered stone drainage boulder tucked into the embankment toe
      pushTinted(
        new THREE.DodecahedronGeometry(0.24 * sc, 0)
          .scale(1.2, 0.62, 0.95)
          .translate(side * (ox - 0.56), 0.12 * sc, oz - 0.14),
        kerbStone
      );
    }
  }

  // Tunnel Ventilation & SCADA Control Cabinet Layby on the outer right verge (local -X, z = 6.2).
  const vx = -8.95;
  const vz = 6.2;
  addBox([vx, 0.07, vz], [2.45, 0.14, 1.75], concretePad);
  addBox([vx, 1.0, vz - 0.12], [1.52, 1.72, 0.74], '#535d65');
  addBox([vx, 1.9, vz - 0.08], [1.66, 0.1, 0.88], darkHousing);
  // Twin recessed switchgear doors, dark ventilation louvers & high-voltage warning badge.
  for (const dx of [-0.36, 0.36] as const) {
    addBox([vx + dx, 1.02, vz + 0.26], [0.64, 1.48, 0.03], '#677179');
    for (let lv = 0; lv < 4; lv += 1) {
      addBox([vx + dx, 0.56 + lv * 0.1, vz + 0.28], [0.46, 0.04, 0.02], darkHousing);
    }
    addBox([vx + dx + (dx < 0 ? 0.24 : -0.24), 1.05, vz + 0.29], [0.04, 0.18, 0.04], darkHousing);
  }
  addBox([vx - 0.36, 1.44, vz + 0.285], [0.22, 0.2, 0.015], signAmber);
  // Galvanized feeder duct riser entering concrete layby pad & corner safety bollards.
  pushTinted(
    new THREE.CylinderGeometry(0.055, 0.055, 1.35, 8).translate(vx + 0.92, 0.82, vz - 0.25),
    postSteel
  );
  for (const bx of [-0.95, 0.95] as const) {
    pushTinted(
      new THREE.CylinderGeometry(0.075, 0.085, 0.86, 8).translate(vx + bx, 0.57, vz + 0.64),
      signAmber
    );
    pushTinted(
      new THREE.CylinderGeometry(0.078, 0.078, 0.16, 8).translate(vx + bx, 0.82, vz + 0.64),
      darkHousing
    );
  }

  // Twin UK Highway Regulatory Portal Approach Signposts (speed limit + tunnel lights-on & exit board).
  // Inbound verge (-X, z = 15.8): red-ringed 40 circular sign + rectangular TUNNEL LIGHTS ON plate.
  const s1x = -7.65;
  const s1z = 15.8;
  addBox([s1x, 0.07, s1z], [0.36, 0.14, 0.36], kerbStone);
  pushTinted(
    new THREE.CylinderGeometry(0.048, 0.052, 2.78, 8).translate(s1x, 1.52, s1z),
    darkHousing
  );
  pushTinted(
    new THREE.CylinderGeometry(0.46, 0.46, 0.04, 20)
      .rotateX(Math.PI / 2)
      .translate(s1x, 2.52, s1z + 0.055),
    delineatorRed
  );
  pushTinted(
    new THREE.CylinderGeometry(0.35, 0.35, 0.048, 20)
      .rotateX(Math.PI / 2)
      .translate(s1x, 2.52, s1z + 0.06),
    delineatorWhite
  );
  addBox([s1x, 1.72, s1z + 0.055], [0.96, 0.54, 0.04], signBlue);
  addBox([s1x, 1.72, s1z + 0.078], [0.84, 0.42, 0.015], delineatorWhite);

  // Opposite verge (+X, z = 19.6, set cleanly onto the sunlit grass shoulder clear of bore silhouette).
  const s2x = 8.15;
  const s2z = 19.6;
  for (const dx of [-0.52, 0.52] as const) {
    addBox([s2x + dx, 0.07, s2z], [0.3, 0.14, 0.3], kerbStone);
    pushTinted(
      new THREE.CylinderGeometry(0.045, 0.048, 2.46, 8).translate(s2x + dx, 1.36, s2z),
      darkHousing
    );
  }
  addBox([s2x, 2.08, s2z + 0.05], [1.46, 0.86, 0.05], signBlue);
  addBox([s2x, 2.08, s2z + 0.08], [1.34, 0.74, 0.016], '#dce2e6');

  // Twin overhead hooded LED lane-control portal signal housings flanking MAX HEADROOM sign.
  for (const side of [-1, 1]) {
    const sx = side * 2.85;
    const sy = height + 1.15;
    const sz = 1.62;
    addBox([sx, sy, sz], [0.76, 0.76, 0.28], darkHousing);
    addBox([sx, sy + 0.39, sz + 0.12], [0.8, 0.06, 0.38], postSteel);
    addBox([sx - 0.39, sy + 0.06, sz + 0.09], [0.05, 0.62, 0.32], postSteel);
    addBox([sx + 0.39, sy + 0.06, sz + 0.09], [0.05, 0.62, 0.32], postSteel);
    // Glowing green downward open-lane arrow (shaft + V-head) proud of housing face.
    arrowParts.push(new THREE.BoxGeometry(0.11, 0.34, 0.025).translate(sx, sy + 0.06, sz + 0.15));
    arrowParts.push(
      new THREE.BoxGeometry(0.11, 0.24, 0.025)
        .rotateZ(0.75)
        .translate(sx - 0.08, sy - 0.11, sz + 0.15)
    );
    arrowParts.push(
      new THREE.BoxGeometry(0.11, 0.24, 0.025)
        .rotateZ(-0.75)
        .translate(sx + 0.08, sy - 0.11, sz + 0.15)
    );
  }

  // High-visibility safety-orange roadside SOS emergency telephone cabinet on right concrete pier.
  const ex = halfWidth + 1.58;
  const ez = 1.64;
  addBox([ex, 1.14, ez], [0.58, 1.12, 0.34], sosOrange);
  addBox([ex, 1.72, ez + 0.04], [0.64, 0.07, 0.42], sosFrame);
  addBox([ex, 1.32, ez + 0.178], [0.42, 0.44, 0.02], sosFrame);
  addBox([ex, 1.32, ez + 0.192], [0.35, 0.37, 0.012], sosGlass);
  addBox([ex, 0.86, ez + 0.175], [0.42, 0.26, 0.02], '#b54614');
  // Galvanized conduit riser running from cabinet top to portal pier.
  pushTinted(
    new THREE.CylinderGeometry(0.028, 0.028, 1.15, 8).translate(ex + 0.14, 2.3, ez - 0.04),
    galvRail
  );

  // Wave CA Portal Safety & Embankment Craft:
  // 1. Red Emergency Dry-Riser Fire-Hydrant & Hose-Reel Cabinet with protective yellow crash hoop (`+X`, clear of SOS phone)
  const fhx = halfWidth + 3.05;
  const fhz = 2.68;
  addBox([fhx, 0.06, fhz], [1.45, 0.12, 1.1], concretePad);
  addBox([fhx - 0.18, 0.72, fhz - 0.1], [0.68, 1.2, 0.44], delineatorRed);
  addBox([fhx - 0.18, 1.35, fhz - 0.08], [0.74, 0.06, 0.5], darkHousing);
  addBox([fhx - 0.18, 0.86, fhz + 0.13], [0.46, 0.44, 0.02], delineatorWhite);
  addBox([fhx - 0.18, 0.94, fhz + 0.145], [0.34, 0.1, 0.015], delineatorRed);
  // Galvanized dry-riser standpipe & brass hydrant valve beside hose cabinet
  pushTinted(
    new THREE.CylinderGeometry(0.07, 0.08, 0.92, 10).translate(fhx + 0.42, 0.58, fhz - 0.08),
    delineatorRed
  );
  pushTinted(
    new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10).translate(fhx + 0.42, 1.06, fhz - 0.08),
    signAmber
  );
  // Protective safety-yellow tubular crash hoop guarding the fire point
  for (const dx of [-0.58, 0.58] as const) {
    pushTinted(
      new THREE.CylinderGeometry(0.045, 0.048, 0.72, 8).translate(fhx + dx, 0.44, fhz + 0.42),
      signAmber
    );
  }
  addBox([fhx, 0.78, fhz + 0.42], [1.22, 0.08, 0.08], signAmber);

  // 2. Twin Overhead Portal-Cornice Dusk Floodlight Projectors illuminating the headroom gantry & approach tarmac
  for (const side of [-1, 1] as const) {
    const flx = side * (halfWidth - 0.55);
    const fly = height + 2.26;
    const flz = 1.66;
    addBox([flx, fly, flz - 0.08], [0.16, 0.16, 0.24], darkHousing);
    addBox([flx, fly - 0.06, flz + 0.14], [0.68, 0.2, 0.26], darkHousing);
    addBox([flx, fly + 0.05, flz + 0.18], [0.72, 0.04, 0.3], postSteel);
    lensParts.push(new THREE.BoxGeometry(0.56, 0.08, 0.16).translate(flx, fly - 0.16, flz + 0.16));
  }

  // 3. Lush Layered Hillside Embankment Gorse, Heather, Ferns & Mossy Fieldstones anchoring both wing-wall slopes
  const gorseGold = '#d8a628';
  const heatherViolet = '#7b5f9e';
  const fernMid = '#4c6e34';
  for (const side of [-1, 1] as const) {
    // All embankment gorse/heather/boulder clusters seat solidly on the ground plane (y = 0.22..0.34, zero floating shrubs)
    const slopeBeds: readonly [number, number, number, number][] = [
      [halfWidth + 4.4, 0.28, 3.2, 1.08],
      [halfWidth + 5.7, 0.26, 4.6, 1.04],
      [halfWidth + 6.9, 0.26, 5.8, 1.12],
      [halfWidth + 5.0, 0.26, 7.6, 1.06],
      [halfWidth + 6.5, 0.24, 8.8, 1.02],
      [halfWidth + 7.8, 0.24, 7.4, 1.08],
      [halfWidth + 4.8, 0.24, 11.4, 0.96],
      [halfWidth + 6.3, 0.24, 12.2, 1.02],
    ];
    if (artOn('endFarm')) continue;
    slopeBeds.forEach(([ox, oy, oz, sc], bi) => {
      pushTinted(
        new THREE.DodecahedronGeometry(0.52 * sc, 0)
          .scale(1.28, 0.72, 1.15)
          .rotateY(bi * 0.9 + side)
          .translate(side * ox, oy, oz),
        bi % 3 === 0 ? shrubDark : bi % 3 === 1 ? shrubMid : fernMid
      );
      pushTinted(
        new THREE.DodecahedronGeometry(0.36 * sc, 0)
          .scale(1.18, 0.82, 1.05)
          .rotateY(bi * 1.3)
          .translate(side * (ox + 0.42), oy + 0.22 * sc, oz - 0.24),
        bi % 2 === 0 ? shrubMid : shrubDeep
      );
      // Golden gorse blossom or violet hillside heather tufts
      if (bi % 2 === 0) {
        pushTinted(
          new THREE.DodecahedronGeometry(0.14 * sc, 0).translate(
            side * (ox - 0.14),
            oy + 0.36 * sc,
            oz + 0.16
          ),
          gorseGold
        );
      } else {
        pushTinted(
          new THREE.ConeGeometry(0.08 * sc, 0.38 * sc, 5).translate(
            side * (ox + 0.18),
            oy + 0.42 * sc,
            oz + 0.1
          ),
          heatherViolet
        );
      }
      // Mossy embankment fieldstone anchoring the shrub cluster
      if (bi % 2 === 0) {
        pushTinted(
          new THREE.DodecahedronGeometry(0.32 * sc, 0)
            .scale(1.3, 0.62, 1.02)
            .translate(side * (ox - 0.52), Math.max(0.14, oy - 0.16), oz + 0.34),
          kerbStone
        );
      }
    });
  }

  const craft = mergeGeometries(craftParts, false);
  craftParts.forEach((p) => p.dispose());
  const laneArrows = mergeGeometries(arrowParts, false);
  arrowParts.forEach((p) => p.dispose());
  const approachLenses = mergeGeometries(lensParts, false);
  lensParts.forEach((p) => p.dispose());
  if (!craft || !laneArrows || !approachLenses) {
    throw new Error('Cannot assemble road-tunnel-portal-craft');
  }
  craft.name = 'road-tunnel-portal-craft';
  craft.computeBoundingBox();
  craft.computeBoundingSphere();
  laneArrows.name = 'road-tunnel-lane-arrows';
  laneArrows.computeBoundingBox();
  laneArrows.computeBoundingSphere();
  approachLenses.name = 'road-tunnel-approach-lenses';
  approachLenses.computeBoundingBox();
  approachLenses.computeBoundingSphere();
  return { craft, laneArrows, approachLenses };
}

const ROAD_TUNNEL_PORTAL_CRAFT = createRoadTunnelPortalCraftGeometries();

/**
 * Truck road tunnel, after the v0.30 design: a blocky earth hill with a square
 * concrete portal and a dark lined bore. Local +Z faces the valley; the bore
 * runs 90 m toward -Z, where the trucks reset out of sight.
 */
/** From the carriageway's lead outside the mouth to where the gloom closes. */
const ROAD_TUNNEL_DASHES = createBoreDashes(-ROAD_TUNNEL_ROAD.lead - 2.5, GLOOM_END);
export const RoadTunnel: React.FC<{
  position: readonly [number, number, number];
  rotation?: number;
}> = React.memo(({ position, rotation = 0 }) => {
  const whiteCentre = useArtSwitch('D16');
  const footed = useArtSwitch('E1');
  const gloomy = useArtSwitch('A9');
  const gloom = gloomy ? roadTunnelGloom() : null;
  const mound = useTunnelHill(ROAD_TUNNEL_HILL, position, rotation, ROAD_WING);
  // ART endFarm: the heap on its own, its firs and its crags go when endFarm is on for good.
  const ridge = position[2] > 0 ? 0 : 1;
  const hill = useMemo(() => (ROAD_RIDGE_ON ? joinRoadRidge(mound, ridge) : mound), [mound, ridge]);
  useEffect(() => () => void (ROAD_RIDGE_ON && hill.dispose()), [hill]);
  const roadWidth = ROAD_TUNNEL_ROAD.width;
  const roadLength = ROAD_TUNNEL_ROAD_LENGTH;
  const { halfWidth, height } = ROAD_TUNNEL_BORE;

  useFrame(() => {
    const target = 0.34 * THREE.MathUtils.clamp(EXTERIOR_LAMP_LEVEL.value, 0, 1);
    if (Math.abs(ROAD_TUNNEL_SIGN_MATERIAL.emissiveIntensity - target) > 0.002) {
      ROAD_TUNNEL_SIGN_MATERIAL.emissiveIntensity = target;
    }
  });

  return (
    <group
      name="road-tunnel"
      position={[position[0], position[1], position[2]]}
      rotation={[0, rotation, 0]}
    >
      <mesh
        name="road-tunnel-hill"
        geometry={hill}
        material={footed ? FOOTED_EARTH_MATERIAL : ROAD_TUNNEL_EARTH_MATERIAL}
        castShadow
        receiveShadow
      />
      <group name="road-hill-oaks">
        {ROAD_RIDGE_ON ? <RidgeCopse ridge={ridge} /> : <TunnelCopse />}
      </group>

      {/* Portal */}
      {[-1, 1].map((side) => (
        <group key={`road-tunnel-post-${side}`}>
          <mesh
            geometry={ROAD_TUNNEL_POST}
            material={ROAD_TUNNEL_PORTAL_MATERIAL}
            position={[side * (halfWidth + 1.5), height / 2, 0]}
            castShadow
            receiveShadow
          />
          <mesh
            geometry={ROAD_TUNNEL_PLINTH}
            material={ROAD_TUNNEL_COPING_MATERIAL}
            position={[side * (halfWidth + 1.5), 0.27, 0.04]}
            castShadow
            receiveShadow
          />
          <mesh
            geometry={gloom && WALKWAY_OUT ? WALKWAY_RAMP : ROAD_TUNNEL_CRASH_KERB}
            material={
              gloom && WALKWAY_OUT ? ROAD_TUNNEL_DRAIN_MATERIAL : ROAD_TUNNEL_COPING_MATERIAL
            }
            position={
              gloom && WALKWAY_OUT
                ? [side * 5.61, 0, WALKWAY_OUT]
                : [side * (halfWidth - 0.24), 0.17, -1.0]
            }
            receiveShadow
          />
        </group>
      ))}
      <mesh
        geometry={ROAD_TUNNEL_HEADWALL}
        material={ROAD_TUNNEL_PORTAL_MATERIAL}
        position={[0, height + 1.3, 0]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={ROAD_TUNNEL_CORNICE}
        material={ROAD_TUNNEL_COPING_MATERIAL}
        position={[0, height + 2.46, 0.03]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={ROAD_TUNNEL_COPING}
        material={ROAD_TUNNEL_COPING_MATERIAL}
        position={[0, height + 2.78, 0.06]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={ROAD_TUNNEL_REVEAL}
        material={ROAD_TUNNEL_COPING_MATERIAL}
        position={[0, height + 0.14, 1.56]}
        castShadow
        receiveShadow
      />
      {/* Overhead bolted steel clearance gantry, hazard bar & headroom sign */}
      <group name="road-tunnel-clearance-gantry">
        <mesh
          geometry={ROAD_TUNNEL_GANTRY_BEAM}
          material={ROAD_TUNNEL_STEEL_MATERIAL}
          position={[0, height - 0.16, 1.62]}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={ROAD_TUNNEL_GANTRY_CHEVRON}
          material={ROAD_TUNNEL_CHEVRON_H_MATERIAL}
          position={[0, height - 0.16, 1.746]}
        />
        {[-1, 1].map((side) => (
          <group key={`gantry-bracket-${side}`}>
            <mesh
              geometry={ROAD_TUNNEL_GANTRY_BRACKET}
              material={ROAD_TUNNEL_STEEL_MATERIAL}
              position={[side * (halfWidth + 0.42), height - 0.12, 1.6]}
              castShadow
              receiveShadow
            />
            {[-0.22, 0.22].map((dy) => (
              <mesh
                key={dy}
                geometry={ROAD_TUNNEL_BOLT_GEO}
                material={ROAD_TUNNEL_BOLT_MATERIAL}
                position={[side * (halfWidth + 0.42), height - 0.12 + dy, 1.75]}
                rotation={[Math.PI / 2, 0, 0]}
              />
            ))}
          </group>
        ))}
        <mesh
          geometry={ROAD_TUNNEL_SIGN_BACK}
          material={ROAD_TUNNEL_STEEL_MATERIAL}
          position={[0, height + 1.15, 1.56]}
          receiveShadow
        />
        <mesh
          geometry={ROAD_TUNNEL_SIGN_FACE}
          material={ROAD_TUNNEL_SIGN_MATERIAL}
          position={[0, height + 1.15, 1.612]}
          userData={ROAD_TUNNEL_UNBATCHED}
        />
        <mesh
          geometry={ROAD_TUNNEL_SIGN_HOOD}
          material={ROAD_TUNNEL_STEEL_MATERIAL}
          position={[0, height + 1.72, 1.66]}
        />
        <mesh
          geometry={ROAD_TUNNEL_SIGN_LAMP_STRIP}
          material={EXTERIOR_LAMP_LENS_MATERIAL}
          position={[0, height + 1.655, 1.68]}
        />
      </group>
      {[-1, 1].map((side) => (
        <group key={`road-tunnel-wing-${side}`}>
          <group
            position={[side * (halfWidth + 2.8), 0, -0.35]}
            rotation={[0, side > 0 ? -0.42 : Math.PI + 0.42, 0]}
          >
            <mesh
              geometry={ROAD_TUNNEL_WING_WALL}
              material={ROAD_TUNNEL_PORTAL_MATERIAL}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={ROAD_TUNNEL_WING_CAP}
              material={ROAD_TUNNEL_COPING_MATERIAL}
              position={[2.39, 3.88, 0]}
              rotation={[0, 0, -0.8067]}
              castShadow
              receiveShadow
            />
          </group>
          <mesh
            geometry={ROAD_TUNNEL_PIER_BACK}
            material={ROAD_TUNNEL_STEEL_MATERIAL}
            position={[side * (halfWidth + 0.55), 1.55, 1.54]}
            receiveShadow
          />
          <mesh
            geometry={ROAD_TUNNEL_PIER_CHEVRON}
            material={ROAD_TUNNEL_CHEVRON_V_MATERIAL}
            position={[side * (halfWidth + 0.55), 1.55, 1.586]}
          />
          {/* Hooded portal shoulder clearance beacon */}
          <group position={[side * (halfWidth + 1.05), height + 1.12, 1.62]}>
            <mesh
              geometry={ROAD_TUNNEL_BEACON_HOUSING}
              material={ROAD_TUNNEL_STEEL_MATERIAL}
              receiveShadow
            />
            <mesh
              geometry={ROAD_TUNNEL_BEACON_VISOR}
              material={ROAD_TUNNEL_STEEL_MATERIAL}
              position={[0, 0.22, 0.06]}
            />
            <mesh
              geometry={ROAD_TUNNEL_BEACON_LENS}
              material={EXTERIOR_LAMP_LENS_MATERIAL}
              position={[0, -0.02, 0.13]}
            />
          </group>
        </group>
      ))}
      {[-1, 1].map((side) => (
        <group key={`road-tunnel-lamp-${side}`} position={[side * roadWidth * 0.3, 0, 1.4]}>
          <ExteriorLampPool radius={6.5} />
          <mesh
            geometry={ROAD_TUNNEL_LUMINAIRE_HOOD}
            material={ROAD_TUNNEL_STEEL_MATERIAL}
            position={[0, height - 0.08, -0.3]}
          />
          <mesh
            geometry={ROAD_TUNNEL_LUMINAIRE_VISOR}
            material={ROAD_TUNNEL_STEEL_MATERIAL}
            position={[0, height - 0.16, -0.14]}
          />
          <mesh
            geometry={ROAD_TUNNEL_LENS_GEOMETRY}
            material={EXTERIOR_LAMP_LENS_MATERIAL}
            position={[0, height - 0.2, -0.3]}
          />
        </group>
      ))}

      {/* Highway portal craft: guardrails, approach streetlamps, SCADA layby, UK signs & SOS cabinet */}
      <mesh
        name="road-tunnel-portal-craft"
        geometry={ROAD_TUNNEL_PORTAL_CRAFT.craft}
        material={ROAD_TUNNEL_PORTAL_CRAFT_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="road-tunnel-lane-arrows"
        geometry={ROAD_TUNNEL_PORTAL_CRAFT.laneArrows}
        material={ROAD_TUNNEL_LANE_GREEN_MATERIAL}
        dispose={null}
      />
      <mesh
        name="road-tunnel-approach-lenses"
        geometry={ROAD_TUNNEL_PORTAL_CRAFT.approachLenses}
        material={EXTERIOR_LAMP_LENS_MATERIAL}
        userData={{ noStaticBatch: true }}
        dispose={null}
      />
      {[-1, 1].map((side) => (
        <group key={`road-tunnel-approach-pool-${side}`} position={[side * 5.75, 0.04, 16.4]}>
          <ExteriorLampPool radius={6.0} />
        </group>
      ))}
      <SceneText
        position={[-7.65, 2.52, 15.896]}
        fontSize={0.34}
        color="#111827"
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
        surface="painted"
      >
        20
      </SceneText>
      <SceneText
        position={[-7.65, 1.72, 15.898]}
        fontSize={0.135}
        color="#111827"
        anchorX="center"
        anchorY="middle"
        textAlign="center"
        fontWeight="bold"
        surface="painted"
      >
        {'TUNNEL\nLIGHTS ON'}
      </SceneText>
      <SceneText
        position={[8.15, 2.08, 19.702]}
        fontSize={0.145}
        color="#111827"
        anchorX="center"
        anchorY="middle"
        textAlign="center"
        fontWeight="bold"
        surface="painted"
      >
        {'TUNNEL AHEAD\nSWITCH ON LIGHTS'}
      </SceneText>

      {/* Lined bore */}
      {[-1, 1].map((side) => (
        <mesh
          key={`road-tunnel-wall-${side}`}
          geometry={ROAD_TUNNEL_LINING_WALL}
          material={ROAD_TUNNEL_LINING_MATERIAL}
          position={[side * halfWidth, height / 2, -ROAD_TUNNEL_DEPTH / 2]}
          receiveShadow
        />
      ))}
      <mesh
        geometry={ROAD_TUNNEL_SOFFIT}
        material={ROAD_TUNNEL_LINING_MATERIAL}
        position={[0, height, -ROAD_TUNNEL_DEPTH / 2]}
        receiveShadow
      />

      {/* Road, centre line and drainage channels run through the portal. */}
      <mesh
        geometry={CULVERT_WATER}
        material={ROAD_TUNNEL_ROAD_MATERIAL}
        position={[0, 0.065, ROAD_TUNNEL_ROAD.lead - roadLength / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[roadWidth, roadLength, 1]}
        receiveShadow
      />
      {gloom ? (
        // The valley road's own dashes, carried on: one centre line, not a second beside it.
        <mesh
          geometry={ROAD_TUNNEL_DASHES}
          material={whiteCentre ? ROAD_TUNNEL_WHITE_LINE_MATERIAL : ROAD_TUNNEL_LINE_MATERIAL}
          position={[0, 0.09, 0]}
          renderOrder={RENDER_ORDER.floorMarkings}
          receiveShadow
        />
      ) : (
        // ART A9: goes when A9 is on for good.
        <mesh
          geometry={CULVERT_WATER}
          material={whiteCentre ? ROAD_TUNNEL_WHITE_LINE_MATERIAL : ROAD_TUNNEL_LINE_MATERIAL}
          position={[0, 0.09, ROAD_TUNNEL_ROAD.lead - roadLength / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[0.16, roadLength, 1]}
          renderOrder={RENDER_ORDER.floorMarkings}
          receiveShadow
        />
      )}
      {gloom &&
        [-1, 1].map((side) => (
          // A raised walkway over the strip of turf between the road and the wall.
          <mesh
            key={`walkway-${side}`}
            geometry={TUNNEL_SHARED_GEOS.box}
            material={ROAD_TUNNEL_DRAIN_MATERIAL}
            position={[side * 5.45, WALKWAY_HEIGHT / 2, (WALKWAY_OUT - ROAD_TUNNEL_DEPTH) / 2]}
            scale={[0.9, WALKWAY_HEIGHT, ROAD_TUNNEL_DEPTH + WALKWAY_OUT]}
            dispose={null}
            receiveShadow
          />
        ))}
      {(gloom ? [] : [-1, 1]).map((side) => (
        <mesh
          key={`drain-${side}`}
          position={[side * (roadWidth / 2 - 0.22), 0.1, -ROAD_TUNNEL_DEPTH / 2]}
          material={ROAD_TUNNEL_DRAIN_MATERIAL}
          dispose={null}
          scale={[0.3, 0.12, ROAD_TUNNEL_DEPTH]}
          geometry={TUNNEL_SHARED_GEOS.box}
        />
      ))}

      {gloom ? (
        // Its lamps, and the dark past them that hides the hill and the vehicle reset.
        <mesh
          name="road-tunnel-gloom"
          geometry={gloom.geometry}
          material={gloom.material}
          userData={ROAD_TUNNEL_UNBATCHED}
          dispose={null}
        />
      ) : (
        // ART A9: goes when A9 is on for good.
        // A recessed end cap preserves depth while hiding the vehicle reset.
        <mesh
          geometry={CULVERT_WATER}
          material={ROAD_TUNNEL_VOID_MATERIAL}
          position={[0, height / 2, -ROAD_TUNNEL_DEPTH + 0.08]}
          scale={[halfWidth * 2, height, 1]}
        />
      )}
    </group>
  );
});
RoadTunnel.displayName = 'RoadTunnel';

/**
 * Metal Culvert - corrugated steel pipe
 */
export const MetalCulvert: React.FC<TunnelProps> = React.memo(
  ({ position, rotation = 0, length = 4, radius = 0.6 }) => {
    return (
      <group position={position} rotation={[0, rotation, 0]}>
        {/* Corrugated metal pipe */}
        <mesh
          geometry={CORRUGATED_CULVERT}
          rotation={[0, 0, Math.PI / 2]}
          scale={[radius, length, radius]}
          castShadow
          receiveShadow
        >
          <primitive object={TUNNEL_MATERIALS.metal} attach="material" dispose={null} />
        </mesh>

        {/* Rust stains at bottom */}
        <mesh
          position={[0, -radius * 0.7, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={METAL_CULVERT_RUST_MATERIAL}
          dispose={null}
          scale={[length * 0.8, radius * 0.3, 1]}
          geometry={TUNNEL_SHARED_GEOS.plane}
        />
      </group>
    );
  }
);
MetalCulvert.displayName = 'MetalCulvert';

export { DrainageCulvert as Culvert, BrickTunnel as Tunnel };
