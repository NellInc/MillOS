/**
 * What closes a slim belt in (`finFloor`): cover plates over the gap between the
 * rubber and its frame, a guide rail along each side that keeps the sacks on, and
 * at each corner a curve of tapered rollers in place of two belts laid across each
 * other. The guides stop where a packer's spur comes in.
 *
 * Same frame as `beltFrameCraft.ts`: metres about the belt group, carrying surface
 * at y 0.35, local +x the way the cargo goes.
 */
import * as THREE from 'three';
import { CONVEYOR_LAYOUT } from '../../constants/siteLayout';
import { BELT_FRAME, beltEnds, HALF_BELT, plainUv, postsAt, type BeltRun } from './beltFrameCraft';
import { JOINING_SPUR_X } from './sackPath';

type Span = readonly [number, number];
const TOP = 0.35;

/** The guide: a flat steel rail, clear of any sack on the belt. */
export const GUIDE = { from: 0.355, thick: 0.02, y: [0.4, 0.46] } as const;
/** The turn: the sacks' own 1 m radius, with the belt's width either side of it. */
export const CURVE = { radius: 1, rollers: 17, segments: 10 } as const;
/** How far a sack swings either side of its spur as it joins the main belt. */
export const JOIN: Span = [-0.45, 1.05];

const box = (from: Span, y: Span, z: Span): THREE.BufferGeometry =>
  plainUv(
    new THREE.BoxGeometry(from[1] - from[0], y[1] - y[0], z[1] - z[0]).translate(
      (from[0] + from[1]) / 2,
      (y[0] + y[1]) / 2,
      (z[0] + z[1]) / 2
    )
  );

/** A bar bent round (cx, cz) from angle `a0` to `a1`, square in section. */
function bent(
  [cx, cz]: readonly [number, number],
  r: Span,
  y: Span,
  [a0, a1]: Span
): THREE.BufferGeometry {
  const bar = new THREE.BoxGeometry(r[1] - r[0], y[1] - y[0], a1 - a0, 1, 1, CURVE.segments);
  const position = bar.getAttribute('position');
  const normal = bar.getAttribute('normal');
  for (let i = 0; i < position.count; i += 1) {
    const radius = (r[0] + r[1]) / 2 + position.getX(i);
    const a = (a0 + a1) / 2 + position.getZ(i);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const [out, round] = [normal.getX(i), normal.getZ(i)];
    position.setXYZ(i, cx + radius * c, (y[0] + y[1]) / 2 + position.getY(i), cz + radius * s);
    normal.setXYZ(i, out * c - round * s, normal.getY(i), out * s + round * c);
  }
  return plainUv(bar);
}

/** The two corners belong to the transfer, whose ends they meet. */
function curvesOf(run: BeltRun): readonly { at: readonly [number, number]; turn: Span }[] {
  if (!run.cut?.[0] || !run.cut[1]) return [];
  const [start, end] = beltEnds(run);
  return [
    { at: [start, CURVE.radius], turn: [Math.PI, Math.PI * 1.5] },
    { at: [end, CURVE.radius], turn: [-Math.PI / 2, 0] },
  ];
}

const { outer, stringer } = BELT_FRAME;
const { radius: R } = CURVE;

/** Cover plates and the curves' side plates, legs and trays, for the painted frame. */
export function beltCovers(run: BeltRun): THREE.BufferGeometry[] {
  const [start, end] = beltEnds(run);
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const edge: [number, number] = [HALF_BELT + 0.012, outer];
    const z: Span = side > 0 ? edge : [-edge[1], -edge[0]];
    parts.push(box([start, end], [stringer.y[1], TOP - 0.012], z));
  }
  for (const { at, turn } of curvesOf(run)) {
    for (const r of [
      [R - outer, R - outer + 0.05],
      [R + outer - 0.05, R + outer],
    ] as const)
      parts.push(bent(at, r, [stringer.y[0], TOP + 0.02], turn));
    parts.push(bent(at, [R - outer + 0.05, R + outer - 0.05], [0.13, 0.15], turn));
    const middle = (turn[0] + turn[1]) / 2;
    for (const r of [R - outer + 0.03, R + outer - 0.03]) {
      const [x, z] = [at[0] + r * Math.cos(middle), at[1] + r * Math.sin(middle)];
      parts.push(box([x - 0.045, x + 0.045], [-0.5, 0.15], [z - 0.045, z + 0.045]));
    }
  }
  return parts.map((part) => {
    const plain = part.toNonIndexed();
    part.dispose();
    return plain;
  });
}

/** What of `[start, end]` is left when each of `gaps` is taken out. */
export function without([start, end]: Span, gaps: readonly Span[]): Span[] {
  const spans: Span[] = [];
  let from = start;
  for (const [open, close] of [...gaps].sort((a, b) => a[0] - b[0])) {
    if (open - from > 0.3) spans.push([from, open]);
    from = Math.max(from, close);
  }
  if (end - from > 0.3) spans.push([from, end]);
  return spans;
}

/** Guides on their brackets, and the curves' rollers, for the bare steel. */
export function beltGuides(run: BeltRun): THREE.BufferGeometry[] {
  const [start, end] = beltEnds(run);
  const parts: THREE.BufferGeometry[] = [];
  const near: Span = [GUIDE.from, GUIDE.from + GUIDE.thick];
  const isMain = run.length === CONVEYOR_LAYOUT.main.length;
  for (const side of [-1, 1]) {
    const z: Span = side > 0 ? near : [-near[1], -near[0]];
    // The packers stand on the main belt's +z side.
    const gaps =
      isMain && side > 0 ? JOINING_SPUR_X.map((x): Span => [x + JOIN[0], x + JOIN[1]]) : [];
    for (const span of without([start, end], gaps)) {
      parts.push(box(span, GUIDE.y, z));
      for (const x of [span[0] + 0.05, ...postsAt(...span), span[1] - 0.05]) {
        const foot: Span = side > 0 ? [near[1], near[1] + 0.02] : [-near[1] - 0.02, -near[1]];
        parts.push(box([x - 0.02, x + 0.02], [TOP - 0.012, GUIDE.y[1] - 0.01], foot));
      }
    }
  }
  for (const { at, turn } of curvesOf(run)) {
    parts.push(bent(at, [R - near[1], R - near[0]], GUIDE.y, turn));
    parts.push(bent(at, [R + near[0], R + near[1]], GUIDE.y, turn));
    const wide = outer * 2 - 0.09;
    for (let i = 0; i < CURVE.rollers; i += 1) {
      const angle = turn[0] + ((i + 0.5) / CURVE.rollers) * (turn[1] - turn[0]);
      // Thicker outward, so its surface keeps pace with the sack; its top lies level.
      const [thin, thick] = [0.028, 0.056];
      const lean = Math.atan((thick - thin) / wide);
      const roller = new THREE.CylinderGeometry(thick, thin, wide, 8, 1, true);
      roller.rotateZ(-Math.PI / 2 - lean).translate(R, TOP - (thick + thin) / 2, 0);
      parts.push(roller.rotateY(-angle).translate(at[0], 0, at[1]));
    }
  }
  return parts;
}
