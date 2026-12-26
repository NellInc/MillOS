/**
 * One mesh for all the pigeons on the tower (F9), posed on the processor: a few
 * thousand corners, and only while the birds are in the air. A sitting flock is a
 * still mesh.
 */
import * as THREE from 'three';
import { createPigeonPose, pigeonAt, PIGEONS } from './pigeonFlight';

/** A big wood pigeon: 45 cm from beak to tail, 90 cm across the wings. */
const BODY = 0,
  LEFT_INNER = 1,
  LEFT_OUTER = 2,
  RIGHT_INNER = 3,
  RIGHT_OUTER = 4;
/** Shoulder and wrist, metres from the middle of the body; beak along +z. */
const SHOULDER = { x: 0.045, y: 0.045, z: 0.05 };
const WRIST = 0.19;

interface Corner {
  part: number;
  p: THREE.Vector3;
  n: THREE.Vector3;
  c: THREE.Color;
}

const SLATE = '#77828f',
  DARK = '#3d4650',
  NECK = '#4c6d68',
  BAR = '#2b3036',
  PALE = '#c4cad0',
  BEAK = '#8b6f5c';

function template(): { corners: Corner[]; index: number[] } {
  const corners: Corner[] = [];
  const index: number[] = [];
  const add = (
    part: number,
    geometry: THREE.BufferGeometry,
    colour: string | ((p: THREE.Vector3) => string)
  ) => {
    const p = geometry.getAttribute('position'),
      n = geometry.getAttribute('normal');
    const base = corners.length;
    for (let i = 0; i < p.count; i++) {
      const at = new THREE.Vector3().fromBufferAttribute(p, i);
      corners.push({
        part,
        p: at,
        n: new THREE.Vector3().fromBufferAttribute(n, i),
        c: new THREE.Color(typeof colour === 'string' ? colour : colour(at)),
      });
    }
    const list = geometry.index!;
    for (let i = 0; i < list.count; i++) index.push(base + list.getX(i));
    geometry.dispose();
  };
  // Breast to rump, the head on its neck, the beak and the fan of the tail.
  add(BODY, new THREE.SphereGeometry(1, 8, 6).rotateX(Math.PI / 2).scale(0.068, 0.07, 0.15), (p) =>
    p.z > 0.07 ? NECK : SLATE
  );
  add(
    BODY,
    new THREE.SphereGeometry(1, 7, 5).scale(0.04, 0.042, 0.052).translate(0, 0.062, 0.165),
    DARK
  );
  add(
    BODY,
    new THREE.ConeGeometry(0.012, 0.04, 4).rotateX(Math.PI / 2).translate(0, 0.055, 0.23),
    BEAK
  );
  const tail = new THREE.BoxGeometry(1, 0.012, 0.17, 1, 1, 2).translate(0, 0.012, -0.2);
  const tp = tail.getAttribute('position');
  for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) * (0.07 + (-0.115 - tp.getZ(i)) * 0.42));
  add(BODY, tail, (p) => (p.z < -0.25 ? BAR : SLATE));
  // Each wing is an inner and an outer leaf with a face above and one below.
  const leaf = (outline: readonly (readonly [number, number])[], above: boolean) => {
    const shape = new THREE.ShapeGeometry(
      new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)))
    );
    // (x, y) of the outline becomes (x, z); looking up from below it faces down.
    shape.rotateX(Math.PI / 2);
    const n = shape.getAttribute('normal');
    const flip = above ? 1 : -1;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, flip, 0);
    return shape.translate(0, above ? 0.004 : -0.004, 0);
  };
  const inner = [
    [0, 0.06],
    [WRIST, 0.085],
    [WRIST, -0.085],
    [0.02, -0.1],
  ] as const;
  const outer = [
    [0, 0.085],
    [0.12, 0.045],
    [0.235, -0.06],
    [0.15, -0.085],
    [0, -0.085],
  ] as const;
  for (const side of [1, -1])
    for (const above of [true, false]) {
      for (const [part, outline] of [
        [side > 0 ? LEFT_INNER : RIGHT_INNER, inner],
        [side > 0 ? LEFT_OUTER : RIGHT_OUTER, outer],
      ] as const) {
        const g = leaf(
          outline.map(([x, z]) => [x * side, z] as const),
          above
        );
        const upper = part === LEFT_OUTER || part === RIGHT_OUTER ? DARK : SLATE;
        const from = index.length;
        add(part, g, above ? (p) => (p.z < -0.07 ? BAR : upper) : PALE);
        // Wind every triangle to its own normal, whichever way the outline ran.
        for (let t = from; t < index.length; t += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => corners[index[t + k]]);
          const way = b.p.clone().sub(a.p).cross(c.p.clone().sub(a.p)).dot(a.n);
          if (way < 0) [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]];
        }
      }
    }
  return { corners, index };
}

export interface PigeonFlock {
  readonly geometry: THREE.BufferGeometry;
  /** Put every bird where it is `since` seconds after the first of `strokes` strokes; 0 strokes: all sit. */
  pose(since: number, strokes: number): void;
}

export function createPigeonFlock(): PigeonFlock {
  const { corners, index } = template();
  const each = corners.length,
    count = PIGEONS.length;
  const position = new Float32Array(each * count * 3),
    normal = new Float32Array(each * count * 3),
    colour = new Float32Array(each * count * 3);
  const indices = new Uint16Array(index.length * count);
  // Mostly slate blue; a few nearly white ones and two red ones among them.
  const coats = PIGEONS.map((bird, i) => {
    if (i % 9 === 3) return new THREE.Color(1.75, 1.72, 1.66);
    if (i === 6 || i === 17) return new THREE.Color(1.35, 0.92, 0.76);
    return new THREE.Color().setScalar(0.78 + 0.42 * ((bird.seed * 13.7) % 1));
  });
  for (let b = 0; b < count; b++) {
    index.forEach((v, i) => (indices[b * index.length + i] = b * each + v));
    corners.forEach(({ c }, i) => {
      const o = (b * each + i) * 3;
      colour[o] = c.r * coats[b].r;
      colour[o + 1] = c.g * coats[b].g;
      colour[o + 2] = c.b * coats[b].b;
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(each * count * 2), 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 32, 55), 38);

  // The template as plain numbers, for the loop.
  const parts = Uint8Array.from(corners, (c) => c.part);
  const px = Float32Array.from(corners, (c) => c.p.x),
    py = Float32Array.from(corners, (c) => c.p.y),
    pz = Float32Array.from(corners, (c) => c.p.z),
    nx = Float32Array.from(corners, (c) => c.n.x),
    ny = Float32Array.from(corners, (c) => c.n.y),
    nz = Float32Array.from(corners, (c) => c.n.z);
  const bird = createPigeonPose();
  const body = new THREE.Matrix4(),
    joint = new THREE.Matrix4(),
    piece = new THREE.Matrix4(),
    turn = new THREE.Euler();
  const whole = [
    body,
    new THREE.Matrix4(),
    new THREE.Matrix4(),
    new THREE.Matrix4(),
    new THREE.Matrix4(),
  ];

  const pose = (since: number, strokes: number) => {
    for (let b = 0; b < count; b++) {
      pigeonAt(b, since, strokes, bird);
      const { fold } = bird;
      body.makeRotationFromEuler(turn.set(-bird.pitch, bird.yaw, -bird.roll, 'YXZ'));
      // Sitting, the feet are 9 cm under the middle of the body.
      body.setPosition(bird.x, bird.y + 0.1 * fold + 0.02, bird.z);
      for (const side of [1, -1]) {
        // Spread: the shoulder lifts the wing. Folded: it lies back along the flank,
        // its tip over the tail.
        const at = side > 0 ? LEFT_INNER : RIGHT_INNER;
        joint.makeRotationFromEuler(
          turn.set(
            0.05 * fold,
            side * 1.42 * fold,
            side * (bird.wing * (1 - fold) - 1.05 * fold),
            'ZYX'
          )
        );
        joint.setPosition(side * SHOULDER.x, SHOULDER.y, SHOULDER.z);
        whole[at].multiplyMatrices(body, joint);
        piece.makeRotationZ(side * bird.tip * (1 - fold));
        piece.setPosition(side * WRIST * (1 - 0.35 * fold), 0.003 * fold, 0);
        whole[at + 1].multiplyMatrices(whole[at], piece);
      }
      for (let i = 0; i < each; i++) {
        const m = whole[parts[i]].elements;
        const o = (b * each + i) * 3;
        const x = px[i],
          y = py[i],
          z = pz[i];
        position[o] = m[0] * x + m[4] * y + m[8] * z + m[12];
        position[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        position[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        normal[o] = m[0] * nx[i] + m[4] * ny[i] + m[8] * nz[i];
        normal[o + 1] = m[1] * nx[i] + m[5] * ny[i] + m[9] * nz[i];
        normal[o + 2] = m[2] * nx[i] + m[6] * ny[i] + m[10] * nz[i];
      }
    }
    geometry.getAttribute('position').needsUpdate = true;
    geometry.getAttribute('normal').needsUpdate = true;
  };
  pose(0, 0);
  return { geometry, pose };
}
