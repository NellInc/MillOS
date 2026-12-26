import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createAlignmentSample,
  RAILWAY,
  RAILWAY_FORMATION,
  RAILWAY_LENGTH,
  RAILWAY_LEVELS,
  railwaySweepStations,
  sampleOffset,
  trackOffset,
  type RailwayTrack as RailwayTrackId,
} from '../../constants/railwayLayout';
import {
  generateRailwayBallastColor,
  generateRailwayBallastNormal,
  generateRailwayBallastRoughness,
  generateSleeperWoodColor,
  generateSleeperWoodNormal,
  generateSleeperWoodRoughness,
} from '../../textures/railwayBallast';
import { applyWorldSurface } from '../../utils/worldSurface';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { artOn } from '../../runtime/artSwitches';
import { metreTiled } from './railwayGeometry';
import { crushedBallastMaterial, createBallastBed } from './permanentWay';
import { TrackNearParts } from './TrackNearParts';
import { closerStations, keepSteady, measureRailFace, RAIL_VIEW } from './steadyRail';

/**
 * The permanent way: one ballast bed for both tracks, timber sleepers and four
 * running rails, all swept along `constants/railwayLayout.ts` from void cap to
 * void cap. Straights need a cross-section only at each end, so the whole line
 * is three draws and about 7k triangles.
 * Working if the rails sit on the sleepers, the sleepers on the ballast, and
 * the ballast toe is buried in the ground along the whole line.
 */

/** Ballast cross-section, lateral metres from the line centre and world y. */
const BALLAST_PROFILE: readonly (readonly [number, number])[] = [
  [-RAILWAY_FORMATION.toe, RAILWAY_LEVELS.ground - 0.06],
  [-RAILWAY_FORMATION.shoulder, RAILWAY_LEVELS.ballastTop],
  [0, RAILWAY_LEVELS.ballastTop + 0.02],
  [RAILWAY_FORMATION.shoulder, RAILWAY_LEVELS.ballastTop],
  [RAILWAY_FORMATION.toe, RAILWAY_LEVELS.ground - 0.06],
];

/** Flat-bottom rail, lateral metres from the rail centre and world y. */
const RAIL_PROFILE: readonly (readonly [number, number])[] = [
  [-0.07, RAILWAY_LEVELS.sleeperTop],
  [-0.012, RAILWAY_LEVELS.sleeperTop + 0.035],
  [-0.012, RAILWAY_LEVELS.railTop - 0.05],
  [-0.036, RAILWAY_LEVELS.railTop - 0.042],
  [-0.036, RAILWAY_LEVELS.railTop],
  [0.036, RAILWAY_LEVELS.railTop],
  [0.036, RAILWAY_LEVELS.railTop - 0.042],
  [0.012, RAILWAY_LEVELS.railTop - 0.05],
  [0.012, RAILWAY_LEVELS.sleeperTop + 0.035],
  [0.07, RAILWAY_LEVELS.sleeperTop],
];
/** The rail head's running face is its own edge, so it can carry a polished tint. */
const RAIL_HEAD_EDGE = 4;
const STEADY_RAILS = artOn('A22');
/** ART endStation: the finished bed, brown rails and chairs. */
const BEDDED = artOn('endStation');
const RAIL_RUST = new THREE.Color(BEDDED ? '#8a6148' : '#6e5444');
const RAIL_HEAD = new THREE.Color('#dcddd8');
/** Rail centres sit half the gauge plus half the 72 mm head off the track centre. */
const RAIL_CENTRE = RAILWAY.gauge / 2 + 0.036;
const SLEEPER_SPACING = 0.7;

/**
 * Sweep a 2D profile along the line at `offset`, one quad strip per profile
 * edge, each edge with its own vertices so the facets shade crisply.
 * `u` runs across the profile and `v` along the line, both in metres.
 */
function sweepProfile(
  profile: readonly (readonly [number, number])[],
  offsets: readonly number[],
  stations: readonly number[],
  edgeColour?: (edge: number) => THREE.Color,
  keepEdge: (edge: number) => boolean = () => true
): THREE.BufferGeometry {
  const sample = createAlignmentSample();
  const positions: number[] = [];
  const uvs: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  for (const offset of offsets) {
    for (let edge = 0; edge < profile.length - 1; edge++) {
      if (!keepEdge(edge)) continue;
      const [ua, ya] = profile[edge];
      const [ub, yb] = profile[edge + 1];
      const across = Math.hypot(ub - ua, yb - ya);
      const colour = edgeColour?.(edge);
      const first = positions.length / 3;
      for (const s of stations) {
        sampleOffset(s, offset + ua, sample);
        positions.push(sample.x, ya, sample.z);
        sampleOffset(s, offset + ub, sample);
        positions.push(sample.x, yb, sample.z);
        uvs.push(0, s, across, s);
        if (colour) colours.push(colour.r, colour.g, colour.b, colour.r, colour.g, colour.b);
      }
      for (let row = 0; row < stations.length - 1; row++) {
        const a = first + row * 2;
        // Winding chosen so each strip faces away from the profile's inside.
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colours.length) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createBallastGeometry(bedded = BEDDED): THREE.BufferGeometry {
  if (bedded) return createBallastBed();
  // ART endStation: goes when endStation is on for good.
  return sweepProfile(BALLAST_PROFILE, [0], railwaySweepStations(1.5));
}

/**
 * Four rails, in two groups: 0 the rusty web and foot, 1 the running head, so
 * each carries its own finish (`RAIL_BODY_MATERIAL`, `RAIL_HEAD_MATERIAL`).
 * `steady` (A22) keeps a far running face whole: see `steadyRail.ts`.
 */
export function createRailGeometry(steady = STEADY_RAILS): THREE.BufferGeometry {
  const offsets = ([1, 2] as const).flatMap((track) => [
    trackOffset(track) - RAIL_CENTRE,
    trackOffset(track) + RAIL_CENTRE,
  ]);
  const stations = railwaySweepStations(1);
  const colour = (edge: number) => (edge === RAIL_HEAD_EDGE ? RAIL_HEAD : RAIL_RUST);
  const body = sweepProfile(RAIL_PROFILE, offsets, stations, colour, (e) => e !== RAIL_HEAD_EDGE);
  const faceStations = steady ? closerStations(stations, 6) : stations;
  const face = (e: number) => e === RAIL_HEAD_EDGE;
  const head = sweepProfile(RAIL_PROFILE, offsets, faceStations, colour, face);
  if (steady) {
    measureRailFace(head);
    const none = new Float32Array(body.getAttribute('position').count * 2);
    body.setAttribute('railHalf', new THREE.BufferAttribute(none, 2));
  }
  const merged = mergeGeometries([body, head], true);
  body.dispose();
  head.dispose();
  if (!merged) throw new Error('Could not merge the rails');
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** Sleeper centres and yaws for both tracks, every 0.7 m from cap to cap. */
export function railwaySleeperPlacements(): { x: number; z: number; yaw: number }[] {
  const sample = createAlignmentSample();
  const placements: { x: number; z: number; yaw: number }[] = [];
  for (const track of [1, 2] as RailwayTrackId[]) {
    for (let s = SLEEPER_SPACING / 2; s < RAILWAY_LENGTH; s += SLEEPER_SPACING) {
      sampleOffset(s, trackOffset(track), sample);
      placements.push({ x: sample.x, z: sample.z, yaw: Math.atan2(sample.dirX, sample.dirZ) });
    }
  }
  return placements;
}

// Ballast: angular crushed British granite aggregate with dielectric mineral roughness (2.4 m tile).
const ballastMap = BEDDED ? null : metreTiled(generateRailwayBallastColor(512), 2.4);
const ballastNormal = BEDDED ? null : metreTiled(generateRailwayBallastNormal(512), 2.4);
const ballastRoughness = BEDDED ? null : metreTiled(generateRailwayBallastRoughness(512), 2.4);
const BALLAST_MATERIAL = BEDDED
  ? crushedBallastMaterial()
  : applyWorldSurface(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: ballastMap,
        normalMap: ballastNormal,
        normalScale: new THREE.Vector2(0.68, 0.68),
        roughnessMap: ballastRoughness,
        roughness: 0.84,
        metalness: 0,
      }),
      'paving',
      { lichen: 0.04, weatherWet: true }
    );
// Weathered creosoted oak timber sleepers (zero extra draw calls; 1 InstancedMesh).
const sleeperMap = generateSleeperWoodColor(256).clone();
const sleeperNormal = generateSleeperWoodNormal(256).clone();
const sleeperRoughness = generateSleeperWoodRoughness(256).clone();
for (const texture of [sleeperMap, sleeperNormal, sleeperRoughness]) {
  texture.anisotropy = Math.max(texture.anisotropy, 8);
}
const SLEEPER_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    // Oak that has stood in the weather, not fresh from the creosote.
    color: BEDDED ? new THREE.Color(1.72, 1.68, 1.5) : '#ffffff',
    map: sleeperMap,
    normalMap: sleeperNormal,
    normalScale: new THREE.Vector2(0.58, 0.58),
    roughnessMap: sleeperRoughness,
    roughness: 0.8,
    metalness: 0,
  }),
  'paving',
  { weatherWet: true }
);
const SLEEPER_GEOMETRY = new THREE.BoxGeometry(2.6, 0.16, 0.25).translate(
  0,
  RAILWAY_LEVELS.sleeperTop - 0.08,
  0
);
// Rusty web and foot, polished running head, from vertex colour.
const RAIL_SHEEN = { roughness: 0.16, metalness: 0.92, envMapIntensity: 1.45 } as const;
const railMaterial = () =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({ vertexColors: true, ...RAIL_SHEEN }),
    'metal',
    {
      weatherWet: true,
    }
  );
const RAIL_BODY_MATERIAL = railMaterial();
const RAIL_HEAD_MATERIAL = STEADY_RAILS ? keepSteady(railMaterial()) : railMaterial();
const RAIL_MATERIALS = [RAIL_BODY_MATERIAL, RAIL_HEAD_MATERIAL];
/**
 * RAILS AT DUSK (round 3, #3). At 17.25 the line read as four wide salmon
 * bars in `lake`. They are the rails' west faces, web and head side: about
 * 0.15 m tall, so 3 to 4 px from that camera, and square to a sun 9 degrees
 * up, where at noon the same faces see only sky and the rail reads as its thin
 * head. The rust was a near-mirror (metalness 0.92, roughness 0.16,
 * environment 1.45) at an albedo near 0.15. `frmRailFinish` makes the web and
 * foot matt dielectric rust at about 0.3 of that albedo (real rail oxide is
 * 0.05 to 0.1), so a lit side reads dark brown, and keeps the glint on the
 * running head (bright steel, metalness 1, roughness 0.3). At 0 the old values
 * return. (A darker sleeper was tried first and moved the bars by 1%.)
 */
visualTerm('frmRailFinish');
onVisualTerm('frmRailFinish', (value) => {
  const on = value > 0.5;
  RAIL_BODY_MATERIAL.color.set(on ? (BEDDED ? '#c2c2c2' : '#959595') : '#ffffff');
  RAIL_BODY_MATERIAL.roughness = on ? 0.82 : RAIL_SHEEN.roughness;
  RAIL_BODY_MATERIAL.metalness = on ? 0 : RAIL_SHEEN.metalness;
  RAIL_BODY_MATERIAL.envMapIntensity = on ? 1 : RAIL_SHEEN.envMapIntensity;
  RAIL_HEAD_MATERIAL.roughness = on ? 0.3 : RAIL_SHEEN.roughness;
  RAIL_HEAD_MATERIAL.metalness = on ? 1 : RAIL_SHEEN.metalness;
});

export const RailwayTrack: React.FC = React.memo(() => {
  const ballast = useMemo(() => createBallastGeometry(), []);
  const rails = useMemo(() => createRailGeometry(), []);
  const sleepers = useMemo(railwaySleeperPlacements, []);
  const sleeperRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = sleeperRef.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    const axis = new THREE.Vector3(0, 1, 0);
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);
    sleepers.forEach(({ x, z, yaw }, index) => {
      // Packed by hand (endStation): no two quite square to the rails or quite in line.
      const [turn, out] = BEDDED
        ? [((index * 0.618) % 1) - 0.5, ((index * 0.381) % 1) - 0.5]
        : [0, 0];
      rotation.setFromAxisAngle(axis, yaw + turn * 0.03);
      position.set(x + Math.cos(yaw) * out * 0.07, 0, z - Math.sin(yaw) * out * 0.07);
      mesh.setMatrixAt(index, matrix.compose(position, rotation, scale));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [sleepers]);

  useFrame(({ gl }) => {
    if (STEADY_RAILS) gl.getDrawingBufferSize(RAIL_VIEW.value);
  });

  useLayoutEffect(
    () => () => {
      ballast.dispose();
      rails.dispose();
    },
    [ballast, rails]
  );

  return (
    <group name="railway-track">
      <mesh name="railway-ballast" geometry={ballast} material={BALLAST_MATERIAL} receiveShadow />
      <instancedMesh
        name="railway-sleepers"
        ref={sleeperRef}
        args={[SLEEPER_GEOMETRY, SLEEPER_MATERIAL, sleepers.length]}
        receiveShadow
      />
      <mesh name="railway-rails" geometry={rails} material={RAIL_MATERIALS} receiveShadow />
      {BEDDED && <TrackNearParts sleepers={sleepers} rail={RAIL_CENTRE} />}
    </group>
  );
});
RailwayTrack.displayName = 'RailwayTrack';
