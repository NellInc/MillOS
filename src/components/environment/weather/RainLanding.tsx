import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { wetPools } from '../../../shaders/wetGround';
import { createAtmosphereState, sampleAtmosphere } from '../../../simulation/atmosphere';
import { RAIN_SHELTERS, rainReachesPoint } from '../../../simulation/rainShelters';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useGraphicsStore, type GraphicsQuality } from '../../../stores/graphicsStore';
import { sampleWalkingGroundHeight } from '../../../utils/castleNavigation';
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { getMillosSplatData } from '../../terrain/splatMapGenerator';
import { getTerrainGridSegments, SPLAT_BOUNDS } from '../../terrain/terrainTypes';
import { rainRandom } from './RainField';
import { RAIN_LIGHT, RAIN_LIGHT_GLSL } from './rainLight';

/**
 * Where rain lands (art E10): a small crown where a drop strikes stone, a ring
 * where it strikes a pool, and water running off the edges of the canopies,
 * which goes on after the rain has stopped.
 *
 * Two draws, only while it is wet and only near an eye that is near the ground.
 * Splashes are written once each, when they land; the card moves them.
 */
export const LANDING = {
  perTier: { low: 300, medium: 1100, high: 1400, ultra: 1700 } satisfies Record<
    GraphicsQuality,
    number
  >,
  /** Seconds a crown and a ring last. */
  crown: 0.26,
  ring: 0.8,
  /** Metres round the eye. */
  reach: 17,
  /** An eye higher than this over the ground sees none of it. */
  height: 9,
  /** Metres between two dripping places, before their jitter. */
  dripPitch: 0.15,
  dripReach: 50,
} as const;

const crownGlsl = /* glsl */ `
// Seen from the side: a rim of water that opens on the stone, a thin jet that
// stands up out of it, and a few fine beads. q.x -1 to 1, q.y 0 to 1, t the splash's age.
float crownOf( vec2 q, float t, float turn ) {
  float wide = 0.16 + 0.76 * sqrt( t );
  vec2 e = ( q - vec2( 0.0, 0.16 ) ) / vec2( wide, wide * 0.2 );
  float rim = exp( -pow( ( length( e ) - 1.0 ) * wide * 3.2, 2.0 ) ) * ( 1.0 - t ) * ( 0.55 + 0.45 * smoothstep( 0.2, -0.6, e.y ) );
  float stands = 2.6 * t * ( 1.0 - t );
  float jet = exp( -q.x * q.x * 160.0 ) * ( 1.0 - smoothstep( stands * 0.5, stands, q.y ) ) * smoothstep( 0.02, 0.16, q.y );
  float beads = 0.0;
  for ( int i = 0; i < 4; i++ ) {
    float k = float( i );
    float lean = fract( turn * 1.618 + k * 0.382 ) * 2.0 - 1.0;
    float top = ( 0.45 + 0.55 * fract( turn * 3.7 + k * 0.37 ) ) * stands;
    vec2 off = ( q - vec2( lean * ( 0.15 + 0.75 * t ), top + 0.12 ) ) * vec2( 1.0, 0.75 );
    beads += exp( -dot( off, off ) * 420.0 );
  }
  return min( rim * 0.6 + jet * 0.2 + beads * 0.6, 1.0 ) * ( 1.0 - t * t );
}
`;

const finish = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

/* ---- Splashes ---- */

const splashVertex = /* glsl */ `
attribute vec4 aAt;
attribute vec3 aKind;
uniform float uTime;
varying vec4 vLight;
varying vec2 vQ;
varying vec3 vKind;
${RAIN_LIGHT_GLSL}
void main() {
  float life = mix( ${LANDING.crown.toFixed(2)}, ${LANDING.ring.toFixed(2)}, aKind.x );
  float t = ( uTime - aAt.w ) / life;
  vec3 at = aAt.xyz;
  vec3 world = at;
  if ( aKind.x > 0.5 ) world.xz += position.xy * vec2( 2.0, 2.0 ) * aKind.y + vec2( 0.0, -aKind.y );
  else {
    vec3 to = cameraPosition - at;
    vec3 side = normalize( vec3( to.z, 0.0, -to.x ) );
    world += side * position.x * 2.0 * aKind.y + vec3( 0.0, position.y * aKind.y * 1.5, 0.0 );
  }
  vQ = vec2( position.x * 2.0, position.y );
  vKind = vec3( aKind.x, t, aKind.z );
  float far = length( cameraPosition - at );
  vLight = rainLight( at + vec3( 0.0, 0.4, 0.0 ) );
  vLight.a *= 1.0 - smoothstep( ${(LANDING.reach * 0.55).toFixed(1)}, ${LANDING.reach.toFixed(1)}, far );
  gl_Position = t < 0.0 || t > 1.0 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( world, 1.0 );
}
`;

const splashFragment = /* glsl */ `
varying vec4 vLight;
varying vec2 vQ;
varying vec3 vKind;
${crownGlsl}
void main() {
  float t = vKind.y;
  float a;
  if ( vKind.x > 0.5 ) {
    float r = length( vec2( vQ.x, vQ.y * 2.0 - 1.0 ) );
    float front = 0.08 + 0.84 * t;
    float wave = exp( -pow( ( r - front ) / 0.055, 2.0 ) ) + 0.5 * exp( -pow( ( r - front * 0.62 ) / 0.05, 2.0 ) );
    a = wave * ( 1.0 - t ) * ( 1.0 - t ) * ( 0.24 + 0.24 * vKind.z );
  } else a = crownOf( vQ, t, vKind.z * 6.283 ) * ( 0.3 + 0.26 * vKind.z );
  a *= vLight.a;
  if ( a <= 0.004 ) discard;
  gl_FragColor = vec4( vLight.rgb * 1.08, min( a, 0.9 ) );
  ${finish}
}
`;

/* ---- Drips ---- */

const dripVertex = /* glsl */ `
attribute vec4 aAt;
attribute vec3 aKind;
uniform float uTime;
uniform float uDrip;
varying vec4 vLight;
varying vec2 vQ;
varying vec3 vKind;
${RAIN_LIGHT_GLSL}
void main() {
  // aAt: x, edge height, z, ground height. aKind: period, phase, turn.
  float period = aKind.x;
  float since = mod( uTime + aKind.y * period, period );
  float drop = aAt.y - aAt.w;
  float falls = sqrt( 2.0 * drop / 9.81 );
  float splash = ( since - falls ) / ${LANDING.crown.toFixed(2)};
  vec3 at = vec3( aAt.x, aAt.y - 4.905 * since * since, aAt.z );
  float speed = 9.81 * since;
  float far = length( cameraPosition - at );
  vec3 to = cameraPosition - at;
  vec3 side = normalize( vec3( to.z, 0.0, -to.x ) );
  vec3 world;
  float landed = step( falls, since );
  float shown;
  if ( landed > 0.5 ) {
    at.y = aAt.w + 0.02;
    world = at + side * position.x * 0.16 + vec3( 0.0, position.y * 0.12, 0.0 );
    shown = step( splash, 1.0 ) * ( 1.0 - smoothstep( 14.0, 26.0, far ) );
  } else {
    // It gathers at the edge, lets go, and stretches as it falls.
    float wide = max( 0.008, 1.4 * far * uPixel );
    world = at + side * position.x * wide + vec3( 0.0, position.y * ( 0.012 + speed * 0.03 ), 0.0 );
    shown = pow( 0.008 / wide, 0.45 ) * 0.85 * ( 1.0 - smoothstep( 24.0, ${(LANDING.dripReach - 4).toFixed(1)}, far ) );
  }
  // From afar the slow beads under the edge would look like snow: only the falling threads show.
  if ( landed < 0.5 ) shown *= mix( 1.0, smoothstep( 2.5, 6.5, speed ), smoothstep( 9.0, 22.0, far ) ) * ( 1.0 - 0.6 * smoothstep( 14.0, 38.0, far ) );
  shown *= step( fract( aKind.z * 7.31 ), uDrip );
  vQ = vec2( position.x * 2.0, position.y );
  vKind = vec3( landed, splash, aKind.z );
  vLight = rainLight( at );
  vLight.a *= shown;
  gl_Position = shown < 0.004 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( world, 1.0 );
}
`;

const dripFragment = /* glsl */ `
varying vec4 vLight;
varying vec2 vQ;
varying vec3 vKind;
${crownGlsl}
void main() {
  float a = vKind.x > 0.5
    ? crownOf( vQ, clamp( vKind.y, 0.0, 1.0 ), vKind.z * 6.283 ) * 0.6
    : ( 1.0 - vQ.x * vQ.x * 0.6 ) * smoothstep( 0.0, 0.12, vQ.y ) * ( 1.0 - 0.7 * vQ.y );
  a *= vLight.a;
  if ( a <= 0.004 ) discard;
  gl_FragColor = vec4( vLight.rgb * 1.1, min( a, 0.92 ) );
  ${finish}
}
`;

function quad(count: number, at: Float32Array, kind: Float32Array): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3)
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
  geometry.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 3));
  geometry.instanceCount = count;
  return geometry;
}

function wetMesh(
  name: string,
  geometry: THREE.InstancedBufferGeometry,
  vertexShader: string,
  fragmentShader: string,
  own: Record<string, THREE.IUniform>
) {
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      name,
      vertexShader,
      fragmentShader,
      uniforms: { ...RAIN_LIGHT, uTime: { value: 0 }, ...own },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    })
  );
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  return mesh;
}

/**
 * Where water runs off: the outer edges of every canopy (not the hall, which has
 * gutters behind its parapet, nor the station's own roof). x, edge, z, ground.
 */
export function dripPlaces(ground: (x: number, z: number) => number): Float32Array {
  const random = rainRandom(0x1f83d9ab);
  const places: number[] = [];
  const run = (x0: number, z0: number, x1: number, z1: number, edge: number) => {
    const long = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.floor(long / LANDING.dripPitch);
    for (let i = 0; i < n; i += 1) {
      const k = (i + 0.15 + 0.7 * random()) / n;
      const x = x0 + (x1 - x0) * k;
      const z = z0 + (z1 - z0) * k;
      // Not where the edge runs over another roof or against the hall.
      if (rainReachesPoint(x, edge - 0.3, z)) places.push(x, edge, z, ground(x, z));
    }
  };
  for (const { minX, maxX, minZ, maxZ, maxY, edge } of RAIN_SHELTERS) {
    if (edge === undefined) continue;
    const out = 0.04;
    const y = Math.min(edge, maxY);
    run(minX, minZ - out, maxX, minZ - out, y);
    run(minX, maxZ + out, maxX, maxZ + out, y);
    run(minX - out, minZ, minX - out, maxZ, y);
    run(maxX + out, minZ, maxX + out, maxZ, y);
  }
  return new Float32Array(places);
}

/** The yards' poured concrete, where pools lie (`wetPools` with the yard's own numbers). */
const inYard = (x: number, z: number): boolean =>
  Math.abs(x) < 46 && Math.abs(z) > 50.5 && Math.abs(z) < 112;

const [SQUARE_X, , SQUARE_Z] = SITE_LAYOUT.landmarks.village.position;

/** How much of the ground at a place is turf, 0 to 1: a drop sinks into it and hardly splashes. */
function turfAt(x: number, z: number): number {
  // The square and the platforms lie on the painted lawn as pieces of their own.
  if (Math.abs(x - SQUARE_X) < 24 && Math.abs(z - SQUARE_Z) < 30) return 0;
  if (x > 141 && x < 167 && z > 26 && z < 90) return 0;
  const { minX, maxX, minZ, maxZ } = SPLAT_BOUNDS;
  const i = Math.floor(((x - minX) / (maxX - minX)) * 1024);
  const j = Math.floor(((z - minZ) / (maxZ - minZ)) * 1024);
  return i < 0 || j < 0 || i > 1023 || j > 1023
    ? 1
    : getMillosSplatData()[(j * 1024 + i) * 4] / 255;
}

const air = createAtmosphereState();

export function RainLanding() {
  const reducedMotion = useReducedMotion();
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const segments = getTerrainGridSegments(quality);
  const splashes = useMemo(() => {
    const count = LANDING.perTier[quality];
    const at = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) at[i * 4 + 3] = -99;
    return wetMesh(
      'rain-splashes',
      quad(count, at, new Float32Array(count * 3)),
      splashVertex,
      splashFragment,
      {}
    );
  }, [quality]);
  const drips = useMemo(() => {
    const at = dripPlaces((x, z) => sampleWalkingGroundHeight(x, z, segments));
    const count = at.length / 4;
    const random = rainRandom(0x5be0cd19);
    const kind = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const falls = Math.sqrt((2 * (at[i * 4 + 1] - at[i * 4 + 3])) / 9.81);
      kind[i * 3] = falls + LANDING.crown + 0.05 + random() * random() * 2;
      kind[i * 3 + 1] = random();
      kind[i * 3 + 2] = random();
    }
    return wetMesh('rain-drips', quad(count, at, kind), dripVertex, dripFragment, {
      uDrip: { value: 0 },
    });
  }, [segments]);
  useEffect(
    () => () => {
      splashes.geometry.dispose();
      splashes.material.dispose();
    },
    [splashes]
  );
  useEffect(
    () => () => {
      drips.geometry.dispose();
      drips.material.dispose();
    },
    [drips]
  );

  const landing = useRef({ next: 0, owed: 0, random: rainRandom(0x3c6ef372), time: 0 });
  const forward = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera }, delta) => {
    const { gameDay, gameTime, weather, isTabVisible } = useGameSimulationStore.getState();
    sampleAtmosphere(gameDay, gameTime, weather, air);
    const { x, y, z } = camera.position;
    const low = isTabVisible && !reducedMotion && y < 40;
    const state = landing.current;
    const step = Math.min(delta, 0.1);
    state.time = (state.time + step) % 7200;

    // Every edge in the rain; afterwards fewer and fewer, as long as the ground is wet.
    const running =
      air.precipitation > 0.1 ? 1 : THREE.MathUtils.clamp((air.wetness - 0.3) * 0.9, 0, 0.6);
    drips.visible = low && running > 0.01 && dripsNear(x, z);
    drips.material.uniforms.uTime.value = state.time;
    drips.material.uniforms.uDrip.value = running;

    const ground = low && air.precipitation > 0.02 ? sampleWalkingGroundHeight(x, z, segments) : 0;
    splashes.visible = low && air.precipitation > 0.02 && y - ground < LANDING.height;
    if (!splashes.visible) return;
    splashes.material.uniforms.uTime.value = state.time;

    const { geometry } = splashes;
    const at = geometry.getAttribute('aAt') as THREE.InstancedBufferAttribute;
    const kind = geometry.getAttribute('aKind') as THREE.InstancedBufferAttribute;
    // As many a second as the slots can carry to the end of their lives.
    state.owed += at.count * 2.1 * (0.25 + 0.75 * air.precipitation) * step;
    const now = Math.min(40, Math.floor(state.owed));
    state.owed = Math.min(1, state.owed - now);
    camera.getWorldDirection(forward);
    const level = Math.hypot(forward.x, forward.z) || 1;
    const { random } = state;
    for (let n = 0; n < now; n += 1) {
      // Round a spot ahead of the eye, thicker close by.
      const turn = random() * Math.PI * 2;
      const off = LANDING.reach * 0.62 * random() ** 0.8;
      const px = x + (forward.x / level) * 6.5 + Math.cos(turn) * off;
      const pz = z + (forward.z / level) * 6.5 + Math.sin(turn) * off;
      const py = sampleWalkingGroundHeight(px, pz, segments);
      if (!rainReachesPoint(px, py + 0.1, pz) || py < -0.3) continue;
      const turf = turfAt(px, pz);
      if (random() < turf * 0.55) continue;
      const slot = state.next;
      state.next = (slot + 1) % at.count;
      at.setXYZW(slot, px, py + 0.025, pz, state.time);
      if (turf < 0.5 && inYard(px, pz) && wetPools(px, pz, 0.01, air.wetness, 1, 1).pool > 0.5)
        kind.setXYZ(slot, 1, 0.05 + 0.15 * random() ** 2, random());
      else kind.setXYZ(slot, 0, (0.028 + 0.055 * random() ** 3) * (1 - 0.45 * turf), random());
    }
    at.needsUpdate = true;
    kind.needsUpdate = true;
  });

  return (
    <>
      <primitive object={splashes} />
      <primitive object={drips} />
    </>
  );
}

function dripsNear(x: number, z: number): boolean {
  const { dripReach } = LANDING;
  for (const { minX, maxX, minZ, maxZ, edge } of RAIN_SHELTERS) {
    if (edge === undefined) continue;
    const dx = Math.max(minX - x, 0, x - maxX);
    const dz = Math.max(minZ - z, 0, z - maxZ);
    if (dx * dx + dz * dz < dripReach * dripReach) return true;
  }
  return false;
}
