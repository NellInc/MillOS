import * as THREE from 'three';
import {
  WHEELCHAIR,
  TOWN_HALL_FRAME,
  TOWN_HALL_RAMP,
  townHallRampHeight,
} from '../../constants/accessibilityLayout';
import { EXTERIOR_LAYERS, FLOOR_LAYERS } from '../../constants/renderLayers';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { sampleWalkingGroundHeight as floorAt } from '../../utils/stepFreeNavigation';
import { footprint } from '../scenery/vehicleFootprint';
import { isPoseHeld } from './poseHold';
import type { WorkerMotionState } from './workerTypes';

type Resident = { motion: WorkerMotionState };

// A feathered body lobe and four much tighter contacts: heel and toe of
// each boot, or the two rear tyres and both casters. All residents share
// one draw, the existing vehicle mask and a fixed vertex allocation.
export function workerContacts(capacity: number) {
  const geometry = footprint(
    ...Array.from({ length: capacity * 5 }, () => [0, 0, 1, 1, 0] as const)
  );
  geometry.name = 'worker-footfalls';
  geometry.setDrawRange(0, 0);
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
  const colours = geometry.getAttribute('color') as THREE.BufferAttribute;
  const uv = geometry.getAttribute('uv');
  positions.setUsage(THREE.DynamicDrawUsage);
  colours.setUsage(THREE.DynamicDrawUsage);
  const rigs = Array.from({ length: capacity }, () => ({
    source: undefined as THREE.Object3D | undefined,
    left: undefined as THREE.Object3D | undefined,
    right: undefined as THREE.Object3D | undefined,
    x: NaN,
    z: NaN,
    segments: 0,
    surface: 0,
    sx: 0,
    sz: 0,
    level: false,
  }));
  let ramp = false;
  let end = 0,
    floor = 0,
    height = 0,
    gain = 0,
    x = 0,
    z = 0,
    sx = 0,
    sz = 0;
  function stamp(
    cx: number,
    cz: number,
    sin: number,
    cos: number,
    rx: number,
    rz: number,
    alpha: number
  ) {
    if (alpha * gain < 0.003) return;
    // These flights are level across their width. Give each tyre its own
    // receiving plane where the landing breaks the slope. A chord through a
    // convex join cuts under the stone, so support it at the centre as well.
    let centre = height + (cx - x) * sx + (cz - z) * sz;
    let cross = sx,
      along = sz;
    if (ramp) {
      const span = Math.abs(sin) * rx + Math.abs(cos) * rz;
      const lx = TOWN_HALL_FRAME.x - x,
        lz = TOWN_HALL_FRAME.z - cz;
      const a = townHallRampHeight(lx, lz + span);
      const b = townHallRampHeight(lx, lz - span);
      if (a !== null && b !== null) {
        const mid = (a + b) / 2;
        centre =
          Math.max(mid, townHallRampHeight(lx, lz) ?? mid) +
          EXTERIOR_LAYERS.groundOverlay -
          EXTERIOR_LAYERS.ground;
        cross = 0;
        along = (b - a) / (2 * span);
      }
    }
    for (let i = 0; i < 6; i++, end++) {
      const u = (uv.getX(end) * 2 - 1) * rx,
        v = (uv.getY(end) * 2 - 1) * rz;
      const px = cx + cos * u + sin * v,
        pz = cz - sin * u + cos * v;
      positions.setXYZ(end, px, centre + (px - cx) * cross + (pz - cz) * along, pz);
      colours.setW(end, alpha * gain);
    }
  }
  function boot(foot: THREE.Object3D, held: boolean) {
    if (!held) foot.updateWorldMatrix(true, false);
    // Both authored boots point along local +Y, sole toward +Z. Sample the
    // two ends separately so a lifting heel releases before the toe.
    const m = foot.matrixWorld.elements;
    const length = Math.hypot(m[4], m[6]);
    if (length < 0.01) return;
    for (let i = 0; i < 2; i++) {
      const along = i === 0 ? 0.004 : 0.149;
      const u = m[12] + along * m[4] + 0.023 * m[8];
      const v = m[14] + along * m[6] + 0.023 * m[10];
      const lift = m[13] + along * m[5] + 0.023 * m[9] - (floor + sx * (u - x) + sz * (v - z));
      const weight = 1 - THREE.MathUtils.smoothstep(lift, 0, 0.129);
      stamp(u, v, m[4] / length, m[6] / length, 0.114, 0.161, 0.66 * weight);
    }
  }
  function update(
    roots: readonly (THREE.Group | null)[],
    residents: readonly Resident[],
    eye: THREE.Vector3,
    segments: number,
    strength: number,
    /** ART A25: everybody on foot is in `shade/MoverShade.tsx`. */
    chairsOnly = false
  ) {
    end = 0;
    for (let i = 0; i < residents.length; i++) {
      const root = roots[i],
        motion = residents[i].motion;
      const chair = motion.mobility === 'wheelchair';
      if (chairsOnly && !chair) continue;
      if (
        !root?.visible ||
        root.userData.aboard ||
        motion.drive ||
        motion.passenger ||
        (!chair && (motion.seated || motion.cycling || motion.seat))
      )
        continue;
      const d = eye.distanceToSquared(root.position);
      if (d >= 44 * 44) continue;
      const rig = rigs[i];
      x = root.position.x;
      z = root.position.z;
      if (x !== rig.x || z !== rig.z || segments !== rig.segments) {
        rig.x = x;
        rig.z = z;
        rig.segments = segments;
        const y = (rig.surface = floorAt(x, z, segments));
        const a = floorAt(x - 0.34, z, segments),
          b = floorAt(x + 0.34, z, segments);
        const c = floorAt(x, z - 0.34, segments),
          e = floorAt(x, z + 0.34, segments);
        rig.sx = (b - a) / 0.68;
        rig.sz = (e - c) / 0.68;
        // A plane cannot follow a flight of stairs or hang over an edge.
        rig.level =
          Math.max(Math.abs(a + b - 2 * y), Math.abs(c + e - 2 * y)) < 0.04 &&
          Math.abs(rig.sx) + Math.abs(rig.sz) < 0.19;
      }
      const gap = Math.abs(root.position.y - rig.surface);
      if (!rig.level || gap >= 0.071) continue;
      sx = rig.sx;
      sz = rig.sz;
      floor = root.position.y;
      height =
        rig.surface +
        (rig.surface === SITE_LAYOUT.datum.interiorFloor
          ? FLOOR_LAYERS.wornSecondary
          : EXTERIOR_LAYERS.groundOverlay - EXTERIOR_LAYERS.ground);
      gain =
        strength *
        (1 - THREE.MathUtils.smoothstep(d, 24 * 24, 44 * 44)) *
        (1 - THREE.MathUtils.smoothstep(gap, 0.025, 0.071));
      const sin = Math.sin(root.rotation.y),
        cos = Math.cos(root.rotation.y);
      ramp =
        chair &&
        TOWN_HALL_FRAME.x - x >= TOWN_HALL_RAMP.minX &&
        TOWN_HALL_FRAME.x - x <= TOWN_HALL_RAMP.maxX &&
        TOWN_HALL_FRAME.z - z <= TOWN_HALL_RAMP.top.maxZ &&
        TOWN_HALL_FRAME.z - z >= TOWN_HALL_RAMP.footLanding.toZ;
      if (chair) {
        stamp(x, z, sin, cos, 0.59, 0.67, 0.34);
        for (let side = -1; side <= 1; side += 2) {
          const rear = side * WHEELCHAIR.wheelX,
            front = side * WHEELCHAIR.casterX;
          stamp(
            x + cos * rear + sin * WHEELCHAIR.axleZ,
            z - sin * rear + cos * WHEELCHAIR.axleZ,
            sin,
            cos,
            0.101,
            0.233,
            0.74
          );
          stamp(
            x + cos * front + sin * WHEELCHAIR.casterAxleZ,
            z - sin * front + cos * WHEELCHAIR.casterAxleZ,
            sin,
            cos,
            0.077,
            0.105,
            0.68
          );
        }
        continue;
      }
      const source = root.getObjectByName('authored-worker')?.children[0];
      if (!source) continue;
      if (rig.source !== source) {
        rig.source = source;
        rig.left = source.getObjectByName('FootL');
        rig.right = source.getObjectByName('FootR');
      }
      if (!rig.left || !rig.right) continue;
      stamp(x, z, sin, cos, 0.452, 0.54, 0.27);
      const held = isPoseHeld(motion);
      boot(rig.left, held);
      boot(rig.right, held);
    }
    geometry.setDrawRange(0, end);
    if (end) {
      positions.needsUpdate = colours.needsUpdate = true;
    }
    return end;
  }
  return { geometry, update };
}
