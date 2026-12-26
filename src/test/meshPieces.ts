import * as THREE from 'three';

/**
 * The same triangles as many small meshes, for a test that looks along hundreds of lines. A ray
 * tries every triangle of a mesh whose sphere it meets, so one big mesh costs all of them each time.
 */
export function meshPieces(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh[] {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const points = flat.getAttribute('position').array;
  const SIZE = 64 * 9;
  return Array.from({ length: Math.ceil(points.length / SIZE) }, (_, i) => {
    const piece = new THREE.BufferGeometry();
    const corners = points.slice(i * SIZE, (i + 1) * SIZE);
    piece.setAttribute('position', new THREE.BufferAttribute(corners, 3));
    return new THREE.Mesh(piece, material);
  });
}
