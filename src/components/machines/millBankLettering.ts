import * as THREE from 'three';
import type { MachineData } from '../../types';
import { MILL_BANK } from '../../constants/millBank';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { ENGRAVED_GLYPHS } from './engravedLettering';

/**
 * A bank's number, cut in solid letters (B11). The plant's own small plates are
 * drawn from a 5 x 7 grid, which shows its squares on a board a metre wide; here
 * every stroke of the engraver's alphabet is a strip of enamel standing off the
 * board, so its edge is an edge at any distance. All four numbers are one mesh.
 */
const PAINT = { board: '#152f35', back: '#1b5553', rim: '#e9b356', letter: '#efe5c8' } as const;
/** Air between two letters, and a painter's bold stroke, in cap heights. */
const GAP = 0.13;
const STROKE = 0.2;

type Plate = PlotGeometry['parts'];
type Cut = (typeof ENGRAVED_GLYPHS)[string]['cuts'][number];

/** One stroke: its middle line, given a width, round ends and (when raised) sides. */
function strip(line: readonly THREE.Vector2[], half: number, depth: number) {
  const left: THREE.Vector2[] = [];
  const right: THREE.Vector2[] = [];
  const last = line.length - 1;
  line.forEach((p, i) => {
    const before = line[Math.max(0, i - 1)];
    const after = line[Math.min(last, i + 1)];
    const along = after.clone().sub(before).normalize();
    const out = new THREE.Vector2(-along.y, along.x).multiplyScalar(half);
    left.push(p.clone().add(out));
    right.push(p.clone().sub(out));
  });
  const outline = [...right, ...left.reverse()];
  // Round ends, in three steps each.
  const cap = (centre: THREE.Vector2, from: THREE.Vector2) =>
    [1, 2].map((k) => from.clone().rotateAround(centre, (k * Math.PI) / 3));
  outline.splice(line.length, 0, ...cap(line[last], right[last]));
  outline.push(...cap(line[0], outline[outline.length - 1]));
  const position: number[] = [];
  const normal: number[] = [];
  const quad = (a: THREE.Vector2, b: THREE.Vector2) => {
    const out = new THREE.Vector2(b.y - a.y, a.x - b.x).normalize();
    for (const [p, z] of [
      [a, depth],
      [a, 0],
      [b, 0],
      [a, depth],
      [b, 0],
      [b, depth],
    ] as const) {
      position.push(p.x, p.y, z);
      normal.push(out.x, out.y, 0);
    }
  };
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outline, []))
    for (const i of [a, b, c]) {
      position.push(outline[i].x, outline[i].y, depth);
      normal.push(0, 0, 1);
    }
  if (depth > 0.004) outline.forEach((p, i) => quad(p, outline[(i + 1) % outline.length]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  return g;
}

/** A ring is drawn as two arcs, so that no stroke meets itself. */
const halves = (cut: Cut): Cut[] =>
  cut.length === 5 && cut[4] - cut[3] > 300
    ? [
        [cut[0], cut[1], cut[2], cut[3], cut[3] + 180],
        [cut[0], cut[1], cut[2], cut[3] + 180, cut[4]],
      ]
    : [cut];

/** A line of letters, centred on x 0 with its feet on y, standing `depth` off z 0. */
function write(g: PlotGeometry, text: string, cap: number, y: number, depth: number) {
  const letters = [...text].map((letter) => ENGRAVED_GLYPHS[letter]);
  const width = letters.reduce((sum, { w }) => sum + w, 0) + (letters.length - 1) * (GAP + STROKE);
  let x = -width / 2;
  for (const { w, cuts } of letters) {
    for (const cut of cuts.flatMap(halves)) {
      const line: THREE.Vector2[] = [];
      if (cut.length === 4) {
        const [x0, y0, x1, y1] = cut;
        // A full stop is a cut of no length: a short dash stands for it.
        const dot = x0 === x1 && y0 === y1 ? 0.01 : 0;
        line.push(new THREE.Vector2(x0 - dot, y0), new THREE.Vector2(x1 + dot, y1));
      } else {
        const [cx, cy, r, from, to] = cut;
        const steps = Math.max(2, Math.ceil((to - from) / 26));
        for (let i = 0; i <= steps; i += 1) {
          const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
          line.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
        }
      }
      // The strokes' middles run from half a stroke up to half a stroke below the cap.
      for (const p of line) p.set((x + p.x) * cap, y + (STROKE / 2 + p.y * (1 - STROKE)) * cap);
      g.add(strip(line, (STROKE / 2) * cap, depth), PAINT.letter);
    }
    x += w + GAP + STROKE;
  }
}

/** One board, standing on z 0 and facing +z: rim, dark field, caption and number. */
function board(number: string, width: number, height: number, raised: number): Plate {
  const g = new PlotGeometry();
  g.rolled([width, height, 0.024], [0, 0, 0.004], PAINT.rim, 0.01, 0.05);
  const rim = Math.min(width, height) * 0.045;
  g.box([width - 2 * rim, height - 2 * rim, 0.006], [0, 0, 0.018], PAINT.board);
  // The hall behind the mills sees a painted back, not a sheet of brass.
  g.box([width - 2 * rim, height - 2 * rim, 0.006], [0, 0, -0.01], PAINT.back);
  const text = new PlotGeometry();
  write(text, number, height * 0.49, -height * 0.36, raised);
  write(text, 'R.M.', height * 0.15, height * 0.235, 0.004);
  for (const part of text.parts) part.translate(0, 0, 0.022);
  return [...g.parts, ...text.parts];
}

/** Both boards of every bank, in the hall's own metres. */
export function createMillBankNumbers(
  mills: readonly Pick<MachineData, 'id' | 'position'>[]
): THREE.BufferGeometry | null {
  const g = new PlotGeometry();
  const { west, front } = MILL_BANK.plates;
  for (const { id, position } of mills) {
    const number = id.replace(/\D/g, '');
    if (!number) continue;
    for (const part of board(number, front.width, front.height, 0.014))
      g.parts.push(part.translate(front.x, front.y, front.z).translate(...position));
    for (const part of board(number, west.width, west.height, 0.004))
      g.parts.push(
        part
          .rotateY(-Math.PI / 2)
          .translate(west.x, west.y, west.z)
          .translate(...position)
      );
  }
  return g.parts.length ? g.finish({ keepIndices: true }) : null;
}
