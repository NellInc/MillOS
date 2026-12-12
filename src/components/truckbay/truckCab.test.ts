import { describe, expect, it } from 'vitest';
import {
  CAB_DETAILS,
  TRAILER_CORNER_POSTS,
  TRAILER_LAMP_BEZELS,
  TRAILER_MUDFLAPS,
  TRAILER_MUDFLAP_HANGERS,
  TRAILER_REAR_LAMPS,
  TRAILER_TOP_RAILS,
  TRUCK_CAB_BEVELS,
  TRUCK_CAB_SIDE_GLASS,
  TRUCK_WHEEL_LAYOUT,
  TRUCK_RIM_PROFILE,
  TRUCK_TYRE_PROFILE,
  TRUCK_TYRE_WIDTH,
  TRUCK_WHEEL_RADIUS,
  type DetailInstance,
} from './OptimizedTruckBay';
import {
  TRUCK_CAB_BODY,
  TRUCK_ROOF_DEFLECTOR,
  truckCabFrontZ,
  truckCabSideX,
  truckCabSliceAt,
} from './truckCabBody';

/** The lofted shell's footprint: x +/-1.275, z 1.4-4.9, from y 0.475. */
const CAB_FOOTPRINT = TRUCK_CAB_BODY[0];

const lo = (d: DetailInstance, axis: 0 | 1 | 2) => d.position[axis] - d.scale[axis] / 2;
const hi = (d: DetailInstance, axis: 0 | 1 | 2) => d.position[axis] + d.scale[axis] / 2;

/**
 * final-med-12 logistics-close (1540,250)-(2560,1290): the trailer read as a
 * stack of untreated boxes - cube tail lamps standing on the doors, a pure
 * black box for a mud flap, a box body with nothing on its edges - and the
 * cab (1340,460)-(1560,820) as a box with no hood or grille bevel.
 * Trailer skin: x +/-1.275, y 0.325-4.575, z -11.35 to -0.15.
 */
describe('trailer body', () => {
  it('frames all four vertical edges with corner posts standing proud of the skin', () => {
    expect(TRAILER_CORNER_POSTS).toHaveLength(4);
    for (const side of [-1, 1])
      for (const end of [-11.35, -0.15]) {
        const post = TRAILER_CORNER_POSTS.find(
          (p) => Math.sign(p.position[0]) === side && Math.abs(p.position[2] - end) < 0.1
        );
        expect(post, `post at x ${side}, z ${end}`).toBeDefined();
        expect(Math.abs(hi(post!, 0) * side)).toBeGreaterThan(1.275);
        expect(lo(post!, 1)).toBeLessThanOrEqual(0.33);
        expect(hi(post!, 1)).toBeGreaterThanOrEqual(4.57);
      }
  });

  it('runs a top rail along both roof edges, post to post', () => {
    expect(TRAILER_TOP_RAILS).toHaveLength(2);
    for (const rail of TRAILER_TOP_RAILS) {
      expect(Math.abs(rail.position[0]) + rail.scale[0] / 2).toBeGreaterThan(1.275);
      expect(hi(rail, 1)).toBeGreaterThanOrEqual(4.575);
      expect(lo(rail, 2)).toBeLessThanOrEqual(-11.3);
      expect(hi(rail, 2)).toBeGreaterThanOrEqual(-0.2);
    }
  });

  it('recesses every rear lamp lens inside a four-sided housing', () => {
    expect(TRAILER_LAMP_BEZELS).toHaveLength(TRAILER_REAR_LAMPS.length * 4);
    TRAILER_REAR_LAMPS.forEach((lamp, index) => {
      const frame = TRAILER_LAMP_BEZELS.slice(index * 4, index * 4 + 4);
      // The housing face stands at least 2 cm proud of the lens face (rear is -z).
      for (const part of frame) expect(lo(lamp, 2) - lo(part, 2)).toBeGreaterThanOrEqual(0.02);
      // ... and closes all four sides of the lens.
      expect(Math.min(...frame.map((p) => lo(p, 0)))).toBeLessThanOrEqual(lo(lamp, 0));
      expect(Math.max(...frame.map((p) => hi(p, 0)))).toBeGreaterThanOrEqual(hi(lamp, 0));
      expect(Math.min(...frame.map((p) => lo(p, 1)))).toBeLessThanOrEqual(lo(lamp, 1));
      expect(Math.max(...frame.map((p) => hi(p, 1)))).toBeGreaterThanOrEqual(hi(lamp, 1));
      // No part of the frame covers the lens itself.
      for (const part of frame) {
        const overlapX = Math.min(hi(part, 0), hi(lamp, 0)) - Math.max(lo(part, 0), lo(lamp, 0));
        const overlapY = Math.min(hi(part, 1), hi(lamp, 1)) - Math.max(lo(part, 1), lo(lamp, 1));
        expect(overlapX <= 1e-9 || overlapY <= 1e-9).toBe(true);
      }
    });
  });

  it('hangs every mud flap from a metal bar across its top edge', () => {
    expect(TRAILER_MUDFLAP_HANGERS).toHaveLength(TRAILER_MUDFLAPS.length);
    TRAILER_MUDFLAPS.forEach((flap, index) => {
      const bar = TRAILER_MUDFLAP_HANGERS[index];
      expect(lo(bar, 0)).toBeLessThanOrEqual(lo(flap, 0));
      expect(hi(bar, 0)).toBeGreaterThanOrEqual(hi(flap, 0));
      // Seated on the flap's top edge, and thicker than the flap so it reads.
      expect(lo(bar, 1)).toBeLessThanOrEqual(hi(flap, 1));
      expect(hi(bar, 1)).toBeGreaterThan(hi(flap, 1));
      expect(bar.scale[2]).toBeGreaterThan(flap.scale[2]);
    });
  });
});

describe('tractor cab front', () => {
  it('slopes a hood lip between the grille and the windscreen, across the cab', () => {
    const hood = TRUCK_CAB_BEVELS.find((bevel) => bevel.part === 'hood');
    expect(hood).toBeDefined();
    expect(hood!.scale[0]).toBeGreaterThanOrEqual(0.85 * 2 * CAB_FOOTPRINT.halfWidth);
    // Between the grille plate top (1.51) and the windscreen base (1.925).
    expect(hood!.position[1]).toBeGreaterThan(1.51);
    expect(hood!.position[1]).toBeLessThan(1.925);
    // Tilted back from the vertical cab face, not a flat slab.
    expect(hood!.rotationX).toBeLessThan(-0.25);
    expect(hood!.rotationX).toBeGreaterThan(-1.2);
  });

  it('bevels the grille surround and the roof fairing nose', () => {
    expect(TRUCK_CAB_BEVELS.some((bevel) => bevel.part === 'grille-surround')).toBe(true);
    // The fairing nose is the lofted roof's roll-over and the deflector's
    // rake: tipped back further than the 0.25 rad the nose plate had to beat.
    const roof = TRUCK_CAB_BODY.slice(-4);
    const rollOver = Math.atan2(roof[0].front - roof[3].front, roof[3].y - roof[0].y);
    expect(rollOver).toBeGreaterThan(0.25);
    const d = TRUCK_ROOF_DEFLECTOR;
    expect(
      Math.atan2(d[0].front - d[d.length - 1].front, d[d.length - 1].y - d[0].y)
    ).toBeGreaterThan(0.25);
    for (const bevel of TRUCK_CAB_BEVELS)
      expect(Math.abs(bevel.position[0]) + bevel.scale[0] / 2).toBeLessThanOrEqual(1.36);
  });
});

const cab = {
  halfWidth: CAB_FOOTPRINT.halfWidth,
  back: CAB_FOOTPRINT.back,
  front: CAB_FOOTPRINT.front,
};

describe('tractor cab', () => {
  it('hangs nothing off the cab sides beyond the cab itself', () => {
    // The drive-axle fenders stood 0.3 m outboard of the cab from behind its
    // back wall to under the trailer nose, held by nothing: a rail sticking
    // out behind the cab.
    for (const { position, scale } of CAB_DETAILS) {
      const outboard = Math.abs(position[0]) + scale[0] / 2 > cab.halfWidth;
      if (!outboard) continue;
      expect(position[2] - scale[2] / 2, `detail at ${position}`).toBeGreaterThanOrEqual(cab.back);
      expect(position[2] + scale[2] / 2, `detail at ${position}`).toBeLessThanOrEqual(cab.front);
    }
  });

  it('chamfers both front corners back to the cab sides', () => {
    // The corner plates were 0.62 m chamfers ending inside the last 0.6 m of
    // the cab; the lofted shell rounds every slice's front corners instead.
    // Up to the roof's roll-over, where the slice itself narrows.
    for (const s of TRUCK_CAB_BODY.filter(({ y }) => y < 3.6)) {
      expect(s.frontRadius).toBeGreaterThanOrEqual(0.2);
      expect(s.frontRadius).toBeLessThan(0.6);
    }
    // Inboard of the corner the front is set back: at the cab side it is the
    // corner's full radius behind the face.
    const low = truckCabSliceAt(TRUCK_CAB_BODY, 1.2);
    expect(truckCabFrontZ(low.halfWidth - low.frontRadius, 1.2)).toBeLessThanOrEqual(cab.front);
  });
});

/**
 * final4 med-12 shipping (left) and overview: the cab read as a hollow wire
 * frame under a floating roof. Above the shell (y 2.025) its sides were open
 * but for one 0.55-opacity pane each, so the far window, the sky and the gap
 * under the roof showed through. And the trailer's two axles sat at mid-length
 * and at the tail, where a semi-trailer runs a rear tandem.
 */
describe('tractor cab sides', () => {
  it('closes each upper side in paint, with the glass backed by a solid liner', () => {
    // The shell is one closed loft, so from the shell top to the roof and
    // from the back wall to the A pillar its side is paint at the cab's full
    // width; each pane sits just outside it, so the paint (under the dark
    // backing in the trim draw) is the liner.
    const glass = TRUCK_CAB_SIDE_GLASS;
    for (let y = 2.05; y <= 3.55; y += 0.05) {
      const s = truckCabSliceAt(TRUCK_CAB_BODY, y);
      expect(s.halfWidth, `side narrows at y ${y.toFixed(2)}`).toBeGreaterThan(1.2);
      expect(s.back + s.backRadius).toBeLessThanOrEqual(1.6);
      expect(s.front - s.frontRadius).toBeGreaterThanOrEqual(4.2);
    }
    for (const y of glass.y) {
      expect(glass.x - glass.thickness / 2).toBeGreaterThan(truckCabSideX(y));
      expect(glass.x + glass.thickness / 2).toBeLessThanOrEqual(1.3);
      const s = truckCabSliceAt(TRUCK_CAB_BODY, y);
      expect(glass.z[0]).toBeGreaterThan(s.back + s.backRadius);
      expect(glass.z[1]).toBeLessThanOrEqual(s.front - s.frontRadius + 0.05);
    }
  });
});

describe('trailer axles', () => {
  it('runs the trailer on a rear tandem, both axles in its rear third', () => {
    const trailerAxles = [
      ...new Set(TRUCK_WHEEL_LAYOUT.filter((w) => w[3]).map((w) => w[2] as number)),
    ].sort((a, b) => a - b);
    expect(trailerAxles).toHaveLength(2);
    // Trailer body z -11.35 to -0.15.
    for (const z of trailerAxles) expect(z).toBeLessThan(-0.15 - (2 / 3) * 11.2);
    const spread = trailerAxles[1] - trailerAxles[0];
    expect(spread).toBeGreaterThan(1.1);
    expect(spread).toBeLessThan(1.6);
  });
});

describe('truck wheels', () => {
  it('rolls on a tyre with rounded shoulders and an open centre for its rim', () => {
    const radii = TRUCK_TYRE_PROFILE.map(([r]) => r);
    expect(Math.max(...radii)).toBe(TRUCK_WHEEL_RADIUS);
    const bead = Math.min(...radii);
    expect(bead).toBeGreaterThan(0.3);
    // The full radius holds only across the tread, not out to the sidewalls.
    for (const [r, y] of TRUCK_TYRE_PROFILE)
      if (r === TRUCK_WHEEL_RADIUS) expect(Math.abs(y)).toBeLessThan(TRUCK_TYRE_WIDTH / 2 - 0.04);
    expect(Math.max(...TRUCK_TYRE_PROFILE.map(([, y]) => Math.abs(y)))).toBeCloseTo(
      TRUCK_TYRE_WIDTH / 2,
      6
    );
  });

  it('closes the centre with a dished rim whose lip covers the bead', () => {
    const lip = Math.max(...TRUCK_RIM_PROFILE.map(([r]) => r));
    const bead = Math.min(...TRUCK_TYRE_PROFILE.map(([r]) => r));
    expect(lip).toBeGreaterThan(bead);
    const face = Math.max(...TRUCK_RIM_PROFILE.map(([, y]) => Math.abs(y)));
    // The dish between boss and lip lies at least 3 cm inside the wheel face.
    const dish = TRUCK_RIM_PROFILE.filter(([r]) => r >= 0.125 && r <= 0.29);
    expect(dish.length).toBeGreaterThan(0);
    for (const [, y] of dish) expect(face - Math.abs(y)).toBeGreaterThanOrEqual(0.03);
    // The rim reaches the axis: no hole through the wheel.
    expect(TRUCK_RIM_PROFILE[0][0]).toBe(0);
    expect(TRUCK_RIM_PROFILE.at(-1)![0]).toBe(0);
  });
});
