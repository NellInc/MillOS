import * as THREE from 'three';
import { createLinearDataTexture, fbmNoiseSigned } from '../../utils/textureGenerator';
import { visualTerm } from '../../runtime/visualTerms';

export const harvestAir = visualTerm('journeyHarvest');

// Soft clumps of husk and flour-fine dust. The macro lobe stays visible
// through the mip chain; the outer texels have exactly zero coverage.
export function dustVeil() {
  const n = 96,
    rgba = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n,
        v = (y + 0.5) / n;
      const wool = fbmNoiseSigned(u * 5.2 + 21.1, v * 4.7 - 1.22, 4);
      const shell = 1 - THREE.MathUtils.smoothstep(Math.hypot(u - 0.5, v - 0.5), 0.17, 0.49);
      const a = THREE.MathUtils.smoothstep(wool, -0.49, 0.44) * shell;
      rgba.set([255, 255, 255, Math.round(255 * a)], 4 * (x + y * n));
    }
  const tex = createLinearDataTexture(rgba, n, n);
  tex.anisotropy = 1;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

const count = 7;
const ink = '#16202d',
  mantle = '#24405b',
  throat = '#cf6029',
  breast = '#ffeecc';
// Local points: lateral, vertical, nose. The first joint flexes before
// the swept outer primaries. The forked tail and warm throat are rigid.
const bird = [
  [0, 0.011, 0.126, ink],
  [0, 0.033, 0.073, mantle],
  [-0.03, 0, 0.05, ink],
  [0.03, 0, 0.05, ink],
  [0, -0.024, 0.064, throat],
  [0, -0.022, -0.026, breast],
  [0, 0, -0.092, ink],
  [-0.054, 0.01, -0.176, ink],
  [0.054, 0.01, -0.176, ink],
  [0, 0, -0.043, ink],
  [-0.122, 0.005, 0.089, mantle],
  [-0.257, -0.02, -0.056, ink],
  [-0.116, 0, -0.013, ink],
  [0.122, 0.005, 0.089, mantle],
  [0.257, -0.02, -0.056, ink],
  [0.116, 0, -0.013, ink],
] as const;
const faces = [
  0, 2, 1, 0, 1, 3, 0, 4, 2, 0, 3, 4, 1, 2, 6, 1, 6, 3, 2, 4, 5, 4, 3, 5, 5, 6, 2, 3, 6, 5, 2, 7, 6,
  3, 6, 8, 2, 10, 12, 2, 12, 9, 10, 11, 12, 3, 15, 13, 3, 9, 15, 13, 15, 14,
];

export function makeSwallows() {
  const p = new THREE.BufferAttribute(new Float32Array(count * bird.length * 3), 3).setUsage(
    THREE.DynamicDrawUsage
  );
  const n = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3).setUsage(
    THREE.DynamicDrawUsage
  );
  const colours = new Float32Array(p.count * 3),
    dye = new THREE.Color();
  const indices: number[] = [];
  for (let i = 0; i < count; i++) {
    for (const v of faces) indices.push(i * bird.length + v);
    for (let j = 0; j < bird.length; j++)
      dye.set(bird[j][3]).toArray(colours, (i * bird.length + j) * 3);
  }
  const g = new THREE.BufferGeometry().setIndex(indices);
  g.setAttribute('position', p);
  g.setAttribute('normal', n);
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(8, 9, 0), 26);
  const mesh = new THREE.Mesh(
    g,
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  );
  mesh.name = 'millbrook-swallows';
  mesh.visible = false;
  mesh.raycast = () => {};
  let previous = NaN;
  // The flock circles the edge of the cut rather than spawning on a
  // timer. Sample absolute presentation hours so a backwards seek is exact.
  function sample(hours: number, allowed: boolean, dive: number) {
    const hour = ((hours % 24) + 24) % 24;
    mesh.visible = allowed && harvestAir.value > 0 && hour > 5.8 && hour < 19.7;
    if (!mesh.visible || previous === hours) return;
    previous = hours;
    const t = hours * 120;
    for (let i = 0; i < count; i++) {
      const phase = 2.39996 * i,
        q = t * (0.412 + 0.005 * i) + phase,
        c = Math.cos(q),
        s = Math.sin(q);
      const a = 16 + 2.2 * Math.sin(phase),
        b = 9 + Math.cos(phase) * 1.7;
      const x = 8.5 + a * c,
        z = b * s + 0.65 * Math.sin(2 * q);
      const y =
        9.3 +
        2.9 * Math.sin(2 * q + phase * 0.84) +
        0.83 * Math.sin(q * 3 + 0.24 * i) -
        1.05 * dive * (1 - c * c);
      const dx = -a * s,
        dz = b * c + 1.3 * Math.cos(2 * q);
      const speed = Math.hypot(dx, dz),
        u = dx / speed,
        v = dz / speed;
      const bank = 0.16 + 0.56 * Math.abs(c),
        cb = Math.cos(bank),
        sb = Math.sin(bank);
      const glide = THREE.MathUtils.smoothstep(Math.sin(2.2 * t + phase), -0.1, 0.36);
      const beat = t * 29 + phase,
        w = 0.16 + 0.66 * (1 - glide) * Math.sin(beat);
      const bow = 0.36 * (1 - glide) * Math.sin(beat - 0.97);
      const inner = Math.sin(w),
        reach = Math.cos(w);
      const outer = Math.sin(w + bow),
        tip = Math.cos(w + bow);
      for (let j = 0; j < bird.length; j++) {
        const [side, up, fore] = bird[j];
        const radius = Math.abs(side),
          close = Math.min(0.122, radius),
          end = radius - close;
        const wing = j >= 10;
        const spread = wing ? Math.sign(side) * (close * reach + end * tip) : side;
        const rise = wing ? up + close * inner + end * outer : up;
        const across = spread * cb - rise * sb;
        const idx = i * bird.length + j;
        p.setXYZ(
          idx,
          x + v * across + u * fore,
          y + rise * cb + spread * sb,
          z - u * across + v * fore
        );
        const angle = wing ? bank + Math.sign(side) * (end > 0 ? w + bow : w) : bank;
        const nx = -Math.sin(angle);
        n.setXYZ(idx, v * nx, Math.cos(angle), -u * nx);
      }
    }
    p.needsUpdate = n.needsUpdate = true;
  }
  return {
    mesh,
    sample,
    dispose() {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
