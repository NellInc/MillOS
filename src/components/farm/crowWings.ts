import * as THREE from 'three';

/**
 * A crow's two open wings, drawn only while it flies: an arm, a hand and five
 * separate flight feathers a side, flat-shaded like the bird. The body's own
 * wings stay folded, as delivered. One small mesh, bent by writing its points:
 * the arm lifts at the shoulder and the hand follows a little late.
 *
 * Bird frame: facing +Z, shoulders on X, up +Y.
 */
const SHOULDER = 0.05;
const WRIST = 0.17;

/** Outline of one wing laid flat: distance out from the shoulder, and along the body. */
function feathers() {
  const points: [number, number][] = [];
  const faces: number[] = [];
  const at = (x: number, z: number) => points.push([x, z]) - 1;
  const quad = (a: number, b: number, c: number, d: number) => faces.push(a, b, c, a, c, d);
  // Arm and coverts, with a scalloped trailing edge.
  const root = [at(0, 0.055), at(0, -0.12)];
  const mid = [at(0.09, 0.085), at(0.085, -0.135)];
  const wrist = [at(WRIST, 0.095), at(WRIST, -0.125)];
  const lap = [at(0.045, -0.145), at(0.13, -0.15)];
  quad(root[0], root[1], mid[1], mid[0]);
  quad(mid[0], mid[1], wrist[1], wrist[0]);
  faces.push(root[1], lap[0], mid[1], mid[1], lap[1], wrist[1]);
  // The hand, narrowing, and five fingers fanned from it.
  const hand = [at(0.26, 0.072), at(0.25, -0.085)];
  quad(wrist[0], wrist[1], hand[1], hand[0]);
  for (let n = 0; n < 5; n += 1) {
    const t = n / 4;
    const turn = THREE.MathUtils.lerp(0.06, 1.12, t);
    const long = [0.17, 0.19, 0.18, 0.15, 0.12][n];
    const x = THREE.MathUtils.lerp(0.25, 0.225, t),
      z = THREE.MathUtils.lerp(0.058, -0.075, t);
    const cos = Math.cos(turn),
      sin = Math.sin(turn);
    const wide = 0.02;
    const base = [at(x + sin * wide, z + cos * wide), at(x - sin * wide, z - cos * wide)];
    const far = [
      at(x + cos * long * 0.72 + sin * wide * 0.9, z - sin * long * 0.72 + cos * wide * 0.9),
      at(x + cos * long * 0.76 - sin * wide * 0.9, z - sin * long * 0.76 - cos * wide * 0.9),
    ];
    const tip = at(x + cos * long, z - sin * long);
    quad(base[0], base[1], far[1], far[0]);
    faces.push(far[0], far[1], tip);
  }
  return { points, faces };
}

export function createCrowWings() {
  const { points, faces } = feathers();
  const n = points.length;
  const position = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'crow-open-wings';
  geometry.setAttribute('position', position);
  // Flat shading takes the light from the faces themselves.
  const up = new Float32Array(n * 2 * 3);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  geometry.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  geometry.setIndex([...faces, ...faces.map((_, i) => faces[i - (i % 3) + 2 - (i % 3)] + n)]);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.6);
  geometry.boundingBox = new THREE.Box3(
    new THREE.Vector3(-0.5, -0.45, -0.4),
    new THREE.Vector3(0.5, 0.45, 0.3)
  );
  /** `flap` lifts the arm, `late` the hand beyond it, `open` stretches both out from the body. */
  const write = (flap: number, late: number, open: number) => {
    const out = 0.25 + 0.75 * open;
    const sin = Math.sin(flap),
      cos = Math.cos(flap);
    const handSin = Math.sin(late),
      handCos = Math.cos(late);
    for (let i = 0; i < n; i += 1) {
      const [x, z] = points[i];
      const arm = Math.min(x, WRIST) * out,
        hand = Math.max(0, x - WRIST) * out;
      const px = SHOULDER + arm * cos + hand * handCos;
      // A hollow under the arm, so the wing holds the air and is not a card.
      const py = arm * sin + hand * handSin + 0.018 * Math.sin((x / 0.42) * Math.PI) - z * z * 0.6;
      // Folding swings the hand back along the body.
      const pz = z - (1 - open) * x * 0.9;
      position.setXYZ(i, px, py, pz);
      position.setXYZ(i + n, -px, py, pz);
    }
    position.needsUpdate = true;
  };
  write(0, 0, 1);
  return { geometry, write };
}
