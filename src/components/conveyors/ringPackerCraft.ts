import * as THREE from 'three';
import { RING } from '../../constants/palletLineLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { artOn } from '../../runtime/artSwitches';
import { flourGrain, flourOn } from '../../utils/flourOn';
import { closeTurn, RING_STEP, takeTurn } from './palletLineMotion';

/**
 * THE TURNING PACKER (B1), about its own axis on the floor. It stands on the
 * plinth and under the hopper of the cabinet it replaces, in that cabinet's own
 * outline and enamel: a housing on four posts above, a kick panel below, and an
 * open waist through which the ring of eight spouts is seen at work.
 */
const BONE = '#e4d9bb';
const OCHRE = '#c98439';
const INK = '#17303a';
/** Its neighbours' body paint as this enamel shows it, which is a little darker and more metallic. */
const TEAL = '#3a8481';
const STEEL = '#b4bfbd';
const PALE = '#cfd8d6';
const RUBBER = '#1f2629';
const FLOUR = '#f6efdf';

/** Top of the plinth, foot and head of the open waist, top of the housing. */
const PLINTH = 0.336;
const SILL = 0.93;
const HEAD = 1.98;
const TOP = 3.0;
const X = RING.halfX;
const Z = RING.halfZ;

const turned = (g: THREE.BufferGeometry, turn: number) => g.rotateY(turn);

export function createRingHousingGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const tall = HEAD - PLINTH;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      g.rolled(
        [0.11, tall + 0.04, 0.11],
        [sx * (X - 0.055), PLINTH + tall / 2, sz * (Z - 0.055)],
        TEAL,
        0.02
      );
      g.rolled([0.16, 0.05, 0.16], [sx * (X - 0.06), PLINTH + 0.025, sz * (Z - 0.06)], INK, 0.01);
    }
  // Kick panels, a rail along their tops, and louvres low down.
  const kick = SILL - PLINTH - 0.05;
  const kickY = PLINTH + 0.03 + kick / 2;
  for (const s of [-1, 1]) {
    g.rolled([X * 2 - 0.24, kick, 0.04], [0, kickY, s * (Z - 0.04)], TEAL, 0.012);
    g.rolled([X * 2 - 0.2, 0.05, 0.075], [0, SILL, s * (Z - 0.045)], OCHRE, 0.014);
    g.rolled([0.04, kick, Z * 2 - 0.24], [s * (X - 0.04), kickY, 0], TEAL, 0.012);
    g.rolled([0.075, 0.05, Z * 2 - 0.2], [s * (X - 0.045), SILL, 0], OCHRE, 0.014);
    for (let k = 0; k < 4; k++) {
      g.box([0.62, 0.02, 0.012], [0.42, 0.5 + k * 0.055, s * (Z - 0.018)], INK);
      g.box([0.012, 0.02, 0.62], [s * (X - 0.018), 0.5 + k * 0.055, 0.3], INK);
    }
    // Quarter-turn catches along each panel's upper edge.
    for (const a of [-0.78, -0.26, 0.26, 0.78]) {
      g.box([0.03, 0.045, 0.014], [a, SILL - 0.09, s * (Z - 0.016)], STEEL);
      g.box([0.014, 0.045, 0.03], [s * (X - 0.016), SILL - 0.09, a * 0.92], STEEL);
    }
  }
  // Floor of the ring's pit.
  // B4: flour lies in it, under the filling sacks.
  g.box([X * 2 - 0.14, 0.02, Z * 2 - 0.14], [0, PLINTH + 0.01, 0], artOn('B4') ? '#b9b3a4' : INK);

  // The housing: panels set in a frame, with a drip rail round its foot.
  const deep = TOP - HEAD;
  const midY = HEAD + deep / 2;
  g.box([X * 2 - 0.12, 0.03, Z * 2 - 0.12], [0, HEAD + 0.03, 0], PALE);
  g.rolled([X * 2, 0.05, Z * 2], [0, TOP - 0.02, 0], TEAL, 0.018);
  for (const s of [-1, 1]) {
    g.rolled([X * 2 - 0.16, deep - 0.12, 0.05], [0, midY, s * (Z - 0.03)], TEAL, 0.014);
    // A cream frame round the plate and the screen, as the other two have.
    for (const c of [-1, 1])
      g.rolled(
        [0.1, deep - 0.3, 0.03],
        [c * (X - 0.19), midY - 0.03, s * (Z + 0.002)],
        BONE,
        0.012
      );
    g.rolled([0.05, deep - 0.12, Z * 2 - 0.16], [s * (X - 0.03), midY, 0], TEAL, 0.014);
    g.rolled([0.07, 0.06, Z * 2 - 0.12], [s * (X - 0.02), TOP - 0.12, 0], OCHRE, 0.014);
    for (const c of [-1, 1])
      g.rolled([0.034, deep - 0.32, 0.8], [s * (X - 0.006), midY - 0.03, c * 0.43], BONE, 0.014);
    g.rolled([X * 2 + 0.03, 0.075, 0.09], [0, HEAD + 0.02, s * (Z - 0.03)], TEAL, 0.016);
    g.rolled([0.09, 0.075, Z * 2 + 0.03], [s * (X - 0.03), HEAD + 0.02, 0], TEAL, 0.016);
    for (const c of [-1, 1])
      g.rolled([0.1, deep - 0.06, 0.1], [s * (X - 0.05), midY, c * (Z - 0.05)], TEAL, 0.018);
    // Side doors: hinges, a lever handle and a run of louvres.
    for (const c of [-1, 1]) {
      const z = c * 0.44;
      g.box([0.012, deep - 0.3, 0.012], [s * (X + 0.01), midY - 0.03, z - c * 0.4], INK);
      g.box([0.03, 0.09, 0.05], [s * (X + 0.012), midY + 0.2, z + c * 0.37], INK);
      g.box([0.03, 0.09, 0.05], [s * (X + 0.012), midY - 0.26, z + c * 0.37], INK);
    }
    g.box([0.03, 0.17, 0.045], [s * (X + 0.012), midY - 0.02, 0.1], INK);
    g.rolled([0.03, 0.15, 0.026], [s * (X + 0.05), midY - 0.03, 0.1], STEEL, 0.006);
    g.box([0.05, 0.02, 0.02], [s * (X + 0.03), midY + 0.03, 0.1], STEEL);
    for (let k = 0; k < 5; k++)
      g.box([0.014, 0.022, 0.56], [s * (X + 0.01), midY + 0.08 + k * 0.045, -0.44], INK);
  }

  // Lamps under the housing: two pale battens front and back.
  for (const s of [-1, 1])
    g.rolled([1.3, 0.035, 0.07], [0, HEAD + 0.002, s * (Z - 0.13)], '#ffffff', 0.01);

  // Where the empty sacks wait: a magazine whose slot is under the first spout.
  const slot = new PlotGeometry();
  const r = RING.radius;
  slot.box([0.5, SILL + 0.05 - PLINTH, 0.03], [0, (SILL + 0.05 + PLINTH) / 2, r - 0.085], STEEL);
  slot.box([0.5, SILL + 0.02 - PLINTH, 0.03], [0, (SILL + 0.02 + PLINTH) / 2, r + 0.075], STEEL);
  for (const s of [-1, 1])
    slot.box(
      [0.03, SILL + 0.05 - PLINTH, 0.19],
      [s * 0.25, (SILL + 0.05 + PLINTH) / 2, r - 0.005],
      STEEL
    );
  for (const part of slot.parts) g.parts.push(turned(part, takeTurn));

  // The closing head: a welding box on the west side, its pressing roller to the sacks' tops.
  const head = new PlotGeometry();
  const out = X - 0.02;
  head.rolled([0.46, 0.26, 0.14], [0, 1.81, out + 0.05], OCHRE, 0.02);
  head.box([0.36, 0.05, 0.05], [0, RING.mouthY - 0.03, out - 0.03], INK);
  head.box([0.3, 0.12, 0.012], [0, 1.85, out + 0.125], INK);
  for (const s of [-1, 1])
    head.add(
      new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10).translate(
        s * 0.15,
        RING.mouthY - 0.03,
        out - 0.05
      ),
      STEEL
    );
  head.beam([0.19, 1.94, out + 0.05], [0.19, 2.06, out - 0.04], 0.05, INK);
  head.beam([-0.19, 1.94, out + 0.05], [-0.19, 2.06, out - 0.04], 0.05, INK);
  for (const part of head.parts) g.parts.push(turned(part, closeTurn));

  // The neck of the hopper, and its clamps.
  g.add(new THREE.CylinderGeometry(1.06, 1.06, 0.05, 40).translate(0, TOP + 0.02, 0), STEEL);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.parts.push(
      turned(
        (() => {
          const c = new PlotGeometry();
          c.box([0.07, 0.09, 0.06], [0, TOP + 0.045, 1.03], INK);
          return c.parts[0];
        })(),
        a
      )
    );
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    g.beam(
      [1.0 * Math.sin(a), 3.03, 1.0 * Math.cos(a)],
      [0.48 * Math.sin(a), 3.866, 0.48 * Math.cos(a)],
      0.04,
      STEEL
    );
  }
  g.add(new THREE.CylinderGeometry(0.5, 0.5, 0.065, 24).translate(0, 3.88, 0), OCHRE);
  g.add(new THREE.CylinderGeometry(0.47, 0.47, 0.065, 24).translate(0, 3.945, 0), STEEL);
  return g.finish({ keepIndices: true });
}

/** The ring itself: a drum, a disc of flour above, and eight spouts with their saddles. */
export function ringRotorPlot(): PlotGeometry {
  const g = new PlotGeometry();
  g.add(new THREE.CylinderGeometry(0.62, 0.68, 0.1, 32).translate(0, PLINTH + 0.06, 0), INK);
  g.add(new THREE.CylinderGeometry(0.5, 0.5, 1.5, 24, 1, true).translate(0, 1.17, 0), TEAL);
  for (const y of [0.62, 1.32, 1.84])
    g.add(new THREE.CylinderGeometry(0.525, 0.525, 0.05, 24).translate(0, y, 0), PALE);
  // The tank's floor, which the spouts hang from, and its rim.
  g.add(new THREE.CylinderGeometry(0.99, 0.99, 0.05, 40).translate(0, 1.955, 0), STEEL);
  g.add(new THREE.CylinderGeometry(0.72, 0.52, 0.08, 32).translate(0, 1.9, 0), PALE);
  for (let i = 0; i < RING.spouts; i++) {
    const s = new PlotGeometry();
    const r = RING.radius;
    // Valve body and nozzle.
    s.rolled([0.15, 0.09, 0.15], [0, 1.905, r - 0.02], INK, 0.014);
    s.add(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 12).translate(0, 1.85, r), STEEL);
    s.add(new THREE.CylinderGeometry(0.05, 0.033, 0.06, 12).translate(0, 1.808, r), STEEL);
    s.box([0.05, 0.05, 0.05], [0.1, 1.9, r + 0.02], OCHRE);
    // The clamp on the sack's mouth.
    for (const c of [-1, 1])
      s.box([0.09, 0.03, 0.05], [c * 0.09, RING.mouthY - 0.005, r - 0.055], INK);
    s.box([0.27, 0.025, 0.03], [0, RING.mouthY - 0.005, r - 0.095], STEEL);
    // The back rest and its struts, with a small foot to carry the weight.
    s.rolled([0.3, 0.56, 0.022], [0, 1.37, r - 0.135], PALE, 0.008);
    for (const y of [1.19, 1.55]) s.box([0.05, 0.04, r - 0.6], [0, y, (r + 0.32) / 2], INK);
    s.box([0.3, 0.022, 0.17], [0, RING.mouthY - 0.735, r - 0.03], RUBBER);
    s.beam([0, RING.mouthY - 0.75, r - 0.05], [0, 0.78, 0.48], 0.045, INK);
    // B4: the nozzles, the clamps and the saddles are white with it.
    if (artOn('B4'))
      for (const part of s.parts) {
        const normal = part.getAttribute('normal');
        flourOn(
          part,
          (x, y, z, k) =>
            (0.3 + 0.45 * Math.max(0, normal.getY(k))) *
            THREE.MathUtils.smoothstep(flourGrain(x * 21 + i, y * 17, z * 23), 0.18, 0.62) *
            THREE.MathUtils.smoothstep(1.93 - y, 0, 0.1)
        );
      }
    for (const part of s.parts) g.parts.push(turned(part, i * RING_STEP));
  }
  return g;
}

/** The flour falling from one spout into the mouth of its sack. */
export function flourStreamPlot(): PlotGeometry {
  const g = new PlotGeometry();
  g.add(
    // Thinner than its nozzle, or it reads as the neck of a bottle.
    new THREE.CylinderGeometry(0.022, 0.031, 0.11, 8, 1, true).translate(0, 1.74, RING.radius),
    FLOUR
  );
  return g;
}
