import { expect, it } from 'vitest';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { SERVICE_EGRESS_POINTS } from '../../stores/gameSimulationStore';
import { STEP_FREE_EGRESS } from '../../systems/accessibleEgress';
import { ROUTE_PAINT, createRouteStrip } from './egressRouteStrip';
import { EXIT_SIGNS, SIGN_LEVEL, SIGN_PULSE_SECONDS, signLevel, signState } from './exitSignLayout';

const zones = SERVICE_EGRESS_POINTS.map((point) => point.id as string);

it('hangs one sign over each exit the drill checks, facing into the hall', () => {
  expect(EXIT_SIGNS.map((sign) => sign.zone).sort()).toEqual([...zones].sort());
  for (const { zone, at, yaw } of EXIT_SIGNS) {
    const { position } = SERVICE_EGRESS_POINTS.find((point) => point.id === zone)!;
    // On the hall side of its own door, and its face turned away from that door.
    const out = [position.x - at[0], position.z - at[2]];
    expect(Math.hypot(...out)).toBeLessThan(3.5);
    expect(Math.sin(yaw) * out[0] + Math.cos(yaw) * out[1]).toBeLessThan(-2);
    expect(at[1]).toBeGreaterThan(2.5);
  }
});

it('hangs the service signs clear of what drives through', () => {
  for (const { zone, at, width } of EXIT_SIGNS)
    if (zone === 'west' || zone === 'east')
      expect(at[1] - width / 4 - 0.08).toBeGreaterThanOrEqual(
        SITE_LAYOUT.portals.eastService.height
      );
});

it('swells and fades until its zone is checked, then holds', () => {
  const times = Array.from({ length: 40 }, (_, i) => (i / 40) * SIGN_PULSE_SECONDS);
  const waiting = times.map((t) => signLevel(signState('west', zones, ['front']), t, false));
  // Plain to see that it breathes, and never so low that it looks broken.
  expect(Math.max(...waiting) / Math.min(...waiting)).toBeGreaterThan(3);
  expect(Math.min(...waiting)).toBeGreaterThan(0.4);
  const checked = times.map((t) => signLevel(signState('front', zones, ['front']), t, false));
  expect(new Set(checked)).toEqual(new Set([SIGN_LEVEL.checked]));
  expect(1 / SIGN_PULSE_SECONDS).toBeLessThan(1);
});

it('is its everyday self without a drill, or in a drill that leaves it out', () => {
  expect(signState('west', null, [])).toBe('everyday');
  expect(signState('west', ['front', 'back'], [])).toBe('everyday');
  expect(signLevel('everyday', 3, false)).toBe(1);
});

it('holds a waiting sign still for reduced motion', () => {
  expect(signLevel('waiting', 0.3, true)).toBe(signLevel('waiting', 1.1, true));
});

it('paints each way out as one flat piece that faces up and ends at its exit', () => {
  for (const egress of STEP_FREE_EGRESS) {
    const strip = createRouteStrip(egress, ROUTE_PAINT.clear);
    const at = strip.getAttribute('position');
    const end = egress.route[egress.route.length - 1];
    let nearest = Infinity;
    for (let i = 0; i < at.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [at.getX(i + k), at.getZ(i + k)]);
      const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
      expect(up).toBeGreaterThan(0);
      for (const [x, z] of [a, b, c])
        nearest = Math.min(nearest, Math.hypot(x - end[0], z - end[1]));
    }
    // The corners of its last bar, half the band's width off the way's end.
    expect(nearest).toBeLessThan(0.3);
    strip.dispose();
  }
});
