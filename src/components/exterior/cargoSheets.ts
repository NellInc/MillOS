/**
 * The green sheets over the boat's sacks in the rain (endWater): one over each load on the wharf,
 * at the landing, aboard and on the old pallet, the same roped canvas as the yard's stacks
 * (`stackTarpaulin.ts`). Where one load stands on another, one sheet comes down over both.
 * Hidden, and so not drawn, on a dry day.
 */
import * as THREE from 'three';
import { TRAY, type CanalCargo } from '../../simulation/canalWork';
import { shownWeather } from '../../simulation/liveSky';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { MILL_LOAD_SCALE, millCourseY } from '../../utils/millSack';
import { FILM_TOP } from '../props/clingFilm';
import { stackTarpaulin, tarpaulinMaterial } from '../truckbay/stackTarpaulin';
import { isWet } from '../wetDay/wetDayPlan';

/** Metres from the tray's foot to the top of its three courses, with a hand's breadth of slack. */
const HIGH = MILL_LOAD_SCALE * (millCourseY(2) + 0.105) + 0.02;
/** Nearer than this, and in front of the eye, a cover does not come or go. */
const NEAR = 24;
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _look = new THREE.Vector3();

export interface CargoSheets {
  readonly mesh: THREE.InstancedMesh;
  /** After the sacks have been placed: `more` are the loads that are not on trays, as matrices. */
  follow(
    cargo: CanalCargo,
    boat: THREE.Matrix4,
    more: readonly THREE.Matrix4[],
    camera: THREE.Camera
  ): void;
  dispose(): void;
}

/**
 * Seen from the towpath at arm's length the yard's sheet is a box with a skirt. Here it sinks
 * between the sacks along its top and hangs in deeper, leaning folds, the hollows darker.
 */
function slacken(canvas: THREE.BufferGeometry, top: number) {
  const p = canvas.getAttribute('position');
  const c = canvas.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x);
    const down = Math.min(1, Math.max(0, 1 - y / top));
    // Three sacks lie side by side under it: the cloth stands on them and drops between them.
    const rim = Math.min(1, Math.hypot(x / 0.46, z / 0.42));
    const between = 0.5 - 0.5 * Math.cos(6 * a + 0.5) + 0.35 * Math.sin(2 * a + 1);
    const fold =
      Math.sin(7 * a + 3.2 * down + 0.9 * Math.sin(2 * a)) + 0.5 * Math.sin(4 * a - 4 * down + 2);
    const hang = Math.min(1, down * 5);
    const out = 1 + hang * 0.042 * fold;
    p.setXYZ(i, x * out, y + (1 - down) ** 3 * (0.02 - rim ** 3 * 0.034 * between), z * out);
    const tone = 1 + hang * 0.3 * fold - (1 - hang) * 0.22 * rim * between;
    c.setXYZ(i, c.getX(i) * tone, c.getY(i) * tone, c.getZ(i) * tone);
  }
}

export function createCargoSheets(loads: number, sphere: THREE.Sphere): CargoSheets {
  const canvas = stackTarpaulin();
  const top = FILM_TOP + 0.022;
  slacken(canvas, top);
  canvas.scale(MILL_LOAD_SCALE, HIGH / top, MILL_LOAD_SCALE);
  canvas.computeVertexNormals();
  // A clean green sheet, for the wharf stands by itself: the yard's own is nearly black in the wet.
  const dye = canvas.getAttribute('color');
  for (let i = 0; i < dye.count; i++)
    dye.setXYZ(i, dye.getX(i) * 2.6, dye.getY(i) * 2.8, dye.getZ(i) * 2.5);
  const mesh = new THREE.InstancedMesh(canvas, tarpaulinMaterial(), loads);
  mesh.name = 'canal-cargo-sheets';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.visible = false;
  mesh.boundingSphere = sphere;
  let known = false;
  return {
    mesh,
    follow(cargo, boat, more, camera) {
      const game = useGameSimulationStore.getState();
      const wet = isWet(shownWeather(game.weather));
      if (wet !== mesh.visible) {
        camera.getWorldPosition(_p).sub(sphere.center);
        const near = _p.length() < NEAR && camera.getWorldDirection(_look).dot(_p) < 0;
        if (!known || !near || game.gameSpeed === 0 || game.timeOfDayHeld) mesh.visible = wet;
      }
      known = true;
      if (!mesh.visible) return;
      cargo.trays.forEach((tray, i) => {
        // How far down it has to come: nothing if another load lies on this one.
        let low = 0;
        for (const other of cargo.trays) {
          if (other === tray || other.on !== tray.on) continue;
          if (Math.abs(other.x - tray.x) + Math.abs(other.z - tray.z) > 0.1) continue;
          if (other.y > tray.y + 0.4) low = -1;
          else if (other.y < tray.y - 0.4) low = tray.y - other.y;
        }
        if (low < 0) _s.setScalar(0);
        else _s.set(1 + (low > 0 ? 0.03 : 0), (HIGH + low) / HIGH, 1 + (low > 0 ? 0.03 : 0));
        _m.compose(
          _p.set(tray.x, tray.y - Math.max(low, 0), tray.z),
          _q.setFromEuler(_e.set(0, tray.yaw, 0)),
          _s
        );
        if (tray.on === 'boat') _m.premultiply(boat);
        mesh.setMatrixAt(i, _m);
      });
      more.forEach((matrix, i) => mesh.setMatrixAt(TRAY.count + i, matrix));
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      canvas.dispose();
      mesh.dispose();
    },
  };
}
