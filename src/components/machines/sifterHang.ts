import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { bigFirst } from './castBig';
import { SIFTER_SUSPENSION, type SuspensionBox } from './sifterSuspension';

/**
 * HOW A SIFTER HANGS, DRAWN (`endHall`). `sifterSuspension.ts` says where the
 * steel, the canes and the brackets are; this gives them their shapes: four
 * bowed canes at every corner, held at both ends in cast shoes, and a gantry of
 * rolled H-sections in the hall's green where grey boxes stood. The same
 * outline and the same draws.
 */
export const SIFTER_HANG = artOn('endHall');

const GREEN = '#2f6b5e';
const DEEP = '#1f4a43';
const CAST = '#24544c';
const OCHRE = '#c98439';
const CANE = '#b3935c';
const NODE = '#6f5430';
const IRON = '#2c3437';
const STEEL = '#b4bfbd';

/**
 * Two canes and their shoes, in the frame `writeSifterHangers` gives one cane:
 * y from -0.5 to 0.5 over its whole length, x and z in cane radii. The pair bows
 * apart along the casing, clear of the trays, so four to a corner read as four.
 */
const PAIR = { apart: 1.75, bow: 1.7, radius: 0.66, shoe: 0.05 } as const;
/** Where a cane has its joints, and the rings that carry its bow between them. */
const JOINTS = [0.24, 0.53, 0.8] as const;

export function createCanePairGeometry(sides = 5): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const rings: (readonly [t: number, joint: boolean])[] = [
    [0, false],
    ...JOINTS.flatMap((t) => [
      [t - 0.007, false] as const,
      [t, true] as const,
      [t + 0.007, false] as const,
    ]),
    [1, false],
  ];
  const cane = new THREE.Color(CANE);
  const node = new THREE.Color(NODE);
  for (const s of [-1, 1]) {
    const position: number[] = [];
    const normal: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    rings.forEach(([t, joint], i) => {
      const bow = s * PAIR.bow * Math.sin(Math.PI * t);
      const r = PAIR.radius * (joint ? 1.22 : 1);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        position.push(r * Math.sin(a) + bow, t - 0.5, s * PAIR.apart + r * Math.cos(a));
        normal.push(Math.sin(a), 0, Math.cos(a));
        uv.push(k / sides, t);
        if (i === rings.length - 1 || k === sides) continue;
        const p = i * (sides + 1) + k;
        index.push(p, p + 1, p + sides + 2, p, p + sides + 2, p + sides + 1);
      }
    });
    const rod = new THREE.BufferGeometry().setIndex(index);
    rod.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    rod.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    rod.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.add(rod, CANE);
    const paint = rod.getAttribute('color');
    rings.forEach(([, joint], i) => {
      // No two lengths between joints have quite the same colour.
      const tone = 0.9 + 0.14 * ((i * 7 + (s > 0 ? 3 : 0)) % 5) * 0.4;
      for (let k = 0; k <= sides; k++) {
        const c = joint ? node : cane;
        const f = joint ? 1 : tone;
        paint.setXYZ(i * (sides + 1) + k, c.r * f, c.g * f, c.b * f);
      }
    });
  }
  for (const end of [-1, 1]) {
    // A cast block over the canes' ends, and the collar they stand in.
    const y = end * (0.5 - PAIR.shoe / 2);
    g.box([2.7, PAIR.shoe, 5.6], [0, y, 0], CAST);
    g.box([2.9, 0.007, 5.8], [0, end * (0.5 - PAIR.shoe - 0.002), 0], OCHRE);
  }
  return g.finish({ keepIndices: true });
}

/** The lug on the casing the canes' lower shoes are bolted to: a unit box, as its instances expect. */
export function createCaneLugGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  g.rolled([1, 0.42, 1], [0, 0.29, 0], CAST, 0.06);
  g.box([0.86, 0.6, 0.86], [0, -0.2, 0], DEEP);
  return g.finish({ keepIndices: true });
}

/** An H-section filling a box: two flanges and a web, along the box's longest side. */
function section(g: PlotGeometry, { centre, size }: SuspensionBox) {
  const along = size.indexOf(Math.max(...size)) as 0 | 1 | 2;
  // A column's flanges face the aisle (z); a beam's lie flat (y).
  const out = along === 1 ? 2 : 1;
  const wide = 3 - along - out;
  const thick = 0.07;
  const span = (l: number, o: number, w: number): [number, number, number] => {
    const v: [number, number, number] = [0, 0, 0];
    v[along] = l;
    v[out] = o;
    v[wide] = w;
    return v;
  };
  const at = (o: number, l = 0, w = 0): [number, number, number] => {
    const v = span(l, o, w);
    return [centre[0] + v[0], centre[1] + v[1], centre[2] + v[2]];
  };
  const l = size[along];
  for (const s of [-1, 1])
    g.box(span(l, thick, size[wide]), at((s * (size[out] - thick)) / 2), GREEN);
  g.box(span(l, size[out] - 2 * thick, 0.05), at(0), DEEP);
  // Stiffeners where the load comes in.
  const every = along === 1 ? [] : l > 7 ? [-0.3, 0, 0.3] : [-0.3, 0.3];
  for (const t of every)
    g.box(span(0.045, size[out] - 2 * thick, size[wide] * 0.86), at(0, t * l), DEEP);
}

/** One sifter's gantry, about its anchor in the authored metres of `SIFTER_SUSPENSION`. */
export function createSifterGantryGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { gantry } = SIFTER_SUSPENSION;
  const soffit = SIFTER_SUSPENSION.canes[0].top;
  for (const part of gantry) {
    const [x, y, z] = part.centre;
    const [w, h, d] = part.size;
    if (h > 0.2) {
      section(g, part);
      continue;
    }
    // The foot: a plate with its four bolts and a gusset each way.
    g.box([w, h, d], [x, y, z], IRON);
    const top = y + h / 2;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1])
        g.box([0.075, 0.07, 0.075], [x + sx * 0.38, top + 0.035, z + sz * 0.38], STEEL);
      g.beam([x + sx * 0.42, top, z], [x + sx * 0.16, top + 0.42, z], 0.05, DEEP);
    }
  }
  // Knees between column and header, so that it stands stiff without a brace in the way.
  for (const { centre, size } of gantry) {
    if (size[1] < 2) continue;
    const [x, , z] = centre;
    const s = -Math.sign(x);
    g.beam([x + s * 0.2, soffit - 0.95, z], [x + s * 1.1, soffit + 0.03, z], 0.15, GREEN);
    // The coloured band at the head of each column that the whole hall's steel has.
    g.box([size[0] + 0.03, 0.07, size[2] + 0.03], [x, soffit - 0.06, z], OCHRE);
  }
  // Its flanges, webs and knees throw the shadow; what is bolted to them would not show in it.
  const size = new THREE.Vector3();
  const { parts, casting } = bigFirst(g.parts, (part) => {
    part.computeBoundingBox();
    part.boundingBox!.getSize(size);
    return Math.max(size.x, size.y, size.z) > 0.8;
  });
  g.parts = parts;
  const done = g.finish({ keepIndices: true });
  done.userData.casting = casting;
  return done;
}
