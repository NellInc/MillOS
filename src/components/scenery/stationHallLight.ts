import * as THREE from 'three';
import {
  HALL_BAY,
  HALL_CEILING,
  HALL_FLOOR,
  HALL_LAMPS,
  HALL_ROOMS,
  HALL_SHELL,
  HALL_STOVE,
  STATION_HALL_SOLIDS,
  TICKET_OFFICE,
  WAITING_ARCH,
  WAITING_HEARTH,
} from '../../constants/stationHallLayout';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import { applyWorldSurface } from '../../utils/worldSurface';
import { HALL_OPENINGS } from './stationHallShell';

/**
 * The light in Riverside Station's rooms (art entry F6), worked out once at
 * each corner of the fittings: what the pendants give along u, what the sky
 * gives through the windows along v. The two-by-two light map is bilinear, so
 * the two simply add, and turning either up or down through the day is four
 * texels. No lamp is added to the scene and no shader is changed: the material
 * is the bakehouse's (`meadowBakehouse.ts`).
 */

/** Collects the fittings. A piece's `uv` says how brightly it glows by itself, or burns. */
export class HallParts extends PlotGeometry {
  /** Lamplit: up and down with the pendants. */
  glow = 0;
  /** Burning: the same by day and by night. */
  fire = 0;
  override add(geometry: THREE.BufferGeometry, colour: string) {
    const count = geometry.getAttribute('position').count;
    const mark = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      mark[2 * i] = this.glow;
      mark[2 * i + 1] = this.fire;
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(mark, 2));
    super.add(geometry, colour);
  }
  /** Flat pieces facing up that carry their own colours. */
  addPainted(positions: number[], colours: number[], index: number[]) {
    const count = positions.length / 3;
    const up = new Float32Array(positions.length);
    for (let i = 0; i < count; i++) up[3 * i + 1] = 1;
    const g = new THREE.BufferGeometry().setIndex(index);
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    this.parts.push(g);
  }
  /** A box by two corners, cut finely enough to carry the light across it. */
  slab(min: readonly number[], max: readonly number[], colour: string, step = 0.7) {
    const size = min.map((low, i) => max[i] - low);
    const cuts = size.map((s) => Math.max(1, Math.min(12, Math.round(s / step))));
    this.add(
      new THREE.BoxGeometry(size[0], size[1], size[2], cuts[0], cuts[1], cuts[2]).translate(
        (min[0] + max[0]) / 2,
        (min[1] + max[1]) / 2,
        (min[2] + max[2]) / 2
      ),
      colour
    );
  }
  /** Upright, or lying along x or z. */
  cylinder(
    top: number,
    bottom: number,
    height: number,
    at: readonly [number, number, number],
    colour: string,
    sides = 12,
    axis: 'x' | 'y' | 'z' = 'y'
  ) {
    const g = new THREE.CylinderGeometry(top, bottom, height, sides);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    this.add(g.translate(...at), colour);
  }
  ball(
    radius: number,
    at: readonly [number, number, number],
    colour: string,
    scale: readonly [number, number, number] = [1, 1, 1],
    sides = 12
  ) {
    this.add(
      new THREE.SphereGeometry(radius, sides, Math.max(6, Math.round(sides * 0.7)))
        .scale(...scale)
        .translate(...at),
      colour
    );
  }
  /** A turned shape: [radius, height] from the foot up. */
  turned(
    profile: readonly (readonly [number, number])[],
    at: readonly [number, number, number],
    colour: string,
    sides = 14
  ) {
    this.add(
      new THREE.LatheGeometry(
        profile.map(([r, y]) => new THREE.Vector2(r, y)),
        sides
      ).translate(...at),
      colour
    );
  }
}

interface Pane {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  area: number;
  room: string;
}

const roomAt = (z: number) =>
  z >= 52 ? 'booking' : z >= 45.95 ? 'waiting' : z >= 42 ? 'office' : 'wing';

/**
 * The windows as patches of sky, a run of neighbouring panes to a patch, and
 * the two doorways. The canopy hides half of its side's sky.
 */
const PANES: Readonly<Record<string, readonly Pane[]>> = (() => {
  const rooms: Record<string, Pane[]> = { booking: [], waiting: [], office: [], wing: [] };
  for (const [side, face, inward, sky] of [
    ['street', HALL_SHELL.minX + 0.2, 1, 1],
    ['bay', HALL_BAY.front + 0.15, 1, 1],
    ['platform', HALL_SHELL.maxX - 0.2, -1, 0.5],
    ['south', HALL_SHELL.southZ - 0.2, 0, 1.15],
  ] as const) {
    const south = side === 'south';
    let end = -Infinity;
    let run: Pane | undefined;
    for (const { a0, a1, y0, y1 } of [...HALL_OPENINGS[side]].sort((p, q) => p.a0 - q.a0)) {
      const area = (a1 - a0) * (y1 - y0) * sky;
      const along = (a0 + a1) / 2;
      const room = roomAt(south ? face : along);
      const y = (y0 + y1) / 2;
      // A run stops at a pier, or once it is wide enough to matter where it is.
      if (run && run.room === room && a0 - end < 0.4 && run.area < 4 * sky) {
        const share = area / (run.area + area);
        run[south ? 'x' : 'z'] += (along - run[south ? 'x' : 'z']) * share;
        run.y += (y - run.y) * share;
        run.area += area;
      } else {
        run = {
          x: south ? along : face,
          y,
          z: south ? face : along,
          nx: inward,
          nz: south ? -1 : 0,
          area,
          room,
        };
        rooms[room].push(run);
      }
      end = Math.max(end, a1);
    }
  }
  return rooms;
})();

const smooth = THREE.MathUtils.smoothstep;
/** The booth's lamp stays in the booth, and the hall's lamps out of it. */
const inBooth = (x: number, y: number, z: number) =>
  x > TICKET_OFFICE.minX + 0.05 &&
  z < TICKET_OFFICE.maxZ - 0.05 &&
  z > TICKET_OFFICE.minZ &&
  y < HALL_FLOOR + TICKET_OFFICE.height;

function lampLight(at: THREE.Vector3, n: THREE.Vector3, room: string): number {
  // Behind each of the wing's sashes there is a small lamp of its own.
  let light = room === 'wing' ? 0.26 : 0.05;
  const booth = inBooth(at.x, at.y, at.z);
  for (const [x, y, z] of HALL_LAMPS) {
    if (roomAt(z) !== room) continue;
    if (inBooth(x, y, z) !== booth) continue;
    const dx = x - at.x;
    const dy = y - 0.1 - at.y;
    const dz = z - at.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const facing = Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / Math.sqrt(d2 + 0.001));
    // An opal globe under a shade: most of it goes down.
    const down = dy > 0 ? 1 : 0.55;
    light += ((0.1 + 0.95 * facing) * down) / (0.9 + d2);
  }
  // Firelight, low on the floor and on whatever faces it.
  for (const [x, y, z, reach] of [
    [HALL_STOVE.x, HALL_FLOOR + 0.5, HALL_STOVE.z - 0.35, 0.05],
    [WAITING_HEARTH.minX + 1, HALL_FLOOR + 0.4, WAITING_HEARTH.maxZ, 0.09],
  ]) {
    if (roomAt(z) !== room) continue;
    const dx = x - at.x;
    const dy = y - at.y;
    const dz = z - at.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const facing = Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / Math.sqrt(d2 + 0.001));
    light += (reach * (0.2 + facing)) / (0.12 + d2);
  }
  return light;
}

function skyLight(at: THREE.Vector3, n: THREE.Vector3, room: string): number {
  let light = 0.028;
  for (const pane of PANES[room]) {
    const dx = pane.x - at.x;
    const dy = pane.y - at.y;
    const dz = pane.z - at.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const d = Math.sqrt(d2 + 0.0001);
    const leaves = -(dx * pane.nx + dz * pane.nz) / d;
    const lands = (dx * n.x + dy * n.y + dz * n.z) / d;
    if (leaves <= 0) continue;
    light += (pane.area * leaves * (Math.max(0, lands) + 0.06)) / (3.2 * d2 + pane.area);
  }
  return light;
}

const FOOTPRINTS = STATION_HALL_SOLIDS.filter(
  ([, , , , bottom, top]) => bottom === HALL_FLOOR && top < HALL_CEILING
);

/** How much of the open room a corner sees: less in the angles and under things. */
function openness(at: THREE.Vector3, n: THREE.Vector3, room: string): number {
  let open = 1;
  const angle = (distance: number, facing: number) => {
    if (facing < 0.7 && distance > -0.05)
      open *= 0.52 + 0.48 * smooth(Math.max(0, distance), 0, 0.62);
  };
  angle(at.y - HALL_FLOOR, Math.abs(n.y));
  if (room !== 'wing') angle(HALL_CEILING - at.y, Math.abs(n.y));
  const bounds = HALL_ROOMS[room as keyof typeof HALL_ROOMS];
  if (bounds) {
    const inBay = at.x < bounds.minX && at.z > HALL_BAY.minZ && at.z < HALL_BAY.maxZ;
    const arch =
      at.y < WAITING_ARCH.top && at.x > WAITING_ARCH.minX - 0.1 && at.x < WAITING_ARCH.maxX + 0.1;
    if (!inBay) angle(at.x - bounds.minX, Math.abs(n.x));
    angle(bounds.maxX - at.x, Math.abs(n.x));
    if (!arch) {
      angle(at.z - bounds.minZ, Math.abs(n.z));
      angle(bounds.maxZ - at.z, Math.abs(n.z));
    }
  }
  if (n.y > 0.7 && at.y < HALL_FLOOR + 0.05)
    for (const [minX, maxX, minZ, maxZ] of FOOTPRINTS) {
      const away = Math.hypot(
        Math.max(minX - at.x, 0, at.x - maxX),
        Math.max(minZ - at.z, 0, at.z - maxZ)
      );
      if (away < 0.45) open *= 0.42 + 0.58 * smooth(away, 0, 0.45);
    }
  // The undersides of shelves, seats and ledges.
  if (n.y < -0.6 && at.y < HALL_FLOOR + 2.2) open *= 0.5;
  return open;
}

/**
 * The paint is held down because the open sky's fill reaches in here as if
 * there were no roof; the light map carries what the rooms really get.
 */
export const FILL = 0.42;

export function lightHall(parts: HallParts): THREE.BufferGeometry {
  const geometry = parts.finish({ keepIndices: true });
  const { position: p, normal, color, uv } = geometry.attributes;
  const light = new Float32Array(p.count * 2);
  const at = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    at.fromBufferAttribute(p, i);
    n.fromBufferAttribute(normal, i);
    const glow = uv.getX(i);
    if (glow > 0) {
      light[2 * i] = 0.25 + 0.5 * glow;
      light[2 * i + 1] = 0.25 + 0.5 * glow * 0.16;
      continue;
    }
    const fire = uv.getY(i);
    if (fire > 0) {
      // By day the lamps are down to a sixth and the sky makes up the rest.
      light[2 * i] = 0.25 + 0.5 * fire;
      light[2 * i + 1] = 0.25 + 0.5 * Math.min(1, fire * 1.5);
      continue;
    }
    const room = roomAt(at.z);
    const open = openness(at, n, room);
    color.setXYZ(
      i,
      color.getX(i) * FILL * open,
      color.getY(i) * FILL * open,
      color.getZ(i) * FILL * open
    );
    light[2 * i] = 0.25 + 0.5 * Math.min(1, lampLight(at, n, room));
    light[2 * i + 1] = 0.25 + 0.5 * Math.min(1, skyLight(at, n, room));
  }
  geometry.setAttribute('uv1', new THREE.BufferAttribute(light, 2));
  geometry.name = 'station-hall-fittings';
  return geometry;
}

/** A small thing somebody holds, in the same light all over. */
export function lightHeld(parts: HallParts, lamp: number, sky: number): THREE.BufferGeometry {
  const geometry = parts.finish({ keepIndices: true });
  const { position, color } = geometry.attributes;
  const light = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    color.setXYZ(i, color.getX(i) * FILL, color.getY(i) * FILL, color.getZ(i) * FILL);
    light[2 * i] = 0.25 + 0.5 * lamp;
    light[2 * i + 1] = 0.25 + 0.5 * sky;
  }
  geometry.setAttribute('uv1', new THREE.BufferAttribute(light, 2));
  return geometry;
}

export const LAMP = [255, 204, 146];
export const SKY = [206, 224, 240];
const texels = new Uint8Array(16).fill(255);
const HALL_LIGHT_MAP = createLinearDataTexture(texels, 2, 2);
HALL_LIGHT_MAP.wrapS = HALL_LIGHT_MAP.wrapT = THREE.ClampToEdgeWrapping;
HALL_LIGHT_MAP.minFilter = HALL_LIGHT_MAP.magFilter = THREE.LinearFilter;
HALL_LIGHT_MAP.generateMipmaps = false;
HALL_LIGHT_MAP.channel = 1;

export const HALL_LIGHT_STRENGTH = 58;
export const HALL_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'station-hall-fittings',
    vertexColors: true,
    roughness: 0.62,
    lightMap: HALL_LIGHT_MAP,
    lightMapIntensity: HALL_LIGHT_STRENGTH,
  }),
  'painted',
  // `STATION_ROOF` ends at the wall and the window bay stands out from it, so
  // the paint drew rain's run-off down the panelling behind the bay's seat.
  artOn('endPeople') ? { streak: 0 } : {}
);

let lampNow = -1;
let skyNow = -1;
/** How far the pendants are turned up and how bright the sky is, each 0 to 1. */
export function setHallLight(lamps: number, sky: number): void {
  const lamp = Math.round(Math.min(1, Math.max(0, lamps)) * 200);
  const day = Math.round(Math.min(1, Math.max(0, sky)) * 200);
  if (lamp === lampNow && day === skyNow) return;
  lampNow = lamp;
  skyNow = day;
  // Halved, so that the corner where both are full still fits in a byte.
  for (let i = 0; i < 4; i++)
    for (let c = 0; c < 3; c++)
      texels[4 * i + c] = Math.round(
        ((i & 1 ? (LAMP[c] * lamp) / 200 : 0) + (i & 2 ? (SKY[c] * day) / 200 : 0)) / 2
      );
  HALL_LIGHT_MAP.needsUpdate = true;
}
setHallLight(0.17, 0.45);
