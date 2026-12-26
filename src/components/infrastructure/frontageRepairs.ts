import * as THREE from 'three';
import { ROOF_DECK_TOP, ROOF_HALF_CENTRE, ROOF_PITCH } from './roofDaylight';

/** Points closer than this are one corner. */
const SAME = 1e-4;
/** A triangle thinner than this has no face to speak of. */
const THIN = 1e-3;

/**
 * Take the slivers out of a flat-faced extrusion.
 *
 * Three corners of the stepped gables lie on one line, and the triangulator
 * joined them: a triangle with no area, so no normal, and a graphics card may
 * turn that into a black pixel which the glow then spreads over the picture.
 * Dropping such a triangle would leave its middle corner loose on its
 * neighbour's edge. Turning the shared edge instead gives the same face, the
 * same number of triangles less the slivers, and no gap.
 */
export function healSlivers(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  const p = g.getAttribute('position');
  type Triangle = [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i);
  let triangles: Triangle[] = [];
  for (let i = 0; i < p.count; i += 3) triangles.push([corner(i), corner(i + 1), corner(i + 2)]);
  const normal = ([a, b, c]: Triangle) => b.clone().sub(a).cross(c.clone().sub(a));
  /** Which side is the longest, by its first corner, and the height over it. */
  const longest = (t: Triangle) => {
    const sides = t.map((a, i) => a.distanceTo(t[(i + 1) % 3]));
    const side = sides.indexOf(Math.max(...sides));
    return { side, height: normal(t).length() / Math.max(sides[side], SAME) };
  };
  const thin = (t: Triangle) => longest(t).height < THIN;
  for (;;) {
    let turned = false;
    for (const sliver of triangles.filter(thin)) {
      const { side } = longest(sliver);
      const [a, c, b] = [sliver[side], sliver[(side + 1) % 3], sliver[(side + 2) % 3]];
      const near = (x: THREE.Vector3, y: THREE.Vector3) => x.distanceTo(y) < SAME;
      // The neighbour runs along the same edge the other way.
      const other = triangles.find(
        (t) => !thin(t) && t.some((q, i) => near(q, c) && near(t[(i + 1) % 3], a))
      );
      if (!other) continue;
      const d = other.find((q) => !near(q, a) && !near(q, c))!;
      triangles = triangles.filter((t) => t !== sliver && t !== other);
      triangles.push([b, a, d], [c, b, d]);
      turned = true;
      break;
    }
    if (!turned) break;
  }
  triangles = triangles.filter((t) => !thin(t));
  const position = new Float32Array(triangles.length * 9),
    normals = new Float32Array(triangles.length * 9);
  triangles.forEach((t, i) => {
    const n = normal(t).normalize();
    t.forEach((q, j) => {
      q.toArray(position, i * 9 + j * 3);
      n.toArray(normals, i * 9 + j * 3);
    });
  });
  const healed = new THREE.BufferGeometry();
  healed.setAttribute('position', new THREE.BufferAttribute(position, 3));
  healed.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  healed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(triangles.length * 6), 2));
  if (g !== source) g.dispose();
  source.dispose();
  return healed;
}

/** How deep masonry that stands on the roof beds into the 0.36 m deck. */
export const ROOF_BED = 0.14;

/** Where masonry that stands on the roof starts, at world x: inside the deck's thickness. */
export const roofBedAt = (x: number): number =>
  ROOF_DECK_TOP + (ROOF_HALF_CENTRE - Math.abs(x)) * Math.tan(ROOF_PITCH) - ROOF_BED;

/** The highest level floor that is inside the deck all the way across a tower on the ridge. */
export const ridgeBed = (halfWidth: number): number => roofBedAt(halfWidth) + 0.02;

/**
 * The brick house behind a gable, standing on the roof.
 *
 * It used to reach down to the eave, up to a metre below the deck, and hung
 * from the hall's ceiling as a slab. Its floor now follows the slope of the
 * deck: across the house at a dock, and along it at a side wall.
 *
 * `section` is the front, floor corners first (left, right), in metres from
 * (`mid`, 0); the house runs from `zFrom` to `zTo` in the frontage's own frame.
 */
export function gableHouse(
  section: readonly (readonly [number, number])[],
  mid: number,
  zFrom: number,
  zTo: number,
  dock: boolean,
  reach: number
): THREE.BufferGeometry {
  let outline = section.map(([x, y]) => new THREE.Vector2(x + mid, y));
  if (dock) {
    // Cut the section along the deck: keep what stands above it.
    const above = (q: THREE.Vector2) => q.y - roofBedAt(q.x);
    outline = outline.flatMap((q, i) => {
      const next = outline[(i + 1) % outline.length];
      const [here, there] = [above(q), above(next)];
      const cut = here * there < 0 ? [q.clone().lerp(next, here / (here - there))] : [];
      return here >= 0 ? [q, ...cut] : cut;
    });
  }
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(outline), {
    depth: zTo - zFrom,
    bevelEnabled: false,
  }).translate(0, 0, zFrom);
  if (!dock) {
    const p = g.getAttribute('position');
    const foot = Math.min(section[0][1], section[1][1]);
    for (let i = 0; i < p.count; i++)
      if (p.getY(i) < foot + 0.01) p.setY(i, roofBedAt(reach + p.getZ(i)));
    g.computeVertexNormals();
  }
  return g;
}
