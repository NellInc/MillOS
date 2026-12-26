/** The mill's running sheet on its board (art entry C9): it lies flat, its clip at +z. Metres. */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

export const BOARD_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'shift-board',
  vertexColors: true,
  roughness: 0.74,
  metalness: 0,
});

export function shiftBoard(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  b.rolled([0.23, 0.007, 0.31], [0, 0, 0], '#7a4a26', 0.003, 0);
  // Two sheets, the lower one a little askew.
  b.box([0.206, 0.0012, 0.27], [0.003, 0.0044, -0.012], '#d9d2bf', 0.03);
  b.box([0.206, 0.0012, 0.272], [0, 0.0058, -0.01], '#f7f2e4');
  b.box([0.11, 0.0008, 0.012], [-0.036, 0.0066, 0.097], '#2f5d7c');
  for (let i = 0; i < 9; i++) {
    const z = 0.072 - i * 0.021;
    b.box([0.178, 0.0007, 0.0016], [0, 0.0065, z - 0.008], '#9aa3a0');
    if (i > 6) continue;
    // Figures in two columns, no two rows alike.
    b.box([0.05 + ((i * 7) % 4) * 0.007, 0.0007, 0.0052], [-0.052, 0.0066, z], '#33383d');
    b.box([0.026 + ((i * 5) % 3) * 0.006, 0.0007, 0.0052], [0.048, 0.0066, z], '#33383d');
  }
  b.rolled([0.092, 0.012, 0.03], [0, 0.0095, 0.139], '#b9bec0', 0.004);
  b.add(
    new THREE.CylinderGeometry(0.0055, 0.0055, 0.1, 8)
      .rotateZ(Math.PI / 2)
      .translate(0, 0.016, 0.128),
    '#d8dcdd'
  );
  return b.finish({ keepIndices: true });
}
