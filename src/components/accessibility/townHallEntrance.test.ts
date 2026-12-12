/**
 * The town hall's front entrance, pinned by numbers rather than by its sign
 * (D-143). Every figure is read from the constants the geometry is built from,
 * and the drawn meshes are raycast where a constant could drift from them.
 * Scale is 1:1: the village is mounted at scale 1, a first-person eye is
 * 1.7 m up and the wheelchair is 0.72 m across its push rims, so the limits
 * below are the published ones, unscaled.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  DOC_M_RAMP,
  TOWN_HALL_BOLLARD_RADIUS,
  TOWN_HALL_ENTRANCE,
  TOWN_HALL_FORECOURT_BOLLARDS,
  TOWN_HALL_FORECOURT_FIXTURES,
  TOWN_HALL_FRONT_STEPS,
  TOWN_HALL_LOOP_SIGN,
  TOWN_HALL_PORTICO,
  TOWN_HALL_RAMP,
  TOWN_HALL_RAMP_FINISH,
  TOWN_HALL_RAMP_KERBS,
  TOWN_HALL_RAMP_RAILS,
  TOWN_HALL_STEP_FREE_ROUTE,
  TOWN_HALL_STEP_RAIL_END_Z,
  TOWN_HALL_STEP_TACTILE,
  WHEELCHAIR,
  townHallPorticoHeight,
  townHallRampHeight,
  townHallStepNosing,
  townHallStepRailY,
  townHallToWorld,
} from '../../constants/accessibilityLayout';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { CIVIC_LAMPS } from '../../constants/civicSquareLighting';
import { FIRST_PERSON_EYE_HEIGHT } from '../../utils/cameraNavigation';
import { sampleWalkingGroundHeight } from '../../utils/castleNavigation';
import { TOWN_HALL_PRIVET } from '../../utils/walkingObstacles';
import { createLoopSign, createTownHallRamp } from './AccessFittings';

/** Floating-point slack only: a micrometre. */
const EPS = 1e-6;
const r = TOWN_HALL_RAMP;
const e = TOWN_HALL_ENTRANCE;
const s = TOWN_HALL_FRONT_STEPS;
const [f1, f2] = r.flights;
const ramp = createTownHallRamp();
const mesh = {
  landings: new THREE.Mesh(ramp.landings),
  flights: new THREE.Mesh(ramp.flights),
  rails: new THREE.Mesh(ramp.rails),
};
const ray = new THREE.Raycaster();
/** The top of a drawn part straight below (x, z), town hall frame, or null. */
function topAt(m: THREE.Mesh, x: number, z: number): number | null {
  ray.set(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0));
  return ray.intersectObject(m)[0]?.point.y ?? null;
}
/** What the walker stands on in the town hall frame, as the game samples it. */
function walkY(x: number, z: number): number {
  const [wx, , wz] = townHallToWorld(x, 0, z);
  return sampleWalkingGroundHeight(wx, wz, 128);
}
/** Distance from (x, z) to the segment a-b. */
function segment(x: number, z: number, a: readonly number[], b: readonly number[]) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
/** Distance from (x, z) to a plan rectangle (0 inside). */
function rect(x: number, z: number, k: { minX: number; maxX: number; minZ: number; maxZ: number }) {
  return Math.hypot(Math.max(k.minX - x, 0, x - k.maxX), Math.max(k.minZ - z, 0, z - k.maxZ));
}
/** Light reflectance value of an sRGB colour, 0-100 (as townHallRamp.docM.test.ts). */
function lrv(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 100 * (0.2126 * red + 0.7152 * green + 0.0722 * blue);
}

/** Every handrail and guard as plan lines with its half-thickness. */
const RAIL_LINES = [
  ...TOWN_HALL_RAMP_RAILS.map(({ from, to }) => ({ from, to, half: r.railRadius })),
  ...s.rails.map((rail) => ({
    from: [rail.x, rail.fromZ],
    to: [rail.x, TOWN_HALL_STEP_RAIL_END_Z],
    half: s.railRadius,
  })),
];
/**
 * What stands on the ground or the wall near the entrance, as plan circles:
 * the forecourt bollards, the portico columns, the push pad, and every civic
 * lamp that stands on the ground (village -> hall frame is (-x, 20 - z)).
 * Wall, window and sign lamps hang overhead; the ramp's rail lamps are
 * checked as handrail fittings below.
 */
const PROPS = [
  ...TOWN_HALL_FORECOURT_BOLLARDS.map(([x, z]) => ({
    id: `bollard ${x}`,
    x,
    z,
    r: TOWN_HALL_BOLLARD_RADIUS,
  })),
  ...[-1, 1].map((side) => ({
    id: `column ${side}`,
    x: side * TOWN_HALL_PORTICO.columnX,
    z: TOWN_HALL_PORTICO.columnZ,
    r: TOWN_HALL_PORTICO.columnRadius,
  })),
  { id: 'push pad', x: e.pushPad.x, z: e.pushPad.z, r: e.pushPad.size / 2 + e.pushPad.depth / 2 },
  { id: 'noticeboard', ...TOWN_HALL_FORECOURT_FIXTURES.noticeboard },
  ...TOWN_HALL_FORECOURT_FIXTURES.urns.map((urn, i) => ({ id: `urn ${i}`, ...urn })),
  { id: 'boot scraper', ...TOWN_HALL_FORECOURT_FIXTURES.bootScraper },
  ...CIVIC_LAMPS.filter((l) => l.kind === 'post' || l.kind === 'garden').map((l) => ({
    id: l.id,
    x: -l.position[0],
    z: 20 - l.position[2],
    r: 0.15,
  })),
];
/** A privet run's leaf reach as a plan rectangle in the hall frame. */
const PRIVET = TOWN_HALL_PRIVET.runs.map((run) => {
  const along = run.length / 2 + TOWN_HALL_PRIVET.endReach,
    across = TOWN_HALL_PRIVET.halfWidth;
  return run.alongZ
    ? { minX: run.x - across, maxX: run.x + across, minZ: run.z - along, maxZ: run.z + along }
    : { minX: run.x - along, maxX: run.x + along, minZ: run.z - across, maxZ: run.z + across };
});

/** The street the clerks join (communityLife hallStreet, village x 10.5), then the route in. */
const STREET_X = -10.5;
const ROUTE_IN = [
  [STREET_X, TOWN_HALL_STEP_FREE_ROUTE[TOWN_HALL_STEP_FREE_ROUTE.length - 1][2]],
  ...[...TOWN_HALL_STEP_FREE_ROUTE].reverse().map(([x, , z]) => [x, z]),
];

describe('town hall entrance: truly step-free, pinned by numbers (D-143)', () => {
  it('is built at 1:1, so the published limits apply unscaled', () => {
    expect(SITE_LAYOUT.landmarks.village.scale).toBe(1);
    expect(FIRST_PERSON_EYE_HEIGHT).toBeCloseTo(1.7, 6);
    expect(2 * WHEELCHAIR.halfWidth).toBeCloseTo(0.72, 6);
  });

  it('slopes every flight between 1:20 and 1:15, within Table 1, as drawn', () => {
    const x = (r.clearMinX + r.clearMaxX) / 2;
    for (const f of r.flights) {
      const going = f.fromZ - f.toZ,
        rise = f.fromY - f.toY;
      expect(rise / going).toBeLessThanOrEqual(1 / 15);
      expect(rise / going).toBeGreaterThanOrEqual(1 / 20);
      expect(rise / going).toBeLessThanOrEqual(DOC_M_RAMP.maxGradient(going));
      // Table 1 read backwards: the longest going this gradient allows.
      expect(going).toBeLessThanOrEqual(going / rise - 10);
      const top = topAt(mesh.flights, x, f.fromZ - 0.02)!,
        foot = topAt(mesh.flights, x, f.toZ + 0.02)!;
      expect((top - foot) / (going - 0.04)).toBeCloseTo(rise / going, 4);
    }
    // 1:17 on both flights.
    expect(Math.round((f1.fromZ - f1.toZ) / (f1.fromY - f1.toY))).toBe(17);
  });

  it('leaves 1.5 m between the kerbs, the handrails no more than Doc M lets them stand in', () => {
    expect(r.clearMaxX - r.clearMinX).toBeGreaterThanOrEqual(1.5);
    const betweenRails = r.innerRailX - r.railRadius - (r.outerRailX + r.railRadius);
    expect(betweenRails).toBeGreaterThanOrEqual(1.5 - 2 * DOC_M_RAMP.handrailMaxIntrusion);
    // The rail lamps on the outer posts stand into the width less than a handrail may.
    for (const lamp of CIVIC_LAMPS.filter((l) => l.kind === 'rail'))
      expect(-lamp.position[0] - r.clearMinX).toBeLessThanOrEqual(DOC_M_RAMP.handrailMaxIntrusion);
  });

  it('rails the ramp both sides at 0.9-1.0 m, on 0.3 m past the top and the foot, as drawn', () => {
    expect(r.railHeight).toBeGreaterThanOrEqual(DOC_M_RAMP.handrailHeight.min);
    expect(r.railHeight).toBeLessThanOrEqual(DOC_M_RAMP.handrailHeight.max);
    expect(2 * r.railRadius).toBeGreaterThanOrEqual(DOC_M_RAMP.handrailDiameter.min);
    expect(2 * r.railRadius).toBeLessThanOrEqual(DOC_M_RAMP.handrailDiameter.max);
    const [outer, inner] = TOWN_HALL_RAMP_RAILS;
    expect(outer.from[0]).toBe(r.outerRailX);
    expect(inner.from[0]).toBe(r.innerRailX);
    // The outer rail runs on round the head landing; the inner starts 0.3 m up
    // the head landing; both run 0.3 m onto the foot landing, and stay on it.
    expect(outer.from[1]).toBeGreaterThan(f1.fromZ + DOC_M_RAMP.handrailExtension);
    expect(inner.from[1] - f1.fromZ).toBeGreaterThanOrEqual(DOC_M_RAMP.handrailExtension - EPS);
    for (const rail of [outer, inner]) {
      expect(f2.toZ - rail.to[1]).toBeGreaterThanOrEqual(DOC_M_RAMP.handrailExtension - EPS);
      expect(rail.to[1]).toBeGreaterThan(r.footLanding.toZ);
      // The top of the drawn rail stands 0.9-1.0 m over the ramp's surface,
      // sampled on both flights, the mid landing and both extensions.
      for (const z of [
        inner.from[1] - 0.05,
        (f1.fromZ + f1.toZ) / 2 + 0.6,
        (r.midLanding.fromZ + r.midLanding.toZ) / 2,
        (f2.fromZ + f2.toZ) / 2 + 0.6,
        rail.to[1] + 0.05,
      ]) {
        const surface = townHallRampHeight(r.clearMinX + 0.05, z)!;
        const h = topAt(mesh.rails, rail.from[0], z)! - r.railRadius - surface;
        expect(h, `rail x ${rail.from[0]} at z ${z.toFixed(2)}`).toBeGreaterThanOrEqual(
          0.9 - 0.005
        );
        expect(h, `rail x ${rail.from[0]} at z ${z.toFixed(2)}`).toBeLessThanOrEqual(1.0);
      }
    }
  });

  it('has level landings of at least 1.5 m by 1.5 m at the head, between the flights and at the foot', () => {
    const width = r.clearMaxX - r.clearMinX;
    expect(width).toBeGreaterThanOrEqual(1.5);
    expect(r.top.maxZ - r.kerb.width - f1.fromZ).toBeGreaterThanOrEqual(1.5);
    expect(r.midLanding.fromZ - r.midLanding.toZ).toBeGreaterThanOrEqual(1.5);
    const foot = r.footLanding;
    expect(foot.fromZ).toBe(f2.toZ);
    expect(foot.fromZ - foot.toZ).toBeGreaterThanOrEqual(1.5);
    expect(r.clearMaxX + r.kerb.width - r.minX).toBeGreaterThanOrEqual(1.5);
    // Level is 1:60 or flatter.
    expect(Math.abs(foot.endY) / (foot.fromZ - foot.toZ)).toBeLessThanOrEqual(1 / 60);
    // The foot landing is drawn where the walker stands on it.
    for (let x = r.clearMinX + 0.05; x < r.clearMaxX; x += 0.25)
      for (let z = foot.fromZ - 0.05; z > foot.toZ + 0.05; z -= 0.25)
        expect(topAt(mesh.landings, x, z)! - townHallRampHeight(x, z)!).toBeCloseTo(0, 4);
    // The ramp's foot reads as a strip: the dark flight meets the pale landing
    // stone across its whole width, more than 30 LRV points apart.
    expect(
      Math.abs(lrv(TOWN_HALL_RAMP_FINISH.flight) - lrv(TOWN_HALL_RAMP_FINISH.landing))
    ).toBeGreaterThan(DOC_M_RAMP.minContrastLrv);
    for (let x = r.clearMinX + 0.05; x < r.clearMaxX; x += 0.2) {
      expect(topAt(mesh.flights, x, foot.fromZ + 0.02)).not.toBeNull();
      expect(topAt(mesh.landings, x, foot.fromZ - 0.02)).not.toBeNull();
      expect(topAt(mesh.flights, x, foot.fromZ - 0.02)).toBeNull();
    }
  });

  it('meets the street and the door with no step or lip, never steeper than 1:12', () => {
    const points = [...ROUTE_IN, [0, e.door.faceZ - 0.02]];
    const step = 0.01;
    let previous: number | null = null,
      maxJump = 0,
      samples = 0;
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1],
        [bx, bz] = points[i];
      const length = Math.hypot(bx - ax, bz - az);
      for (let d = 0; d <= length + 1e-9; d += step) {
        const y = walkY(ax + ((bx - ax) * d) / length, az + ((bz - az) * d) / length);
        if (previous !== null && d > 0) {
          const rise = Math.abs(y - previous);
          // A jump beyond the 1:12 pitch is an edge; none may exceed 5 mm.
          maxJump = Math.max(maxJump, rise - step / 12);
          expect(rise, `leg ${i} at ${d.toFixed(2)}`).toBeLessThanOrEqual(step / 12 + 0.005);
        }
        previous = y;
        samples++;
      }
    }
    expect(samples).toBeGreaterThan(2000);
    expect(maxJump).toBeLessThanOrEqual(0.0025);
    // Through the door at the threshold rail's own top: flush.
    expect(previous).toBeCloseTo(e.door.thresholdTop, 6);
  });

  it('gives the door a level 1.5 m turning circle, clear of the swing and of everything', () => {
    const t = e.turning;
    expect(2 * t.radius).toBeGreaterThanOrEqual(1.5);
    expect(t.x).toBe(0);
    expect(e.door.opens).toBe('inward');
    // Beyond the threshold ramp, so wholly level.
    expect(t.z - t.radius).toBeGreaterThanOrEqual(e.door.faceZ + e.threshold.run - 1e-9);
    for (let x = -t.radius; x <= t.radius; x += 0.05)
      for (let z = -t.radius; z <= t.radius; z += 0.05) {
        if (Math.hypot(x, z) > t.radius) continue;
        const [px, pz] = [t.x + x, t.z + z];
        const y = townHallRampHeight(px, pz) ?? townHallPorticoHeight(px, pz);
        expect(y, `${px.toFixed(2)}, ${pz.toFixed(2)}`).toBeCloseTo(r.landingY, 9);
        const drawn = topAt(mesh.landings, px, pz);
        if (drawn !== null) expect(drawn).toBeCloseTo(r.landingY, 6);
      }
    for (const line of RAIL_LINES)
      expect(segment(t.x, t.z, line.from, line.to) - line.half).toBeGreaterThanOrEqual(t.radius);
    for (const k of TOWN_HALL_RAMP_KERBS)
      expect(rect(t.x, t.z, k)).toBeGreaterThanOrEqual(t.radius);
    for (const p of PROPS)
      expect(Math.hypot(t.x - p.x, t.z - p.z) - p.r, p.id).toBeGreaterThanOrEqual(t.radius);
    for (const k of PRIVET) expect(rect(t.x, t.z, k)).toBeGreaterThanOrEqual(t.radius);
  });

  it('keeps every prop, rail and kerb off the wheelchair route, by its width plus 0.1 m', () => {
    const clear = WHEELCHAIR.halfWidth + 0.1;
    // The rails and kerbs that run along the flights bound the route by design;
    // past the head landing nothing may come within the chair's reach.
    const onFlights = (z: number) => z < r.top.minZ;
    for (let i = 1; i < ROUTE_IN.length; i++) {
      const a = ROUTE_IN[i - 1],
        b = ROUTE_IN[i];
      for (let t = 0; t <= 1; t += 0.01) {
        const x = a[0] + (b[0] - a[0]) * t,
          z = a[1] + (b[1] - a[1]) * t;
        const at = `leg ${i} at ${x.toFixed(2)}, ${z.toFixed(2)}`;
        for (const p of PROPS)
          expect(Math.hypot(x - p.x, z - p.z) - p.r, `${p.id}, ${at}`).toBeGreaterThan(clear);
        for (const k of PRIVET) expect(rect(x, z, k), `privet, ${at}`).toBeGreaterThan(clear);
        if (onFlights(z)) continue;
        for (const line of RAIL_LINES)
          expect(segment(x, z, line.from, line.to) - line.half, `rail, ${at}`).toBeGreaterThan(
            clear
          );
        for (const k of TOWN_HALL_RAMP_KERBS)
          expect(rect(x, z, k), `kerb, ${at}`).toBeGreaterThan(clear);
      }
    }
    // The approach meets the door head on, on its axis.
    expect(ROUTE_IN[ROUTE_IN.length - 1][0]).toBe(0);
    expect(ROUTE_IN[ROUTE_IN.length - 2][0]).toBe(0);
    // The mat on it stands no more than the 5 mm a chair crosses as level.
    expect(e.mat.thickness).toBeLessThanOrEqual(0.005);
    expect(e.mat.z - e.mat.depth / 2).toBeGreaterThanOrEqual(e.door.faceZ + e.threshold.run);
  });

  it('keeps every prop off the stair between its handrails, and off the treads', () => {
    const [left, right] = s.rails;
    const bottom = townHallStepNosing(s.risers - 1)[0];
    // The portico's west column bounds the landing end of the band; the right
    // handrail starts past its base (checked with the handrails above).
    for (const p of PROPS.filter((prop) => !prop.id.startsWith('column'))) {
      // The stair's walking band, from the paving in front to the landing.
      const inBand =
        p.x + p.r > left.x && p.x - p.r < right.x && p.z + p.r > 5.0 && p.z - p.r < bottom + 1;
      expect(inBand, p.id).toBe(false);
      // Nothing stands buried in a tread.
      if (p.z > s.topNosingZ && p.z < bottom)
        expect(Math.abs(p.x) - p.r, p.id).toBeGreaterThan(s.halfWidth(s.risers - 1));
    }
  });

  it('opens a leaf wide enough, at a flush threshold, from a push pad at 0.9 m', () => {
    const d = e.door;
    const leafClear = d.leafWidth - d.leafThickness;
    expect(leafClear).toBeGreaterThanOrEqual(0.9);
    // Approved Document M Volume 2 Table 2: 1000 mm for a public entrance.
    expect(leafClear).toBeGreaterThanOrEqual(1.0);
    expect(d.powered).toBe(true);
    // The threshold ramp covers the whole left leaf and runs no steeper than 1:12.
    expect(e.threshold.minX).toBeLessThanOrEqual(-d.halfOpening);
    expect(e.threshold.maxX).toBeGreaterThanOrEqual(0);
    expect(e.threshold.rise / e.threshold.run).toBeLessThanOrEqual(1 / 12 + EPS);
    expect(r.landingY + e.threshold.rise).toBeCloseTo(d.thresholdTop, 9);
    for (let x = -d.halfOpening; x <= 0; x += 0.1)
      expect(townHallPorticoHeight(x, d.faceZ)).toBeCloseTo(d.thresholdTop, 9);
    // The drawn wedge is the walking surface.
    for (const z of [5.25, 5.4, 5.6])
      expect(topAt(mesh.landings, -0.6, z)).toBeCloseTo(townHallPorticoHeight(-0.6, z)!, 4);
    // Push pad: 0.9 m above the landing, on the pier beside the door, on the ramp's side.
    const pad = e.pushPad;
    expect(pad.y - r.landingY).toBeCloseTo(0.9, 6);
    expect(pad.x).toBeLessThan(-d.halfOpening);
    expect(-d.halfOpening - pad.x).toBeLessThanOrEqual(1.0);
    expect(pad.z - pad.depth / 2).toBeLessThanOrEqual(5.0);
    // Clear of the column base, so a chair can draw up to it.
    const col = TOWN_HALL_PORTICO;
    expect(Math.abs(pad.x + col.columnX) - col.columnRadius - pad.size / 2).toBeGreaterThan(0.1);
  });

  it('gives the steps contrasting nosings, handrails both sides and hazard paving', () => {
    // Rise and going within Approved Document M 1.33 (150-170 mm, at least 280 mm).
    expect(s.riser).toBeGreaterThanOrEqual(0.15);
    expect(s.riser).toBeLessThanOrEqual(0.17);
    expect(s.going).toBeGreaterThanOrEqual(0.28);
    // Nosings contrast with the stone, drawn on every nosing.
    expect(
      Math.abs(lrv(TOWN_HALL_RAMP_FINISH.flight) - lrv(TOWN_HALL_RAMP_FINISH.landing))
    ).toBeGreaterThan(DOC_M_RAMP.minContrastLrv);
    for (let k = 0; k < s.risers; k++) {
      const [z, y] = townHallStepNosing(k);
      expect(topAt(mesh.flights, 1.6, z - 0.02), `nosing ${k}`).toBeCloseTo(y + s.nosing.proud, 4);
    }
    // One handrail at the steps' edge by the apron, one inside the far end.
    const [left, right] = s.rails;
    expect(left.x - s.minX).toBeLessThanOrEqual(0.1);
    expect(right.x).toBeLessThanOrEqual(s.halfWidth(1));
    const between = right.x - s.railRadius - (left.x + s.railRadius);
    expect(between).toBeGreaterThanOrEqual(1.2);
    expect(between).toBeLessThanOrEqual(1.8);
    for (const rail of s.rails) {
      // 0.9-1.0 m over every nosing it passes.
      for (let k = 0; k < s.risers; k++) {
        const [z, y] = townHallStepNosing(k);
        if (z < rail.fromZ) continue;
        const h = townHallStepRailY(z) - y;
        expect(h).toBeGreaterThanOrEqual(0.9 - EPS);
        expect(h).toBeLessThanOrEqual(1.0 + EPS);
      }
      // On 0.3 m level past the pitch line's foot, 0.9-1.0 m over the paving.
      const level = TOWN_HALL_STEP_RAIL_END_Z - s.railExtension;
      expect(TOWN_HALL_STEP_RAIL_END_Z - level).toBeGreaterThanOrEqual(
        DOC_M_RAMP.handrailExtension - EPS
      );
      expect(townHallStepRailY(level)).toBeCloseTo(townHallStepRailY(TOWN_HALL_STEP_RAIL_END_Z), 9);
      expect(townHallStepRailY(TOWN_HALL_STEP_RAIL_END_Z)).toBeGreaterThanOrEqual(0.9);
      expect(townHallStepRailY(TOWN_HALL_STEP_RAIL_END_Z)).toBeLessThanOrEqual(1.0);
      // Drawn where the walker meets it.
      for (const z of [rail.fromZ + 0.2, 7.0, level + 0.15])
        expect(topAt(mesh.rails, rail.x, z)! - townHallStepRailY(z)).toBeCloseTo(s.railRadius, 2);
      // Clear of the west column's base.
      for (let z = rail.fromZ; z <= TOWN_HALL_STEP_RAIL_END_Z; z += 0.01)
        expect(
          Math.hypot(rail.x - TOWN_HALL_PORTICO.columnX, z - TOWN_HALL_PORTICO.columnZ)
        ).toBeGreaterThan(TOWN_HALL_PORTICO.columnRadius + s.railRadius);
    }
    // Corduroy at the head (on the landing, behind the top nosing) and the foot.
    const [foot, head] = TOWN_HALL_STEP_TACTILE;
    const bottom = townHallStepNosing(s.risers - 1)[0];
    expect(head.y).toBe(r.landingY);
    expect(head.maxZ).toBeLessThanOrEqual(s.topNosingZ);
    expect(foot.minZ).toBeGreaterThan(bottom);
    for (const pad of [foot, head]) {
      expect(pad.minX - s.minX).toBeLessThanOrEqual(0.1);
      // Off the threshold ramp and the door's turning circle.
      expect(pad.minX).toBeGreaterThan(e.threshold.maxX + e.threshold.run);
      expect(rect(e.turning.x, e.turning.z, pad)).toBeGreaterThan(e.turning.radius);
    }
  });

  it('signs the step-free way from the square toward the street that leads to the ramp', () => {
    const rs = e.routeSign;
    // On the apron's front rail, facing the square, between its two rails.
    const apronFrontRail = r.apron.maxZ - r.kerb.width / 2;
    expect(Math.abs(rs.z - apronFrontRail)).toBeLessThan(r.railRadius + 0.01);
    expect(rs.y - rs.height / 2).toBeGreaterThanOrEqual(r.landingY + 0.6 - r.railRadius);
    expect(rs.y + rs.height / 2).toBeLessThanOrEqual(r.landingY + r.railHeight + r.railRadius);
    expect(rs.x - rs.width / 2).toBeGreaterThan(r.apron.minX);
    expect(rs.x + rs.width / 2).toBeLessThan(r.apron.maxX);
    // The arrow points to the street the clerks take to the ramp's foot.
    expect(Math.sign(rs.arrow)).toBe(Math.sign(STREET_X - rs.x));
    expect(ROUTE_IN[0][0]).toBe(STREET_X);
  });

  it('draws the push pad and the sign where the constants put them, the arrow tip toward the ramp', () => {
    const sign = createLoopSign();
    const [ox, oy, oz] = TOWN_HALL_LOOP_SIGN.position;
    const hall = (g: THREE.BufferGeometry) =>
      g.clone().translate(ox, oy, oz) as THREE.BufferGeometry;
    const plate = hall(sign.plate),
      symbol = hall(sign.symbol);
    plate.computeBoundingBox();
    const box = plate.boundingBox!;
    const { pushPad: pad, routeSign: rs } = e;
    for (const [x, y, z] of [
      [pad.x, pad.y, pad.z],
      [rs.x, rs.y, rs.z],
    ])
      expect(box.containsPoint(new THREE.Vector3(x, y, z))).toBe(true);
    // White on the sign's face, within the plate.
    const face: THREE.Vector3[] = [];
    const p = symbol.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      if (Math.abs(v.z - rs.z) < 0.02 && Math.abs(v.y - rs.y) < rs.height / 2) face.push(v);
    }
    expect(face.length).toBeGreaterThan(20);
    for (const v of face) expect(Math.abs(v.x - rs.x)).toBeLessThan(rs.width / 2);
    // The extreme toward the arrow's side is a single point on the sign's
    // centre line: the arrow's tip, not its tail.
    const tipX = Math.min(...face.map((v) => v.x * -rs.arrow)) * -rs.arrow;
    const tips = face.filter((v) => Math.abs(v.x - tipX) < 1e-6);
    for (const v of tips) expect(v.y).toBeCloseTo(rs.y, 6);
    expect(Math.sign(tipX - rs.x)).toBe(Math.sign(rs.arrow));
    // White on the push pad's face.
    let onPad = 0;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      if (
        Math.abs(v.z - (pad.z + pad.depth / 2)) < 0.005 &&
        Math.abs(v.x - pad.x) < pad.size / 2 &&
        Math.abs(v.y - pad.y) < pad.size / 2
      )
        onPad++;
    }
    expect(onPad).toBeGreaterThan(20);
  });
});
