/** The small things round the river's animals (art entry G6): the stake, the otter's stone, drops and the rising fish. */
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AnimalSkin } from './animalSkin';
import { blend, smooth, swell } from './dayPlan';
import type { Rise } from './fishRises';
import { KINGFISHER_POST, OTTER_STONE, RIVER_WATER } from './riverPlaces';

/** The leaning stake with a stub of its rail, and the flat stone: one draw that never moves. */
export function createPerches(): THREE.Mesh {
  const skin = new AnimalSkin();
  const { x, y, z } = KINGFISHER_POST;
  const grain = (along: number, _up: number, out: number, at: readonly number[]) => {
    const wet = at[1] < RIVER_WATER + 0.09;
    const line = Math.sin(Math.atan2(at[2] - z, at[0] - x) * 9 + along * 5) * 0.5 + 0.5;
    const wood = new THREE.Color(line > 0.55 ? '#8d8474' : '#6e6557').lerp(
      new THREE.Color('#5d6b45'),
      smooth(RIVER_WATER + 0.5 - at[1], 0, 0.5) * 0.45
    );
    return wood.multiplyScalar((wet ? 0.45 : 1) * (0.94 + 0.06 * out));
  };
  // Its worn top is flat enough for two small feet.
  skin.tube(
    0,
    [
      [x + 0.1, RIVER_WATER - 0.75, z + 0.06, 0.062, 0.062],
      [x + 0.055, RIVER_WATER - 0.1, z + 0.03, 0.06, 0.058],
      [x + 0.02, y - 0.35, z + 0.012, 0.053, 0.055],
      [x + 0.002, y - 0.035, z, 0.05, 0.05],
      [x, y - 0.006, z, 0.04, 0.041],
    ],
    grain,
    11,
    3
  );
  skin.tube(
    0,
    [
      [x + 0.03, y - 0.27, z + 0.01, 0.028, 0.033],
      [x + 0.2, y - 0.3, z + 0.03, 0.027, 0.032],
      [x + 0.42, y - 0.36, z + 0.05, 0.022, 0.026],
      [x + 0.5, y - 0.385, z + 0.06, 0.006, 0.01],
    ],
    '#756b5b',
    7,
    2
  );
  const wood = skin.plain();
  const geometry = stoneOnto(wood);
  wood.dispose();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ name: 'river-perches', vertexColors: true, roughness: 0.88 })
  );
  mesh.name = 'river-perches';
  mesh.receiveShadow = mesh.castShadow = true;
  mesh.raycast = () => {};
  return mesh;
}

/** Chips and hollows of a broken stone: the same at the same place, about -1 to 1. */
const rough = (a: number, b: number) =>
  0.55 * Math.sin(a * 2.3 + b * 1.7 + 0.6) +
  0.3 * Math.sin(a * 5.1 - b * 3.4 + 2.1) +
  0.15 * Math.sin(a * 11.7 + b * 7.9 + 4);

/** A slab and two stones that broke off it, dark where they are wet and green at the waterline. */
function stoneOnto(wood: THREE.BufferGeometry): THREE.BufferGeometry {
  const { x, z, long, wide, top } = OTTER_STONE;
  const grey = new THREE.Color('#8f8a7b'),
    warm = new THREE.Color('#a49a80'),
    dark = new THREE.Color('#3d3f36'),
    moss = new THREE.Color('#56642f');
  const rock = (
    [cx, cz, turn, halfLong, halfWide, height]: readonly number[],
    seed: number
  ): THREE.BufferGeometry => {
    // Worn by the river: a flat top that rolls over into its sides, with no edge left on it.
    const rows: readonly (readonly [share: number, y: number])[] = [
      [0, height],
      [0.5, height],
      [0.8, height - 0.003],
      [0.89, height - 0.012],
      [0.955, height - 0.032],
      [1.0, height - 0.064],
      [1.035, height - 0.105],
      [1.075, height - 0.17],
      [1.14, height - 0.3],
      [1.2, height - 0.75],
    ];
    const ROUND = 36;
    const position: number[] = [],
      index: number[] = [];
    rows.forEach(([share, y], r) => {
      for (let k = 0; k < ROUND; k++) {
        const a = (k / ROUND) * Math.PI * 2;
        // Lumps that go right round and meet themselves.
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const out = share * (0.93 + 0.1 * rough(c * 1.4 + seed, s * 1.4 + r * 0.12));
        const u = Math.cos(a) * halfLong * out,
          v = Math.sin(a) * halfWide * out;
        position.push(
          cx + u * Math.cos(turn) + v * Math.sin(turn),
          RIVER_WATER + y + (r < 7 ? 0.005 : 0.02) * rough(u * 6 + seed, v * 7) * Math.min(1, r),
          cz - u * Math.sin(turn) + v * Math.cos(turn)
        );
        if (!r) continue;
        const p = r * ROUND + k,
          q = r * ROUND + ((k + 1) % ROUND);
        index.push(p - ROUND, q - ROUND, p, q - ROUND, q, p);
      }
    });
    const round = new THREE.BufferGeometry();
    round.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    round.setIndex(index);
    const geometry = toCreasedNormals(round, 1.4);
    const at = geometry.getAttribute('position'),
      normal = geometry.getAttribute('normal');
    const colour = new Float32Array(at.count * 3);
    const tint = new THREE.Color();
    for (let i = 0; i < at.count; i++) {
      const [px, py, pz] = [at.getX(i), at.getY(i) - RIVER_WATER, at.getZ(i)];
      const grain = rough(px * 9, pz * 9 + py * 30);
      tint
        .lerpColors(grey, warm, 0.5 + 0.5 * rough(px * 3 + seed, pz * 4))
        .multiplyScalar(0.92 + 0.13 * grain)
        // Moss on the side away from the sun, algae and wet at the waterline.
        .lerp(moss, 0.6 * smooth(rough(px * 4, pz * 5 + seed) + 0.5 * normal.getZ(i), 0.25, 0.7))
        .lerp(dark, 0.85 * (1 - smooth(py + 0.015 * grain, 0.025, 0.085)))
        // What stands under the water takes little of a low sun.
        .multiplyScalar(blend(0.3, 1, smooth(py, -0.06, 0.01)));
      tint.toArray(colour, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    round.dispose();
    return geometry;
  };
  const parts = [
    wood.toNonIndexed(),
    rock([x, z, 0, long, wide, top - RIVER_WATER], 0.2),
    rock([x + 0.86, z - 0.2, 0.5, 0.21, 0.16, 0.055], 2.7),
    rock([x + 0.35, z + 0.6, -0.4, 0.16, 0.11, 0.045], 5.1),
  ];
  const geometry = mergeGeometries(parts)!;
  parts.forEach((part) => part.dispose());
  return geometry;
}

const moving = (mesh: THREE.InstancedMesh, name: string): THREE.InstancedMesh => {
  mesh.name = name;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.userData.dynamic = mesh.userData.noStaticBatch = true;
  mesh.raycast = () => {};
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  return mesh;
};
const place = new THREE.Object3D();
place.rotation.order = 'YXZ';
const release = (mesh: THREE.InstancedMesh) => () => {
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
  mesh.dispose();
};

const DROPS = 16,
  SPLASHES = 3;
export interface Splash {
  readonly mesh: THREE.InstancedMesh;
  begin(): void;
  /** Water thrown up at a place `age` seconds ago; `power` 1 is a heron's bill. */
  add(x: number, y: number, z: number, age: number, power: number): void;
  end(): void;
  dispose(): void;
}
export function createSplash(): Splash {
  const mesh = moving(
    new THREE.InstancedMesh(
      // Shaped as the rising fish is, so that both are drawn by one program.
      new AnimalSkin()
        .tube(
          0,
          [
            [0, -1, 0, 0.01, 0.01],
            [0, 0, 0, 1, 1],
            [0, 1, 0, 0.01, 0.01],
          ],
          '#e9f1f2',
          7,
          3
        )
        .plain(),
      new THREE.MeshStandardMaterial({ name: 'river-drops', vertexColors: true, roughness: 0.12 }),
      DROPS * SPLASHES
    ),
    'river-drops'
  );
  let count = 0;
  return {
    mesh,
    begin() {
      count = 0;
    },
    add(x, y, z, age, power) {
      if (age < 0 || age > 0.75) return;
      for (let i = 0; i < DROPS && count < DROPS * SPLASHES; i++) {
        // Golden angle round the place; those thrown highest fly least far.
        const a = i * 2.39996,
          k = ((i * 7) % DROPS) / DROPS;
        const up = (1.05 + 1.35 * k) * Math.sqrt(power),
          out = (0.75 - 0.5 * k) * power ** 0.6;
        const h = up * age - 4.9 * age * age;
        if (h < -0.02) continue;
        const speed = up - 9.8 * age;
        place.position.set(x + Math.sin(a) * out * age, y + h, z + Math.cos(a) * out * age);
        place.rotation.set(Math.atan2(out, speed), a, 0);
        const size = (0.0055 + (0.007 * ((i * 5) % 7)) / 7) * power ** 0.4;
        place.scale.set(size, size * (1 + 0.5 * Math.abs(speed)), size);
        place.updateMatrix();
        mesh.setMatrixAt(count++, place.matrix);
      }
    },
    end() {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose: release(mesh),
  };
}

const RISING = 5;
export interface Risers {
  readonly mesh: THREE.InstancedMesh;
  begin(): void;
  add(rise: Rise, water: number): void;
  end(): void;
  dispose(): void;
}
/** One in this many comes right out of the water. */
export const leapsClear = (rise: Rise): boolean => rise.strength > 0.88;
/** The back of a fish that takes a fly: nose, back and tail follow one another over. */
export function createRisers(): Risers {
  const skin = new AnimalSkin();
  skin.tube(
    0,
    [
      [0, 0, -0.15, 0.003, 0.013],
      [0, 0, -0.1, 0.012, 0.022],
      [0, 0.002, 0, 0.025, 0.043],
      [0, 0, 0.09, 0.022, 0.034],
      [0, -0.003, 0.14, 0.012, 0.016],
      [0, -0.003, 0.152, 0.002, 0.003],
    ],
    (_along, up) => (up > 0.45 ? '#4c5540' : up > -0.4 ? '#b9b48c' : '#e4e1cb'),
    9,
    2
  );
  // Tail and back fin.
  skin.tube(
    0,
    [
      [0, 0.002, -0.14, 0.003, 0.012],
      [0, 0.004, -0.185, 0.003, 0.05],
      [0, 0.004, -0.2, 0.001, 0.052],
    ],
    '#8d8353',
    6,
    1
  );
  skin.tube(
    0,
    [
      [0, 0.035, 0.03, 0.002, 0.012],
      [0, 0.048, -0.02, 0.0025, 0.026],
      [0, 0.034, -0.06, 0.001, 0.008],
    ],
    '#837a4c',
    6,
    1
  );
  const mesh = moving(
    new THREE.InstancedMesh(
      skin.plain(),
      new THREE.MeshStandardMaterial({ name: 'rising-fish', vertexColors: true, roughness: 0.3 }),
      RISING
    ),
    'rising-fish'
  );
  let count = 0;
  return {
    mesh,
    begin() {
      count = 0;
    },
    add(rise, water) {
      const { age } = rise;
      const clear = leapsClear(rise);
      const from = clear ? -0.28 : -0.45,
        to = clear ? 0.55 : 0.75;
      if (age < from || age > to || count >= RISING) return;
      const u = (age - from) / (to - from);
      const high = clear ? -0.14 + 0.52 * 4 * u * (1 - u) : -0.13 + 0.125 * swell(u, 1, 0.42);
      const along = (u - 0.5) * (clear ? 0.75 : 0.42);
      place.position.set(
        rise.x + Math.sin(rise.heading) * along,
        water + high,
        rise.z + Math.cos(rise.heading) * along
      );
      place.rotation.set(
        (clear ? 1.15 : 0.6) * (2 * u - 1),
        rise.heading,
        clear ? 0.5 * Math.sin(u * 9) : 0
      );
      place.scale.setScalar(0.85 + 0.4 * rise.strength);
      place.updateMatrix();
      mesh.setMatrixAt(count++, place.matrix);
    },
    end() {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose: release(mesh),
  };
}
