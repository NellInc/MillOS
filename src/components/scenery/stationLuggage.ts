/**
 * What the station's barrows carry (finishing round, station 12). One brass-strapped
 * trunk stood in eight places; each barrow now has a load of its own, out of pieces
 * that are what they are called: suitcase, hat box, hamper, mailbag, crate, parcel
 * and milk churn. Paint and shape only; everything joins the mesh it is given to.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

export type AddPart = (geometry: THREE.BufferGeometry, colour: string) => unknown;
type V3 = [number, number, number];

const BRASS = '#c9a552';
const LEATHER_DARK = '#3b2416';
const CANVAS = '#cfc3a4';
const CORD = '#8a6a3e';
const TIN = '#7d858a';
const TIN_DARK = '#666e73';

/** Parts laid out round their own foot, then turned and set down together. */
class Piece {
  private readonly parts: [THREE.BufferGeometry, string][] = [];
  add(geometry: THREE.BufferGeometry, colour: string) {
    this.parts.push([geometry, colour]);
    return this;
  }
  box(size: V3, at: V3, colour: string) {
    return this.add(new THREE.BoxGeometry(...size).translate(...at), colour);
  }
  soft(size: V3, at: V3, colour: string, radius: number) {
    const box = new PlotGeometry();
    box.rolled(size, at, colour, radius);
    return this.add(box.parts[0], colour);
  }
  /** Hands the parts on, tipped by `lean` about x and z, turned by `yaw` and set at `at`. */
  set(add: AddPart, at: V3, yaw = 0, lean: [number, number] = [0, 0]) {
    const place = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(lean[0], yaw, lean[1], 'YXZ'))
      .setPosition(...at);
    for (const [geometry, colour] of this.parts) add(geometry.applyMatrix4(place), colour);
  }
}

/** A suitcase lying on its side: `long` across, `deep` from hinge to handle (+z). */
function suitcase(long: number, thick: number, deep: number, leather: string, corner: string) {
  const p = new Piece();
  p.soft([long, thick, deep], [0, thick / 2, 0], leather, Math.min(0.035, thick * 0.24));
  // The seam where it opens, leather corners, handle and two catches.
  p.box([long + 0.006, 0.012, deep + 0.006], [0, thick * 0.6, 0], corner);
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      p.soft(
        [0.09, thick + 0.012, 0.09],
        [x * (long / 2 - 0.04), thick / 2, z * (deep / 2 - 0.04)],
        corner,
        0.03
      );
  const grip = new THREE.TorusGeometry(0.062, 0.013, 6, 10, Math.PI);
  grip.scale(1, 0.62, 1).rotateX(Math.PI / 2);
  p.add(grip.translate(0, thick * 0.6, deep / 2 + 0.004), LEATHER_DARK);
  for (const x of [-1, 1])
    p.box([0.045, 0.034, 0.014], [x * long * 0.3, thick * 0.6, deep / 2 + 0.004], BRASS);
  return p;
}

/** The same case with two straps round it. */
function strapped(long: number, thick: number, deep: number, leather: string, corner: string) {
  const p = suitcase(long, thick, deep, leather, corner);
  for (const x of [-1, 1]) {
    p.box([0.034, thick + 0.016, deep + 0.016], [x * long * 0.21, thick / 2, 0], LEATHER_DARK);
    p.box([0.05, 0.036, 0.02], [x * long * 0.21, thick * 0.62, deep / 2 + 0.014], BRASS);
  }
  return p;
}

function hatBox(colour: string, band: string) {
  const p = new Piece();
  p.add(new THREE.CylinderGeometry(0.165, 0.16, 0.19, 18).translate(0, 0.095, 0), colour);
  p.add(new THREE.CylinderGeometry(0.173, 0.173, 0.05, 18).translate(0, 0.195, 0), band);
  p.add(new THREE.CylinderGeometry(0.15, 0.17, 0.008, 18).translate(0, 0.224, 0), colour);
  const string = new THREE.TorusGeometry(0.13, 0.006, 4, 12, Math.PI).scale(1, 0.42, 1);
  p.add(string.translate(0, 0.222, 0), LEATHER_DARK);
  return p;
}

/** A wicker hamper: woven bands, a lid that overhangs, two buckled straps, rope handles. */
function hamper(long: number, high: number, deep: number) {
  const p = new Piece();
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const swell = 1 - 0.035 * (1 - i / (bands - 1)) + (i % 2 ? 0.014 : 0);
    p.box(
      [long * swell, (high * 0.86) / bands, deep * swell],
      [0, ((i + 0.5) * high * 0.86) / bands, 0],
      i % 2 ? '#b98d50' : '#98703c'
    );
  }
  p.soft([long + 0.03, high * 0.16, deep + 0.03], [0, high * 0.93, 0], '#a97e45', 0.02);
  for (const x of [-1, 1]) {
    p.box([0.032, 0.008, deep + 0.05], [x * long * 0.26, high * 1.01, 0], LEATHER_DARK);
    p.box(
      [0.032, high * 0.42, 0.008],
      [x * long * 0.26, high * 0.8, deep / 2 + 0.022],
      LEATHER_DARK
    );
    p.box([0.046, 0.034, 0.014], [x * long * 0.26, high * 0.7, deep / 2 + 0.026], BRASS);
    const rope = new THREE.TorusGeometry(0.055, 0.01, 5, 8, Math.PI).rotateZ(Math.PI);
    p.add(rope.rotateY(Math.PI / 2).translate(x * (long / 2 + 0.018), high * 0.62, 0), CORD);
  }
  return p;
}

/** A full mailbag, slumped on its own weight, tied at the neck with a label on the cord. */
function mailbag(seed: number, high = 0.52) {
  const p = new Piece();
  const profile = (
    [
      [0.02, 0],
      [0.19, 0.015],
      [0.235, 0.12],
      [0.225, 0.3],
      [0.175, 0.44],
      [0.075, 0.52],
      [0.052, 0.55],
      [0.082, 0.62],
      [0.07, 0.64],
      [0.01, 0.6],
    ] as const
  ).map(([r, y]) => new THREE.Vector2(r, (y / 0.64) * high));
  const sack = new THREE.LatheGeometry(profile, 14);
  const at = sack.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const a = Math.atan2(z, x);
    // Letters push it out in places; the cloth gathers toward the cord.
    const k = y / high;
    const lump =
      1 + 0.085 * Math.sin(a * 3 + seed) * (1 - k) + 0.13 * Math.sin(a * 7 + seed * 2) * k * k;
    at.setXYZ(i, x * lump, y - 0.03 * Math.sin(a + seed) * k, z * lump * 0.92);
  }
  sack.computeVertexNormals();
  p.add(sack, CANVAS);
  p.add(
    new THREE.TorusGeometry(0.056, 0.012, 5, 10).rotateX(Math.PI / 2).translate(0, high * 0.86, 0),
    CORD
  );
  // The painted stripe, following the bag.
  const stripe = new THREE.CylinderGeometry(0.232, 0.243, 0.05, 14, 1, true);
  const s = stripe.getAttribute('position');
  for (let i = 0; i < s.count; i++) {
    const a = Math.atan2(s.getZ(i), s.getX(i));
    const lump = 1 + 0.06 * Math.sin(a * 3 + seed);
    s.setXYZ(i, s.getX(i) * lump, s.getY(i), s.getZ(i) * lump * 0.92);
  }
  stripe.computeVertexNormals();
  p.add(stripe.translate(0, high * 0.32, 0), '#2d4a73');
  p.box([0.004, 0.075, 0.05], [0.09, high * 0.78, 0.01], '#b98a55');
  return p;
}

/** A slatted crate with apples or straw showing between its boards. */
function crate(long: number, high: number, deep: number, fill: string, fruit?: string) {
  const p = new Piece();
  const wood = '#b58a56';
  p.box([long - 0.03, high * 0.8, deep - 0.03], [0, high * 0.42, 0], fill);
  for (const y of [0.14, 0.48, 0.82])
    for (const s of [-1, 1]) {
      p.box([long, high * 0.24, 0.014], [0, high * y, s * (deep / 2)], wood);
      p.box([0.014, high * 0.24, deep], [s * (long / 2), high * y, 0], '#a57b49');
    }
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      p.box(
        [0.034, high, 0.034],
        [x * (long / 2 - 0.02), high / 2, z * (deep / 2 - 0.02)],
        '#8f6a3e'
      );
  if (fruit)
    for (let i = 0; i < 12; i++) {
      const [c, r] = [i % 4, Math.floor(i / 4)];
      p.add(
        new THREE.SphereGeometry(0.042, 7, 5).translate(
          (c - 1.5) * (long * 0.23) + (r % 2 ? 0.02 : 0),
          high * 0.88 + 0.01 * ((i * 5) % 3),
          (r - 1) * deep * 0.28
        ),
        i % 5 === 2 ? '#a9a83a' : fruit
      );
    }
  return p;
}

function parcel(long: number, high: number, deep: number, paper = '#b98f5e') {
  const p = new Piece();
  p.soft([long, high, deep], [0, high / 2, 0], paper, 0.012);
  p.box([long + 0.006, high + 0.006, 0.009], [0, high / 2, deep * 0.06], '#ece2c8');
  p.box([0.009, high + 0.006, deep + 0.006], [long * 0.08, high / 2, 0], '#ece2c8');
  p.box([0.1, 0.004, 0.07], [-long * 0.22, high + 0.002, -deep * 0.2], '#efe8d6');
  return p;
}

/** A dairy churn: straight tin body, sloping shoulder, mushroom lid, two handles. */
function churn() {
  const p = new Piece();
  const body = (
    [
      [0.02, 0],
      [0.158, 0],
      [0.164, 0.012],
      [0.158, 0.028],
      [0.158, 0.35],
      [0.166, 0.362],
      [0.158, 0.376],
      [0.092, 0.5],
      [0.09, 0.548],
    ] as const
  ).map(([r, y]) => new THREE.Vector2(r, y));
  p.add(new THREE.LatheGeometry(body, 18), TIN);
  const lid = (
    [
      [0.092, 0.54],
      [0.12, 0.546],
      [0.122, 0.562],
      [0.09, 0.588],
      [0.04, 0.6],
      [0.001, 0.602],
    ] as const
  ).map(([r, y]) => new THREE.Vector2(r, y));
  p.add(new THREE.LatheGeometry(lid, 18), TIN_DARK);
  for (const s of [-1, 1]) {
    const hold = new THREE.TorusGeometry(0.052, 0.01, 5, 9, Math.PI).rotateZ((-s * Math.PI) / 2);
    p.add(hold.scale(1, 1.05, 1).translate(s * 0.118, 0.452, 0), TIN_DARK);
  }
  // A brass plate with the dairy's number.
  p.box([0.07, 0.035, 0.008], [0, 0.27, 0.158], BRASS);
  return p;
}

function umbrella() {
  const p = new Piece();
  p.add(new THREE.CylinderGeometry(0.026, 0.012, 0.56, 8).translate(0, 0.36, 0), '#23302f');
  p.add(new THREE.CylinderGeometry(0.007, 0.007, 0.86, 6).translate(0, 0.43, 0), '#5c3a20');
  const crook = new THREE.TorusGeometry(0.034, 0.009, 5, 9, Math.PI).translate(0.034, 0.86, 0);
  return p.add(crook, '#6d4526');
}

/** One churn on the ground at `at`, for a stand that is not a barrow. */
export function addChurn(add: AddPart, at: V3, yaw = 0): void {
  churn().set(add, at, yaw);
}

export type BarrowLoad = 'cases' | 'mail' | 'parcels' | 'dairy' | 'traveller';

/**
 * One load on a bed about 0.7 by 1.4 m, or for `traveller` on the ground against a
 * wall. `at` is the middle of the bed's top; +z is the bed's length.
 */
export function addLuggage(add: AddPart, load: BarrowLoad, at: V3, yaw = 0): void {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const put = (piece: Piece, x: number, y: number, z: number, turn = 0, lean?: [number, number]) =>
    piece.set(add, [at[0] + x * c + z * s, at[1] + y, at[2] - x * s + z * c], yaw + turn, lean);
  if (load === 'cases') {
    put(strapped(0.6, 0.2, 0.44, '#8c5a30', '#4a2c18'), 0, 0, -0.3, 0.06);
    put(suitcase(0.52, 0.17, 0.38, '#35506b', '#22323f'), 0.02, 0.202, -0.3, -0.12);
    put(suitcase(0.44, 0.15, 0.32, '#7c2f33', '#4b1c20'), -0.02, 0.374, -0.31, 0.2);
    // Two standing on their hinges, a hat box before them.
    put(suitcase(0.56, 0.18, 0.4, '#5d6b45', '#38412b'), 0.0, 0.2, 0.18, 0.03, [-Math.PI / 2, 0]);
    put(hatBox('#e6dcc6', '#8a3a4a'), 0.12, 0, 0.42, 0.4);
  } else if (load === 'mail') {
    put(mailbag(1.2, 0.54), -0.16, 0, -0.42, 0.4);
    put(mailbag(3.1, 0.5), 0.17, 0, -0.38, 2.1);
    put(mailbag(4.7, 0.52), -0.02, 0.0, 0.02, 1.2, [0.08, 0.06]);
    put(hamper(0.62, 0.34, 0.42), 0, 0, 0.46, -0.05);
  } else if (load === 'parcels') {
    put(crate(0.52, 0.3, 0.4, '#8c7345', '#b23a2a'), 0, 0, -0.36, 0.05);
    put(parcel(0.46, 0.24, 0.36), 0.03, 0, 0.12, -0.08);
    put(parcel(0.32, 0.16, 0.26, '#c7a576'), 0.0, 0.242, 0.1, 0.25);
    put(parcel(0.4, 0.14, 0.3, '#a67c4c'), -0.04, 0, 0.47, 0.16);
    put(parcel(0.24, 0.12, 0.2, '#d8cdb2'), 0.02, 0.142, 0.47, -0.2);
  } else if (load === 'dairy') {
    for (const [x, z, turn] of [
      [-0.19, -0.5, 0.3],
      [0.19, -0.48, -0.5],
      [-0.18, -0.12, 1.1],
      [0.2, -0.1, 0.2],
    ])
      put(churn(), x, 0, z, turn);
    put(crate(0.58, 0.28, 0.42, '#e2dcc8'), 0, 0, 0.34, 0.04);
    put(crate(0.5, 0.2, 0.38, '#8c7345'), 0.02, 0.282, 0.34, -0.1);
  } else {
    // Somebody's things by the wall: one case upright, one flat, a hat box, an umbrella.
    put(strapped(0.62, 0.2, 0.42, '#a06a38', '#5a371d'), 0, 0.21, -0.12, Math.PI / 2, [
      -Math.PI / 2,
      0,
    ]);
    put(suitcase(0.5, 0.18, 0.36, '#2f4a3b', '#1d2e25'), 0.06, 0, 0.46, Math.PI / 2 + 0.1);
    put(hatBox('#3f5673', '#c9a552'), 0.05, 0.182, 0.46, 0.7);
    put(umbrella(), -0.08, 0, 0.26, 0.3, [0.05, 0.12]);
  }
}
