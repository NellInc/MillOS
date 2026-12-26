import * as THREE from 'three';
import { onVisualTerm } from '../../runtime/visualTerms';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { distanceFieldsEnabled, distanceTerm } from '../../shaders/distanceFields';
import { LAKE_BASIN } from '../terrain/lakeBasin';
import { createOrganicLakeSurfaceGeometry } from './organicLakeGeometry';

const SIZE = 128;
export const LAKE_SPAN = 2 * Math.ceil(Math.max(LAKE_BASIN.radiusX, LAKE_BASIN.radiusZ) * 1.12);

// Texel centres in the lake mesh's local XY plane (world X, -Z). Positive
// inside. The UV radius selects the outer ring, never approximates its shape.
export function bakeShore() {
  const g = createOrganicLakeSurfaceGeometry(LAKE_BASIN.radiusX, LAKE_BASIN.radiusZ);
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv');
  const rim: THREE.Vector2[] = [];
  for (let i = 0; i < p.count; i++) {
    if (Math.hypot(uv.getX(i) - 0.5, uv.getY(i) - 0.5) > 0.49999)
      rim.push(new THREE.Vector2(p.getX(i), p.getY(i)));
  }
  g.dispose();
  const data = new Uint16Array(SIZE * SIZE);
  for (let n = 0; n < data.length; n++) {
    const x = (((n % SIZE) + 0.5) / SIZE - 0.5) * LAKE_SPAN,
      y = ((Math.floor(n / SIZE) + 0.5) / SIZE - 0.5) * LAKE_SPAN;
    let d2 = Infinity,
      inside = false;
    for (let i = 1; i < rim.length; i++) {
      const a = rim[i - 1],
        b = rim[i],
        dx = b.x - a.x,
        dy = b.y - a.y;
      const t = THREE.MathUtils.clamp(
        ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy),
        0,
        1
      );
      d2 = Math.min(d2, (x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2);
      if (a.y > y !== b.y > y && x < a.x + (dx * (y - a.y)) / dy) inside = !inside;
    }
    data[n] = THREE.DataUtils.toHalfFloat((inside ? 1 : -1) * Math.sqrt(d2));
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RedFormat, THREE.HalfFloatType);
  texture.colorSpace = THREE.NoColorSpace;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Two periodic slope fields packed in RG and BA. Sparse directional spectrum,
// wavelengths 8-40 cm. Differentiating the waves here keeps the normals
// integrable and avoids a time-dependent FFT or vertex displacement.
export function bakeCapillaries() {
  const slopes = new Float32Array(SIZE * SIZE * 4);
  for (let i = 0; i < 32; i++) {
    const angle = 0.7 * Math.sin(i * 2.39996),
      k = 5 + ((i * 13) % 20);
    const dx = Math.round(k * Math.cos(angle)),
      dy = Math.round(k * Math.sin(angle));
    const weight = (5 * Math.cos(angle)) / k;
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const phase = (2 * Math.PI * (dx * x + dy * y)) / SIZE + i * 4.27;
        const s = (Math.cos(phase) * weight) / k,
          n = 4 * (x + y * SIZE) + 2 * (i % 2);
        slopes[n] += dx * s;
        slopes[n + 1] += dy * s;
      }
  }
  const pixels = Uint8Array.from(slopes, (s) =>
    THREE.MathUtils.clamp(Math.round(127.5 + 23 * s), 0, 255)
  );
  const texture = new THREE.DataTexture(pixels, SIZE, SIZE);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

let shore: THREE.DataTexture | undefined, waves: THREE.DataTexture | undefined;
export const lakeUniforms = {
  uLakeField: distanceTerm('sdfWater'),
  uLakeEdge: distanceTerm('sdfShallows'),
  uLakeShore: {
    get value() {
      return distanceFieldsEnabled() ? (shore ??= bakeShore()) : null;
    },
  },
  uLakeSlopes: {
    get value() {
      return distanceFieldsEnabled() ? (waves ??= bakeCapillaries()) : null;
    },
  },
};
export const lakeFieldGLSL = `
#ifdef MILLOS_LAKE_DISTANCE
uniform sampler2D uLakeShore;
uniform sampler2D uLakeSlopes;
uniform float uLakeField;
uniform float uLakeEdge;
float lakeDistance(vec2 p) {
  vec2 relative = p - vec2(${LAKE_BASIN.x.toFixed(3)},${LAKE_BASIN.z.toFixed(3)});
  return textureLod(uLakeShore, .5+vec2(relative.x,-relative.y)/${LAKE_SPAN.toFixed(2)},0.).r;
}
float lakeRay(vec2 origin, vec2 dir, float fallbackDistance) {
  float t=0.;
  for(int i=0; i<12; ++i) {
    float d=lakeDistance(origin+dir*t);
    if(d<.02) return t+max(d,0.);
    t+=d;
  }
  return fallbackDistance;
}
#endif
`;

// Lean the tips towards the open water. Change actual vertices on the setting
// transition so the depth and shadow passes follow them, keeping roots fixed.
export function bindShoreReeds(g: THREE.BufferGeometry, perches: readonly THREE.Vector3[] = []) {
  const position = g.getAttribute('position') as THREE.BufferAttribute;
  let rest: THREE.BufferAttribute | undefined, bent: THREE.BufferAttribute | undefined;
  let active = false;
  const strength = distanceTerm('sdfReeds');
  function update() {
    const next = strength.value > 0;
    if (active === next) return;
    active = next;
    if (next && !bent) {
      const data = lakeUniforms.uLakeShore.value?.image.data as Uint16Array;
      rest = position.clone();
      bent = rest.clone();
      for (let i = 0; i < rest.count; i++) {
        const x = rest.getX(i),
          z = rest.getZ(i);
        const u = THREE.MathUtils.clamp(Math.floor((0.5 + x / LAKE_SPAN) * SIZE), 1, SIZE - 2);
        const v = THREE.MathUtils.clamp(Math.floor((0.5 - z / LAKE_SPAN) * SIZE), 1, SIZE - 2);
        const k = u + SIZE * v;
        const distance = THREE.DataUtils.fromHalfFloat(data[k]);
        const dx =
          THREE.DataUtils.fromHalfFloat(data[k + 1]) - THREE.DataUtils.fromHalfFloat(data[k - 1]);
        const dz =
          THREE.DataUtils.fromHalfFloat(data[k - SIZE]) -
          THREE.DataUtils.fromHalfFloat(data[k + SIZE]);
        let tip = THREE.MathUtils.smoothstep(rest.getY(i), 0.21, 1.6);
        // Dragonfly feet were fitted to the four tallest seed heads. Keep
        // those stems and a small patch around every contact at rest.
        for (const perch of perches) {
          const r = Math.hypot(x - perch.x, z - perch.z);
          tip *= THREE.MathUtils.smoothstep(r, 0.16, 0.46);
        }
        const shift =
          (0.17 * tip * THREE.MathUtils.smoothstep(distance, -1.6, 0)) /
          Math.max(0.1, Math.hypot(dx, dz));
        bent.setXYZ(i, x + dx * shift, rest.getY(i), z + dz * shift);
      }
    }
    const source = next ? bent : rest;
    if (source) position.copyArray(source.array);
    position.needsUpdate = true;
    g.computeBoundingSphere();
    g.computeBoundingBox();
  }
  const unsubscribe = useGraphicsStore.subscribe(update);
  const release = onVisualTerm('sdfReeds', update);
  return () => {
    unsubscribe();
    release();
    if (rest) {
      position.copyArray(rest.array);
      position.needsUpdate = true;
      g.computeBoundingSphere();
      g.computeBoundingBox();
    }
  };
}
