import * as THREE from 'three';
import {
  getMillSackGeometry,
  MILL_PALLET_LAYOUT,
  MILL_PALLET_SACK_SCALE,
  millCourseY,
} from '../../utils/millSack';
import { CLIMB_TURNS, WRAP_TURNS } from '../conveyors/palletLineMotion';

/**
 * STRETCH FILM THAT CLINGS (B1): round twelve sacks on the unit pallet, in that
 * pallet's own frame. It follows each course, in and out where they cross, is
 * drawn tight over the seams, flares over the edge of the timber and is tucked
 * in at the top. It is laid in the order a wrapper lays it, one climbing turn
 * after another, so a load part-way through is the same mesh drawn part-way.
 */
const COURSES = 6;
export const FILM_FOOT = -0.02;
export const FILM_TOP = millCourseY(COURSES - 1) + 0.105;
/** Width of the web as it comes off the roll. */
export const FILM_WEB = 0.46;

const clamp = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t: number) => t * t * (3 - 2 * t);
const chance = (a: number, b: number) => {
  const n = Math.sin(a * 91.7 + b * 217.3) * 43758.5453;
  return n - Math.floor(n);
};

let reaches: readonly { readonly x: number; readonly z: number }[] | null = null;
/** How far the two sacks of each course reach from the pallet's middle, as they lie. */
function courseReach() {
  return (reaches ??= Array.from({ length: COURSES }, (_, course) => {
    const skin = getMillSackGeometry('strong', true).getAttribute('position');
    const reach = { x: 0, z: 0 };
    for (const lie of MILL_PALLET_LAYOUT.slice(course * 2, course * 2 + 2)) {
      const [sin, cos] = [Math.sin(lie.rotationY), Math.cos(lie.rotationY)];
      for (let i = 0; i < skin.count; i++) {
        const x = skin.getX(i) * MILL_PALLET_SACK_SCALE * lie.press[0];
        const z = skin.getZ(i) * MILL_PALLET_SACK_SCALE * lie.press[2];
        reach.x = Math.max(reach.x, Math.abs(lie.position[0] + x * cos + z * sin));
        reach.z = Math.max(reach.z, Math.abs(lie.position[2] - x * sin + z * cos));
      }
    }
    return reach;
  }));
}

/** The film off what it lies on, and how much further in it is drawn at a joint. */
const CLEAR = 0.007;
const SEAM = 0.012;
/** A sack is full this far up and down from its middle, of a course's height; then it leans in. */
const FULL = 0.38;

/** Half width and half depth of the film at a height. */
function girth(y: number, out: { x: number; z: number }) {
  const at = (y - millCourseY(0)) / 0.18;
  const course = Math.min(COURSES - 1, Math.max(0, Math.round(at)));
  const from = at - course;
  // Sacks across this course; the film leans towards the next one's.
  const next = Math.min(COURSES - 1, Math.max(0, course + Math.sign(from)));
  const reach = courseReach();
  const [here, there] = [reach[course], reach[next]];
  const lean = smooth(clamp((Math.abs(from) - FULL) / (1 - 2 * FULL)));
  // No joint under the first course or over the last.
  const seam = next === course ? 0 : SEAM * smooth(clamp((Math.abs(from) - FULL) / (0.5 - FULL)));
  out.x = here.x + (there.x - here.x) * lean + CLEAR - seam;
  out.z = here.z + (there.z - here.z) * lean + CLEAR - seam;
  // Down over the pallet's edge, clear of the timber (0.45 by 0.4) at its corners too.
  const flare = smooth(clamp((0.145 - y) / 0.055));
  out.x += (0.475 - out.x) * flare;
  out.z += (0.425 - out.z) * flare;
  // In over the shoulders of the top course, and its last edge folded flat on their tops.
  const tuck =
    0.05 * smooth(clamp((y - (FILM_TOP - 0.03)) / 0.03)) +
    0.045 * clamp((y - FILM_TOP) / 0.005 + 1);
  out.x -= tuck;
  out.z -= tuck;
}

/** One lap round a rounded oblong, as unit parts of its straight sides and its corner arcs. */
interface Column {
  sx: number;
  sz: number;
  arc: number;
}
function lap(sideSteps: number, cornerSteps: number): Column[] {
  const columns: Column[] = [];
  // From the middle of the mast's side (-z), the way the load meets the film.
  const corners = [
    [-1, -1, Math.PI],
    [-1, 1, 1.5 * Math.PI],
    [1, 1, 0],
    [1, -1, 0.5 * Math.PI],
  ] as const;
  const side = (
    from: readonly [number, number],
    to: readonly [number, number],
    arc: number,
    a: number,
    b: number
  ) => {
    for (let i = 0; i < sideSteps; i++) {
      const t = a + ((b - a) * i) / sideSteps;
      columns.push({
        sx: from[0] + (to[0] - from[0]) * t,
        sz: from[1] + (to[1] - from[1]) * t,
        arc,
      });
    }
  };
  let last: readonly [number, number] = [1, -1];
  corners.forEach(([sx, sz, arc], c) => {
    side(last, [sx, sz], arc, c === 0 ? 0.5 : 0, 1);
    for (let i = 0; i < cornerSteps; i++)
      columns.push({ sx, sz, arc: arc + ((i / cornerSteps) * Math.PI) / 2 });
    last = [sx, sz];
  });
  side(last, [-1, -1], Math.PI, 0, 0.5);
  return columns;
}

const CORNER = 0.045;
const g = { x: 0, z: 0 };
/** Where the film is at a column and a height, its small wander and any slack included. */
function filmPoint(c: Column, y: number, salt: number, slack: number, out: THREE.Vector3) {
  girth(y, g);
  g.x += slack;
  g.z += slack;
  const pull = 0.0035 * Math.sin(y * 41 + salt * 2.7) * (y > 0.12 ? 1 : 0);
  // Taut between corners: a flat side dishes in a little at its middle.
  const middle = 1 - Math.min(1, Math.max(Math.abs(c.sx) < 1 ? Math.abs(c.sx) : 1, 0));
  const across = 1 - Math.min(1, Math.abs(c.sz) < 1 ? Math.abs(c.sz) : 1);
  const dish = 0.002 * (middle + across);
  out.set(
    c.sx * (g.x - CORNER) + Math.sin(c.arc) * (CORNER + pull - dish),
    y,
    c.sz * (g.z - CORNER) + Math.cos(c.arc) * (CORNER + pull - dish)
  );
}

export interface ClingFilm {
  readonly geometry: THREE.BufferGeometry;
  /** Corners to draw with this share of the wrapper's turns done. */
  drawn(film: number): number;
}

/**
 * `fine` is for the load on the turntable; the loads standing about the mill
 * use the plainer cut.
 */
export function createClingFilm(fine: boolean): ClingFilm {
  const columns = lap(fine ? 5 : 3, fine ? 4 : 2);
  const count = columns.length;
  // The plain cut has two rows to a course, and stands off so that no sack shows through it.
  const slack = fine ? 0 : 0.008;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const offsets: number[] = [];
  /** Turn of each column's edge about the load, as a share of a lap. */
  const lapShare: number[] = [];
  const p = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  let round = 0;
  const along: number[] = [];
  for (let c = 0; c <= count; c++) {
    filmPoint(columns[c % count], 0.6, 0, slack, p);
    if (c) round += p.distanceTo(right);
    right.copy(p);
    along.push(round);
    // atan2(x, z) grows as the lap goes round from -z through -x.
    const a = (Math.atan2(p.x, p.z) + Math.PI) / (2 * Math.PI);
    lapShare.push(c === count ? 1 : c === 0 ? 0 : a);
  }
  const climb = FILM_TOP - FILM_FOOT - FILM_WEB;
  const topAt = (turns: number) => FILM_FOOT + FILM_WEB + climb * Math.min(1, turns / CLIMB_TURNS);
  const put = (c: number, y: number) => {
    const column = columns[c % count];
    const salt = c % count;
    filmPoint(columns[(c + 1) % count], y, (c + 1) % count, slack, right);
    filmPoint(columns[(c + count - 1) % count], y, (c + count - 1) % count, slack, p);
    right.sub(p);
    filmPoint(column, y + 0.02, salt, slack, up);
    filmPoint(column, y - 0.02, salt, slack, p);
    up.sub(p);
    // The lap goes round clockwise seen from above, so up x along faces out.
    up.cross(right).normalize();
    filmPoint(column, y, salt, slack, p);
    position.push(p.x, p.y, p.z);
    if (up.x * p.x + up.z * p.z < 0) up.negate();
    normal.push(up.x, up.y, up.z);
    uv.push(along[c] / 0.76, y / 0.6);
    return position.length / 3 - 1;
  };
  const step = fine ? 0.055 : 0.09;
  for (let turn = 0; turn < WRAP_TURNS; turn++)
    for (let c = 0; c < count; c++) {
      const a = turn + lapShare[c];
      const b = turn + lapShare[c + 1];
      const low = (t: number) => (turn === 0 ? FILM_FOOT : topAt(t - 1));
      // Rows stand at the same heights in every column, so the folds run on round the load.
      const first = Math.floor((Math.min(low(a), low(b)) - FILM_FOOT) / step + 1e-6);
      const last = Math.ceil((Math.max(topAt(a), topAt(b)) - FILM_FOOT) / step - 1e-6);
      if (Math.max(topAt(a) - low(a), topAt(b) - low(b)) > 0.004) {
        const start = position.length / 3;
        for (let r = first; r <= last; r++) {
          const y = FILM_FOOT + r * step;
          put(c, Math.min(topAt(a), Math.max(low(a), y)));
          put(c + 1, Math.min(topAt(b), Math.max(low(b), y)));
        }
        for (let r = 0; r < last - first; r++) {
          const i = start + r * 2;
          index.push(i, i + 3, i + 1, i, i + 2, i + 3);
        }
      }
      offsets.push(index.length);
    }
  // Wind every face outward.
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const cc = new THREE.Vector3();
  const read = (v: THREE.Vector3, i: number) => v.fromArray(position, i * 3);
  for (let i = 0; i < index.length; i += 3) {
    read(a, index[i]);
    read(b, index[i + 1]).sub(a);
    read(cc, index[i + 2]).sub(a);
    b.cross(cc);
    if (
      b.x * normal[index[i] * 3] + b.y * normal[index[i] * 3 + 1] + b.z * normal[index[i] * 3 + 2] <
      0
    ) {
      const swap = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = swap;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.name = `cling-film-${fine ? 'fine' : 'plain'}`;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return {
    geometry,
    drawn(film) {
      const turns = clamp(film) * WRAP_TURNS;
      if (turns >= WRAP_TURNS) return index.length;
      const turn = Math.floor(turns);
      const part = turns - turn;
      let c = 0;
      while (c < count && lapShare[c + 1] <= part) c++;
      const done = turn * count + c;
      return done === 0 ? 0 : offsets[done - 1];
    },
  };
}

const CREASES = 256;
let maps: { map: THREE.DataTexture; normalMap: THREE.DataTexture } | null = null;

/**
 * The creases, as one small tile: long tension lines that climb a little with
 * the web, thin where the film is stretched and white where it bunches.
 */
function creaseMaps() {
  if (maps) return maps;
  const n = CREASES;
  const height = new Float32Array(n * n);
  for (let s = 0; s < 46; s++) {
    const cx = chance(s, 1) * n;
    const cy = chance(s, 2) * n;
    const steep = s % 5 === 0;
    const lean = steep ? 0.55 + chance(s, 3) * 0.5 : 0.05 + chance(s, 3) * 0.16;
    const angle = (s % 3 === 1 ? -1 : 1) * lean;
    const half = (steep ? 0.07 + chance(s, 4) * 0.1 : 0.14 + chance(s, 4) * 0.3) * n;
    const wide = 1.1 + chance(s, 5) * 2.2;
    const lift = 0.35 + chance(s, 6) * 0.65;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // Walk the crease and stamp its section; it wraps at the tile's edges.
    for (let t = -half; t <= half; t += 0.7) {
      const end = 1 - (t / half) ** 2;
      const bow = 3 * Math.sin((t / half) * 2.2 + s);
      for (let w = -5; w <= 5; w++) {
        const x = Math.round(cx + t * cos - (w + bow) * sin);
        const y = Math.round(cy + t * sin + (w + bow) * cos);
        const i = (((y % n) + n) % n) * n + (((x % n) + n) % n);
        height[i] = Math.max(height[i], lift * end * Math.exp(-((w / wide) ** 2)));
      }
    }
  }
  const colour = new Uint8Array(n * n * 4);
  const bump = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx = height[y * n + ((x + 1) % n)] - height[y * n + ((x + n - 1) % n)];
      const dy = height[((y + 1) % n) * n + x] - height[((y + n - 1) % n) * n + x];
      const nx = -dx * 1.7;
      const ny = -dy * 1.7;
      const length = Math.hypot(nx, ny, 1);
      bump.set(
        [127.5 + (127.5 * nx) / length, 127.5 + (127.5 * ny) / length, 127.5 + 127.5 / length, 255],
        i * 4
      );
      // Two layers of film nearly everywhere: a thin milk, and white on a crease.
      const milk = 0.26 + 0.05 * Math.sin((y / n) * Math.PI * 2);
      colour.set([255, 255, 255, 255 * Math.min(1, milk + 0.68 * height[i] ** 1.3)], i * 4);
    }
  const texture = (data: Uint8Array, name: string) => {
    const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    t.name = name;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  const map = texture(colour, 'cling-film-density');
  map.colorSpace = THREE.SRGBColorSpace;
  maps = { map, normalMap: texture(bump, 'cling-film-creases') };
  return maps;
}

let material: THREE.MeshStandardMaterial | null = null;
/** One film for every wrapped load. */
export function getClingFilmMaterial(): THREE.MeshStandardMaterial {
  return (material ??= new THREE.MeshStandardMaterial({
    name: 'cling-film',
    color: '#e6eef1',
    roughness: 0.16,
    metalness: 0,
    envMapIntensity: 1.3,
    ...creaseMaps(),
    normalScale: new THREE.Vector2(0.9, 0.9),
    transparent: true,
    depthWrite: false,
  }));
}

let plain: ClingFilm | null = null;
/** The whole film for a load that is already wrapped, in the unit pallet's frame. */
export const getClingFilmGeometry = (): THREE.BufferGeometry =>
  (plain ??= createClingFilm(false)).geometry;
