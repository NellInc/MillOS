import type * as THREE from 'three';
import { onVisualTerm, visualTerm } from '../runtime/visualTerms';

type Lamp = {
  position: THREE.Vector3;
  color: THREE.Color;
  distance: number;
  decay: number;
  direction: THREE.Vector3;
  coneCos: number;
  penumbraCos: number;
};
type Packet = { frame: number; data: Float32Array };
const packets = new WeakMap<Lamp[], Packet>();
// Three owns a different array for each nested render state. Re-read mutable
// colours and view-space positions on every new render, including held draws.
export function lightRows(lamps: Lamp[], spot: boolean, frame: number) {
  const stride = spot ? 16 : 8;
  let packet = packets.get(lamps);
  if (!packet || packet.data.length !== lamps.length * stride) {
    packet = { frame: -1, data: new Float32Array(lamps.length * stride) };
    packets.set(lamps, packet);
  }
  const data = packet.data;
  if (packet.frame !== frame) {
    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i],
        offset = i * stride;
      l.position.toArray(data, offset);
      data[offset + 3] = l.distance;
      l.color.toArray(data, offset + 4);
      data[offset + 7] = l.decay;
      if (spot) {
        l.direction.toArray(data, offset + 8);
        data[offset + 11] = l.coneCos;
        data[offset + 12] = l.penumbraCos;
      }
    }
    packet.frame = frame;
  }
  return data;
}

const declarations = `
#if NUM_POINT_LIGHTS > 0
uniform vec4 millPointRows[ NUM_POINT_LIGHTS * 2 ];
PointLight millPointAt(int i) {
 vec4 a=millPointRows[i*2], b=millPointRows[i*2+1];
 return PointLight(a.xyz,b.xyz,a.w,b.w);
}
#endif
#if NUM_SPOT_LIGHTS > 0
uniform vec4 millSpotRows[ NUM_SPOT_LIGHTS * 4 ];
SpotLight millSpotAt(int i) {
 vec4 a=millSpotRows[i*4], b=millSpotRows[i*4+1], c=millSpotRows[i*4+2];
 return SpotLight(a.xyz,c.xyz,b.xyz,a.w,b.w,c.w,millSpotRows[i*4+3].x);
}
#endif
`;

const hosts = new Set<WeakRef<THREE.Material>>();
// Per-material dispose callbacks become part of the static batch signature.
// Keep the diagnostic registry outside the material and let its owner release it.
const released = new FinalizationRegistry<WeakRef<THREE.Material>>((ref) => hosts.delete(ref));
// Keep this diagnostic opt-in: the four stationary Meadow pairs regressed.
visualTerm('routeLightRows').value = 0;
let enabled = false;
let registered = false;
export function trackLampHost(material: THREE.Material) {
  if (!registered) {
    registered = true;
    onVisualTerm('routeLightRows', (value) => {
      if (enabled === value > 0) return;
      enabled = value > 0;
      for (const ref of hosts) {
        const m = ref.deref();
        if (m) m.needsUpdate = true;
        else hosts.delete(ref);
      }
    });
  }
  const ref = new WeakRef(material);
  hosts.add(ref);
  released.register(material, ref);
}
export function rowSuffix() {
  return enabled ? '|lamp-rows-v1' : '';
}

export function supplyLampRows(
  shader: THREE.WebGLProgramParametersWithUniforms,
  renderer: THREE.WebGLRenderer
) {
  const { uniforms } = shader;
  if (!uniforms.pointLights || !uniforms.spotLights) return;
  // Program variants share a material's most recently compiled uniform bag.
  // Keep both bindings available when the diagnostic switches back and forth.
  for (const spot of [false, true]) {
    const src = uniforms[spot ? 'spotLights' : 'pointLights'] as THREE.IUniform<Lamp[]> & {
      needsUpdate?: boolean;
    };
    const binding = {
      get needsUpdate() {
        return src.needsUpdate;
      },
      get value() {
        return lightRows(
          src.value,
          spot,
          renderer.xr.isPresenting ? NaN : renderer.info.render.frame
        );
      },
    };
    uniforms[spot ? 'millSpotRows' : 'millPointRows'] = binding;
  }
  if (!enabled) return;
  const anchor = '#include <lights_pars_begin>';
  // A derived host can replay the base hook on the same shader.
  if (!shader.fragmentShader.includes(anchor) || shader.fragmentShader.includes(declarations))
    return;
  shader.fragmentShader = shader.fragmentShader
    .replace(anchor, anchor + '\n' + declarations)
    .replace(
      /(point|spot)Lights\[\s*(i|millosLightIndex)\s*\]/g,
      (_, kind, index) =>
        (kind === 'point' ? 'millPointAt' : 'millSpotAt') +
        '(' +
        (index === 'i' ? 'UNROLLED_LOOP_INDEX' : index) +
        ')'
    );
}
