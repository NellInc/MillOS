/**
 * Leaves on their way down (E17), while the trees shed and no longer. One draw
 * for the valley, placed wholly in the shader from the wind's clock (the render
 * clock, D-122): a leaf's place is its age, and each falls a whole number of
 * times in the wind's period, so the wrap cannot be seen. They fall under the
 * tree they came from, a little downwind.
 */
import * as THREE from 'three';
import { treeSeed } from '../scenery/treeForms';
import { WIND_PERIOD, WIND_UNIFORMS } from '../scenery/WindDriver';
import { KIND_YEARS } from '../scenery/valleyTrees/treeSeason';
import type { TreeKind } from '../scenery/valleyTrees/treeKinds';

/** Written by the driver: the share of them in the air, 0 to 1. */
export const FALLING = { value: 0 };
/** Most in the air at once, at two triangles each. */
const MOST = 1400;

export interface ShedTree {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly crown: number;
  readonly height: number;
  readonly kind: TreeKind;
}

const PARS = /* glsl */ `
attribute vec4 leafFall;
uniform float uWindTime, uFalling;
uniform vec2 uWindDir;
mat3 leafTurn;
vec3 leafAt;
void leafGo() {
  float age = fract( uWindTime * leafFall.y / ${WIND_PERIOD.toFixed(8)} + leafFall.x );
  float own = leafFall.x * 6.2832;
  float rock = sin( age * 23.0 + own );
  float spin = age * ( 14.0 + 11.0 * leafFall.w ) + own * 3.0;
  float lean = 0.5 + 0.55 * rock;
  float a = cos( spin ), b = sin( spin ), c = cos( lean ), d = sin( lean );
  leafTurn = mat3( a, 0.0, - b, b * d, c, a * d, b * c, - d, a * c );
  vec2 side = vec2( cos( own * 5.0 ), sin( own * 5.0 ) );
  leafAt = vec3( 0.0, leafFall.z * ( 1.0 - age ) + 0.12 * abs( rock ) * ( 1.0 - age ), 0.0 );
  leafAt.xz += side * 0.42 * rock * ( 1.0 - 0.5 * age ) + uWindDir * age * ( 0.5 + 0.9 * leafFall.w );
  // Out of the crown, and gone into the litter.
  float seen = step( fract( leafFall.w * 7.13 ), uFalling ) * smoothstep( 0.0, 0.03, age ) * ( 1.0 - smoothstep( 0.985, 1.0, age ) );
  leafTurn *= seen;
}
`;

let made: THREE.MeshStandardMaterial | undefined;
function material(): THREE.MeshStandardMaterial {
  if (made) return made;
  const own = new THREE.MeshStandardMaterial({
    name: 'falling-leaves',
    roughness: 0.85,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  own.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uWindTime: WIND_UNIFORMS.uWindTime,
      uWindDir: WIND_UNIFORMS.uWindDir,
      uFalling: FALLING,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace(
        '#include <beginnormal_vertex>',
        'leafGo();\nvec3 objectNormal = normalize( leafTurn * normal + vec3( 0.0, 1e-4, 0.0 ) );'
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = leafTurn * position + leafAt;');
  };
  own.customProgramCacheKey = () => 'millos_falling_leaves_v1';
  made = own;
  return own;
}

/** A pointed leaf, creased down its middle. */
function leaf(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [-0.075, 0, 0, 0.01, 0.014, 0.043, 0.09, 0, 0, 0.01, 0.014, -0.043],
      3
    )
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}

export function fallingLeaves(trees: readonly ShedTree[]): THREE.InstancedMesh {
  const each = Math.min(9, MOST / Math.max(1, trees.length));
  const count = Math.floor(each * trees.length);
  const geometry = leaf();
  const mesh = new THREE.InstancedMesh(geometry, material(), count);
  mesh.name = 'falling-leaves';
  const fall = new Float32Array(count * 4);
  const matrix = new THREE.Matrix4(),
    colour = new THREE.Color(),
    other = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const { x, y, z, crown, height, kind } = trees[Math.floor(i / each)];
    const seed = (k: number) => treeSeed([x + i * 0.77, 0, z - i * 1.31], 120 + k);
    const a = seed(0) * Math.PI * 2,
      r = Math.sqrt(seed(1)) * crown * 0.92;
    mesh.setMatrixAt(i, matrix.makeTranslation(x + Math.cos(a) * r, y + 0.03, z + Math.sin(a) * r));
    fall.set(
      [seed(2), 5 + Math.floor(seed(3) * 4), height * (0.45 + 0.35 * seed(4)), seed(5)],
      i * 4
    );
    const [from, to] = KIND_YEARS[kind].turned;
    mesh.setColorAt(i, colour.set(from).lerp(other.set(to), seed(6)).multiplyScalar(1.25));
  }
  geometry.setAttribute('leafFall', new THREE.InstancedBufferAttribute(fall, 4));
  mesh.userData.dynamic = true;
  mesh.raycast = () => undefined;
  mesh.computeBoundingSphere();
  if (mesh.boundingSphere) mesh.boundingSphere.radius += 14;
  return mesh;
}
