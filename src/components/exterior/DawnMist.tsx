import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RENDER_ORDER } from '../../constants/renderLayers';
import { artOn } from '../../runtime/artSwitches';
import { shownHour } from '../../runtime/openingHour';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { visualTerm } from '../../runtime/visualTerms';
import { getCloudNoiseTexture } from '../../shaders/skyClouds';
import { createAtmosphereState, sampleAtmosphere } from '../../simulation/atmosphere';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { WATER_VISUAL_TIME } from '../../utils/waterAppearance';
import { layOutMist, MIST_CARD_FIELDS, MIST_HOURS, sampleMist } from './dawnMistLayout';

const MIST = visualTerm('artE12mist');

/**
 * finWater: the mist lies low, in torn drifts with clear water between them. A veil is
 * only seen from some way off, so a bird on the near water has none in front of it, and
 * its foot is ragged, so the far waterline is not ruled. Each `LOW_` text stands in for
 * the line after it, which goes when finWater is on for good.
 */
const LOW = artOn('finWater');
/**
 * endWater: over a far shore a dozen veils stand behind each other and added up to one white
 * bar with a ruled foot. There each is thinner and taller, and its foot fades into the water.
 * ART endWater: always, when it is on for good.
 */
const SOFT = artOn('endWater');
const LOW_THICK = `vThick = aForm.y * smoothstep( 13.0, 34.0, level )${
  SOFT ? ' * mix( 1.0, 0.42, smoothstep( 30.0, 75.0, level ) )' : ''
};`;
const LOW_SHAPE = /* glsl */ `
    // Streaks some metres long, drawn out along the air.
    vec2 streak = vec2( vWorld.x * 0.74 + vWorld.z * 0.42, vWorld.z * 1.18 - vWorld.x * 0.30 );
    float torn = texture2D( uNoise,
      streak * 0.052 + vec2( uTime * 0.0046 - vWorld.y * 0.02, vWorld.y * 0.03 ) ).r;
    float drift = broad * 0.26 + wisp * 0.36 + torn * 0.38;
    float side = 1.0 - vCard.x * vCard.x;
    float crest = 0.22 + 0.9 * smoothstep( 0.30, 0.72, torn * 0.6 + wisp * 0.4 );
    float body = 1.0 - smoothstep( 0.1, min( crest, 1.0 ), vCard.y );
    float foot = smoothstep( 0.0, ${SOFT ? '0.42 + 0.5' : '0.16 + 0.5'} * torn + 0.25 * uLift, vCard.y${SOFT ? '' : ' + 0.04'} );
    float standing = side * side * body * foot;
    float along = vCard.y * 2.0 - 1.0;
    float lying = max( 0.0, side - along * along );
    float patchy = smoothstep( 0.40 + uLift * 0.24, 0.62 + uLift * 0.24, drift );
    float thick = mix( standing, 0.34 * lying * lying, vLie ) * patchy * ( 0.4 + 1.3 * torn );
`;
const SHAPE = /* glsl */ `
    float side = 1.0 - vCard.x * vCard.x;
    float crest = 0.34 + 0.95 * smoothstep( 0.25, 0.75, wisp * 0.5 + broad * 0.5 );
    float body = 1.0 - smoothstep( 0.0, min( crest, 1.0 ), vCard.y );
    float foot = smoothstep( 0.0, 0.10 + 0.25 * uLift, vCard.y );
    float standing = side * side * body * ( 0.35 + 0.65 * body ) * foot;
    float along = vCard.y * 2.0 - 1.0;
    float lying = max( 0.0, side - along * along );
    // Clear lanes run through it from the start, and the sun opens them.
    float patchy = smoothstep( 0.24 + uLift * 0.38, 0.60 + uLift * 0.34, broad * 0.6 + wisp * 0.4 );
    float thick = mix( standing, 0.40 * lying * lying, vLie ) * patchy * ( 0.3 + 1.5 * wisp );
`;

/**
 * Soft upright veils that turn to the camera. The mist itself is read from the
 * world, not from the veil: two veils through one place show the same wisp, so
 * nothing swims as you walk, and their edges are lost in each other.
 */
const VERTEX = /* glsl */ `
  attribute vec4 aPlace; // x, the water's y, z, half width
  attribute vec3 aForm;  // height, thickness, seed
  uniform float uLift;
  varying vec3 vWorld;
  varying vec2 vCard;
  varying float vThick;
  varying float vLie;
  #include <fog_pars_vertex>
  void main() {
    vec3 away = aPlace.xyz - cameraPosition;
    float level = max( length( away.xz ), 0.001 );
    vec2 ahead = away.xz / level;
    // Seen along the water a veil stands. Seen from above it lies down on it.
    float steep = clamp( -away.y / length( away ), 0.0, 1.0 );
    vLie = smoothstep( 0.10, 0.42, steep );
    float tall = aForm.x * ( 1.0 + 0.7 * uLift )${
      LOW && SOFT ? ' * mix( 1.0, 1.9, smoothstep( 30.0, 75.0, level ) )' : ''
    };
    vec3 standing = vec3( 0.0, 0.03 + position.y * tall, 0.0 );
    vec3 lying = vec3( ahead.x, 0.0, ahead.y ) * ( position.y * 2.0 - 1.0 ) * aPlace.w;
    lying.y = 0.15 + 0.5 * aForm.z * aForm.x * 0.4;
    vWorld = aPlace.xyz + mix( standing, lying, vLie );
    vWorld.xz += vec2( -ahead.y, ahead.x ) * position.x * aPlace.w;
    vWorld.y += 0.5 * uLift * uLift;
    vCard = vec2( position.x, position.y );
    // Walked into, a veil goes before it can be seen as one.
    ${LOW ? LOW_THICK : 'vThick = aForm.y * smoothstep( 1.5, 14.0, level );'}
    vec4 mvPosition = viewMatrix * vec4( vWorld, 1.0 );
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uAmount;
  uniform float uLift;
  uniform float uGain;
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uGlow;
  uniform vec3 uSunTint;
  uniform float uSunShare;
  uniform vec3 uSunDirection;
  varying vec3 vWorld;
  varying vec2 vCard;
  varying float vThick;
  varying float vLie;
  #include <fog_pars_fragment>
  void main() {
    vec2 at = vWorld.xz * 0.021;
    float broad = texture2D( uNoise, at * 0.45 + vec2( uTime * 0.0011, uTime * 0.0004 ) ).r;
    // Wisps stand up out of it and lean with the air.
    float wisp = texture2D( uNoise,
      at * 1.5 + vec2( uTime * 0.0032 - vWorld.y * 0.009, vWorld.y * 0.006 ) ).r;
${LOW ? LOW_SHAPE : SHAPE}
    float alpha = 1.0 - exp( -thick * vThick * uGain * 2.6 );
    alpha *= uAmount;
    if ( alpha < 0.003 ) discard;
    vec3 ray = normalize( vWorld - cameraPosition );
    float toSun = max( dot( ray, uSunDirection ), 0.0 );
    // Mist is white: it takes only a tinge from the sky that lights it.
    vec3 air = mix( uHorizon, uTop, 0.30 ) + uGlow;
    float light = dot( air, vec3( 0.2126, 0.7152, 0.0722 ) );
    vec3 colour = mix( vec3( 0.94, 0.99, 1.09 ) * light, air, 0.34 ) * ( 1.04 + 0.16 * mix( vCard.y, 0.5, vLie ) );
    colour += uSunTint * uSunShare * ( 0.05 + 0.45 * pow( toSun, 7.0 ) );
    gl_FragColor = vec4( colour, alpha );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const air = createAtmosphereState();
const mist = { amount: 0, lift: 0 };

function createMist() {
  const cards = layOutMist();
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const fields = new THREE.InstancedInterleavedBuffer(cards, MIST_CARD_FIELDS);
  geometry.setAttribute('aPlace', new THREE.InterleavedBufferAttribute(fields, 4, 0));
  geometry.setAttribute('aForm', new THREE.InterleavedBufferAttribute(fields, 3, 4));
  geometry.instanceCount = fields.count;
  // The veils stand up in the shader, so the mesh is told where they are.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -20), 230);
  const material = new THREE.ShaderMaterial({
    name: 'dawn-mist',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
    toneMapped: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uNoise: { value: getCloudNoiseTexture() },
      uTime: WATER_VISUAL_TIME,
      uAmount: { value: 0 },
      uLift: { value: 0 },
      uGain: { value: 1 },
      uTop: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uGlow: { value: new THREE.Color() },
      uSunTint: { value: new THREE.Color() },
      uSunShare: { value: 0 },
      uSunDirection: { value: new THREE.Vector3(0, 1, 0) },
    },
  });
  return { geometry, material, count: fields.count };
}

function Mist() {
  const mesh = useRef<THREE.Mesh>(null);
  const dome = useRef<THREE.Object3D | undefined>(undefined);
  const sparse = useGraphicsStore((state) => state.graphics.quality === 'low');
  const { geometry, material, count } = useMemo(createMist, []);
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
    if (hour <= MIST_HOURS.from || hour >= MIST_HOURS.to) {
      target.visible = false;
      return;
    }
    sampleMist(hour, sampleAtmosphere(gameDay, hour, weather, air), mist);
    const { uniforms } = material;
    uniforms.uAmount.value = mist.amount * MIST.value;
    target.visible = uniforms.uAmount.value > 0.002;
    if (!target.visible) return;
    uniforms.uLift.value = mist.lift;
    uniforms.uGain.value = sparse ? 1.8 : 1;
    geometry.instanceCount = sparse ? count >> 1 : count;
    // Mist is the colour of the sky it stands under.
    if (!dome.current?.parent) dome.current = scene.getObjectByName('analytic-sky-dome');
    const sky = (dome.current as THREE.Mesh | undefined)?.material;
    if (!(sky instanceof THREE.ShaderMaterial)) return;
    uniforms.uTop.value.copy(sky.uniforms.topColor.value);
    uniforms.uHorizon.value.copy(sky.uniforms.horizonColor.value);
    uniforms.uGlow.value
      .copy(sky.uniforms.uAfterglowColor.value)
      .multiplyScalar(0.3 * sky.uniforms.uAfterglow.value);
    uniforms.uSunTint.value.copy(sky.uniforms.uSunTint.value);
    uniforms.uSunShare.value = sky.uniforms.uSunOpacity.value;
    uniforms.uSunDirection.value.copy(sky.uniforms.sunDirection.value);
  });
  return (
    <mesh
      ref={mesh}
      name="dawn-mist"
      visible={false}
      geometry={geometry}
      material={material}
      renderOrder={RENDER_ORDER.steamPlume}
      raycast={() => null}
      dispose={null}
    />
  );
}

/** World coordinates: mount it under a parent that has not been moved. */
export function DawnMist() {
  return useArtSwitch('E12') ? <Mist /> : null;
}
