import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

/**
 * The windows in the mill doors and the long glasses on the pipes (B3).
 * Working if the rolls and the wheat move while a mill runs and stand when it
 * stops, nothing turns through its neighbour, and the switch off is the old hall.
 */
async function load(terms: string) {
  vi.resetModules();
  window.history.replaceState(null, '', terms);
  const [windows, geometry, drive, bank, glass, picture, routes, spouts, machines, old, site] =
    await Promise.all([
      import('./MillWindows'),
      import('./millWindowGeometry'),
      import('./millDrive'),
      import('./millBankGeometry'),
      import('../flow/grainGlass'),
      import('../flow/grainPicture'),
      import('../flow/spoutRoutes'),
      import('../SpoutingSystem'),
      import('../../simulation/materialTransport'),
      import('./CompactMachines'),
      import('../../constants/siteLayout'),
    ]);
  return {
    ...windows,
    ...geometry,
    ...drive,
    ...bank,
    ...glass,
    ...picture,
    ...routes,
    ...machines,
    spoutRouteRadii: spouts.spoutRouteRadii,
    millRollerSpin: old.millRollerSpin,
    mills: site.SITE_LAYOUT.machines.rollerMills as never as Parameters<
      typeof windows.createMillWindows
    >[0],
  };
}
let on: Awaited<ReturnType<typeof load>>;
beforeAll(async () => {
  on = await load('/?terms=none,B11,B3');
}, 120_000);

const FRAME = 1 / 60;

describe('how a mill turns', () => {
  it('turns a little every frame, at the rate the plant gives its rolls', () => {
    const drive = on.createMillDrive();
    const steps: number[] = [];
    for (let i = 0; i < 120; i++) {
      const before = drive.turned;
      on.stepMillDrive(drive, FRAME, 1, 0.8);
      steps.push(drive.turned - before);
    }
    // The old rolls stood for half a second and then jumped.
    expect(Math.min(...steps)).toBeCloseTo(Math.max(...steps), 9);
    expect(drive.turned).toBeCloseTo(2 * 0.8, 6);
    expect(on.fastRollAngle(1)).toBeCloseTo(on.millRollerSpin(1, 0) - on.millRollerSpin(0, 0), 6);
    expect(on.slowRollAngle(1)).toBeCloseTo(on.millRollerSpin(1, 1) - on.millRollerSpin(0, 1), 6);
  });

  it('runs down and stands when the mill stops, and its wheat stops falling', () => {
    const drive = on.createMillDrive();
    on.stepMillDrive(drive, FRAME, 1, 1);
    expect(drive.front - drive.last).toBe(1);
    for (let i = 0; i < 240; i++) on.stepMillDrive(drive, FRAME, 1, 0);
    expect(drive.front - drive.last).toBe(0);
    const still = { ...drive };
    for (let i = 0; i < 60; i++) on.stepMillDrive(drive, FRAME, 1, 0);
    expect(drive).toEqual(still);
    // And starts again from the gate down.
    on.stepMillDrive(drive, FRAME, 1, 1);
    expect(drive.last).toBe(0);
    expect(drive.front).toBeGreaterThan(0);
    expect(drive.front).toBeLessThan(0.2);
  });

  it('holds while the clock is held, and never turns a flute backwards to the eye', () => {
    const drive = on.createMillDrive();
    on.stepMillDrive(drive, FRAME, 1, 1);
    const held = { ...drive };
    for (let i = 0; i < 30; i++) on.stepMillDrive(drive, FRAME, 0, 1);
    expect(drive).toEqual(held);
    for (const pace of [1, 4, 30, 600]) {
      const before = drive.turned;
      on.stepMillDrive(drive, FRAME, pace, 1.5);
      expect(on.fastRollAngle(drive.turned - before)).toBeLessThan(Math.PI / on.ROLL_FLUTES);
    }
  });
});

describe('behind the panes', () => {
  it('shows wheat first on starting and drains the meal last on stopping', () => {
    const windows = on.createMillWindows([on.mills[0]]);
    const drive = on.createMillDrive();
    const matrix = new THREE.Matrix4();
    const height = (sheet: number) => {
      windows.falls.getMatrixAt(sheet, matrix);
      return matrix.elements[5];
    };
    const run = (rate: number, frames: number, pace = 1) => {
      for (let i = 0; i < frames; i++) on.stepMillDrive(drive, FRAME, pace, rate);
      windows.write(0, on.mills[0], drive, 0, false);
      return [height(0), height(1)];
    };
    try {
      expect(run(0, 1)).toEqual([0, 0]);
      const start = run(1, 5);
      expect(start[0]).toBeGreaterThan(0);
      expect(start[1]).toBe(0);
      expect(run(1, 60, 0)).toEqual(start);
      const full = run(1, 60);
      expect(full[1]).toBeGreaterThan(0);
      const draining = run(0, 21);
      expect(draining[0]).toBe(0);
      expect(draining[1]).toBeGreaterThan(0);
      expect(draining[1]).toBeLessThan(full[1]);
      expect(run(0, 30)).toEqual([0, 0]);
    } finally {
      windows.dispose();
    }
  });

  it('stands the rolls and the falling wheat clear of each other, the box and the glass', () => {
    const { MILL_ROLLS, MILL_FALLS, MILL_WINDOW_ROOM, MILL_STAND_DOOR } = on;
    const [uy, uz] = MILL_ROLLS.upper;
    const [ly, lz] = MILL_ROLLS.lower;
    const nip = Math.hypot(uy - ly, uz - lz) - 2 * MILL_ROLLS.radius;
    expect(nip).toBeGreaterThan(0);
    expect(nip).toBeLessThan(0.02);
    for (const [y, z] of [MILL_ROLLS.upper, MILL_ROLLS.lower]) {
      expect(y + MILL_ROLLS.radius).toBeLessThan(MILL_WINDOW_ROOM.ceiling);
      expect(y - MILL_ROLLS.radius).toBeGreaterThan(MILL_WINDOW_ROOM.floor);
      expect(z - MILL_ROLLS.radius).toBeGreaterThan(MILL_WINDOW_ROOM.back);
      expect(z + MILL_ROLLS.radius).toBeLessThan(MILL_STAND_DOOR.pane.z - 0.05);
    }
    // The wheat passes in front of the fast roll and lands on the slow one.
    const { z, to } = MILL_FALLS.wheat;
    expect(z - uz).toBeGreaterThan(MILL_ROLLS.radius);
    expect(Math.hypot(to - ly, z - lz)).toBeCloseTo(MILL_ROLLS.radius, 1);
  });

  it('gives each of the twelve machines its rolls, wheat, box and panes, and moves them', () => {
    const windows = on.createMillWindows(on.mills);
    const [rolls, falls, rooms, panes] = windows.meshes;
    expect([rolls, falls, rooms, panes].map(({ count }) => count)).toEqual([24, 24, 12, 12]);
    // Each in its place before the first frame, not in the middle of the hall.
    const at = new THREE.Matrix4();
    on.mills.forEach(({ position }, bank) => {
      rooms.getMatrixAt(bank * 3, at);
      expect([at.elements[12], at.elements[14]]).toEqual([position[0], position[2]]);
    });
    const drive = on.createMillDrive();
    const pose = (open = false) => {
      windows.write(1, on.mills[1], drive, 0, open);
      return windows.meshes.map(({ instanceMatrix }) => [...instanceMatrix.array]);
    };
    on.stepMillDrive(drive, FRAME, 1, 1);
    const first = pose();
    on.stepMillDrive(drive, FRAME, 1, 1);
    const second = pose();
    expect(second[0]).not.toEqual(first[0]);
    // The wheat runs in its own picture; its sheet, the box and the glass stay.
    expect(second.slice(1)).toEqual(first.slice(1));
    const run = falls.geometry.getAttribute('stockRun');
    expect(run.getY(6)).not.toBe(run.getY(8));
    // A cutaway takes the middle machine's parts away with its casing.
    const opened = pose(true)[0].slice(16 * 6, 16 * 8);
    expect(opened.every((value, i) => value === 0 || i % 16 === 15)).toBe(true);
    windows.dispose();
  });
});

describe('the long glasses', () => {
  it('opens the steel along each glass and leaves the plant’s path alone', () => {
    const routes = on.buildSpoutRoutes(on.canonicalProcessMachines());
    const radii = on.spoutRouteRadii(routes);
    expect(routes).toHaveLength(11);
    routes.forEach((route, i) => {
      const closed = on.createSpoutTubeGeometry(route.curve, 8, radii[i]);
      const steel = on.createSpoutTubeGeometry(route.curve, 8, radii[i]);
      const port = on.fitGrainGlass(route, radii[i], steel, true)!;
      expect(port, route.family).not.toBeNull();
      for (const up of [-0.55, 0, 0.55]) {
        const ray = new THREE.Raycaster(
          port.position.clone().add(new THREE.Vector3(1, up, 0.31)),
          new THREE.Vector3(-1, 0, -0.31).normalize(),
          0,
          1.04
        );
        expect(ray.intersectObject(new THREE.Mesh(closed)), route.family).toHaveLength(1);
        expect(ray.intersectObject(new THREE.Mesh(steel)), route.family).toHaveLength(0);
      }
      expect(route.curve.getLength()).toBe(route.length);
    });
  });

  it('shows wheat, meal and flour, each going its own way, and empties when they stop', () => {
    const routes = on.buildSpoutRoutes(on.canonicalProcessMachines());
    const ports = routes.map((route) => {
      const steel = on.createSpoutTubeGeometry(route.curve, 8, 0.19);
      return { ...on.fitGrainGlass(route, 0.19, steel, false)!, kgPerSecond: 20 };
    });
    const glasses = on.createGrainGlasses(ports);
    const run = glasses.product.geometry.getAttribute('stockRun');
    const strips = { intake: 'wheat', pneumatic: 'meal', finished: 'flour' } as const;
    ports.forEach(({ route }, i) => {
      expect(run.getX(i)).toBe(on.STOCK_STRIP[strips[route.family]]);
      run.setY(i, 0.5);
    });
    glasses.refresh();
    glasses.advance(0.1);
    // A rising run shows the picture going down past the glass's window on it.
    ports.forEach(({ route }, i) =>
      expect(Math.sign(run.getY(i) - 0.5), route.family).toBe(route.family === 'pneumatic' ? -1 : 1)
    );
    const width = () => glasses.product.instanceMatrix.array[0];
    for (let i = 0; i < 60; i++) glasses.advance(FRAME);
    expect(width()).toBeGreaterThan(0.09);
    const held = [...run.array];
    glasses.advance(0);
    expect([...run.array]).toEqual(held);
    for (const port of ports) port.kgPerSecond = 0;
    glasses.refresh();
    for (let i = 0; i < 240; i++) glasses.advance(FRAME);
    expect(width()).toBe(0);
    glasses.dispose();
  });
});

it('leaves the doors shut while the switch is off, or without the banks they hang on', async () => {
  for (const terms of ['/?terms=none', '/?terms=none,B3']) {
    vi.resetModules();
    window.history.replaceState(null, '', terms);
    const doors = await import('./MillWindows');
    expect(doors.MILL_WINDOWS_ON, terms).toBe(false);
    expect(doors.GLAZED_STAND, terms).toBeNull();
  }
  expect(on.GLAZED_STAND).not.toBeNull();
}, 60_000);
