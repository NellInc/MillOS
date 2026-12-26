/**
 * THE GALLERY OVER THE SILOS (art entry B12): a belt conveyor under half-round
 * covers, with hatches along them, open grating to walk on either side, and a
 * drive drum at its lower end.
 *
 * Metres of the span itself: z from -length/2 at the start to +length/2 at the
 * end, y up from the line between its two ports, as in `ConveyorBridge`. The
 * outside keeps to the old one's: walkway 2.4 m wide, soffit 0.56 m down, the
 * lower chord 1.34 m down, the hand rail 0.76 m up. The silos' saddles, the
 * pigeons and the camera all stand on those.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../../constants/millLivery';
import type { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import { arch, onSheet, quads } from './partShapes';

export const GALLERY = {
  railX: 1.14,
  railY: 0.76,
  chordY: -1.34,
  soffit: -0.56,
  walkY: -0.44,
  /** The covers' half width and height, and the line they stand on. */
  cover: { rx: 0.5, ry: 0.36, y: -0.08 },
  /** The drum's middle, and how far it stands in from the end. */
  drum: { y: 0.02, radius: 0.4, inset: 1.75 },
} as const;

export interface GallerySpan {
  readonly length: number;
  /** Metres from the start the walkway and its rails begin, and the covers. */
  readonly walkFrom: number;
  readonly coverFrom: number;
  /** Whether nothing goes on from its end, so it needs a rail across. */
  readonly closed: boolean;
}

const { green, greenDeep, steel } = MILL_LIVERY;
const COVER = '#bdbbad';
const BAND = '#969689';
const FRAME = '#717e7b';
const RAIL = '#7d8985';
const GRATING = '#5f6a68';

/** Where the hatches stand along a span. */
export function hatchPlaces({ length, coverFrom }: GallerySpan): number[] {
  const out: number[] = [];
  for (let z = -length / 2 + coverFrom + 3.2; z < length / 2 - 4; z += 6.5) out.push(z);
  return out;
}

/** The drum's middle along the span. */
export const drumZ = (length: number): number => length / 2 - GALLERY.drum.inset;

/** `g` takes what is seen from anywhere, `near` the straps, hatches, posts and drive. */
export function buildGallery(g: PlotGeometry, near: PlotGeometry, span: GallerySpan): void {
  const { length, walkFrom, coverFrom, closed } = span;
  const end = length / 2;
  const walk = -end + walkFrom;
  const covers = -end + coverFrom;
  const { railX, railY, chordY, soffit, walkY, cover } = GALLERY;
  const walked = end - walk;
  const walkMid = (end + walk) / 2;
  const bays = Math.max(1, Math.round(walked / 5));
  const bay = walked / bays;

  // The belt's trough: a pan with a turned edge, on feet that stand on the cross members.
  const long = end - covers;
  g.box([0.86, 0.3, long], [0, cover.y - 0.17, (end + covers) / 2], '#8f9188');
  for (const s of [-1, 1])
    g.box([0.09, 0.05, long], [s * 0.485, cover.y - 0.015, (end + covers) / 2], BAND);

  // Covers in lengths, each lapped by a strap.
  const drum = drumZ(length);
  const hood: [number, number] = [drum - 0.62, drum + 0.62];
  arch(g, [covers, hood[0]], { ...cover, ends: true }, COVER);
  const straps = Math.round((hood[0] - covers) / 2.4);
  for (let i = 0; i <= straps; i += 1) {
    const z = covers + 0.05 + ((hood[0] - covers - 0.1) * i) / straps;
    arch(
      near,
      [z - 0.05, z + 0.05],
      { rx: cover.rx + 0.022, ry: cover.ry + 0.022, y: cover.y, ends: true },
      BAND
    );
  }
  // Hatches: a square neck through the cover, a lid on two hinges, and its handle.
  for (const z of hatchPlaces(span)) {
    near.box([0.62, 0.2, 0.8], [0, 0.23, z], BAND);
    near.box([0.72, 0.045, 0.9], [0, 0.352, z], green);
    near.box([0.5, 0.03, 0.66], [0, 0.385, z], green);
    for (const s of [-1, 1]) near.box([0.1, 0.05, 0.1], [-0.36, 0.37, z + s * 0.28], greenDeep);
    near.box([0.05, 0.05, 0.3], [0.38, 0.385, z], '#d9a420');
  }

  // The drive: a taller hood over the drum, the shaft's bearings, a motor on the +x side.
  arch(g, hood, { rx: 0.52, ry: 0.56, y: cover.y, ends: true }, green);
  for (const z of hood)
    arch(near, [z - 0.03, z + 0.03], { rx: 0.555, ry: 0.595, y: cover.y, ends: true }, greenDeep);
  for (const s of [-1, 1]) {
    // Bearing blocks outside the wheels, each on a bracket from the walkway's edge.
    near.box([0.1, 0.16, 0.26], [s * 0.84, GALLERY.drum.y, drum], greenDeep);
    near.box(
      [0.08, GALLERY.drum.y - 0.08 - walkY, 0.14],
      [s * 0.84, (GALLERY.drum.y - 0.08 + walkY) / 2, drum],
      FRAME
    );
  }
  // Motor and gearbox on a stool in line with the shaft.
  near.box([0.3, 0.34, 0.34], [0.93, GALLERY.drum.y - 0.02, drum + 0.02], greenDeep);
  near.add(
    new THREE.CylinderGeometry(0.17, 0.17, 0.56, 14)
      .rotateX(Math.PI / 2)
      .translate(0.93, GALLERY.drum.y - 0.02, drum + 0.46),
    '#2d6f6b'
  );
  for (let i = 0; i < 5; i += 1)
    near.add(
      new THREE.CylinderGeometry(0.19, 0.19, 0.025, 14)
        .rotateX(Math.PI / 2)
        .translate(0.93, GALLERY.drum.y - 0.02, drum + 0.28 + i * 0.09),
      greenDeep
    );
  near.box([0.34, 0.1, 0.9], [0.93, walkY + 0.12, drum + 0.28], FRAME);
  // The last length, a square box: the wheat drops through it to whatever is next.
  const [box0, box1] = [hood[1], end + (closed ? 0.1 : 0.55)];
  g.box([1.1, 0.86, box1 - box0], [0, -0.02, (box0 + box1) / 2], COVER);
  g.box([1.2, 0.05, box1 - box0 + 0.1], [0, 0.43, (box0 + box1) / 2], BAND);
  for (const s of [-1, 1])
    onSheet(near, s > 0 ? '+x' : '-x', s * 0.55, (box0 + box1) / 2, 0.03, [0.56, 0.5, 0.04], green);

  // Grating: flat bars along the span with rungs across them, so the sky shows through.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i += 1)
      g.box([0.034, 0.05, walked], [s * (0.55 + i * 0.09), walkY - 0.025, walkMid], GRATING);
    const rungs = Math.round(walked / 0.85);
    quads(
      near,
      Array.from({ length: rungs }, (_, i) => {
        const z = walk + ((i + 0.5) * walked) / rungs;
        const [x0, x1] = s > 0 ? [0.53, 1.12] : [-1.12, -0.53];
        return [
          [x0, walkY - 0.004, z + 0.025],
          [x1, walkY - 0.004, z + 0.025],
          [x1, walkY - 0.004, z - 0.025],
          [x0, walkY - 0.004, z - 0.025],
        ] as const;
      }),
      '#6d7977'
    );
    // Channel at the walkway's edge, toe board, two rails, lower chord.
    g.box([0.07, 0.14, walked], [s * 1.165, soffit + 0.05, walkMid], FRAME);
    near.box([0.02, 0.15, walked], [s * 1.16, walkY + 0.075, walkMid], FRAME);
    for (const y of [railY, 0.16]) g.box([0.055, 0.055, walked], [s * railX, y, walkMid], RAIL);
    g.box([0.09, 0.09, walked], [s * railX, chordY, walkMid], FRAME);
    for (let i = 0; i <= 2 * bays; i += 1)
      (i % 2 ? near : g).box(
        [0.055, railY - soffit, 0.055],
        [
          s * railX,
          (railY + soffit) / 2,
          walk + (i * bay) / 2 + (i === 0 ? 0.03 : i === 2 * bays ? -0.03 : 0),
        ],
        RAIL
      );
    for (let i = 0; i <= bays; i += 1)
      g.box(
        [0.07, soffit - chordY, 0.07],
        [s * railX, (soffit + chordY) / 2, walk + i * bay],
        FRAME
      );
    for (let i = 0; i < bays; i += 1) {
      const [low, high] = [chordY + 0.03, soffit - 0.02];
      const [a, b] = i % 2 ? [low, high] : [high, low];
      g.beam([s * railX, a, walk + i * bay], [s * railX, b, walk + (i + 1) * bay], 0.075, FRAME);
    }
  }
  for (let i = 0; i <= bays; i += 1) {
    const z = Math.min(end - 0.07, Math.max(walk + 0.07, walk + i * bay));
    g.box([2.3, 0.14, 0.12], [0, soffit - 0.02, z], FRAME);
    g.box([2.2, 0.07, 0.07], [0, chordY, z], FRAME);
    if (i < bays) {
      // Wind bracing in the floor of the truss.
      const s = i % 2 ? 1 : -1;
      near.beam(
        [s * 1.1, chordY, walk + i * bay],
        [-s * 1.1, chordY, walk + (i + 1) * bay],
        0.055,
        FRAME
      );
    }
  }
  if (closed) for (const y of [railY, 0.16]) g.box([2 * railX, 0.055, 0.055], [0, y, end], RAIL);
}

/** What turns: a lagged drum's shaft with a spoked wheel at each end, its middle at the origin. */
export function buildDrum(g: PlotGeometry): void {
  const { radius } = GALLERY.drum;
  g.add(new THREE.CylinderGeometry(0.045, 0.045, 1.9, 8).rotateZ(Math.PI / 2), steel);
  for (const s of [-1, 1]) {
    g.add(
      new THREE.TorusGeometry(radius - 0.035, 0.036, 6, 24)
        .rotateY(Math.PI / 2)
        .translate(s * 0.67, 0, 0),
      '#d9a420'
    );
    g.add(
      new THREE.CylinderGeometry(0.095, 0.095, 0.12, 10)
        .rotateZ(Math.PI / 2)
        .translate(s * 0.67, 0, 0),
      steel
    );
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      const reach = radius - 0.05;
      g.beam(
        [s * 0.67, Math.cos(a) * 0.06, Math.sin(a) * 0.06],
        [s * 0.67, Math.cos(a) * reach, Math.sin(a) * reach],
        0.052,
        '#c99a26'
      );
    }
  }
}
