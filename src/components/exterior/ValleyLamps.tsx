/**
 * THE VALLEY'S LAMPS AT NIGHT (E11): finds them, gives them to the lit materials as a field
 * (`shaders/lampField.ts`), and draws every halo in one instanced draw.
 *
 * It is mounted by `ExteriorLampDriver` in place of the older halo, so it costs no draw of its own;
 * the ground discs, some three hundred of them, stop being drawn once the field is in.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RENDER_ORDER } from '../../constants/renderLayers';
import { artOn, artTerm } from '../../runtime/artSwitches';
import { logger } from '../../utils/logger';
import { CIVIC_SHADOW_ATLAS } from '../../shaders/civicLampShadows';
import {
  buildLampField,
  LAMP_CAPACITY,
  LAMP_FIELD_ORIGIN,
  LAMP_FIELD_UNIFORM,
  LAMP_FIELD_WIDTH,
  LAMP_ON_GLSL,
  lampLevelAt,
  type FieldLamp,
  type LampFieldData,
} from '../../shaders/lampField';
import { lampSight } from './lampSight';
import {
  findLamps,
  valleyLamps,
  lampPhase,
  moves,
  samePlaces,
  type LampGlass,
  type LampPlace,
} from './valleyLampList';

/** The village lamps' glass has a material of its own, with this name. */
export const VILLAGE_LAMP_GLASS = 'village-lamp-glass';
/** Read once, as the layout is: with E11 off nothing in this file runs. */
export const VALLEY_LAMPS = artOn('E11');
const STRENGTH = artTerm('E11');

/**
 * The car park's lamp heads. Their lens was a plate under an opaque head, dark from everywhere but
 * underneath, with a halo round it. This is a shallow tray the head sits in, so its lip is lit from
 * the side and from above. Null with the switch off: the plate stays.
 */
export const LIT_MAST_HEAD = VALLEY_LAMPS
  ? ({
      geometry: new THREE.BoxGeometry(0.62, 0.085, 0.36),
      position: [0, 5.105, 0] as [number, number, number],
      rotation: [0, 0, 0] as [number, number, number],
      scale: [1, 1, 1] as [number, number, number],
    } as const)
  : null;

const field: {
  lamps: FieldLamp[];
  data: LampFieldData | null;
  /** The picture the field was last written into, and that picture's version. */
  atlas: THREE.Texture | null;
  version: number;
  /** What the last walk of the scene found: glasses, discs, lights, glasses drawn. */
  found: string;
  /** Where the glasses, the discs and the still lights stood that `data` was made from. */
  places: LampPlace[][];
} = { lamps: [], data: null, atlas: null, version: -1, found: '', places: [] };
const recount = { soon: () => {} };
const phases = new WeakMap<THREE.Light, number>();
let relit = false;
let lastStrength = -1;

/** For the benchmark's own questions (`__MILLOS_LAMPS__.status()`). */
export const valleyLampStatus = () => ({
  live: fieldLive(),
  strength: lastStrength,
  found: field.found,
  lamps: field.lamps.length,
  lighting: field.lamps.filter((lamp) => lamp.candela > 0).length,
  rows: field.data?.rows ?? 0,
  most: field.data?.most ?? 0,
  crowded: field.data?.crowded ?? 0,
  lost: field.data?.lost ?? null,
});
/** The lamps now lighting the valley, for whoever puts something by one (moths, for one). */
export const litValleyLamps = (): readonly FieldLamp[] => field.lamps;

/** For whoever brings lamps into the valley after they were counted, as a yard near the camera does. */
export const countValleyLamps = (): void => recount.soon();

const fieldLive = (): boolean =>
  field.data !== null &&
  field.atlas !== null &&
  field.atlas === CIVIC_SHADOW_ATLAS.value &&
  field.atlas.version === field.version;

/**
 * The frame's lamp level, from the driver. Returns whether the lamps must be set again although the
 * level has not moved: the field has just gone in or out, or the switch was turned.
 */
export function stepValleyLamps(level: number): boolean {
  const strength = fieldLive() ? Math.min(1, Math.max(0, STRENGTH.value)) : 0;
  LAMP_FIELD_UNIFORM.value.set(level > 0.0005 ? strength : 0, level, 0, strength);
  const again = relit || strength !== lastStrength;
  relit = false;
  lastStrength = strength;
  return again;
}
/** Whether the lamps light the ground themselves, so that no disc is painted under them. */
export const lampsLightGround = (): boolean => lastStrength > 0;
/** A lamp's own share of the level: they come on one after another. */
export const lampLightLevel = (light: THREE.Light, level: number): number =>
  lastStrength > 0 ? lampLevelAt(level, phases.get(light) ?? 0) : level;

const HALO_LIMIT = 1024;
const HALO = { perHalf: 4.6, min: 0.34, max: 1.5, peak: 0.6 } as const;
/**
 * A halo is glare: a tight heart and a long faint skirt, not a ball of one brightness. It stands a
 * little in front of its glass, toward the eye, so the fitting's own head does not cut a dark block
 * out of the middle of it.
 */
const HALO_MATERIAL = new THREE.ShaderMaterial({
  name: 'valley-lamp-halo',
  uniforms: { uLampField: LAMP_FIELD_UNIFORM, uHaloPeak: { value: HALO.peak } },
  vertexShader: /* glsl */ `
uniform vec4 uLampField;
attribute vec4 aLamp;
varying vec2 vHalo;
varying vec3 vHaloLight;
${LAMP_ON_GLSL}
void main() {
  vHalo = uv * 2.0 - 1.0;
  float on = lampOn(aLamp.x);
  vec4 centre = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
  float away = max(length(centre.xyz), 0.001);
  centre.xyz *= 1.0 - min(aLamp.z, away * 0.5) / away;
  float size = length(instanceMatrix[0].xyz);
  // Far off, a lamp is a point: its glare keeps a least size on the screen instead of vanishing.
  float least = away * 0.0042;
  float wide = max(size, least);
  vHaloLight = mix(vec3(1.0, 0.56, 0.2), vec3(1.0, 0.72, 0.38), aLamp.y) * (on * size / wide);
  gl_Position = on > 0.0
    ? projectionMatrix * (centre + vec4(position.xy * wide, 0.0, 0.0))
    : vec4(0.0, 0.0, 2.0, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform vec4 uLampField;
uniform float uHaloPeak;
varying vec2 vHalo;
varying vec3 vHaloLight;
void main() {
  float r2 = dot(vHalo, vHalo);
  if (r2 >= 1.0) discard;
  float edge = 1.0 - r2;
  float glare = (exp(-26.0 * r2) * 0.9 + 0.2 / (1.0 + 14.0 * r2)) * edge * edge;
  gl_FragColor = vec4(vHaloLight * (glare * uHaloPeak * uLampField.w), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  fog: false,
});

export interface ValleyLampParts {
  /** The shared lens. The village's own glass is known by its name. */
  glass: THREE.Material;
  pool: THREE.Material;
  lights: Iterable<{ readonly light: THREE.Light }>;
  /** A glass with this `userData` flag has no halo: nobody looks into it. */
  noHalo: string;
}

const shown = (glass: LampGlass, root: THREE.Object3D): boolean => {
  let node: THREE.Object3D | null = glass.object;
  for (; node && node !== root; node = node.parent) if (!node.visible) return false;
  const instanced = glass.object as THREE.InstancedMesh;
  return node === root && !(instanced.isInstancedMesh && glass.index >= instanced.count);
};
const inTree = (glass: LampGlass, root: THREE.Object3D): boolean => {
  let node: THREE.Object3D | null = glass.object;
  while (node && node !== root) node = node.parent;
  return node === root;
};

export const ValleyLamps: React.FC<ValleyLampParts> = ({ glass, pool, lights, noHalo }) => {
  const scene = useThree((state) => state.scene);
  const gl = useThree((state) => state.gl);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const halos = useRef<{ glass: LampGlass; matrix: THREE.Matrix4; shown: boolean }[]>([]);
  const frame = useRef(0);
  const geometry = useMemo(() => {
    const quad = new THREE.PlaneGeometry(2, 2);
    const lamp = new THREE.InstancedBufferAttribute(new Float32Array(HALO_LIMIT * 4), 4);
    return quad.setAttribute('aLamp', lamp);
  }, []);
  useLayoutEffect(() => () => geometry.dispose(), [geometry]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = '';
    let still = 0;
    const isGlass = (mesh: THREE.Mesh) =>
      mesh.material === glass || (mesh.material as THREE.Material).name === VILLAGE_LAMP_GLASS;

    const place = (glasses: LampGlass[]) => {
      const mesh = meshRef.current;
      if (!mesh) return;
      const seen = new Set<string>();
      const lamp = geometry.getAttribute('aLamp') as THREE.InstancedBufferAttribute;
      halos.current = [];
      for (const found of glasses) {
        if (found.object.userData?.[noHalo] || halos.current.length >= HALO_LIMIT) continue;
        // The square's sign and the ramp's strips are glass too, but no single point shines.
        if (found.half > 0.8) continue;
        const spot = [found.x, found.y, found.z].map((v) => Math.round(v * 10)).join();
        if (found.drawn && seen.has(spot)) continue;
        if (found.drawn) seen.add(spot);
        const i = halos.current.length;
        const size = THREE.MathUtils.clamp(found.half * HALO.perHalf, HALO.min, HALO.max);
        const matrix = new THREE.Matrix4()
          .makeScale(size, size, size)
          .setPosition(found.x, found.y, found.z);
        const own = nearestLamp(found.x, found.y, found.z);
        lamp.setXYZW(
          i,
          own?.phase ?? lampPhase(found.x, found.z),
          own?.warmth ?? 0.5,
          found.half + 0.12,
          0
        );
        mesh.setMatrixAt(i, found.drawn ? matrix : HIDDEN);
        halos.current.push({ glass: found, matrix, shown: found.drawn });
      }
      lamp.needsUpdate = true;
      mesh.count = halos.current.length;
      mesh.instanceMatrix.needsUpdate = true;
    };

    const walk = () => {
      if (cancelled) return;
      scene.updateMatrixWorld();
      const { glasses, pools } = findLamps(scene, isGlass, pool);
      const real = [...lights].map(({ light }) => ({
        light,
        at: light.getWorldPosition(new THREE.Vector3()),
      }));
      const found = `${glasses.length} ${pools.length} ${real.length} ${glasses.filter((g) => g.drawn).length}`;
      still = found === last ? still + 1 : 0;
      if (found !== last) {
        last = found;
        field.found = found;
        const spots = real.filter(({ light }) => !moves(light)).map(({ at }) => at);
        const places = [glasses, pools, spots].map((list) =>
          list.map(({ x, y, z }) => ({ x, y, z }))
        );
        // The same lamps in new meshes, as after a static batch, want their halos moved over and
        // nothing more: the field costs tens of milliseconds in one frame.
        if (!field.data || !places.every((list, i) => samePlaces(list, field.places[i]))) {
          field.places = places;
          field.lamps = valleyLamps(glasses, pools, spots, lampSight);
          // Should the valley ever outgrow the picture, the faintest glasses are the ones left out.
          if (field.lamps.length > LAMP_CAPACITY)
            field.lamps = field.lamps.sort((a, b) => b.candela - a.candela).slice(0, LAMP_CAPACITY);
          try {
            field.data = buildLampField(field.lamps);
          } catch (error) {
            // More lamps than the picture holds: the painted discs go on as they were.
            logger.warn('Valley lamps: no field', error);
            field.data = null;
          }
          field.version = -1;
        }
        for (const { light, at } of real)
          phases.set(light, nearestLamp(at.x, at.y, at.z)?.phase ?? lampPhase(at.x, at.z));
        relit = true;
        place(glasses);
      }
      if (still < 3) timer = setTimeout(walk, 2000);
      else timer = undefined;
    };
    recount.soon = () => {
      if (timer !== undefined || cancelled) return;
      last = '';
      still = 0;
      timer = setTimeout(walk, 200);
    };
    timer = setTimeout(walk, 1200);
    // A lost graphics context takes the field with it; the discs stand in until it is written again.
    const lost = () => {
      field.version = -1;
    };
    gl.domElement.addEventListener('webglcontextlost', lost);
    return () => {
      cancelled = true;
      recount.soon = () => {};
      clearTimeout(timer);
      gl.domElement.removeEventListener('webglcontextlost', lost);
      field.lamps = [];
      field.data = null;
      field.atlas = null;
    };
  }, [scene, gl, geometry, glass, pool, lights, noHalo]);

  useFrame(() => {
    if (field.data && !fieldLive()) install(gl);
    const mesh = meshRef.current;
    if (!mesh) return;
    const { y: level, w: strength } = LAMP_FIELD_UNIFORM.value;
    mesh.visible = strength > 0 && level > 0.0005 && mesh.count > 0;
    // A frame-count throttle that only paces work; nothing drawn depends on it.
    frame.current = (frame.current + 1) % 10;
    if (!mesh.visible || frame.current !== 0) return;
    let changed = false;
    for (let i = 0; i < halos.current.length; i += 1) {
      const halo = halos.current[i];
      const now = shown(halo.glass, scene);
      if (now === halo.shown) continue;
      if (!now && !inTree(halo.glass, scene)) {
        recount.soon();
        continue;
      }
      halo.shown = now;
      mesh.setMatrixAt(i, now ? halo.matrix : HIDDEN);
      changed = true;
    }
    if (changed) mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      name="exterior-lamp-glow"
      args={[geometry, HALO_MATERIAL, HALO_LIMIT]}
      count={0}
      boundingSphere={VALLEY_SPHERE}
      renderOrder={RENDER_ORDER.floorMarkings + 1}
      visible={false}
    />
  );
};

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
/** Holds every lamp the field's grid can, and its glow. three keeps a sphere it is given. */
const VALLEY_SPHERE = new THREE.Sphere(new THREE.Vector3(), 700);

function nearestLamp(x: number, y: number, z: number): FieldLamp | null {
  let best: FieldLamp | null = null;
  let least = 2;
  for (const lamp of field.lamps) {
    if (Math.abs(lamp.x - x) >= least) continue;
    const away = Math.hypot(lamp.x - x, lamp.y - y, lamp.z - z);
    if (away < least) {
      least = away;
      best = lamp;
    }
  }
  return best;
}

/** Write the field into the empty margin of the civic lamps' picture on the graphics card. */
function install(gl: THREE.WebGLRenderer): void {
  const atlas = CIVIC_SHADOW_ATLAS.value;
  if (!field.data || !atlas?.image || gl.getContext().isContextLost()) return;
  const source = new THREE.DataTexture(field.data.data, LAMP_FIELD_WIDTH, field.data.rows);
  gl.copyTextureToTexture(source, atlas, null, new THREE.Vector2(...LAMP_FIELD_ORIGIN));
  source.dispose();
  field.atlas = atlas;
  field.version = atlas.version;
}
