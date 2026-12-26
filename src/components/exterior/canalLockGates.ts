/**
 * The lock's moving timber and iron (ART E8): four mitre leaves with their
 * balance beams and walking boards, and the paddle rack on each. All eight
 * bodies travel in one mesh, whose corners are carried over only while
 * something moves, so the whole lock costs one draw.
 *
 * A leaf is made about its own heel post: +x runs along it to the mitre, y is
 * the world's height, and `hand` puts the walking board on the side away from
 * the wall it folds against.
 */
import * as THREE from 'three';
import { getLockGateTextures } from '../scenery/lockGateSurface';
import { CANAL_BOAT_BUILT } from '../../constants/canalBoatShape';
import {
  CANAL_GATES,
  CANAL_LEVELS,
  CANAL_X,
  GATE_LEAF_LENGTH,
  GATE_WALK,
  lockLeafAngle,
} from '../../constants/canalLockLayout';

const TARRED = '#2b2c2c';
const OAK = ['#6f6353', '#7d7060', '#655a4c', '#75695a'] as const;
const FRESH_OAK = '#98866a';
const IRON = '#2c3436';
const BRIGHT_IRON = '#7d8788';
const WHITE = '#efece0';
/** The atlas of `lockGateSurface.ts`: seven oak boards, then one tile of iron. */
const IRON_TILE = 7;
/** Its damp band lies at the lower water; the tile runs from y -0.735 up 2.47 m. */
const TILE_FOOT = -0.735;
const TILE_HEIGHT = 2.47;

const LOCKSIDE = CANAL_LEVELS.highCoping;
const FOOT = -0.4;
/** Balance beam, metres above the lockside: high enough to lean your back against. */
const BEAM_Y = LOCKSIDE + 0.92;
/** How far a rack winds up. */
export const PADDLE_TRAVEL = 0.62;
/** Where the paddle gear stands on a leaf: along it, and off its middle, wall side. */
// ART E8boat: high enough for a crank to clear the beam; 0 goes when it is on for good.
const RAISED = CANAL_BOAT_BUILT ? 0.27 : 0;
export const PADDLE_GEAR = {
  along: 1.28,
  off: 0.2,
  spindle: LOCKSIDE + 0.98 + RAISED,
  /** ART E8boat: how far the spindle's square reaches back over the beam to its crank. */
  square: 0.42,
} as const;

/** The old gate's grain and damp, untinted, so the paint on the beams can be white. */
export function createLockGatesMaterial() {
  const { map, bumpMap } = getLockGateTextures();
  return new THREE.MeshStandardMaterial({
    name: 'canal-lock-gates',
    vertexColors: true,
    map,
    bumpMap,
    bumpScale: 0.019,
    roughness: 0.66,
    metalness: 0.04,
    envMapIntensity: 1.1,
  });
}

type Vec = readonly [number, number, number];

class Timber {
  parts: THREE.BufferGeometry[] = [];
  constructor(readonly hand: 1 | -1) {}
  add(geometry: THREE.BufferGeometry, colour: string, tile: number) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const position = g.getAttribute('position');
    const normal = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const tint = new THREE.Color(colour);
    const colours = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      // Oak that stands in the water is dark and green to the higher level.
      const wet =
        1 - THREE.MathUtils.smoothstep(y, CANAL_LEVELS.high - 0.12, CANAL_LEVELS.high + 0.1);
      const damp = tile === IRON_TILE ? wet * 0.35 : wet;
      colours[i * 3] = tint.r * (1 - 0.52 * damp);
      colours[i * 3 + 1] = tint.g * (1 - 0.4 * damp);
      colours[i * 3 + 2] = tint.b * (1 - 0.5 * damp);
      const u = THREE.MathUtils.clamp(uv.getX(i), 0, 1);
      const v =
        tile === IRON_TILE
          ? uv.getY(i)
          : THREE.MathUtils.clamp((y - TILE_FOOT) / TILE_HEIGHT, 0, 1);
      uv.setXY(i, (tile * 64 + 3 + u * 57) / 512, (3 + v * 249) / 256);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    if (this.hand < 0) {
      // Mirror across the leaf, and turn every face back to look outward.
      for (let i = 0; i < position.count; i++) {
        position.setZ(i, -position.getZ(i));
        normal.setZ(i, -normal.getZ(i));
      }
      for (const attribute of [position, normal, uv, g.getAttribute('color')]) {
        const size = attribute.itemSize;
        const a = attribute.array as Float32Array;
        for (let i = 0; i < attribute.count; i += 3)
          for (let k = 0; k < size; k++) {
            const j = (i + 1) * size + k;
            const l = (i + 2) * size + k;
            [a[j], a[l]] = [a[l], a[j]];
          }
      }
    }
    this.parts.push(g);
  }
  box(
    size: Vec,
    at: Vec,
    colour: string,
    tile = IRON_TILE,
    turn?: (g: THREE.BufferGeometry) => void
  ) {
    const g = new THREE.BoxGeometry(...size);
    turn?.(g);
    this.add(g.translate(...at), colour, tile);
  }
  finish() {
    let count = 0;
    for (const part of this.parts) count += part.getAttribute('position').count;
    const out = {
      position: new Float32Array(count * 3),
      normal: new Float32Array(count * 3),
      color: new Float32Array(count * 3),
      uv: new Float32Array(count * 2),
      count,
    };
    let at = 0;
    for (const part of this.parts) {
      const n = part.getAttribute('position').count;
      for (const name of ['position', 'normal', 'color', 'uv'] as const)
        out[name].set(part.getAttribute(name).array as Float32Array, at * (name === 'uv' ? 2 : 3));
      at += n;
      part.dispose();
    }
    return out;
  }
}

/** A tapering squared timber lying along x. */
function tapered(
  from: Vec,
  to: Vec,
  start: readonly [number, number],
  end: readonly [number, number]
) {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) + 0.5;
    const high = start[0] + (end[0] - start[0]) * t;
    const wide = start[1] + (end[1] - start[1]) * t;
    p.setXYZ(
      i,
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t + p.getY(i) * high,
      from[2] + (to[2] - from[2]) * t + p.getZ(i) * wide
    );
  }
  g.computeVertexNormals();
  return g;
}

/** One leaf, its beam and its walking board, about the heel post. */
function leaf(hand: 1 | -1) {
  const t = new Timber(hand);
  const long = GATE_LEAF_LENGTH;
  const top = LOCKSIDE + 0.12;
  const beamFoot = BEAM_Y - 0.13;
  // Heel post, rounded where it turns in the stone, and the mitre post.
  t.add(
    new THREE.CylinderGeometry(0.155, 0.155, beamFoot - FOOT, 10).translate(
      0,
      (beamFoot + FOOT) / 2,
      0
    ),
    OAK[0],
    0
  );
  t.box([0.2, beamFoot - FOOT, 0.25], [long - 0.115, (beamFoot + FOOT) / 2, 0], OAK[2], 3);
  // Three rails between them, proud of the boards on the lower side.
  for (const [y, high, tile] of [
    [top - 0.1, 0.22, 1],
    [0.62, 0.2, 4],
    [-0.02, 0.2, 5],
  ] as const)
    t.box([long - 0.33, high, 0.2], [long / 2 - 0.03, y, -0.01], OAK[1], tile);
  // Upright boards on the upper side, against the water.
  const boards = 9;
  const run = long - 0.34;
  for (let i = 0; i < boards; i++) {
    const wide = run / boards;
    t.box(
      [wide - 0.012, top - FOOT - 0.02, 0.06],
      [0.14 + (i + 0.5) * wide, (top + FOOT) / 2, 0.11],
      OAK[(i * 3) % 4],
      (i * 2) % 7
    );
  }
  // A brace on the lower side, heel down to mitre, and the iron that holds it all.
  t.add(
    tapered([0.14, 1.24, -0.075], [long - 0.22, 0.12, -0.075], [0.15, 0.09], [0.15, 0.09]),
    OAK[3],
    6
  );
  for (const y of [top - 0.1, 0.62]) {
    t.box([0.72, 0.075, 0.016], [0.34, y, -0.118], IRON);
    t.box([0.075, 0.42, 0.016], [long - 0.12, y - 0.08, -0.133], IRON);
    t.box([0.44, 0.075, 0.016], [long - 0.3, y, -0.119], IRON);
    for (const x of [0.2, 0.42, 0.62, long - 0.42])
      t.add(
        new THREE.CylinderGeometry(0.02, 0.02, 0.016, 6)
          .rotateX(Math.PI / 2)
          .translate(x, y, -0.133),
        BRIGHT_IRON,
        IRON_TILE
      );
  }
  // The collar that ties the heel post back into the stone.
  t.add(
    new THREE.CylinderGeometry(0.19, 0.19, 0.07, 12).translate(0, LOCKSIDE + 0.05, 0),
    IRON,
    IRON_TILE
  );
  // The balance beam: thick at the tail, where its weight is wanted.
  const tail = -CANAL_GATES.beam;
  const white = 0.42;
  const share = (long - tail - white) / (long - tail);
  const tip: readonly [number, number] = [0.21, 0.2];
  const butt: readonly [number, number] = [0.34, 0.32];
  const joint: readonly [number, number] = [
    tip[0] + (butt[0] - tip[0]) * share,
    tip[1] + (butt[1] - tip[1]) * share,
  ];
  t.add(tapered([tail + white, BEAM_Y + 0.02, 0], [long - 0.03, BEAM_Y, 0], joint, tip), TARRED, 2);
  if (CANAL_BOAT_BUILT) {
    // ART E8boat: the end is squared off with a chamfer and bound with iron, and the
    // heads of the two posts stand up through the beam.
    const [bevel, small] = [0.035, [butt[0] - 0.06, butt[1] - 0.06] as const];
    const y = BEAM_Y + 0.02;
    // Thick paint: none of the grain, which would stand in the white like corrugated iron.
    const smooth = (g: THREE.BufferGeometry) => {
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setX(i, 0.5);
      return g;
    };
    t.add(smooth(tapered([tail + bevel, y, 0], [tail + white, y, 0], butt, joint)), WHITE, 2);
    t.add(smooth(tapered([tail, y, 0], [tail + bevel, y, 0], small, butt)), WHITE, 2);
    t.box([0.05, joint[0] + 0.016, joint[1] + 0.016], [tail + white, y, 0], IRON);
    for (const x of [0, long - 0.115]) {
      const at = BEAM_Y + 0.1;
      t.add(tapered([x - 0.09, at, 0], [x + 0.09, at, 0], [0.16, 0.19], [0.16, 0.19]), OAK[2], 3);
      t.box([0.21, 0.03, 0.22], [x, at + 0.09, 0], IRON);
    }
  } else
    t.add(
      tapered([tail, BEAM_Y + 0.02, 0], [tail + white, BEAM_Y + 0.02, 0], butt, joint),
      WHITE,
      IRON_TILE
    );
  // Iron straps from the beam to both posts, and a grab iron near the tail.
  for (const x of [0, long - 0.115])
    for (const z of [-0.135, 0.135]) t.box([0.07, 0.62, 0.014], [x, BEAM_Y - 0.2, z], IRON);
  t.add(
    new THREE.TorusGeometry(0.1, 0.014, 5, 10, Math.PI).translate(tail + 0.95, BEAM_Y + 0.15, 0),
    IRON,
    IRON_TILE
  );
  // The walking board, on brackets off the lower side, level with a step up.
  const walk = LOCKSIDE + GATE_WALK.top;
  const plank = GATE_WALK.width / 2;
  for (const k of [-0.5, 0.5])
    t.box(
      [long - 0.12, 0.045, plank - 0.012],
      [long / 2 - 0.04, walk - 0.0225, -GATE_WALK.offset + k * plank],
      FRESH_OAK,
      k < 0 ? 4 : 1
    );
  for (const x of [0.32, long / 2, long - 0.42]) {
    t.box([0.05, 0.05, GATE_WALK.width + 0.03], [x, walk - 0.07, -GATE_WALK.offset + 0.02], IRON);
    t.add(
      tapered([0, 0, 0], [0.4, 0.3, 0], [0.035, 0.035], [0.035, 0.035])
        .rotateY(Math.PI / 2)
        .translate(x, walk - 0.38, -0.12),
      IRON,
      IRON_TILE
    );
  }
  // White edge, so the board shows at dusk.
  t.box(
    [long - 0.12, 0.046, 0.05],
    [long / 2 - 0.04, walk - 0.022, -GATE_WALK.offset - GATE_WALK.width / 2 + 0.02],
    WHITE
  );
  // Paddle gear, on the upper side: two cheeks, the pinion between and its square.
  const { along, off, spindle } = PADDLE_GEAR;
  for (const k of [-0.075, 0.075])
    t.box([0.022, 1.22 + RAISED, 0.1], [along + k, top - 0.12 + (1.22 + RAISED) / 2, off], IRON);
  t.box([0.2, 0.05, 0.12], [along, top + 0.5 + 0.5 + RAISED, off], IRON);
  t.box([0.26, 0.12, 0.05], [along, top - 0.06, off - 0.02], IRON);
  t.add(
    new THREE.CylinderGeometry(0.075, 0.075, 0.1, 12)
      .rotateX(Math.PI / 2)
      .translate(along - 0.055, spindle, off),
    IRON,
    IRON_TILE
  );
  if (CANAL_BOAT_BUILT)
    t.box(
      [0.03, 0.03, PADDLE_GEAR.square + 0.06],
      [along - 0.055, spindle, off + 0.03 - PADDLE_GEAR.square / 2],
      BRIGHT_IRON
    );
  else t.box([0.03, 0.03, 0.2], [along - 0.055, spindle, off - 0.12], BRIGHT_IRON);
  t.box(
    [0.11, 0.018, 0.018],
    [along + 0.08, spindle + 0.09, off - 0.05],
    BRIGHT_IRON,
    IRON_TILE,
    (g) => g.rotateZ(-0.6)
  );
  return t.finish();
}

/** The toothed bar that lifts a paddle, down. */
function rack(hand: 1 | -1) {
  const t = new Timber(hand);
  const { along, off } = PADDLE_GEAR;
  const foot = 0.3;
  const high = LOCKSIDE + 1.16 + RAISED;
  t.box([0.045, high - foot, 0.035], [along + 0.028, (high + foot) / 2, off], BRIGHT_IRON);
  for (let i = 0; i < 13; i++)
    t.box([0.026, 0.022, 0.034], [along - 0.006, high - 0.06 - i * 0.052, off], BRIGHT_IRON);
  // White at the head: it stands up above the gear when the paddle is open.
  t.box([0.05, 0.1, 0.04], [along + 0.028, high + 0.02, off], WHITE);
  return t.finish();
}

/** One rigid body in the mesh: where its corners start, and its pose at rest. */
interface Body {
  first: number;
  count: number;
  position: Float32Array;
  normal: Float32Array;
}

export function createLockGates() {
  const bodies: Body[] = [];
  const pieces: ReturnType<typeof leaf>[] = [];
  let total = 0;
  const take = (piece: ReturnType<typeof leaf>) => {
    bodies.push({
      first: total,
      count: piece.count,
      position: piece.position,
      normal: piece.normal,
    });
    pieces.push(piece);
    total += piece.count;
  };
  const west = leaf(1);
  const east = leaf(-1);
  const westRack = rack(1);
  const eastRack = rack(-1);
  // Lower pair, upper pair; west then east; each leaf with its rack.
  for (let pair = 0; pair < 2; pair++) {
    take(west);
    take(westRack);
    take(east);
    take(eastRack);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'canal-lock-gates';
  const channel = (name: 'position' | 'normal' | 'color' | 'uv', size: number) => {
    const array = new Float32Array(total * size);
    let at = 0;
    for (const piece of pieces) {
      array.set(piece[name], at * size);
      at += piece.count;
    }
    const attribute = new THREE.BufferAttribute(array, size);
    geometry.setAttribute(name, attribute);
    return attribute;
  };
  const position = channel('position', 3);
  const normal = channel('normal', 3);
  channel('color', 3);
  channel('uv', 2);
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);

  const place = (body: Body, side: number, heel: number, angle: number, lift: number) => {
    // A west leaf turns by -angle, an east one by pi + angle.
    const yaw = side < 0 ? -angle : Math.PI + angle;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const x0 = CANAL_X + side * CANAL_GATES.heelX;
    const to = position.array as Float32Array;
    const nor = normal.array as Float32Array;
    for (let i = 0, a = body.first * 3; i < body.count * 3; i += 3, a += 3) {
      const x = body.position[i];
      const z = body.position[i + 2];
      to[a] = x0 + x * cos + z * sin;
      to[a + 1] = body.position[i + 1] + lift;
      to[a + 2] = heel - x * sin + z * cos;
      const nx = body.normal[i];
      const nz = body.normal[i + 2];
      nor[a] = nx * cos + nz * sin;
      nor[a + 1] = body.normal[i + 1];
      nor[a + 2] = -nx * sin + nz * cos;
    }
  };
  const last = [NaN, NaN, NaN, NaN];
  const pose = (lower: number, upper: number, lowerPaddle: number, upperPaddle: number) => {
    let moved = false;
    [lower, upper].forEach((open, pair) => {
      const paddle = pair ? upperPaddle : lowerPaddle;
      if (last[pair] === open && last[pair + 2] === paddle) return;
      last[pair] = open;
      last[pair + 2] = paddle;
      moved = true;
      const angle = lockLeafAngle(open);
      const heel = CANAL_GATES.heels[pair];
      for (const [k, side] of [
        [0, -1],
        [2, 1],
      ] as const) {
        place(bodies[pair * 4 + k], side, heel, angle, 0);
        place(bodies[pair * 4 + k + 1], side, heel, angle, paddle * PADDLE_TRAVEL);
      }
    });
    if (moved) {
      position.needsUpdate = true;
      normal.needsUpdate = true;
    }
  };
  pose(0, 0, 0, 0);
  // Big enough for every way the leaves and beams can stand.
  const [first, second] = CANAL_GATES.heels;
  geometry.boundingBox = new THREE.Box3(
    new THREE.Vector3(CANAL_X - 6, FOOT, first - CANAL_GATES.beam - 0.4),
    new THREE.Vector3(CANAL_X + 6, LOCKSIDE + 1.9 + RAISED, second + GATE_LEAF_LENGTH + 0.4)
  );
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
  return { geometry, pose };
}
