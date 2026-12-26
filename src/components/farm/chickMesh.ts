import * as THREE from 'three';
import { CHICKS, type Chick } from '../../simulation/chicks';

/** Five chicks in one draw (art entry G7): a ball of down, a head, a beak and two bright eyes. */
const DOWN: readonly THREE.Color[] = ['#f0cf62', '#e8c04e', '#f3d987', '#a9793f', '#edca5c'].map(
  (hex) => new THREE.Color(hex)
);

function chickGeometry() {
  const position: number[] = [],
    normal: number[] = [],
    colour: number[] = [],
    index: number[] = [];
  const paint = new THREE.Color();
  const add = (part: THREE.BufferGeometry, tint: (y: number) => THREE.Color) => {
    const at = position.length / 3;
    const p = part.attributes.position,
      n = part.attributes.normal;
    for (let v = 0; v < p.count; v += 1) {
      position.push(p.getX(v), p.getY(v), p.getZ(v));
      normal.push(n.getX(v), n.getY(v), n.getZ(v));
      tint(p.getY(v)).toArray(colour, colour.length);
    }
    for (let i = 0; i < part.index!.count; i += 1) index.push(part.index!.getX(i) + at);
    part.dispose();
  };
  /** Down: white here, tinted by the instance; darker towards the ground. */
  const fluff = (y: number) => paint.setScalar(THREE.MathUtils.clamp(0.72 + y * 3.4, 0.7, 1));
  const flat = (hex: string) => () => paint.set(hex);
  const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, w = 9, h = 6) =>
    new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z);
  add(ball(0.031, 0, 0.043, -0.004, 0.95, 0.92, 1.18), fluff);
  add(ball(0.0205, 0, 0.077, 0.02, 1, 1, 1.02, 8, 6), fluff);
  add(ball(0.012, 0, 0.047, -0.04, 0.8, 0.6, 1.2, 6, 4), fluff);
  for (const side of [1, -1]) {
    add(ball(0.016, side * 0.027, 0.046, -0.006, 0.42, 0.75, 1.25, 6, 4), fluff);
    add(ball(0.0036, side * 0.0165, 0.081, 0.0305, 1, 1, 1, 5, 3), flat('#0c0a0a'));
    add(
      new THREE.CylinderGeometry(0.0022, 0.0022, 0.02, 4, 1).translate(side * 0.011, 0.01, 0),
      flat('#c97f3a')
    );
    add(
      new THREE.BoxGeometry(0.013, 0.0026, 0.02).translate(side * 0.011, 0.0013, 0.005),
      flat('#c97f3a')
    );
  }
  add(
    new THREE.ConeGeometry(0.0062, 0.013, 5, 1).rotateX(Math.PI / 2).translate(0, 0.0755, 0.045),
    flat('#d08a3c')
  );
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'farm-chick';
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geometry.setIndex(index);
  return geometry;
}

export function createChickMesh() {
  const geometry = chickGeometry();
  const material = new THREE.MeshStandardMaterial({
    name: 'farm-chick-down',
    vertexColors: true,
    roughness: 0.95,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, CHICKS);
  mesh.name = 'farm-chicks';
  mesh.castShadow = mesh.receiveShadow = true;
  // They keep to the hens' yard.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(15.4, 0.2, -5), 5);
  DOWN.forEach((tint, n) => mesh.setColorAt(n, tint));
  const matrix = new THREE.Matrix4(),
    at = new THREE.Vector3(),
    size = new THREE.Vector3(),
    turn = new THREE.Quaternion(),
    lean = new THREE.Euler(0, 0, 0, 'YXZ');
  return {
    mesh,
    draw(chicks: readonly Chick[]) {
      chicks.forEach((c, n) => {
        const step = Math.min(1, c.speed * 5);
        const small = c.hidden ? 0 : 1.05 + 0.05 * (n % 3);
        at.set(c.x, c.y + 0.006 * step * Math.abs(Math.sin(c.phase)), c.z);
        lean.set(c.peck * 1.05, c.yaw, 0.13 * step * Math.sin(c.phase));
        mesh.setMatrixAt(n, matrix.compose(at, turn.setFromEuler(lean), size.setScalar(small)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
