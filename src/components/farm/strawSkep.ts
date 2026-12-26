/**
 * Small things of the farm's garden and paddock, each one part of the plot it stands in:
 * the straw beehive (art entry G9), the cattle's salt lick and a field stone (E3).
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { smoothNoise } from '../../utils/textureGenerator';
import { fieldStone } from '../garden/fieldStone';
import { SKEP, SKEP_COILS } from '../smallWings/beeHomes';

const STRAW = ['#c39c55', '#b68d46', '#cba962', '#ad8541'];

/** One dome of straw rope, coil on coil, sewn with bramble; an arch to go in by, a twist on top. */
export function createStrawSkep(): THREE.BufferGeometry {
  const plot = new PlotGeometry();
  const around = 40;
  const position: number[] = [],
    colour: number[] = [],
    index: number[] = [];
  const c = new THREE.Color(),
    groove = new THREE.Color('#5d4420'),
    bramble = new THREE.Color('#7d5c33'),
    weathered = new THREE.Color('#86765a');
  const rows: [r: number, y: number, coil: number, crown: boolean][] = [];
  SKEP_COILS.forEach(([r, y, thick], i) => {
    rows.push([r + thick * 0.45, y - thick * 0.8, i, false]);
    rows.push([r + thick * 0.98, y - thick * 0.32, i, true]);
    rows.push([r + thick * 0.98, y + thick * 0.32, i, true]);
  });
  const last = SKEP_COILS.length - 1;
  const [top, high, rope] = SKEP_COILS[last];
  rows.push([top + rope * 0.2, high + rope * 0.85, last, false]);
  rows.push([0.045, high + rope * 1.3, last, true], [0.001, high + rope * 1.45, last, true]);
  rows.forEach(([r, y, coil, crown], j) => {
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2;
      const lump = smoothNoise(Math.cos(a) * 2.2 + coil * 3.1 + 40, Math.sin(a) * 2.2 + 40) - 0.5;
      // A stitch every fourth place, each coil's a little on from the one below.
      const sewn = crown && (k + coil * 3) % 4 === 0;
      const out = r * (1 + 0.03 * lump) - (sewn ? 0.0045 : 0);
      position.push(
        SKEP.x + Math.sin(a) * out,
        y + 0.007 * lump * Math.min(1, coil),
        SKEP.z + Math.cos(a) * out
      );
      c.set(STRAW[(coil * 3 + Math.floor(k / 5)) % STRAW.length]);
      c.lerp(weathered, 0.35 * smoothNoise(k * 0.7 + 9, j * 0.9 + 70));
      if (!crown) c.lerp(groove, 0.75);
      else if (sewn) c.lerp(bramble, 0.8);
      colour.push(c.r, c.g, c.b);
      if (!j) continue;
      const [p, q] = [j * around + k, j * around + ((k + 1) % around)];
      index.push(p - around, q - around, p, q - around, q, p);
    }
  });
  const dome = new THREE.BufferGeometry().setIndex(index);
  dome.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  dome.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2)
  );
  dome.computeVertexNormals();
  plot.add(dome, '#ffffff');
  dome.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));

  // The way in: an arch let into the two lowest coils, its edge bound with straw.
  const [front, foot] = [SKEP.z + SKEP_COILS[0][0] + SKEP_COILS[0][2], SKEP.board - 0.001];
  const arch = new THREE.Shape();
  arch.moveTo(-0.045, 0).lineTo(0.045, 0).lineTo(0.045, 0.024);
  arch.absarc(0, 0.024, 0.045, 0, Math.PI, false);
  plot.add(new THREE.ShapeGeometry(arch, 8).translate(SKEP.x, foot, front + 0.001), '#120c06');
  plot.add(
    new THREE.TorusGeometry(0.05, 0.0095, 5, 12, Math.PI).translate(SKEP.x, foot + 0.024, front),
    '#a07c3f'
  );
  for (const s of [-0.05, 0.05])
    plot.add(
      new THREE.CylinderGeometry(0.0095, 0.0095, 0.028, 5).translate(
        SKEP.x + s,
        foot + 0.012,
        front
      ),
      '#a07c3f'
    );

  // The last of the rope, bound round and its ends left standing.
  const crownY = high + rope * 1.3;
  plot.add(
    new THREE.CylinderGeometry(0.015, 0.03, 0.05, 9).translate(SKEP.x, crownY + 0.022, SKEP.z),
    STRAW[1]
  );
  plot.add(
    new THREE.TorusGeometry(0.0165, 0.006, 5, 10)
      .rotateX(Math.PI / 2)
      .translate(SKEP.x, crownY + 0.044, SKEP.z),
    '#6d5029'
  );
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4,
      lean = 0.16 + 0.34 * ((i * 0.618) % 1);
    plot.add(
      new THREE.CylinderGeometry(0.0035, 0.007, 0.062, 4)
        .translate(0, 0.031, 0)
        .rotateX(lean)
        .rotateY(a)
        .translate(SKEP.x, crownY + 0.043, SKEP.z),
      STRAW[i % STRAW.length]
    );
  }
  return plot.finish();
}

/** A block of rock salt licked hollow, in a tray with a little roof over it. `x`, `z` the post. */
export function createSaltLick(x: number, z: number, post: string, board: string) {
  const plot = new PlotGeometry();
  plot.box([0.11, 0.8, 0.11], [x, 0.4, z], post);
  plot.box([0.3, 0.028, 0.34], [x, 0.808, z], board);
  for (const s of [-1, 1]) {
    plot.box([0.3, 0.05, 0.02], [x, 0.84, z + s * 0.165], board);
    plot.box([0.022, 0.46, 0.045], [x, 1.04, z + s * 0.183], post);
    const slope = new THREE.BoxGeometry(0.4, 0.018, 0.27)
      .rotateX(s * 0.5)
      .translate(x, 1.33, z + s * 0.112);
    plot.add(slope, board);
  }
  plot.box([0.42, 0.026, 0.045], [x, 1.392, z], post);

  // The block: its corners gone, a hollow licked into each of its two open sides and the top.
  const block = new THREE.BoxGeometry(0.2, 0.19, 0.2, 6, 5, 6);
  const at = block.getAttribute('position');
  const p = new THREE.Vector3();
  const tint: number[] = [];
  const salt = new THREE.Color('#e3cbbb'),
    licked = new THREE.Color('#f0e2d6'),
    grime = new THREE.Color('#94765d'),
    c = new THREE.Color();
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i);
    const round = Math.hypot(p.x / 0.1, p.y / 0.095, p.z / 0.1);
    p.multiplyScalar(1 - 0.3 * Math.max(0, round - 1.02));
    const side = Math.exp(-((p.z / 0.055) ** 2 + ((p.y - 0.02) / 0.05) ** 2));
    const over = Math.exp(-((p.x + 0.02) ** 2 + (p.z - 0.01) ** 2) / 0.0036);
    p.x -= Math.sign(p.x) * 0.042 * side * THREE.MathUtils.smoothstep(Math.abs(p.x), 0.04, 0.09);
    p.y -= 0.05 * over * THREE.MathUtils.smoothstep(p.y, 0.02, 0.08);
    const lump = smoothNoise(p.x * 21 + p.y * 9 + 30, p.z * 21 - p.y * 13 + 30);
    p.multiplyScalar(0.98 + 0.05 * lump);
    at.setXYZ(i, p.x, p.y, p.z);
    c.copy(salt).lerp(licked, Math.min(1, side + over));
    c.lerp(grime, 0.45 * lump * lump + 0.4 * THREE.MathUtils.smoothstep(-p.y, 0.05, 0.1));
    tint.push(c.r, c.g, c.b);
  }
  block.computeVertexNormals();
  block.rotateY(0.16).translate(x, 0.918, z);
  // A merge of parts without `parameters`: nothing takes the block for a plant.
  plot.add(block, '#ffffff');
  block.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  return plot.finish();
}

/** A worn stone as one plain part, so that the plot's own finish leaves it as it is. */
export function layStone(...stone: Parameters<typeof fieldStone>): THREE.BufferGeometry {
  const worn = fieldStone(...stone);
  const plain = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries((worn.index ? worn.toNonIndexed() : worn).attributes))
    plain.setAttribute(name, values);
  return plain;
}
