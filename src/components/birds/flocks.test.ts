import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { getSiloAssemblyScale, SITE_LAYOUT } from '../../constants/siteLayout';
import { FIELD_CENTRE_Z, HALF_CROP, sampleFarmHarvest } from '../../simulation/farmHarvest';
import { useProcessInspectionStore } from '../../stores/processInspectionStore';
import { positionRegistry } from '../../utils/positionRegistry';
import { borrowInspectionLens, machineInspectionCamera } from '../machines/machineInspectionCamera';
import { createBirdPose, type BirdPose } from './birdAir';
import { birdGeometry, MORPH_COUNT } from './birdShape';
import { createBirdMaterial, createFlockMesh } from './flockMesh';
import { createFieldMood, FIELD_FLOCK, fieldBirdPose } from './fieldFlock';
import {
  castFlock,
  createFlock,
  inTheAir,
  pigeonPose,
  stepFlock,
  type FlockState,
} from './pigeonFlock';
import { FLOCKS } from './pigeonPlan';
import { createYard, readYard } from './pigeonYard';
import { createPigeons } from './YardPigeons';

const pose = createBirdPose();
const quiet = { ...createYard() };
const TICK = 1 / 20;

/** Runs a flock through its day and hands out every bird of every frame. */
function fly(
  flockIndex: number,
  seconds: number,
  yardAt: (t: number) => typeof quiet,
  each: (bird: number, now: BirdPose, t: number, state: FlockState) => void
) {
  const cast = castFlock(FLOCKS[flockIndex]);
  const state = createFlock();
  for (let t = 0; t < seconds; t += TICK) {
    stepFlock(state, TICK, yardAt(t));
    for (let i = 0; i < cast.plan.seats.length; i++)
      each(i, pigeonPose(cast, i, state, false, pose), t, state);
  }
  return state;
}

afterEach(() => {
  positionRegistry.unregister('shipping-truck-cab');
  useProcessInspectionStore.setState({ active: null });
});

describe('the mill pigeons', () => {
  it.each([0, 1])('fly clear of the hall and the silos, and never jump (flock %i)', (which) => {
    const last: { x: number; y: number; z: number }[] = [];
    let struck = 0,
      leap = 0;
    // Down at 16 s, put up at 60 s, then turned away from the yard on their next way down.
    const yard = (t: number) => ({
      ...quiet,
      startled: t > 60 && t < 60.2,
      quiet: t < 90 || t > 130,
      fromX: FLOCKS[which].feed.x - 8,
      fromZ: FLOCKS[which].feed.z,
    });
    fly(which, 190, yard, (i, p) => {
      if (p.stand < 0.5) {
        if (Math.abs(p.x) < 42.5 && Math.abs(p.z) < 51 && p.y < 27) struck++;
        for (const { position } of SITE_LAYOUT.machines.silos)
          if (Math.hypot(p.x - position[0], p.z - position[2]) < 5.8 && p.y < 31) struck++;
        if (p.y < -0.05) struck++;
      }
      const was = last[i];
      if (was) leap = Math.max(leap, Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z));
      last[i] = { x: p.x, y: p.y, z: p.z };
    });
    expect(struck).toBe(0);
    // 26 m/s at most, through every change of what the flock is doing.
    expect(leap).toBeLessThan(26 * TICK);
  });

  it('go up together when a lorry comes, and are all back in their places', () => {
    const { seats } = FLOCKS[0];
    const flyers = seats.filter((seat) => !seat.stays).length;
    const up = { ...quiet, startled: true, quiet: false };
    let airborne = 0,
      misplaced = 0;
    const state = fly(
      0,
      100,
      (t) => (t > 60 && t < 100 ? up : quiet),
      (i, p, t, { mode }) => {
        if (Math.abs(t - 61.1) < TICK / 2 && p.y > 0.3 && p.stand < 0.5) airborne++;
        if (mode !== 'home') return;
        const { x, y, z } = seats[i];
        if (Math.hypot(p.x - x, p.y - y, p.z - z) > 1e-6) misplaced++;
      }
    );
    expect(airborne).toBe(flyers);
    expect(misplaced).toBe(0);
    expect(inTheAir(state)).toBe(false);
    // There is always somebody at home on the silos.
    expect(seats.length - flyers).toBeGreaterThan(15);
  });

  it('mind a lorry that drives at them, not one that stands at the dock', () => {
    const yard = createYard();
    const lorry = (x: number, z: number, stopped: boolean) =>
      positionRegistry.register('shipping-truck-cab', x, z, 0, 1, stopped, 0, 'truck');
    expect(readYard(FLOCKS[0], yard).quiet).toBe(true);
    lorry(8, 73.5, false);
    expect(readYard(FLOCKS[0], yard)).toMatchObject({ startled: true, quiet: false });
    lorry(0, 62.3, true);
    expect(readYard(FLOCKS[0], yard)).toMatchObject({ startled: false, quiet: true });
    lorry(22.5, 150, false);
    expect(readYard(FLOCKS[0], yard).quiet).toBe(true);
  });

  it('do not sit in the air where a look inside has opened their silo', () => {
    const [silo, next] = SITE_LAYOUT.machines.silos;
    const camera = new THREE.PerspectiveCamera(75, 1.44, 0.2, 960);
    const scale = getSiloAssemblyScale(SITE_LAYOUT.machineDimensions.silo);
    const view = machineInspectionCamera('silo', 0, silo.position, scale);
    borrowInspectionLens(camera, view, 1440, 1000);
    const pigeons = createPigeons();
    const { mesh } = pigeons.flock;
    const at = new THREE.Matrix4();
    const on = ({ position: [x, , z] }: typeof silo) => {
      pigeons.draw(camera, false);
      return Array.from({ length: mesh.count }, (_, i) => {
        mesh.getMatrixAt(i, at);
        const [bx, by, bz] = at.elements.slice(12);
        // Not those on the conveyor gallery over the silos: that stays where it is.
        return Math.hypot(bx - x, bz - z) < 6.5 && by < SITE_LAYOUT.machineDimensions.silo[1];
      }).filter(Boolean).length;
    };
    const home = [on(silo), on(next)];
    expect(Math.min(...home)).toBeGreaterThan(5);
    useProcessInspectionStore.setState({ active: { id: silo.id, kind: 'silo', name: silo.id } });
    expect([on(silo), on(next)]).toEqual([0, home[1]]);
    useProcessInspectionStore.setState({ active: null });
    expect([on(silo), on(next)]).toEqual(home);
    pigeons.dispose();
  });

  it('feed where no lorry wheel comes', () => {
    for (const plan of FLOCKS)
      for (const spot of castFlock(plan).spots)
        if (spot) expect(Math.abs(spot.x)).toBeGreaterThan(1.3 + 3);
  });
});

describe('the rooks and gulls behind the combine', () => {
  it('stand on what it has cut, and nobody is under it', () => {
    const mood = createFieldMood();
    let under = 0,
      outside = 0,
      down = 0,
      seen = 0;
    for (const kind of ['rook', 'gull'] as const)
      for (let i = 0; i < FIELD_FLOCK[kind]; i++)
        for (let t = 0; t < 480; t += 0.25) {
          const hours = 12 + t / 120;
          const p = fieldBirdPose(kind, i, hours, mood, 0, pose);
          seen++;
          if (p.stand < 0.5) continue;
          down++;
          const machine = sampleFarmHarvest(hours);
          const dx = p.x - machine.x,
            dz = p.z - machine.z;
          const across = dx * Math.cos(machine.yaw) - dz * Math.sin(machine.yaw),
            along = dx * Math.sin(machine.yaw) + dz * Math.cos(machine.yaw);
          if (Math.abs(across) < 2.05 && along > -2.6 && along < 3.6) under++;
          if (Math.abs(p.z - FIELD_CENTRE_Z) > HALF_CROP + 0.4) outside++;
        }
    expect(under).toBe(0);
    expect(outside).toBe(0);
    expect(down / seen).toBeGreaterThan(0.25);
  });
});

describe('the flock birds', () => {
  it.each(['pigeon', 'rook', 'gull'] as const)('%s: every pose is whole, near and far', (kind) => {
    const near = birdGeometry(kind),
      far = birdGeometry(kind, true);
    for (const bird of [near, far]) {
      expect(bird.morphAttributes.position).toHaveLength(MORPH_COUNT);
      const arrays = [bird.getAttribute('position'), ...bird.morphAttributes.position!];
      expect(arrays.every(({ array }) => array.every(Number.isFinite))).toBe(true);
      const wings = new THREE.Box3().setFromBufferAttribute(
        bird.getAttribute('position') as THREE.BufferAttribute
      );
      expect(wings.max.x).toBeLessThan(0.7);
      expect(wings.max.x).toBeGreaterThan(0.25);
    }
    expect(far.index!.count).toBeLessThan(near.index!.count);
  });

  it('are one draw a kind: none without birds, near shape and shadow only close by', () => {
    const material = createBirdMaterial();
    const flock = createFlockMesh('rook', 4, material, 'field-rooks');
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
    camera.position.y = 1.7;
    camera.rotation.y = Math.PI;
    camera.updateMatrixWorld();
    flock.begin(camera);
    flock.end();
    expect(flock.mesh.visible).toBe(false);
    const show = (z: number) => {
      flock.begin(camera);
      flock.add({ ...createBirdPose(), z, stand: 1 }, 0);
      flock.add({ ...createBirdPose(), z, y: 3, stand: 0, wing: 0.5 }, 1);
      flock.end();
      return flock.mesh;
    };
    const near = show(5).geometry;
    expect(flock.mesh).toMatchObject({ visible: true, count: 2, castShadow: true });
    expect([...(flock.mesh.userData.standing as Float32Array)].slice(0, 2)).toEqual([1, 0]);
    // Base 1, then stand, up, down.
    const rows = flock.mesh.morphTexture!.image.data as Float32Array;
    expect(rows[0]).toBe(1);
    expect(rows[MORPH_COUNT + 1 + 2]).toBeGreaterThan(0.2);
    // Nobody is drawn behind the player's back, or as a speck.
    expect(show(-20).visible).toBe(false);
    expect(show(300).visible).toBe(false);
    expect(show(90).geometry).not.toBe(near);
    expect(flock.mesh.castShadow).toBe(false);
    expect(flock.mesh.boundingSphere!.containsPoint(new THREE.Vector3(0, 0, 90))).toBe(true);
    flock.dispose();
    material.dispose();
  });
});
