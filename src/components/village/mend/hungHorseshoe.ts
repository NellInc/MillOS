import * as THREE from 'three';

/**
 * A smith's sign: one great shoe of flat bar, heels up, hung from a rail by a link at
 * each heel (ART finPub, village-6). `x`, `y`, `z` is the middle of the rail's underside.
 */
export function hungHorseshoe(x: number, y: number, z: number): THREE.BufferGeometry[] {
  // The middle of the bar runs from heel to heel, 27 cm across and 32 cm deep.
  const outline = (side: 1 | -1) =>
    Array.from({ length: 19 }, (_, k) => {
      const angle = (-142 + (284 * k) / 18) * (Math.PI / 180);
      const web = side * (0.027 + 0.011 * Math.cos(angle / 2));
      return new THREE.Vector2(
        (0.135 + web) * Math.sin(angle),
        -(0.165 + web) * Math.cos(angle) - 0.005 * side
      );
    });
  const shape = new THREE.Shape([...outline(1), ...outline(-1).reverse()]);
  for (const side of [1, -1])
    for (const angle of [48, 78, 108]) {
      const at = (side * angle * Math.PI) / 180;
      const [cx, cy] = [0.14 * Math.sin(at), -0.17 * Math.cos(at)];
      shape.holes.push(new THREE.Path().absarc(cx, cy, 0.007, 0, Math.PI * 2, true) as THREE.Path);
    }
  const heel = 0.13;
  const drop = 0.155;
  const shoe = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
    curveSegments: 3,
  }).translate(x, y - drop - heel + 0.02, z - 0.011);
  const links = [-1, 1].map((side) =>
    new THREE.TorusGeometry(0.03, 0.007, 5, 12)
      .scale(1, 2.5, 1)
      .rotateY(0.5 * side)
      .translate(x + side * 0.083, y - 0.055, z)
  );
  return [shoe, ...links];
}
