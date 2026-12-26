import { memo, useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WATER_VISUAL_TIME } from '../../utils/waterAppearance';
import { LAKE_BASIN } from '../terrain/lakeBasin';
import { CANAL_LOCK_ON } from '../../constants/canalLockLayout';
import { artOn } from '../../runtime/artSwitches';

// Local to the parent craft (world for the canal and lake, pond-centred on
// the east green). Signed turning radius selects the clear side of the perch.
type Site = readonly [
  x: number,
  z: number,
  heading: number,
  radius: number,
  coat: 'drake' | 'hen' | 'swan',
];
export const flights = {
  bridge: [
    [-142.31, -44.61, 1.25, 0.53, 'drake'],
    [-144.77, -46.45, 0.88, 0.46, 'hen'],
    [-145.77, -44.86, 1.52, -0.53, 'hen'],
  ],
  // The swans keep out of a lock that works: the quiet water north of the wharf (E8).
  // ART E8: the second pair goes when E8 is on for good.
  lock: CANAL_LOCK_ON
    ? [
        [-143.2, -12.5, 0.85, 0.81, 'swan'],
        [-145.6, -10.9, 0.45, -0.78, 'swan'],
      ]
    : [
        [-143.2, 57.5, 0.85, 0.81, 'swan'],
        [-145.6, 59.1, 0.45, -0.78, 'swan'],
      ],
  lake: [
    [122.89, 127.54, 0.65, -0.53, 'drake'],
    [124.92, 128.28, 0.92, 0.46, 'hen'],
    [132.85, 121.8, -1.4, -0.55, 'drake'],
    [127.68, 126.21, -0.85, -0.77, 'swan'],
    [129.56, 122.08, -1.25, 0.72, 'swan'],
  ],
  pond: [
    [3.28, 1.87, 2.2, 0.4, 'drake'],
    [-0.65, 3.62, 1.1, 0.41, 'hen'],
  ],
} as const satisfies Record<string, readonly Site[]>;
export function birdTrack(x: number, z: number, tall: boolean, i: number) {
  const phase = x * 0.74 + z * 1.3;
  return {
    phase,
    rate: (tall ? 0.132 : 0.22) + i * 0.017,
    atStart: phase - 0.88 * Math.sin(phase),
  };
}
export type Reach = keyof typeof flights;
/** One bird's course: everything that follows a bird (its body, its wake, its click box) asks `birdAt`. */
export interface Bird {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly r: number;
  readonly phase: number;
  readonly rate: number;
  readonly atStart: number;
  readonly tall: boolean;
  /** ART G5: a bird that swims somewhere says itself where it is (fowl/fowlWater.ts). */
  readonly at?: (time: number, out: BirdPlace) => BirdPlace;
}
export const birdsOf = (reach: Reach): Bird[] =>
  (flights[reach] as readonly Site[]).map(([x, z, yaw, r, coat], i) => {
    const tall = coat === 'swan';
    return { x, z, yaw, r, tall, ...birdTrack(x, z, tall, i) };
  });
export interface BirdPlace {
  x: number;
  z: number;
  /** Turn about y; the bird swims toward (sin, cos) of it. */
  heading: number;
  /** Metres a second through the water. */
  speed: number;
}
/** Where a bird is at `time` on the water's clock, so a seek or a pause is exact. */
export function birdAt(bird: Bird, time: number, out: BirdPlace): BirdPlace {
  if (bird.at) return bird.at(time, out);
  const { x, z, yaw, r, phase, rate, atStart } = bird;
  const a = time * rate + phase;
  const heading = yaw + Math.sign(r) * (a - 0.88 * Math.sin(a) - atStart);
  out.x = x + r * (Math.cos(yaw) - Math.cos(heading));
  out.z = z + r * (Math.sin(heading) - Math.sin(yaw));
  out.heading = heading;
  out.speed = Math.abs(r) * rate * (1 - 0.88 * Math.cos(a));
  return out;
}
const ink = '#172638';

// Elliptical sections following a spine in the profile plane. Each part
// is authored in its own joint frame. All birds and their wakes in a reach
// share a single skin, one lit surface and a fixed conservative cull sphere.
type Section = [y: number, z: number, width: number, depth?: number, x?: number];
export function createWaterfowl(reach: Reach) {
  const positions: number[] = [],
    tints: number[] = [],
    indices: number[] = [],
    skin: number[] = [],
    weights: number[] = [];
  const bones: THREE.Bone[] = [];
  const colour = new THREE.Color();
  function point(joint: number, x: number, y: number, z: number, shade: string) {
    positions.push(x, y, z);
    colour.set(shade).toArray(tints, tints.length);
    skin.push(joint, 0, 0, 0);
    weights.push(1, 0, 0, 0);
  }
  function loft(joint: number, shade: string, rows: Section[], n = 8) {
    const base = positions.length / 3;
    for (let i = 0; i < rows.length; i++) {
      const [y, z, w, h = w, x = 0] = rows[i];
      const prev = rows[Math.max(0, i - 1)],
        next = rows[Math.min(rows.length - 1, i + 1)];
      const dy = next[0] - prev[0],
        dz = next[1] - prev[1],
        len = Math.hypot(dy, dz);
      for (let k = 0; k < n; k++) {
        const angle = (k * Math.PI * 2) / n;
        const rise = (h * Math.sin(angle)) / len;
        point(joint, x + w * Math.cos(angle), y + dz * rise, z - dy * rise, shade);
        const a = base + i * n + k,
          b = base + i * n + ((k + 1) % n);
        if (i) indices.push(a - n, b - n, a, b - n, b, a);
      }
    }
    const end = base + (rows.length - 1) * n;
    for (let i = 1; i < n - 1; i++)
      indices.push(base, base + i + 1, base + i, end, end + i, end + i + 1);
  }
  function wake(joint: number, size: number) {
    for (const side of [-1, 1]) {
      for (let j = 0; j < 2; j++) {
        const base = positions.length / 3;
        for (let k = 0; k <= 10; k++) {
          const f = k / 10,
            span = 0.002 + 0.015 * Math.sin(f * Math.PI);
          const x = 0.15 + j * 0.059 + f * (0.14 + j * 0.023) - 0.072 * (1 - f) ** 4;
          for (const edge of [-1, 1]) {
            point(
              joint,
              side * size * (x + span * 0.5 * edge),
              0,
              size * (0.173 - 0.67 * f - j * 0.139),
              edge === 1 ? '#46807e' : '#a3c7b5'
            );
          }
          const a = base + 2 * k;
          if (k && side === 1) indices.push(a - 2, a - 1, a, a - 1, a + 1, a);
          if (k && side === -1) indices.push(a - 2, a, a - 1, a - 1, a, a + 1);
        }
      }
    }
  }
  function mallard(body: number, head: number, green: boolean) {
    const cover = green ? '#a39986' : '#946139',
      crown = green ? '#07584a' : '#c1854a';
    loft(body, cover, [
      [0.12, -0.31, 0.035, 0.011],
      [0.083, -0.197, 0.09, 0.043],
      [0.056, -0.062, 0.142, 0.108],
      [0.059, 0.054, 0.139, 0.109],
      [0.081, 0.166, 0.09, 0.085],
      [0.096, 0.207, 0.018],
    ]);
    loft(body, green ? '#793e29' : '#ab7143', [
      [0.06, 0.059, 0.128, 0.11],
      [0.066, 0.135, 0.121, 0.116],
      [0.078, 0.19, 0.09, 0.085],
      [0.078, 0.224, 0.031],
    ]);
    loft(
      body,
      green ? ink : '#583921',
      [
        [0.15, -0.32, 0.024, 0.005],
        [0.132, -0.24, 0.053, 0.02],
        [0.117, -0.148, 0.06, 0.018],
      ],
      6
    );
    for (const s of [-1, 1]) {
      const wing = green ? '#695b49' : '#62412c';
      loft(body, wing, [
        [0.15, -0.24, 0.006, 0.004, s * 0.054],
        [0.116, -0.1, 0.055, 0.057, s * 0.088],
        [0.109, 0.035, 0.04, 0.06, s * 0.111],
        [0.112, 0.108, 0.015, 0.019, s * 0.101],
      ]);
      loft(
        body,
        '#f6e6c4',
        [
          [0.132, -0.178, 0.01, 0.01, s * 0.106],
          [0.1, -0.093, 0.014, 0.025, s * 0.138],
          [0.095, -0.042, 0.012, 0.019, s * 0.143],
        ],
        6
      );
      loft(
        body,
        '#343a88',
        [
          [0.129, -0.166, 0.01, 0.006, s * 0.115],
          [0.104, -0.09, 0.013, 0.015, s * 0.143],
          [0.092, -0.056, 0.01, 0.009, s * 0.148],
        ],
        6
      );
      loft(
        body,
        green ? '#ac9b7b' : '#d9a764',
        [
          [0.14, -0.111, 0.009, 0.004, s * 0.128],
          [0.126, 0.01, 0.012, 0.009, s * 0.14],
          [0.115, 0.07, 0.004, 0.003, s * 0.132],
        ],
        5
      );
    }
    loft(head, crown, [
      [-0.036, 0, 0.066],
      [0.057, 0.029, 0.056],
      [0.105, 0.046, 0.053],
      [0.126, 0.066, 0.054],
    ]);
    if (green)
      loft(head, '#fff4da', [
        [0.057, 0.028, 0.058],
        [0.073, 0.034, 0.056],
      ]);
    loft(
      head,
      crown,
      [
        [0.142, -0.013, 0.024, 0.034],
        [0.148, 0.02, 0.065, 0.068],
        [0.147, 0.075, 0.074, 0.073],
        [0.144, 0.12, 0.057, 0.051],
        [0.133, 0.139, 0.031, 0.025],
      ],
      10
    );
    if (!green)
      for (const s of [-1, 1]) {
        loft(
          head,
          '#503422',
          [
            [0.148, 0, 0.009, 0.004, s * 0.046],
            [0.154, 0.055, 0.01, 0.01, s * 0.069],
            [0.154, 0.121, 0.009, 0.006, s * 0.054],
          ],
          6
        );
        loft(
          head,
          '#ffe0a4',
          [
            [0.172, 0.011, 0.004, 0.003, s * 0.052],
            [0.174, 0.06, 0.009, 0.007, s * 0.066],
            [0.168, 0.112, 0.004, 0.005, s * 0.054],
          ],
          6
        );
      }
    loft(head, green ? '#f7bd39' : '#d57731', [
      [0.129, 0.113, 0.029, 0.026],
      [0.126, 0.147, 0.035, 0.021],
      [0.119, 0.206, 0.031, 0.014],
      [0.122, 0.226, 0.022, 0.009],
    ]);
    loft(
      head,
      ink,
      [
        [0.124, 0.214, 0.013, 0.009],
        [0.123, 0.23, 0.009, 0.006],
      ],
      6
    );
  }
  function swan(body: number, head: number) {
    loft(
      body,
      '#d5dad5',
      [
        [0.22, -0.63, 0.044, 0.02],
        [0.133, -0.415, 0.147, 0.087],
        [0.103, -0.21, 0.244, 0.196],
        [0.116, 0.107, 0.268, 0.207],
        [0.142, 0.331, 0.19, 0.167],
        [0.147, 0.455, 0.058, 0.077],
      ],
      10
    );
    for (const s of [-1, 1]) {
      loft(
        body,
        '#f8f0de',
        [
          [0.36, -0.425, 0.032, 0.014, 0.091 * s],
          [0.288, -0.234, 0.134, 0.156, 0.149 * s],
          [0.242, -0.019, 0.115, 0.156, 0.17 * s],
          [0.181, 0.214, 0.071, 0.067, 0.159 * s],
        ],
        10
      );
      for (let f = 0; f < 4; f++) {
        const y = 0.33 - 0.047 * f,
          z = -0.47 + 0.051 * f;
        loft(
          body,
          f % 2 ? '#ecece3' : '#fff8e8',
          [
            [y + 0.092, z, 0.012, 0.008, s * (0.108 + 0.034 * f)],
            [y, z + 0.192, 0.064, 0.065, s * (0.199 + 0.012 * f)],
            [y - 0.009, z + 0.31, 0.054, 0.045, s * 0.239],
            [0.218, 0.125, 0.032, 0.027, s * 0.216],
          ],
          6
        );
      }
    }
    loft(
      head,
      '#fff6e2',
      [
        [-0.115, -0.035, 0.118],
        [0.037, 0.072, 0.082],
        [0.124, 0.08, 0.057],
        [0.235, 0.018, 0.044],
        [0.312, 0, 0.041],
        [0.399, 0.032, 0.041],
        [0.442, 0.09, 0.045],
        [0.448, 0.15, 0.054],
      ],
      10
    );
    loft(
      head,
      '#fff6e2',
      [
        [0.453, 0.056, 0.034],
        [0.47, 0.108, 0.068, 0.063],
        [0.462, 0.183, 0.069, 0.071],
        [0.439, 0.225, 0.045, 0.047],
        [0.434, 0.243, 0.025],
      ],
      10
    );
    loft(head, ink, [
      [0.46, 0.181, 0.072, 0.027],
      [0.455, 0.222, 0.054, 0.046],
      [0.431, 0.254, 0.041, 0.027],
    ]);
    loft(head, '#e36c28', [
      [0.426, 0.239, 0.036, 0.027],
      [0.405, 0.268, 0.038, 0.025],
      [0.39, 0.333, 0.028, 0.016],
    ]);
    loft(
      head,
      ink,
      [
        [0.392, 0.32, 0.03, 0.013],
        [0.39, 0.343, 0.021, 0.01],
      ],
      6
    );
  }
  const sites: readonly Site[] = flights[reach];
  const bounds = new THREE.Box3();
  const flock = sites.map(([x, z, yaw, r, coat], i) => {
    const tall = coat === 'swan';
    bounds.expandByPoint(new THREE.Vector3(x, 0, z));
    const root = new THREE.Bone(),
      body = new THREE.Bone(),
      head = new THREE.Bone(),
      foam = new THREE.Bone();
    root.add(body, foam);
    body.add(head);
    const j = bones.length;
    bones.push(body, head, foam);
    if (tall) swan(j, j + 1);
    else mallard(j, j + 1, coat === 'drake');
    for (const s of [-1, 1]) {
      const y = tall ? 0.472 : 0.154,
        z = tall ? 0.187 : 0.093,
        side = s * 0.068;
      loft(
        j + 1,
        tall ? '#976038' : '#edbd6b',
        [
          [y, z - 0.015, 0.006, 0.004, side],
          [y, z, 0.01, 0.014, side],
          [y, z + 0.014, 0.005, 0.006, side],
        ],
        6
      );
      loft(
        j + 1,
        '#121920',
        [
          [y, z - 0.011, 0.004, 0.007, side * 1.07],
          [y, z, 0.009, 0.011, side * 1.07],
          [y, z + 0.011, 0.004, 0.005, side * 1.07],
        ],
        6
      );
      loft(
        j + 1,
        '#fff8dc',
        [
          [y + 0.004, z + 0.002, 0.0025, 0.003, side * 1.188],
          [y + 0.004, z + 0.006, 0.002, 0.002, side * 1.188],
        ],
        4
      );
    }
    // ART A17: `wake` and the foam bone go when A17 is on for good (waterfowlWake.ts).
    if (!artOn('A17')) wake(j + 2, tall ? 2 : 1);
    head.position.set(0, tall ? 0.228 : 0.113, tall ? 0.271 : 0.114);
    foam.position.y = reach === 'lake' ? 0.0065 : reach === 'pond' ? 0.001 : 0.002;
    const { phase, rate, atStart } = birdTrack(x, z, tall, i);
    return { x, z, yaw, r, phase, rate, atStart, tall, root, body, head, foam };
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skin, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.71 });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = 'waterfowl-' + reach;
  mesh.receiveShadow = true;
  mesh.castShadow = artOn('G8');
  mesh.userData.noStaticBatch = true;
  for (const bird of flock) mesh.add(bird.root);
  mesh.bind(
    new THREE.Skeleton(
      bones,
      bones.map(() => new THREE.Matrix4())
    ),
    new THREE.Matrix4()
  );
  mesh.boundingSphere = bounds.expandByScalar(3.5).getBoundingSphere(new THREE.Sphere());
  const level = reach === 'lake' ? LAKE_BASIN.waterLevel : 0.15;
  const place: BirdPlace = { x: 0, z: 0, heading: 0, speed: 0 };
  let last = NaN;
  function pose(time: number) {
    if (time === last) return;
    last = time;
    for (const bird of flock) {
      const { phase, rate, tall, root, body, head, foam } = bird;
      const a = time * rate + phase;
      birdAt(bird, time, place);
      root.position.set(place.x, level, place.z);
      root.rotation.y = place.heading;
      // Slow into each feeding reach. The neck turns to forage while the
      // narrow wake shortens, then a stroke through the breast carries it on.
      const glide = (1 - Math.cos(a)) * 0.5;
      const feed = (1 - glide) ** 11;
      const stroke = time * 2.52 + phase;
      body.position.y = 0.007 * Math.sin(stroke);
      body.rotation.x = 0.028 * Math.cos(stroke) + 0.041 * feed;
      body.rotation.z = 0.039 * Math.sin(stroke * 0.5);
      head.rotation.set(
        (tall ? 0.34 : 0.95) * feed + 0.067 * Math.sin(stroke * 0.62),
        0.48 * Math.sin(stroke * 0.38) * (1 - 0.73 * feed),
        0.046 * Math.cos(stroke),
        'YXZ'
      );
      foam.scale.set(0.9 + 0.13 * glide, 1, 0.54 + 0.51 * glide + 0.04 * Math.cos(stroke));
    }
  }
  pose(0);
  return {
    mesh,
    pose,
    dispose: () => {
      mesh.skeleton.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

export const Waterfowl = memo(function Waterfowl({ reach }: { reach: Reach }) {
  const flock = useMemo(() => createWaterfowl(reach), [reach]);
  useEffect(() => flock.dispose, [flock]);
  useFrame(() => flock.pose(WATER_VISUAL_TIME.value));
  return <primitive object={flock.mesh} dispose={null} />;
});
