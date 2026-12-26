/**
 * The castle's banners and painted shields on a finish of their own (art entry
 * F12). They were part of the stone's mesh, whose finish reads a saturated
 * colour as enamel: the evening sun lay on them as a white shine. Here the blue
 * fields, and the gilt that lies on them, are lifted out of the plot before it
 * is joined and drawn as dull cloth.
 */
import * as THREE from 'three';
import { applyWorldSurface } from '../../utils/worldSurface';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

/** How far trim may lie from its cloth, in castle units. */
const BESIDE = 0.03;

const key = (colour: string) => {
  const c = new THREE.Color(colour);
  return [c.r, c.g, c.b].map((v) => v.toFixed(4)).join();
};
const keyOf = (part: THREE.BufferGeometry) => {
  const c = part.getAttribute('color');
  return [c.getX(0), c.getY(0), c.getZ(0)].map((v) => v.toFixed(4)).join();
};

/** Woven gold, deeper than the gilt it was: at a low sun the bright one took the wall's colour. */
const WOVEN = new THREE.Color('#b8911a');
const dye = (part: THREE.BufferGeometry) => {
  const c = part.getAttribute('color');
  for (let i = 0; i < c.count; i++) c.setXYZ(i, WOVEN.r, WOVEN.g, WOVEN.b);
};

/** Castle units: a field taller than this hangs; the smaller ones are painted boards and stay flat. */
const HANGS = 1.5;
const FOLD = 0.42;

/** Cuts the triangles `faces` picks until their shading can bend: fine across the folds, coarse along them. */
function cut(
  part: THREE.BufferGeometry,
  across: 0 | 2,
  faces: (corner: number[], normalAt: number) => boolean
): THREE.BufferGeometry {
  const from = part.index ? part.toNonIndexed() : part;
  const names = Object.keys(from.attributes);
  const sizes = names.map((name) => from.getAttribute(name).itemSize);
  const at = names.indexOf('position');
  const place = sizes.slice(0, at).reduce((a, b) => a + b, 0);
  const corner = (i: number) =>
    names.flatMap((name, k) => {
      const a = from.getAttribute(name);
      return Array.from({ length: sizes[k] }, (_, c) => a.getComponent(i, c));
    });
  const far = (p: number[], q: number[]) =>
    Math.max(
      Math.abs(p[place + across] - q[place + across]) / (FOLD / 4),
      Math.abs(p[place + 1] - q[place + 1]) / 1.2
    );
  const normals = names.indexOf('normal');
  const normalAt = sizes.slice(0, normals).reduce((a, b) => a + b, 0);
  const out: number[][] = [];
  const todo: number[][][] = [];
  for (let i = 0; i < from.getAttribute('position').count; i += 3)
    todo.push([corner(i), corner(i + 1), corner(i + 2)]);
  while (todo.length) {
    const [a, b, c] = todo.pop()!;
    const [ab, bc, ca] = [far(a, b), far(b, c), far(c, a)];
    const long = Math.max(ab, bc, ca);
    if (long <= 1 || !faces(a, normalAt)) {
      out.push(a, b, c);
      continue;
    }
    // Halved over its longest side, turned so that this is the first.
    const [p, q, r] = long === ab ? [a, b, c] : long === bc ? [b, c, a] : [c, a, b];
    const m = p.map((v, k) => (v + q[k]) / 2);
    todo.push([p, m, r], [m, q, r]);
  }
  const g = new THREE.BufferGeometry();
  let first = 0;
  names.forEach((name, k) => {
    const list = new Float32Array(out.length * sizes[k]);
    out.forEach((v, i) => list.set(v.slice(first, first + sizes[k]), i * sizes[k]));
    first += sizes[k];
    g.setAttribute(name, new THREE.BufferAttribute(list, sizes[k]));
  });
  if (from !== part) from.dispose();
  return g;
}

/** Folds that open toward the hem. Only the light bends: trim and field keep their places. */
function drape(part: THREE.BufferGeometry, hung: THREE.Box3, out: number): THREE.BufferGeometry {
  // The wall's own direction, along which the folds follow each other.
  const alongX = hung.max.x - hung.min.x > hung.max.z - hung.min.z;
  const g = cut(part, alongX ? 0 : 2, (v, at) => v[at + (alongX ? 2 : 0)] * out > 0.9);
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const high = hung.max.y - hung.min.y;
  const middle = hung.getCenter(new THREE.Vector3());
  const normal = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    normal.fromBufferAttribute(n, i);
    if ((alongX ? normal.z : normal.x) * out < 0.9) continue;
    const down = (hung.max.y - p.getY(i)) / high;
    const s = alongX ? p.getX(i) - middle.x : p.getZ(i) - middle.z;
    const phase = (s / FOLD) * Math.PI * 2 + Math.sin(down * 2.6 + middle.x) * 0.9;
    const bend = (0.1 + 0.42 * down) * (Math.cos(phase) + 0.35 * Math.cos(phase * 0.47 + 1.3));
    if (alongX) normal.x += bend;
    else normal.z += bend;
    normal.normalize();
    n.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return g;
}

/** Takes the cloth and its trim out of `plot`; finials, crowns and flower hearts stay. */
export function takeCloth(
  plot: PlotGeometry,
  cloth: string,
  trim: string
): THREE.BufferGeometry | null {
  const [blue, gold] = [key(cloth), key(trim)];
  const boxOf = (part: THREE.BufferGeometry) => {
    part.computeBoundingBox();
    return part.boundingBox!;
  };
  const taken = new Set(plot.parts.filter((part) => keyOf(part) === blue));
  const fields = [...taken].map((part) => boxOf(part).clone().expandByScalar(BESIDE));
  const size = new THREE.Vector3();
  const trims: THREE.BufferGeometry[] = [];
  for (const part of plot.parts) {
    // Trim is laid on flat: whatever is round or stands up on its own is a finial.
    if (keyOf(part) !== gold || !/^(Box|Extrude)Geometry$/.test(part.type)) continue;
    const box = boxOf(part);
    box.getSize(size);
    if (Math.min(size.x, size.y, size.z) > 0.12) continue;
    if (!fields.some((field) => field.intersectsBox(box))) continue;
    dye(part);
    taken.add(part);
    trims.push(part);
  }
  if (!taken.size) return null;
  plot.parts = plot.parts.filter((part) => !taken.has(part));
  const own = new PlotGeometry();
  const hung = fields.filter((field) => field.max.y - field.min.y > HANGS);
  // Trim lies on the side that is seen.
  const middle = new THREE.Vector3();
  const seen = hung.map((field) => {
    const own = field.getCenter(new THREE.Vector3());
    const thin = field.max.x - field.min.x < field.max.z - field.min.z ? 'x' : 'z';
    let out = 0;
    for (const part of trims)
      if (field.intersectsBox(boxOf(part))) out += boxOf(part).getCenter(middle)[thin] - own[thin];
    return Math.sign(out) || 1;
  });
  own.parts = [...taken].map((part) => {
    const over = hung.findIndex((field) => field.intersectsBox(boxOf(part)));
    if (over < 0) return part;
    const draped = drape(part, hung[over], seen[over]);
    part.dispose();
    return draped;
  });
  const geometry = own.finish();
  geometry.name = 'castle-banners-and-shields';
  return geometry;
}

/** The stone's own flags and attributes, so it shares the stone's program; only the numbers differ. */
export const CASTLE_CLOTH_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.25,
  }),
  'fabric',
  { weatherWet: true }
);
