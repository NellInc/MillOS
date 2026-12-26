import { describe, expect, it } from 'vitest';
import {
  GALLERY_ROUTE,
  WALK_ROUTES,
  canJoin,
  walkDirection,
  destinations,
} from '../components/game/walkDirections';
import { getOperationalSignalLabel } from '../components/OperationalWorldSignals';
import { INCIDENT_DEFINITIONS, type IncidentKind } from '../stores/operationsCampaignStore';
import { incidentAlertCopy, incidentDescription } from '../stores/incidentText';
import { incidentApproach, incidentPlace, incidentUnitId, millDesignation } from './incidentPlaces';
import type { RealmPoint } from './publicRealmLayout';
import { SITE_LAYOUT } from './siteLayout';

const { machines } = SITE_LAYOUT;
const cases: [IncidentKind, string | null][] = [
  ...machines.rollerMills.map((unit): [IncidentKind, string] => ['bearing_overheat', unit.id]),
  ...machines.packers.map((unit): [IncidentKind, string] => ['packaging_shortage', unit.id]),
  ...machines.sifters.map((unit): [IncidentKind, string] => ['dust_filter_pressure', unit.id]),
  ...(['power_sag', 'delayed_truck', 'supplier_contamination', 'control_network_degraded'] as const)
    .filter((kind) => kind in INCIDENT_DEFINITIONS)
    .map((kind): [IncidentKind, null] => [kind, null]),
];

describe('a beacon stands by the machine that failed', () => {
  it('puts a bearing incident on RM103 beside RM103, and names it', () => {
    const [x, , z] = incidentPlace('bearing_overheat', 'rm-103');
    const nearest = [...machines.rollerMills].sort(
      (a, b) =>
        Math.hypot(a.position[0] - x, a.position[2] - z) -
        Math.hypot(b.position[0] - x, b.position[2] - z)
    )[0];
    expect(nearest.id).toBe('rm-103');
    expect(getOperationalSignalLabel('bearing_overheat', 'raised', 'rm-103')).toBe(
      'R.M. 103 HOT BEARING\nNEEDS ATTENTION'
    );
    const incident = {
      kind: 'bearing_overheat' as const,
      description: '',
      affectedMachineId: 'rm-103',
    };
    expect(incidentDescription(incident, 'en')).toContain('R.M. 103');
    expect(incidentDescription(incident, 'pt-BR')).toContain('R.M. 103');
    expect(incidentAlertCopy(incident)?.params).toEqual({
      kind: 'bearing_overheat',
      machine: 'rm-103',
    });
  });

  it('gives each unit its own place, and an unnamed or unknown one the first', () => {
    for (const [kind, units] of [
      ['bearing_overheat', machines.rollerMills],
      ['packaging_shortage', machines.packers],
      ['dust_filter_pressure', machines.sifters],
    ] as const) {
      const places = new Set(units.map((unit) => incidentPlace(kind, unit.id).join()));
      expect(places.size, kind).toBe(units.length);
      expect(incidentPlace(kind, 'gone')).toEqual(incidentPlace(kind, null));
    }
    expect(incidentUnitId('bearing_overheat')).toBe('rm-101');
    expect(incidentUnitId('power_sag', 'rm-103')).toBeNull();
    expect(incidentPlace('power_sag', 'rm-103')).toEqual(incidentPlace('power_sag'));
    expect(millDesignation('packer-0')).toBeNull();
  });
});

/** The walk's own steps, in the lengths a direction allows. */
function walks(a: RealmPoint, b: RealmPoint, upstairs: boolean, chair: boolean, segments: number) {
  const parts = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 11));
  const at = (i: number): RealmPoint => [
    a[0] + ((b[0] - a[0]) * i) / parts,
    a[1] + ((b[1] - a[1]) * i) / parts,
  ];
  for (let i = 0; i < parts; i++)
    if (!canJoin(at(i), at(i + 1), upstairs, chair, segments)) return false;
  return true;
}

describe('the way to a beacon on foot', () => {
  it.each(cases)(
    '%s at %s can be walked and wheeled, there and back',
    (kind, machineId) => {
      const approach = incidentApproach(kind, machineId)!;
      expect(approach).not.toBeNull();
      const { path, upstairs } = approach;
      const [bx, , bz] = incidentPlace(kind, machineId);
      const stand = path[path.length - 1];
      expect(Math.hypot(stand[0] - bx, stand[1] - bz)).toBeLessThan(3.5);
      // It leaves the walk's own runs from a point on one of them.
      const runs = upstairs ? [GALLERY_ROUTE] : Object.values(WALK_ROUTES);
      const onRun = runs.some((run) =>
        run.some((p, i) => {
          if (i === 0) return false;
          const q = run[i - 1];
          const d = (u: RealmPoint, v: RealmPoint) => Math.hypot(u[0] - v[0], u[1] - v[1]);
          return Math.abs(d(q, path[0]) + d(path[0], p) - d(q, p)) < 1e-4;
        })
      );
      expect(onRun, 'joins the walk').toBe(true);
      for (const chair of [false, true])
        for (const segments of [64, 128])
          for (let i = 1; i < path.length; i++) {
            expect(walks(path[i - 1], path[i], upstairs, chair, segments)).toBe(true);
            expect(walks(path[i], path[i - 1], upstairs, chair, segments)).toBe(true);
          }
      const there = walkDirection(
        destinations.hall,
        0,
        'incident',
        false,
        true,
        128,
        false,
        approach
      )!;
      expect(there).toBeTruthy();
      if (upstairs) expect(there).toMatchObject({ next: 'lift', change: 'lift' });
      else expect(there.path.at(-1)).toEqual(stand);
      const arrived = walkDirection(stand, 0, 'incident', upstairs, false, 64, false, approach)!;
      expect(arrived.metres).toBeCloseTo(0, 5);
      expect(arrived.change).toBeNull();
    },
    60_000
  );

  it('offers none to the high water, whose beacon stands in the river', () => {
    expect(incidentApproach('severe_rain')).toBeNull();
    expect(walkDirection(destinations.hall, 0, 'incident', false, false, 64)).toBeNull();
    const covered = new Set([...cases.map(([kind]) => kind), 'severe_rain']);
    expect([...covered].sort()).toEqual(Object.keys(INCIDENT_DEFINITIONS).sort());
  });
});
