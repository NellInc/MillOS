/**
 * THE MILL'S SIGNS AND ITS BADGE (art entry D14): one signwriter for everything
 * the mill owns. A board is deep green enamel in a gilt moulding, a thin cream
 * line inside it, and the wash's own painted capitals; the badge is the silos'
 * medallion, an ear of wheat in gilt on green.
 *
 * Flat painted shapes with vertex colours, so a board costs no picture, no text
 * draw and no font, and the still batcher can lay all of them in one mesh. Shapes
 * only; `MillSign.tsx` draws them. Every board faces +z about its own middle.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { paintedWordmark } from '../scenery/coach/paintedLetters';
import { MILL_SIGN_GLYPHS } from './millSignGlyphs';
import { lettering } from './truckWashBody';
import { YARD_TRACTOR_BADGE } from './yardTractorGeometry';

const { green, greenDeep, cream, gold } = MILL_LIVERY;
const GILT_SHADE = '#a9782f';

export interface SignLine {
  readonly text: string;
  /** Height of the capitals, and the line's middle from the board's middle. */
  readonly height: number;
  readonly y: number;
  readonly colour?: string;
  /** Air between letters and the signwriter's extra weight, in thousandths of a capital. */
  readonly spacing?: number;
  readonly weight?: number;
}
export interface SignSpec {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly lines: readonly SignLine[];
  /** Lettered on the back as well. */
  readonly twoSided?: boolean;
  /** How far the paint stands off the board: more on a sign read from far away. */
  readonly lift?: number;
  /** Two small badges, one each side of the words. */
  readonly badges?: { readonly radius: number; readonly x: number; readonly y?: number };
}

/** A rectangle with its corners scooped out, `inset` in from the board's edge. */
function scooped(width: number, height: number, inset: number, scoop: number): THREE.Vector2[] {
  const w = width / 2 - inset;
  const h = height / 2 - inset;
  const points: THREE.Vector2[] = [];
  for (const [sx, sy, from] of [
    [1, 1, Math.PI * 1.5],
    [-1, 1, 0],
    [-1, -1, Math.PI / 2],
    [1, -1, Math.PI],
  ] as const)
    for (let i = 0; i <= 5; i += 1) {
      // Each scoop is a quarter circle about the corner itself, run clockwise.
      const a = from - ((i / 5) * Math.PI) / 2;
      points.push(new THREE.Vector2(sx * w + Math.cos(a) * scoop, sy * h + Math.sin(a) * scoop));
    }
  return points;
}

/** An ear of wheat in a gilt ring, `radius` across the half: flat paint, or a casting `deep`. */
export function wheatBadge(g: PlotGeometry, radius: number, place: THREE.Matrix4, deep = 0): void {
  const flat = deep <= 0;
  const add = (part: THREE.BufferGeometry, colour: string) =>
    g.add(part.scale(radius, radius, flat ? 1 : radius).applyMatrix4(place), colour);
  const disc = (r: number, back: number, front: number, colour: string) =>
    add(
      flat
        ? new THREE.CircleGeometry(r, 28).translate(0, 0, front * 0.004)
        : new THREE.CylinderGeometry(r, r, front - back, 32)
            .rotateX(Math.PI / 2)
            .translate(0, 0, (front + back) / 2),
      colour
    );
  const step = flat ? 1 : deep / radius / 3;
  disc(1, -3 * step, step, flat ? gold : GILT_SHADE);
  if (!flat) disc(0.95, 0, 1.5 * step, gold);
  disc(0.86, 0, 2 * step, greenDeep);
  const face = 2 * step + (flat ? 1 : 0.004);
  const z = flat ? 3 * 0.004 : face;
  /** One grain, pointed at both ends, leaning out from the stem by `lean`. */
  const grain = (x: number, y: number, lean: number, long: number, colour: string) => {
    const wide = long * 0.5;
    let part: THREE.BufferGeometry;
    if (flat) {
      const s = new THREE.Shape();
      s.moveTo(0, -long / 2);
      s.quadraticCurveTo(wide, -long * 0.05, 0, long / 2);
      s.quadraticCurveTo(-wide, -long * 0.05, 0, -long / 2);
      part = new THREE.ShapeGeometry(s, 4);
    } else part = new THREE.SphereGeometry(1, 6, 5).scale(wide * 0.52, long / 2, step * 1.1);
    add(part.rotateZ(lean).translate(x, y, z), colour);
  };
  const bar = (x0: number, y0: number, x1: number, y1: number, wide: number) => {
    const length = Math.hypot(x1 - x0, y1 - y0);
    const part = flat
      ? new THREE.PlaneGeometry(wide, length)
      : new THREE.BoxGeometry(wide, length, step);
    add(
      part
        .rotateZ(Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2)
        .translate((x0 + x1) / 2, (y0 + y1) / 2, z),
      gold
    );
  };
  bar(0, -0.68, 0, 0.36, 0.06);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k += 1)
      grain(s * 0.175, k * 0.2 - 0.24, -s * 0.58, 0.37, k % 2 ? '#ffdc8a' : gold);
    // A leaf on each side of the foot.
    bar(0.02 * s, -0.55, 0.32 * s, -0.36, 0.085);
    bar(0.305 * s, -0.385, 0.47 * s, -0.08, 0.065);
  }
  grain(0, 0.57, 0, 0.42, '#ffdc8a');
}

/** One painted board. */
export function millSignGeometry(spec: SignSpec): THREE.BufferGeometry {
  const { width, height, depth, lift = 0.012 } = spec;
  const g = new PlotGeometry();
  const rim = Math.min(0.09, height * 0.055);
  const scoop = Math.min(0.2, height * 0.11);
  const slab = (inset: number, thick: number, colour: string) =>
    g.add(
      new THREE.ExtrudeGeometry(new THREE.Shape(scooped(width, height, inset, scoop)), {
        depth: thick,
        bevelEnabled: false,
      }).translate(0, 0, -thick / 2),
      colour
    );
  // The moulding stands proud of the field it holds.
  slab(rim, depth - 0.02, greenDeep);
  const frame = new THREE.Shape(scooped(width, height, 0, scoop));
  frame.holes.push(new THREE.Path(scooped(width, height, rim, scoop).reverse()));
  g.add(
    new THREE.ExtrudeGeometry(frame, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2),
    gold
  );
  for (const side of spec.twoSided ? [0, Math.PI] : [0]) {
    const face = depth / 2 - 0.01 + lift;
    const ink = (part: THREE.BufferGeometry, colour: string) =>
      g.add(part.translate(0, 0, face).rotateY(side), colour);
    const line = new THREE.Shape(scooped(width, height, rim * 2.1, scoop));
    line.holes.push(
      new THREE.Path(scooped(width, height, rim * 2.1 + rim * 0.34, scoop).reverse())
    );
    ink(new THREE.ShapeGeometry(line, 1), cream);
    for (const { text, height: cap, y, colour = cream, spacing = 90, weight = 24 } of spec.lines)
      for (const letter of lettering(text, cap, y, spacing, weight, MILL_SIGN_GLYPHS))
        ink(letter, colour);
    if (spec.badges)
      for (const x of [-spec.badges.x, spec.badges.x])
        wheatBadge(
          g,
          spec.badges.radius,
          new THREE.Matrix4()
            .makeRotationY(side)
            .multiply(new THREE.Matrix4().makeTranslation(x, spec.badges.y ?? 0, face))
        );
  }
  const board = g.finish({ keepIndices: true });
  board.name = 'mill-sign';
  return board;
}

/**
 * The great badge in the arch over a dock: a casting on each side of the glass, bolted
 * to one another through its middle bar, so that yard and hall both see a face.
 */
export const ARCH_BADGE = { radius: 1.2, deep: 0.16, off: 0.24 } as const;
export function archBadgeGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { radius, deep, off } = ARCH_BADGE;
  for (const turn of [0, Math.PI])
    wheatBadge(
      g,
      radius,
      new THREE.Matrix4()
        .makeRotationY(turn)
        .multiply(new THREE.Matrix4().makeTranslation(0, 0, off)),
      deep
    );
  for (const y of [-0.55, 0.55]) g.box([0.2, 0.28, 2 * off - 0.02], [0, y, 0], green);
  const badge = g.finish({ keepIndices: true });
  badge.name = 'mill-arch-badge';
  return badge;
}

/** On the yard's big bin and its small one (`DumpsterArea`): a line round each, and the badge. */
export function binLiveryGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  for (const [x, half, front] of [
    [-1.5, 1.72, 1.3],
    [2.5, 0.78, 0.82],
  ] as const)
    for (const side of [0, Math.PI]) {
      const line = (y: number, height: number, colour: string) =>
        g.add(
          new THREE.PlaneGeometry(half * 2, height)
            .translate(0, y, front)
            .rotateY(side)
            .translate(x, 0, 0),
          colour
        );
      line(1.52, 0.09, cream);
      line(1.44, 0.03, gold);
    }
  const made = g.finish({ keepIndices: true });
  made.name = 'mill-bin-lines';
  return made;
}

/** Lines and the badge on a gate barrier's red post (0.4 m square, 3 m tall), which stays red. */
export function barrierLiveryGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  g.box([0.424, 0.1, 0.424], [0, 2.42, 0], cream);
  g.box([0.432, 0.035, 0.432], [0, 2.335, 0], gold);
  g.box([0.424, 0.06, 0.424], [0, 0.32, 0], cream);
  for (const turn of [0, Math.PI])
    wheatBadge(
      g,
      0.155,
      new THREE.Matrix4()
        .makeRotationY(turn)
        .multiply(new THREE.Matrix4().makeTranslation(0, 1.86, 0.206))
    );
  const made = g.finish({ keepIndices: true });
  made.name = 'mill-barrier-lines';
  return made;
}

/** Round the yard's weighing hut (`WeightScale`): 2 m by 2.5 m about its own middle. */
export function scaleHutLiveryGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const band = (y: number, height: number, out: number, colour: string) => {
    for (const s of [-1, 1]) {
      g.box([0.02, height, 2.5 + 2 * out], [s * (1 + out), y, 0], colour);
      g.box([2 + 2 * out, height, 0.02], [0, y, s * (1.25 + out)], colour);
    }
  };
  band(0.52, 0.8, 0.045, greenDeep);
  band(0.945, 0.05, 0.05, gold);
  const made = g.finish({ keepIndices: true });
  made.name = 'mill-scale-hut-band';
  return made;
}

/** On the panel of the yard tractor's bonnet: the ear of wheat, and the mill's name beside it. */
export function tractorBadgeGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { x, y, z, height } = YARD_TRACTOR_BADGE;
  const place = (along: number) =>
    new THREE.Matrix4()
      .makeTranslation(x + 0.004, y, z - along)
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
  wheatBadge(g, height * 0.46, place(-0.2));
  g.add(paintedWordmark(0.1).translate(0, -0.05, 0).applyMatrix4(place(0.185)), cream);
  const made = g.finish({ keepIndices: true });
  made.name = 'yard-tractor-badge';
  return made;
}
