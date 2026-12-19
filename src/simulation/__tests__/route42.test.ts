import { describe, it, expect, afterEach } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { CAMERA_DEPTH } from '../../constants/renderLayers';
import { WHEELCHAIR } from '../../constants/accessibilityLayout';
import {
  BUS_PORTAL,
  busShelterWalkingHeight,
  liftSurfaceY,
  shuttleFootY,
} from '../../constants/publicRealmLayout';
import { sampleCommunityBus } from '../communityLife';
import { landing, Route42, routeLeg, type Stop } from '../route42';
import {
  route42,
  carryPassenger,
  requestRoute,
  routeAvailable,
  leaveRoute,
  useRoutePrompt,
} from '../../stores/route42Ride';
import { useMotionPreferenceStore } from '../../stores/motionPreferenceStore';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { FIRST_PERSON_EYE_HEIGHT } from '../../utils/cameraNavigation';
import {
  moveWalkingPosition,
  sampleWalkingGroundHeight,
  walkingBlocks,
  chairSpawnClear,
} from '../../utils/stepFreeNavigation';
import {
  createWorkerGesture,
  passengerGesture,
  sampleWorkerGesture,
} from '../../components/workers/workerPose';

describe('Route 42', () => {
  afterEach(() => {
    leaveRoute();
    routeAvailable(false);
  });
  it.each([SEATED_EYE, FIRST_PERSON_EYE_HEIGHT])(
    'completes an actual return trip at eye height %s',
    (eye) => {
      const camera = new PerspectiveCamera();
      const pad = landing('mill');
      camera.position.set(pad.x, eye - 0.02, pad.z);
      const regular = sampleCommunityBus(8.7);
      routeAvailable(true);
      for (const stop of ['mill', 'meadow'] as const) {
        const destination = stop === 'mill' ? 'meadow' : 'mill';
        expect(carryPassenger(camera, eye)).toBe(false);
        expect(useRoutePrompt.getState().label).toBe(stop === 'mill' ? 'callMeadow' : 'callMill');
        expect(requestRoute()).toBe(true);
        let raised = false,
          travel = false,
          crossings = 0,
          done = false;
        const dir = new Vector3();
        let drift = 0,
          heading = 0;
        for (let i = 0; i < 4800; i++) {
          const r = route42;
          r.step(regular, 1 / 30, false);
          const b = r.bus;
          const released = r.released;
          carryPassenger(camera, eye);
          if (r.riding) {
            if (r.phase === 'board' || r.phase === 'exit') {
              if (b.doorProgress !== 1 || b.liftHeight !== 0) throw Error('Unprotected crossing');
              crossings++;
            }
            if (b.liftHeight > 0.1 && b.liftHeight < 0.5) raised = true;
            if (r.phase === 'travel') {
              travel = true;
              if (b.doorProgress !== 0 || b.liftHeight !== BUS_PORTAL.floor || b.road !== 'turning')
                throw Error('Unsecured departure');
              const x = BUS_PORTAL.x + BUS_PORTAL.bayTravel;
              const c = Math.cos(b.rotation),
                s = Math.sin(b.rotation);
              drift = Math.max(
                drift,
                Math.abs(camera.position.x - b.x - c * x - s * BUS_PORTAL.z),
                Math.abs(camera.position.z - b.z + s * x - c * BUS_PORTAL.z),
                Math.abs(camera.position.y - eye - b.liftHeight)
              );
              camera.getWorldDirection(dir);
              heading = Math.max(heading, Math.abs(dir.x * c - dir.z * s));
            }
          }
          if (released) {
            expect(released).toBe(destination);
            done = true;
            break;
          }
        }
        expect({ raised, travel, done }).toEqual({ raised: true, travel: true, done: true });
        expect(crossings).toBeGreaterThan(100);
        expect(drift).toBeLessThan(1e-6);
        expect(heading).toBeLessThan(1e-6);
        const end = landing(destination);
        expect(camera.position.toArray()).toEqual([end.x, eye - 0.02, end.z]);
        expect(carryPassenger(camera, eye)).toBe(false);
      }
    }
  );
  it.each(['reduce', 'system'] as const)('keeps free look on the inbound lift (%s)', (mode) => {
    const camera = new PerspectiveCamera();
    const pad = landing('meadow');
    camera.position.set(pad.x, SEATED_EYE - 0.02, pad.z);
    camera.rotation.set(0.25, Math.PI / 2, 0, 'YXZ');
    const initial = camera.quaternion.clone();
    const regular = sampleCommunityBus(8.7);
    routeAvailable(true);
    useMotionPreferenceStore.setState({ mode });
    try {
      carryPassenger(camera, SEATED_EYE);
      expect(requestRoute()).toBe(true);
      let board = false;
      for (let i = 0; i < 4000; i++) {
        route42.step(regular, 0.05, false);
        const previous = camera.quaternion.clone();
        carryPassenger(camera, SEATED_EYE);
        if (route42.phase === 'board') {
          board = true;
          if (mode === 'reduce') expect(camera.quaternion.angleTo(initial)).toBeLessThan(1e-6);
          expect(camera.quaternion.angleTo(previous)).toBeLessThan(0.14);
        }
        if (route42.phase === 'exit') {
          expect(useRoutePrompt.getState().label).toBe('exitMill');
          expect(camera.rotation.x).toBeCloseTo(mode === 'reduce' ? 0.25 : -0.06, 4);
          camera.rotation.x += 0.2;
          const paused = camera.quaternion.clone();
          carryPassenger(camera, SEATED_EYE);
          expect(camera.quaternion.angleTo(paused)).toBeLessThan(1e-6);
          break;
        }
      }
      expect(board).toBe(true);
      expect(route42.phase).toBe('exit');
    } finally {
      useMotionPreferenceStore.setState({ mode: 'system' });
    }
  });

  it('keeps the wheel rims in view and restores the world projection on exit or interruption', () => {
    const camera = new PerspectiveCamera(70, 1, CAMERA_DEPTH.near, CAMERA_DEPTH.far);
    const projection = camera.projectionMatrix.clone();
    const regular = sampleCommunityBus(11.38);
    for (const interrupt of [false, true]) {
      routeAvailable(true);
      camera.position.set(landing('mill').x, SEATED_EYE - 0.02, landing('mill').z);
      carryPassenger(camera, SEATED_EYE);
      expect(requestRoute()).toBe(true);
      route42.step(regular, 0.1, false);
      carryPassenger(camera, SEATED_EYE);
      const rim = new Vector3(0, 0, -0.56).applyMatrix4(camera.projectionMatrix);
      expect(rim.z).toBeGreaterThan(-1);
      if (interrupt) leaveRoute();
      else {
        for (let i = 0; i < 600 && route42.riding; i++) route42.step(regular, 0.1, false);
        expect(route42.released).toBe('meadow');
        carryPassenger(camera, SEATED_EYE);
      }
      expect(camera.projectionMatrix.equals(projection)).toBe(true);
      routeAvailable(false);
    }
  });
  it('defers to regular riders, never reserves while waiting for a truck, freezes in place and recovers', () => {
    const r = new Route42(),
      regular = sampleCommunityBus(11.38);
    r.call('mill');
    r.step(sampleCommunityBus(11.12), 1, false);
    expect(r.active).toBe(false);
    for (let i = 0; i < 100; i++) r.step(regular, 0.1, true);
    expect(r.phase).toBe('clearance');
    expect(r.bus.road).toBe('kerb');
    r.step(regular, 0.1, false);
    expect(r.bus.road).toBe('turning');
    r.step(regular, 5, true);
    const frozen = { ...r.bus };
    r.step(regular, 0, false);
    expect(r.bus).toEqual(frozen);
    r.reset();
    expect(r.released).toBe('mill');
    expect(r.riding).toBe(false);
  });
  it('boards from the last waiting place, keeps wheels with the camera and never cuts across the plinth', () => {
    for (const [x, z] of [
      [29.8, 135.6],
      [27.58, 137.6],
      [8.72, 180.37],
      [9.65, 178.41],
    ]) {
      const stop = x > 20 ? 'mill' : 'meadow';
      const start = landing(stop);
      const camera = new PerspectiveCamera(65, 1, 0.8, 300),
        r = route42;
      leaveRoute();
      routeAvailable(false);
      routeAvailable(true);
      const eye = SEATED_EYE;
      camera.position.set(start.x, eye - 0.02, start.z);
      carryPassenger(camera, eye);
      expect(requestRoute()).toBe(true);
      camera.position.set(x, eye - 0.02, z);
      carryPassenger(camera, eye);
      const prev = camera.position.clone(),
        probe = new Vector3();
      const regular = sampleCommunityBus(11.38);
      let peak = 0,
        distance = 0,
        travelled = false,
        steps = 0;
      for (let i = 0; i < 5600; i++) {
        r.step(regular, 1 / 40, false);
        const stopHere = r.released;
        carryPassenger(camera, eye);
        if (stopHere) break;
        if (!r.riding) continue;
        r.rider(probe, eye);
        if (probe.distanceTo(camera.position) > 1e-6) throw Error('Detached from the chair');
        if ((r.phase === 'board' || r.phase === 'exit') && r.stop === 'mill' && probe.x > 27.08) {
          const yaw = r.heading,
            co = Math.cos(yaw),
            si = Math.sin(yaw);
          for (const side of [-1, 1])
            for (let k = -4; k <= 4; k++) {
              const w = WHEELCHAIR,
                along = w.axleZ + w.wheelRadius * Math.sin(k * 0.2);
              const h = busShelterWalkingHeight(
                probe.x + side * w.wheelX * co + along * si,
                probe.z - side * w.wheelX * si + along * co
              );
              if (h !== null && h > probe.y - eye + w.axleY - w.wheelRadius * Math.cos(k * 0.2))
                throw Error('Tyre cut into the plinth');
            }
        }
        if (r.phase === 'board') {
          steps++;
          peak = Math.max(peak, prev.distanceTo(probe) * 40);
          if (!chairSpawnClear(probe.x, probe.z, 128)) throw Error('Approach crossed a step');
        }
        if (r.phase === 'board' || r.phase === 'close') {
          distance += Math.hypot(probe.x - prev.x, probe.z - prev.z);
          if (Math.abs(r.wheelMetres - distance) > 1e-7)
            throw Error('Wheel travel disagrees with the measured approach');
        }
        if (r.phase === 'travel') {
          travelled = true;
          if (Math.abs(r.wheelMetres - distance) > 1e-7)
            throw Error('Wheels turning with coach travel');
        }
        prev.copy(probe);
      }
      expect(r.riding).toBe(false);
      expect(travelled).toBe(true);
      expect(steps).toBeGreaterThan(100);
      expect(peak).toBeLessThanOrEqual(1.4001);
      expect(distance).toBeGreaterThan(Math.hypot(x - start.x, z - start.z) + 1.36);
      expect(camera.near).toBe(0.8);
    }
  });
  it('clears a pickup when the waiting rider goes off the apron', () => {
    routeAvailable(true);
    const camera = new PerspectiveCamera(),
      eye = SEATED_EYE;
    camera.position.set(8.7, eye - 0.02, 180.4);
    carryPassenger(camera, eye);
    expect(requestRoute()).toBe(true);
    camera.position.x = 5;
    carryPassenger(camera, eye);
    route42.step(sampleCommunityBus(11.38), 0.1, false);
    expect(route42.request).toBeNull();
    expect(route42.active).toBe(false);
    expect(useRoutePrompt.getState().label).toBeNull();
  });
  it('matches the deck to the road without changing the measured saloon height', () => {
    const { x, z } = landing('mill');
    expect(liftSurfaceY(0)).toBeCloseTo(-0.018, 6);
    expect(liftSurfaceY(BUS_PORTAL.floor)).toBe(BUS_PORTAL.floor);
    expect(shuttleFootY(x - 0.56, 0, z, false)).toBeCloseTo(liftSurfaceY(0), 6);
    expect(shuttleFootY(x - 0.56, 0.32, z, true)).toBeCloseTo(liftSurfaceY(0.32), 6);
    expect(shuttleFootY(x + 1, 0.11, z, false)).toBe(0.11);
  });
  it('resumes an empty scheduled dwell without a jump even if the player leaves', () => {
    const r = new Route42(),
      regular = sampleCommunityBus(11.38);
    r.call('mill');
    for (let i = 0; i < 1500; i++) {
      r.step(regular, 0.1, false);
      if (r.riding) r.leave();
      if (!r.active) break;
    }
    expect(r.active).toBe(false);
    expect(r.bus.x).toBeCloseTo(regular.x);
    expect(r.bus.z).toBeCloseTo(regular.z);
    expect(r.bus.doorProgress).toBe(1);
    expect(r.bus.liftHeight).toBe(0);
  });
  it('has step-free approaches to both real landings on both terrain grids', () => {
    for (const stop of ['mill', 'meadow'] as const)
      for (const n of [64, 128]) {
        const { x, z } = landing(stop);
        const p = { x, y: SEATED_EYE - 0.02, z };
        expect(chairSpawnClear(x, z, n)).toBe(true);
        expect(sampleWalkingGroundHeight(x, z, n)).toBeCloseTo(-0.02);
        for (const d of [-1, 1]) {
          moveWalkingPosition(
            p,
            0,
            d * 1.45,
            n,
            true,
            SEATED_EYE,
            (a, b) => walkingBlocks(a, b, -0.02),
            1.8,
            true
          );
          expect(p.z).toBeCloseTo(z + (d < 0 ? -1.45 : 0));
        }
      }
  });
  it('sweeps the complete return turn inside the road without pose discontinuities', () => {
    const b = sampleCommunityBus(8);
    let corner = 0,
      step = 0;
    for (const stop of ['meadow', 'mill'] as Stop[]) {
      for (let i = 0; i <= 2000; i++) {
        const { x, z } = b;
        routeLeg(b, stop, i / 2000);
        if (i) step = Math.max(step, Math.hypot(b.x - x, b.z - z));
        if (stop === 'meadow')
          corner = Math.max(
            corner,
            Math.abs(b.x - 20) +
              1.1 * Math.abs(Math.cos(b.rotation)) +
              4 * Math.abs(Math.sin(b.rotation))
          );
      }
    }
    expect(corner).toBeLessThan(8);
    expect(step).toBeLessThan(0.08);
  });
  it('turns passengers toward the door, with opposed weight transfer on opposite bends', () => {
    const g = createWorkerGesture();
    const sample = (bend: number, door: number) => {
      sampleWorkerGesture('rest', 3, g);
      passengerGesture(g, { side: 1, bend, brake: 0.5, door });
      return { ...g };
    };
    expect(sample(0, 1).lookYaw).toBeLessThan(sample(0, 0).lookYaw - 0.5);
    expect(sample(-1, 0).sway).toBeCloseTo(-sample(1, 0).sway);
    expect(sample(-1, 0).restReach).toBeLessThan(sample(1, 0).restReach);
  });
});
