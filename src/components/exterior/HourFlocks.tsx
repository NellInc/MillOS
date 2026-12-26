import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { shownHour } from '../../runtime/openingHour';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { createAtmosphereState, sampleAtmosphere } from '../../simulation/atmosphere';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { WATER_VISUAL_TIME } from '../../utils/waterAppearance';
import { HOUR_EVENTS } from '../environment/skyStreak';
import { createFlockNow, FLOCKS, MOST_BIRDS, sampleFlock, type FlockKind } from './hourFlockPaths';

/** Side, up, fore in half wing-spans; a forked tail and a wrist in the wing. */
// prettier-ignore
const BIRD = [
  [0, 0, 0.5], [-0.09, 0, 0.1], [0.09, 0, 0.1], [0, 0, -0.38], [-0.13, 0, -0.62], [0.13, 0, -0.62],
  [0, 0.02, 0.26], [-0.46, 0.02, 0.33], [-1, 0, -0.06], [-0.42, 0, -0.02], [0, 0, -0.12],
  [0.46, 0.02, 0.33], [1, 0, -0.06], [0.42, 0, -0.02],
];
/** The first six are enough for one bird among thousands. */
// prettier-ignore
const FACES = [
  0, 4, 5, 6, 9, 13, 6, 7, 9, 7, 8, 9, 6, 13, 11, 11, 13, 12,
  0, 1, 2, 1, 3, 2, 1, 4, 3, 2, 3, 5, 6, 9, 10, 6, 10, 13,
];

const VERTEX = /* glsl */ `
  attribute vec4 aBird; // its place in the flock, within a ball of 1, and a beat of its own
  uniform float uTime;
  uniform vec3 uCentre;
  uniform vec3 uVelocity;
  uniform vec3 uSpread;
  uniform vec4 uWing; // half span, beats a second, depth, share held out
  uniform float uPour;
  varying float vUnder;
  #include <fog_pars_vertex>
  vec3 place( vec3 at, float t ) {
    // A loose string of birds: each keeps its place, more or less.
    vec3 string = at * uSpread
      + 0.9 * sin( t * vec3( 0.7, 0.9, 0.6 ) + aBird.w * vec3( 6.3, 11.0, 17.0 ) );
    if ( uPour < 0.5 ) return string;
    // One body that folds, thins and turns over on itself.
    float turn = 0.9 * sin( t * 0.31 + at.y * 1.7 ) + t * 0.23;
    float c = cos( turn );
    float s = sin( turn );
    vec3 p = vec3( c * at.x + s * at.z, at.y, c * at.z - s * at.x );
    p.x *= 1.25 + 0.55 * sin( t * 0.37 );
    float waist = p.x - 0.8 * sin( t * 0.29 );
    p.yz *= mix( 1.0, 0.42 + 0.5 * smoothstep( 0.0, 1.0, abs( waist ) ), 0.8 );
    p.y += 0.62 * sin( p.x * 1.7 - t * 0.9 ) + 0.18 * sin( p.z * 3.1 + t * 1.3 );
    p.z += 0.40 * cos( p.x * 1.3 + t * 0.6 );
    // The dark bands that run through it are birds drawn together.
    p.x += 0.15 * sin( p.x * 5.0 - t * 2.4 );
    return p * uSpread + 0.35 * sin( t * 2.1 + aBird.w * vec3( 6.3, 11.0, 17.0 ) );
  }
  void main() {
    vec3 at = uCentre;
    vec3 along = length( uVelocity.xz ) > 0.01 ? normalize( uVelocity ) : vec3( 0.0, 0.0, 1.0 );
    vec3 here = place( aBird.xyz, uTime );
    vec3 pace = ( place( aBird.xyz, uTime + 0.1 ) - here ) * 10.0;
    if ( uPour < 0.5 ) {
      // The string trails out behind the way it flies.
      vec3 out3 = normalize( vec3( along.z, 0.0, -along.x ) );
      here = along * here.x + vec3( 0.0, here.y, 0.0 ) + out3 * here.z;
      pace *= 0.2;
    }
    at += here;
    vec3 flight = uVelocity + pace;
    vec3 fore = length( flight ) > 0.01 ? normalize( flight ) : along;
    vec3 side = normalize( vec3( fore.z, 0.0, -fore.x ) + vec3( 1e-5 ) );
    vec3 up = cross( fore, side );
    float far = length( at - cameraPosition );
    // Never smaller than a few pixels, so a flock far off is still a flock.
    float size = max( uWing.x, far * 0.0030 );
    float phase = 6.2832 * ( uTime * uWing.y * ( 0.92 + 0.16 * aBird.w ) + aBird.w * 7.0 );
    float held = smoothstep( uWing.w - 0.12, uWing.w + 0.12,
      0.5 + 0.5 * sin( uTime * 0.9 + aBird.w * 40.0 ) );
    float reach = abs( position.x );
    float lift = pow( reach, 1.25 ) * mix( 0.16, uWing.z * sin( phase - reach * 0.8 ), held );
    vec3 world = at + size
      * ( side * position.x * ( 1.0 - 0.18 * abs( lift ) ) + up * ( position.y + lift ) + fore * position.z );
    vUnder = clamp( 0.5 + 0.5 * up.y, 0.0, 1.0 );
    vec4 mvPosition = viewMatrix * vec4( world, 1.0 );
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uInk;
  uniform vec3 uSky;
  varying float vUnder;
  #include <fog_pars_fragment>
  void main() {
    gl_FragColor = vec4( uInk * uSky * ( 0.7 + 0.3 * vUnder ), 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Against the sky a bird stays dark: it takes half the haze a wall would.
    vec3 near = gl_FragColor.rgb;
    #include <fog_fragment>
    gl_FragColor.rgb = mix( near, gl_FragColor.rgb, 0.5 );
  }
`;

const chance = (n: number, salt: number): number => {
  const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

function createFlock() {
  const seeds = new Float32Array(MOST_BIRDS * 4);
  for (let i = 0; i < MOST_BIRDS; i++) {
    const round = chance(i, 1) * Math.PI * 2;
    const high = chance(i, 2) * 2 - 1;
    const r = Math.cbrt(chance(i, 3));
    const flat = Math.sqrt(1 - high * high) * r;
    seeds.set([Math.cos(round) * flat, high * r, Math.sin(round) * flat, chance(i, 4)], i * 4);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(BIRD.flat(), 3));
  geometry.setIndex(FACES);
  geometry.setAttribute('aBird', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = 0;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
  const material = new THREE.ShaderMaterial({
    name: 'hour-flock',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.DoubleSide,
    fog: true,
    toneMapped: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: WATER_VISUAL_TIME,
      uCentre: { value: new THREE.Vector3() },
      uVelocity: { value: new THREE.Vector3(0, 0, 1) },
      uSpread: { value: new THREE.Vector3(1, 1, 1) },
      uWing: { value: new THREE.Vector4() },
      uPour: { value: 0 },
      uInk: { value: new THREE.Color() },
      uSky: { value: new THREE.Color() },
    },
  });
  return { geometry, material };
}

const air = createAtmosphereState();
const now = createFlockNow();
const soon = createFlockNow();
/** Hours the plant's clock runs in a render second at its usual pace (30x). */
const HOURS_A_SECOND = 30 / 3600;

function Flock() {
  const mesh = useRef<THREE.Mesh>(null);
  const dome = useRef<THREE.Object3D | undefined>(undefined);
  const dressed = useRef<FlockKind | null>(null);
  const { geometry, material } = useMemo(createFlock, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );
  useFrame(({ scene }) => {
    const target = mesh.current;
    if (!target) return;
    const { gameDay, gameTime, weather } = useGameSimulationStore.getState();
    const hour = shownHour(gameTime);
    const time = WATER_VISUAL_TIME.value;
    sampleFlock(hour, time, now);
    target.visible = now.kind !== null && now.share * HOUR_EVENTS.value > 0;
    if (!target.visible || !now.kind) return;
    // Birds sit out the rain.
    if (sampleAtmosphere(gameDay, hour, weather, air).precipitation > 0.1) {
      target.visible = false;
      return;
    }
    const look = FLOCKS[now.kind];
    const { uniforms } = material;
    if (dressed.current !== now.kind) {
      dressed.current = now.kind;
      uniforms.uWing.value.set(look.wing, look.beat, look.depth, look.glide);
      uniforms.uPour.value = look.pour;
      uniforms.uInk.value.set(look.ink);
      geometry.setDrawRange(0, look.faces * 3);
    }
    geometry.instanceCount = Math.max(1, Math.round(look.birds * now.share * HOUR_EVENTS.value));
    uniforms.uSpread.value.fromArray(look.spread).multiplyScalar(now.loose);
    uniforms.uCentre.value.copy(now.centre);
    geometry.boundingSphere?.center.copy(now.centre);
    sampleFlock(hour + 0.2 * HOURS_A_SECOND, time + 0.2, soon);
    if (soon.kind) uniforms.uVelocity.value.subVectors(soon.centre, now.centre).multiplyScalar(5);
    if (!dome.current?.parent) dome.current = scene.getObjectByName('analytic-sky-dome');
    const sky = (dome.current as THREE.Mesh | undefined)?.material;
    if (sky instanceof THREE.ShaderMaterial)
      uniforms.uSky.value.copy(sky.uniforms.horizonColor.value);
  });
  return (
    <mesh
      ref={mesh}
      name="hour-flock"
      visible={false}
      geometry={geometry}
      material={material}
      raycast={() => null}
      dispose={null}
    />
  );
}

/** World coordinates. Not mounted for a visitor who asks for less motion. */
export function HourFlocks() {
  const on = useArtSwitch('E12');
  const still = useReducedMotion();
  return on && !still ? <Flock /> : null;
}
