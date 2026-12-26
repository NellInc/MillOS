/**
 * THE VILLAGE'S CAST-IRON LAMP POST (endStreet).
 *
 * One post for every street lamp: an eight-sided pedestal 38 cm across bolted down on a
 * flat foot, a straight fluted shaft, and the bar a lamplighter leant a ladder on. The
 * sun's shadow starts some 6 cm away from whatever throws it, so a post as thin at the
 * foot as in the middle seemed to hang in the air: the foot covers that gap, and the dark
 * joint round it is where dirt and rain gather. Drawn for a 4 m post centred on y 0, as
 * the instances that wear it expect; fewer triangles than the turned post it replaces.
 */
import * as THREE from 'three';

type Ring = readonly [radius: number, y: number];

/** Eight flat faces, each ring joined to the next, narrow bevels between broad faces. */
const PEDESTAL: readonly Ring[] = [
  [0.196, 0],
  [0.196, 0.035],
  [0.166, 0.05],
  [0.162, 0.12],
  [0.146, 0.14],
  [0.138, 0.52],
  [0.156, 0.545],
  [0.156, 0.575],
  [0.112, 0.625],
];
/** Turned rings, which stay round: over the pedestal, and under the lantern. */
const TURNED: readonly (readonly Ring[])[] = [
  [
    [0.112, 0.625],
    [0.086, 0.7],
    [0.082, 0.76],
    [0.096, 0.775],
    [0.098, 0.8],
    [0.084, 0.82],
    [0.07, 0.83],
  ],
  [
    [0.046, 3.58],
    [0.064, 3.6],
    [0.064, 3.625],
    [0.047, 3.65],
    [0.047, 3.8],
    [0.056, 3.86],
    [0.084, 3.95],
    [0.084, 4],
    [0, 4],
  ],
];
const SHAFT = { foot: 0.82, head: 3.59, wide: 0.069, narrow: 0.047 };
const FLUTES = 12;

export function streetLampPostGeometry(): THREE.BufferGeometry {
  const at: number[] = [];
  const out: number[] = [];
  const uv: number[] = [];
  const corners: number[] = [];
  const point = (x: number, y: number, z: number, n: THREE.Vector3) => {
    at.push(x, y - 2, z);
    out.push(n.x, n.y, n.z);
    uv.push(0, y / 4);
    return at.length / 3 - 1;
  };
  const face = (a: number, b: number, c: number, d: number) => corners.push(a, b, c, a, c, d);
  const normal = new THREE.Vector3();

  // The joint: a flat ring that looks down, so that next to no light finds it.
  normal.set(0, -1, 0);
  for (let i = 0; i < 8; i++) {
    const a = ((i - 0.5) * Math.PI) / 4,
      b = ((i + 0.5) * Math.PI) / 4;
    const ring = [
      [0.19, a],
      [0.228, a],
      [0.228, b],
      [0.19, b],
    ].map(([r, t]) => point(Math.sin(t) * r, 0.006, Math.cos(t) * r, normal));
    face(ring[0], ring[1], ring[2], ring[3]);
  }

  // The pedestal, every face flat.
  for (let i = 0; i < 8; i++) {
    const a = ((i - 0.5) * Math.PI) / 4,
      b = ((i + 0.5) * Math.PI) / 4,
      middle = (i * Math.PI) / 4;
    for (let k = 0; k + 1 < PEDESTAL.length; k++) {
      const [r0, y0] = PEDESTAL[k],
        [r1, y1] = PEDESTAL[k + 1];
      const flat = Math.cos(Math.PI / 8);
      normal
        .set(Math.sin(middle) * (y1 - y0), (r0 - r1) * flat, Math.cos(middle) * (y1 - y0))
        .normalize();
      face(
        point(Math.sin(a) * r0, y0, Math.cos(a) * r0, normal),
        point(Math.sin(b) * r0, y0, Math.cos(b) * r0, normal),
        point(Math.sin(b) * r1, y1, Math.cos(b) * r1, normal),
        point(Math.sin(a) * r1, y1, Math.cos(a) * r1, normal)
      );
    }
  }

  // The shaft: hollow flutes that meet in sharp edges, so light runs down it in lines.
  const { foot, head, wide, narrow } = SHAFT;
  for (let i = 0; i < FLUTES; i++) {
    const step = (Math.PI * 2) / FLUTES;
    const columns = [-0.5, 0, 0.5].map((side) => {
      const t = (i + side) * step;
      // A hollow's sides look towards its middle.
      const looks = t - side * step * 2.6;
      normal.set(Math.sin(looks), 0, Math.cos(looks));
      const deep = side ? 1 : 0.86;
      return [
        [wide, foot],
        [narrow, head],
      ].map(([r, y]) => point(Math.sin(t) * r * deep, y, Math.cos(t) * r * deep, normal));
    });
    for (let c = 0; c < 2; c++)
      face(columns[c][0], columns[c + 1][0], columns[c + 1][1], columns[c][1]);
  }

  const take = (part: THREE.BufferGeometry) => {
    const p = part.attributes.position,
      n = part.attributes.normal,
      first = at.length / 3;
    for (let i = 0; i < p.count; i++)
      point(p.getX(i), p.getY(i), p.getZ(i), normal.fromBufferAttribute(n, i));
    for (let i = 0; i < part.index!.count; i++) corners.push(first + part.index!.getX(i));
    part.dispose();
  };
  for (const rings of TURNED)
    take(
      new THREE.LatheGeometry(
        rings.map(([r, y]) => new THREE.Vector2(r, y)),
        12
      )
    );
  // The ladder bar, along the street's length, with a knob at each end.
  take(
    new THREE.CylinderGeometry(0.013, 0.013, 0.56, 6, 1, true)
      .rotateX(Math.PI / 2)
      .translate(0, 3.72, 0)
  );
  for (const z of [-0.29, 0.29]) take(new THREE.SphereGeometry(0.026, 6, 4).translate(0, 3.72, z));

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(corners);
  return g;
}

/** Old gloss paint, a green so dark that only the light on it says so. */
export const streetLampPaint = () =>
  new THREE.MeshStandardMaterial({ color: '#1b2a22', roughness: 0.36, metalness: 0.12 });
