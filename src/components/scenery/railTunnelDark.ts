/**
 * What makes the railway's tunnel mouths dark and their hill wooded (finishing round,
 * station 9). Seen from the platforms the mouth was paler than the brick round it:
 * the haze between lay on the lining and on the black behind it as if they were a
 * hillside in the sun, and the lining was as bright 20 m in as at the arch.
 */
import * as THREE from 'three';
import { RAILWAY } from '../../constants/railwayLayout';
import { ROAD_TUNNEL_EARTH_MATERIAL, ROAD_TUNNEL_HILL } from './Tunnel';
import type { StandTree } from './valleyTrees/placing';
import type { TreeKind } from './valleyTrees/treeKinds';

/** How much of the valley's haze a dark hole takes: enough to sit back with its hill. */
const HAZE_IN_THE_DARK = 0.3;

/** For a material seen only down the bore. */
function dimHaze<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `vec3 beforeHaze = gl_FragColor.rgb;
      #include <fog_fragment>
      gl_FragColor.rgb = mix( beforeHaze, gl_FragColor.rgb, ${HAZE_IN_THE_DARK.toFixed(2)} );`
    );
  };
  material.customProgramCacheKey = () => 'millos-rail-tunnel-dark-v1';
  return material;
}

/** Daylight left at `d` metres in, from 1 at the mouth. */
export const boreLight = (d: number) => Math.max(0.012, Math.exp(-Math.max(0, d) / 4.2));

/** Half width of the bore and the height its arch springs from, as the portal's opening. */
const HALF = 4;
const SPRING = 2.5;

/**
 * The lining in one piece, walls and arch, from the facade in along -z. Its light is
 * painted on: bright brick at the mouth, soot above, black from fifteen metres in.
 */
export function createDarkBore(length: number): THREE.BufferGeometry {
  const profile: [number, number][] = [
    [-HALF, -0.35],
    [-HALF, 1],
    [-HALF, SPRING],
  ];
  const arc = 16;
  for (let i = 1; i < arc; i++) {
    const a = Math.PI - (i * Math.PI) / arc;
    profile.push([Math.cos(a) * HALF, SPRING + Math.sin(a) * HALF]);
  }
  profile.push([HALF, SPRING], [HALF, 1], [HALF, -0.35]);
  const depths = [-0.05, 1.2, 2.6, 4.4, 6.6, 9.4, 13, 18, length];
  const position: number[] = [];
  const colour: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const d of depths) {
    let along = 0;
    profile.forEach(([x, y], i) => {
      if (i) along += Math.hypot(x - profile[i - 1][0], y - profile[i - 1][1]);
      position.push(x, y, -d);
      // Engines pass under the crown: it is sooted right out to the arch.
      const soot = 1 - 0.72 * THREE.MathUtils.smoothstep(y, 2.6, 6);
      const light = boreLight(d) * soot * 0.62;
      colour.push(light, light * 0.95, light * 0.9);
      uv.push(d / 3, along / 8);
    });
  }
  const n = profile.length;
  for (let r = 0; r < depths.length - 1; r++)
    for (let i = 0; i < n - 1; i++) {
      const a = r * n + i;
      index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  // And the black it ends in, facing out.
  const end = position.length / 3;
  for (const [x, y] of [
    [-4.2, -0.4],
    [4.2, -0.4],
    [4.2, 6.7],
    [-4.2, 6.7],
  ]) {
    position.push(x, y, 0.08 - length);
    colour.push(0, 0, 0);
    uv.push(0, 0);
  }
  index.push(end, end + 1, end + 2, end, end + 2, end + 3);
  const g = new THREE.BufferGeometry();
  g.name = 'railway-tunnel-dark-bore';
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

let bore: { geometry: THREE.BufferGeometry; lining: THREE.Material } | null = null;
/** Both mouths' lining, shared; never dispose. */
export function darkBore(map: THREE.Texture, normalMap: THREE.Texture) {
  return (bore ??= {
    geometry: createDarkBore(RAILWAY.boreDepth),
    lining: dimHaze(
      new THREE.MeshStandardMaterial({
        name: 'railway-tunnel-dark-bore',
        map,
        normalMap,
        vertexColors: true,
        roughness: 0.96,
        metalness: 0,
        envMapIntensity: 0.1,
        side: THREE.DoubleSide,
      })
    ),
  });
}

/**
 * Soot on the brick over the arch, thickest at its crown: a fan just off the wall's
 * face, its darkness carried by each corner. Local frame of the facade.
 */
export function createArchSoot(z: number): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(4.4, 7.9, 28, 5, Math.PI * 0.1, Math.PI * 0.8);
  const p = g.getAttribute('position');
  const rgba = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const [x, y] = [p.getX(i), p.getY(i)];
    const r = Math.hypot(x, y);
    const up = Math.max(0, y / r);
    const side = THREE.MathUtils.smoothstep(up, 0.2, 0.8);
    const ragged = 0.8 + 0.2 * Math.sin(x * 2.1 + 1.3) * Math.sin(r * 2.7 + x);
    rgba[i * 4 + 3] = 0.82 * side * (1 - THREE.MathUtils.smoothstep(r, 5.4, 7.85)) * ragged;
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
  return g.translate(0, SPRING, z);
}

/** The arch's stone ring, blackened toward its crown. */
export function createSootedArch(): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(4.5, 0.6, 8, 20, Math.PI);
  const p = g.getAttribute('position');
  const colour = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const up = THREE.MathUtils.smoothstep(y / Math.hypot(x, y), 0.25, 1);
    const inner = 1 - THREE.MathUtils.smoothstep(Math.hypot(x, y), 4.1, 5.1);
    const light = 1 - 0.62 * up - 0.24 * inner - 0.06 * Math.sin(x * 5 + z);
    colour.set([light, light * 0.985, light * 0.96], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  return g;
}

/**
 * More of a wood on the hill: a skyline over the mouth, trees and scrub on the slope
 * behind the parapet and down both flanks. Drawn by the valley's own trees (E2), with
 * the thirteen oaks already there.
 */
export const RAIL_TUNNEL_WOOD: readonly StandTree[] = (() => {
  const bank = new THREE.Mesh(ROAD_TUNNEL_HILL, ROAD_TUNNEL_EARTH_MATERIAL);
  bank.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const spots: readonly (readonly [number, number, TreeKind, number])[] = [
    // On the slope behind the parapet.
    [-8.6, -6.6, 'rowan', 0.6],
    [-4.6, -8.2, 'oak', 0.52],
    [-0.8, -7.4, 'apple', 0.62],
    [3.4, -8.6, 'birch', 0.62],
    [7.6, -6.8, 'oak', 0.5],
    [10.6, -5.6, 'apple', 0.55],
    // The skyline.
    [-6.8, -15, 'beech', 0.72],
    [-2.2, -13.5, 'birchTall', 0.74],
    [6.2, -16, 'oak', 0.78],
    [-3.6, -26, 'oakOld', 0.66],
    [7.4, -27, 'beech', 0.74],
    [-10.4, -26, 'oak', 0.76],
    // Down the flanks, thinning into scrub.
    [-15, -7.5, 'oak', 0.6],
    [-17.2, -14, 'birch', 0.72],
    [-17.8, -23, 'oak', 0.66],
    [-16.4, -32, 'beech', 0.68],
    [15.2, -8, 'rowan', 0.66],
    [17, -16, 'oak', 0.68],
    [17.8, -25, 'birch', 0.7],
    [16.2, -33, 'oak', 0.72],
    [-12.6, -4.4, 'apple', 0.5],
    [13.2, -4.6, 'apple', 0.48],
    [18.6, -10.5, 'apple', 0.55],
    [-18.8, -9.5, 'apple', 0.55],
    [11.2, -21, 'birchTall', 0.72],
    [-13, -45, 'oak', 0.74],
    [12.6, -46, 'beech', 0.7],
  ];
  return spots.flatMap(([x, z, kind, size]) => {
    ray.ray.origin.set(x, 40, z);
    const hit = ray.intersectObject(bank)[0];
    // Off the hill's skirt there is nothing to stand on.
    if (!hit || hit.point.y < 0.6) return [];
    return [
      {
        position: [x, hit.point.y - 0.05, z],
        kind,
        scale: [size, size * (0.94 + 0.12 * Math.abs(Math.sin(x * 3.1 + z))), size],
      },
    ];
  });
})();
