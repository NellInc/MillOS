import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GOODS_WAGON } from '../../../constants/railwayLayout';
import { MILL_MARK } from '../../../textures/millStampShapes';
import { getMillSackGeometry } from '../../../utils/millSack';
import { RailwayGeometry } from '../railwayGeometry';
import { HallParts } from '../stationHallLight';
import { lightInside, lightOf, type LightAt } from '../coach/coachLight';
import { onSide, paintedRings, paintedWordmark, paintedWords } from '../coach/paintedLetters';

/**
 * The mill's own covered goods wagon (E8): a planked van on four wheels, in the
 * livery of the lorries, with a sliding door towards the platform and flour in
 * it. In its own metres, +z ahead, +x the platform's side, y 0 on the rail.
 */
export const VAN = {
  end: 2.72,
  side: 1.2,
  floor: 1.3,
  eaves: 3.2,
  door: { half: 0.78, sill: 1.3, head: 3.02 },
  /** How far the door runs back. */
  slide: 1.6,
} as const;

const C = {
  teal: '#1f5a5e',
  tealDark: '#123c40',
  joint: '#0b2528',
  cream: '#efe5cc',
  gold: '#d8ab3f',
  iron: '#23272a',
  steel: '#4a4f52',
  frame: '#6b2c22',
  roof: '#80837f',
  board: '#b98f5c',
  boardDark: '#8f6b41',
  brass: '#c9a14a',
} as const;

const PLANK = 0.158;

/** Boards one above the next with a dark joint between, on one side of the van. */
function boarded(
  b: RailwayGeometry,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y0: number,
  y1: number
) {
  const rows = Math.round((y1 - y0) / PLANK);
  const pitch = (y1 - y0) / rows;
  for (let i = 0; i < rows; i++)
    b.span([x0, y0 + i * pitch + 0.006, z0], [x1, y0 + (i + 1) * pitch - 0.006, z1], C.teal);
  // What shows in the joints: the same wall, 9 mm in from every face.
  const deep = 0.009;
  b.span([x0 + deep, y0 + 0.012, z0 + deep], [x1 - deep, y1 - 0.012, z1 - deep], C.joint);
}

/** The van without its door: body, ironwork, running gear. */
export function buildVan(): THREE.BufferGeometry {
  const b = new RailwayGeometry();
  const { end, side: X, floor, eaves, door } = VAN;
  const half = GOODS_WAGON.length / 2;
  // Solebars, headstocks, buffers and couplings.
  for (const s of [-1, 1]) {
    b.span([s * 0.82, 0.92, -end - 0.05], [s * 0.96, 1.2, end + 0.05], C.frame);
    b.span([-1.18, 0.9, s * (end + 0.05)], [1.18, 1.22, s * (end + 0.17)], C.frame);
    for (const x of [-0.85, 0.85]) {
      b.cylinder(0.085, 0.11, 0.24, [x, 1.1, s * (end + 0.29)], C.iron, 12, 'z');
      // The ram carries the head, out of its housing.
      const [from, to] = [end + 0.36, half - 0.04];
      b.cylinder(0.05, 0.05, to - from, [x, 1.1, (s * (from + to)) / 2], C.steel, 10, 'z');
      b.cylinder(0.19, 0.19, 0.05, [x, 1.1, s * (half - 0.03)], C.steel, 16, 'z');
    }
    // A drawhook turned up at its end, and three links through it and one another.
    b.span([-0.03, 1.0, s * (end + 0.17)], [0.03, 1.07, s * (end + 0.34)], C.iron);
    b.span([-0.03, 1.0, s * (end + 0.32)], [0.03, 1.13, s * (end + 0.37)], C.iron);
    for (let k = 0; k < 3; k++)
      b.add(
        new THREE.TorusGeometry(0.042, 0.013, 5, 10)
          .scale(1, 1.75, 1)
          .rotateY(k % 2 ? Math.PI / 2 : 0)
          .translate(0, 0.982 - 0.116 * k, s * (end + 0.275)),
        C.steel
      );
    // Axle guards, boxes and leaf springs.
    for (const e of [-1, 1]) {
      const z = e * GOODS_WAGON.pivot;
      const x = s * 1.0;
      b.span([x - 0.012, 0.42, z - 0.17], [x + 0.012, 0.94, z - 0.11], C.iron);
      b.span([x - 0.012, 0.42, z + 0.11], [x + 0.012, 0.94, z + 0.17], C.iron);
      b.span([x - 0.011, 0.36, z - 0.17], [x + 0.011, 0.42, z + 0.17], C.iron);
      b.span([s * 0.94, 0.35, z - 0.105], [s * 1.12, 0.57, z + 0.105], C.steel);
      for (let leaf = 0; leaf < 4; leaf++) {
        const reach = 0.5 - leaf * 0.09;
        const y = 0.7 - leaf * 0.028;
        for (const w of [-1, 1])
          b.add(
            new THREE.BoxGeometry(0.075, 0.024, reach)
              .rotateX(-w * 0.16)
              .translate(x + s * 0.035, y + 0.08 * reach, z + (w * reach) / 2),
            C.iron
          );
      }
      b.span([x, 0.58, z - 0.045], [x + s * 0.08, 0.74, z + 0.045], C.steel);
    }
  }
  b.span([-1.14, 1.2, -end + 0.01], [1.14, floor - 0.012, end - 0.01], C.iron);
  // The long brake lever and its guide, on both sides as they were.
  for (const s of [-1, 1]) {
    b.add(
      new THREE.BoxGeometry(0.03, 0.05, 2.3).rotateX(-0.09 * s).translate(s * 1.12, 0.74, s * 0.85),
      C.steel
    );
    b.span([s * 1.09, 0.5, s * 1.86], [s * 1.15, 1.2, s * 1.9], C.iron);
    b.span([s * 0.5, 0.6, -0.06], [s * 1.13, 0.68, 0.02], C.iron);
  }
  // Boards on both sides and the ends; the doorway only towards the platform.
  const wall = X - 0.05;
  for (const [z0, z1] of [
    [-end, -door.half],
    [door.half, end],
  ])
    boarded(b, wall, X, z0, z1, floor - 0.08, eaves);
  b.span([wall, floor - 0.08, -door.half], [X, door.sill - 0.002, door.half], C.tealDark);
  b.span([wall, door.head, -door.half], [X, eaves, door.half], C.teal);
  boarded(b, -X, -wall, -end, end, floor - 0.08, eaves);
  for (const s of [-1, 1]) {
    const [e0, e1] = s > 0 ? [end - 0.05, end] : [-end, -end + 0.05];
    boarded(b, -wall + 0.001, wall - 0.001, e0, e1, floor - 0.08, eaves + 0.06);
    // The gable follows the roof.
    const arch = new THREE.Shape();
    arch.moveTo(-X, eaves + 0.058);
    arch.lineTo(X, eaves + 0.058);
    arch.absellipse(0, eaves + 0.04, X, 0.33, 0.055, Math.PI - 0.055, false);
    b.add(
      new THREE.ExtrudeGeometry(arch, {
        depth: 0.045,
        bevelEnabled: false,
        curveSegments: 16,
      }).translate(0, 0, s > 0 ? end - 0.047 : -end + 0.002),
      C.tealDark
    );
    // Iron posts and corner plates, an end lamp iron.
    for (const x of [-0.42, 0.42])
      b.span([x - 0.035, 1.22, s * end], [x + 0.035, eaves + 0.05, s * (end + 0.045)], C.iron);
    for (const x of [-1, 1]) {
      b.span(
        [x * (X - 0.09), floor - 0.09, s * end],
        [x * (X + 0.012), eaves + 0.05, s * (end + 0.012)],
        C.iron
      );
      b.span([x * X, floor - 0.09, s * (end - 0.09)], [x * (X + 0.012), eaves, s * end], C.iron);
    }
  }
  // Iron on the sides: door posts, a brace across each panel, the rail the door hangs from.
  for (const s of [-1, 1]) {
    for (const z of [-door.half - 0.04, door.half + 0.04])
      b.span([s * X, floor - 0.09, z - 0.035], [s * (X + 0.022), eaves, z + 0.035], C.iron);
    b.span(
      [s * X, door.head + 0.09, -door.half - VAN.slide - 0.04],
      [s * (X + 0.075), door.head + 0.12, door.half + 0.12],
      C.iron
    );
    b.span(
      [s * X, 1.24, -door.half - VAN.slide - 0.04],
      [s * (X + 0.075), 1.262, door.half + 0.12],
      C.iron
    );
    // The plate the roof sits on; it also keeps the lantern's light in.
    b.span(
      [s * (X - 0.1), eaves - 0.012, -end + 0.004],
      [s * (X + 0.05), eaves + 0.05, end - 0.004],
      C.tealDark
    );
  }
  b.add(
    new THREE.CylinderGeometry(
      X + 0.07,
      X + 0.07,
      end * 2 + 0.14,
      24,
      1,
      false,
      Math.PI / 2,
      Math.PI
    )
      .rotateX(Math.PI / 2)
      .scale(1, 0.29, 1)
      .translate(0, eaves + 0.035, 0),
    C.roof
  );
  for (const z of [-1.8, -0.6, 0.6, 1.8])
    b.add(
      new THREE.TorusGeometry(X + 0.074, 0.016, 4, 18, Math.PI)
        .scale(1, 0.29, 1)
        .translate(0, eaves + 0.036, z),
      C.steel
    );
  for (const z of [-1.2, 1.2]) {
    b.cylinder(0.085, 0.11, 0.14, [0, eaves + 0.43, z], C.steel, 10);
    b.cylinder(0.14, 0.14, 0.025, [0, eaves + 0.51, z], C.steel, 10);
  }
  // The mill's name on the leading panel, what she carries on the other.
  for (const s of [-1, 1]) {
    const x = s * (X + 0.004);
    const fore = (door.half + end) / 2 + 0.03;
    b.add(onSide(paintedWordmark(0.4), x, 2.28, fore), C.cream);
    b.add(onSide(paintedWords('RIVERSIDE', 0.115, 40), x, 2.04, fore), C.gold);
    b.add(onSide(paintedWords('FLOUR', 0.25, 26), x, 2.34, -fore), C.cream);
    b.add(onSide(paintedWords('NO 27', 0.1, 20), x, 1.46, -fore - 0.28), C.cream);
    b.add(onSide(paintedWords('10 T', 0.1, 20), x, 1.46, fore + 0.3), C.cream);
  }
  // The tail lamp hangs at her back.
  b.span([-0.02, 1.5, -end - 0.1], [0.02, 1.9, -end], C.iron);
  b.box([0.17, 0.2, 0.15], [0, 1.78, -end - 0.14], '#a32019');
  b.cylinder(0.05, 0.075, 0.07, [0, 1.915, -end - 0.14], '#a32019', 10);
  b.add(
    new THREE.TorusGeometry(0.06, 0.008, 5, 10, Math.PI).translate(0, 1.945, -end - 0.14),
    C.iron
  );
  return b.finish('goods-van');
}

/** The sliding door towards the platform, closed, in the van's metres. */
export function buildVanDoor(): THREE.BufferGeometry {
  const b = new RailwayGeometry();
  const { side: X, door } = VAN;
  const [x0, x1] = [X + 0.024, X + 0.064];
  const [z0, z1] = [-door.half - 0.05, door.half + 0.05];
  boarded(b, x0, x1, z0, z1, 1.265, door.head + 0.085);
  // Framing and a cross brace, iron runners above, a hasp.
  const face = x1 + 0.016;
  for (const z of [z0, z1 - 0.1])
    b.span([x1, 1.267, z], [face, door.head + 0.083, z + 0.1], C.tealDark);
  for (const y of [1.267, 2.12, door.head - 0.016])
    b.span([x1, y, z0 + 0.1], [face, y + 0.099, z1 - 0.1], C.tealDark);
  const w = z1 - z0 - 0.2;
  const h = 2.12 - 1.367;
  const long = Math.hypot(w, h);
  b.add(
    new THREE.BoxGeometry(0.014, 0.09, long - 0.05)
      .rotateX(-Math.atan2(h, w))
      .translate(x1 + 0.007, 1.367 + h / 2, (z0 + z1) / 2),
    C.tealDark
  );
  for (const z of [z0 + 0.25, z1 - 0.25]) {
    b.span([x1, door.head - 0.05, z - 0.03], [face + 0.012, door.head + 0.15, z + 0.03], C.iron);
    b.cylinder(0.055, 0.055, 0.02, [x1 + 0.02, door.head + 0.15, z], C.steel, 12, 'x');
  }
  b.span([face, 2.14, z1 - 0.2], [face + 0.02, 2.19, z1 - 0.01], C.steel);
  b.cylinder(0.014, 0.014, 0.26, [face + 0.05, 1.98, z1 - 0.05], C.brass, 8);
  for (const y of [1.86, 2.09])
    b.span([face, y, z1 - 0.062], [face + 0.05, y + 0.02, z1 - 0.038], C.brass);
  // The wheel and river of the mill, in cream and gold.
  const at = (rings: typeof MILL_MARK.dark, colour: string, out: number) =>
    b.add(onSide(paintedRings(rings, MILL_MARK, 0.42), x1 + out, 2.4, (z0 + z1) / 2), colour);
  at(MILL_MARK.dark, C.cream, 0.003);
  at(MILL_MARK.teal, C.cream, 0.004);
  at(MILL_MARK.light, C.teal, 0.006);
  at(MILL_MARK.gold, C.gold, 0.008);
  return b.finish('goods-van-door');
}

const LANTERN = [0.1, 2.86, 0.0] as const;

/** A lantern from the roof, and the day through one doorway. */
export const vanLight: LightAt = (at, n) => {
  const lx = LANTERN[0] - at.x;
  const ly = LANTERN[1] - at.y;
  const lz = LANTERN[2] - at.z;
  const l2 = lx * lx + ly * ly + lz * lz;
  const facing = Math.max(0, (lx * n.x + ly * n.y + lz * n.z) / Math.sqrt(l2 + 1e-4));
  const lamp = 0.04 + (0.5 * (0.14 + facing)) / (0.4 + l2);
  const { side } = VAN;
  let sky = 0.03;
  for (const y of [1.75, 2.55])
    for (const z of [-0.42, 0.42]) {
      const dx = side - at.x;
      const dy = y - at.y;
      const dz = z - at.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const d = Math.sqrt(d2 + 1e-4);
      const leaves = Math.max(0, dx) / d;
      sky +=
        (0.62 * leaves * (Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / d) + 0.06)) / (d2 + 0.6);
    }
  return [lamp, sky];
};

/** Under and close by a sack that lies on the floor there is little light: 0 to 1. */
let lowest: THREE.Matrix4[] | undefined;
const _local = new THREE.Vector3();
const clearOfSacks = (at: THREE.Vector3) => {
  let open = 1;
  for (const place of (lowest ??= vanSacks()
    .filter((sack) => sack.elements[13] < VAN.floor + 0.2)
    .map((sack) => sack.invert()))) {
    const { x, z } = _local.copy(at).applyMatrix4(place);
    const out = Math.hypot(
      Math.max(0, Math.abs(x) - SACK_FOOT.x),
      Math.max(0, Math.abs(z) - SACK_FOOT.z)
    );
    open = Math.min(open, THREE.MathUtils.smoothstep(out, 0.07, 0.42));
  }
  return open;
};
/** Half of what a sack stands on; its rounded edge hangs clear beyond. */
const SACK_FOOT = { x: 0.18, z: 0.4 };

/** Floor, lining, lantern and a sack truck, seen when the door is back. */
export function buildVanInside(): THREE.BufferGeometry {
  const b = new HallParts();
  const { end, side: X, floor, eaves, door } = VAN;
  const [w, e] = [X - 0.052, end - 0.052];
  for (let i = 0; i < 8; i++) {
    const x = -w + (i * 2 * w) / 8;
    b.slab(
      [x + 0.004, floor - 0.012, -e],
      [x + (2 * w) / 8 - 0.004, floor, e],
      i % 3 ? C.board : C.boardDark,
      0.09
    );
  }
  const rows = 10;
  const pitch = (eaves - floor) / rows;
  for (let i = 0; i < rows; i++) {
    const [y0, y1] = [floor + i * pitch + 0.004, floor + (i + 1) * pitch - 0.004];
    const colour = i % 4 === 1 ? C.boardDark : C.board;
    b.slab([-w, y0, -e], [-w + 0.02, y1, e], colour, 0.5);
    for (const s of [-1, 1]) {
      const [z0, z1] = [s * (e - 0.02), s * e].sort((p, q) => p - q);
      b.slab([-w + 0.021, y0, z0], [w - 0.021, y1, z1], colour, 0.5);
      const [a, c] = [s * door.half, s * e].sort((p, q) => p - q);
      b.slab([w - 0.02, y0, a], [w, y1, c], colour, 0.5);
    }
  }
  b.slab([w - 0.02, door.head, -door.half], [w, eaves, door.half], C.board, 0.5);
  // Roof boards on bowed ribs.
  const vault = new THREE.CylinderGeometry(w, w, 2 * e, 12, 8, true, Math.PI / 2, Math.PI)
    .rotateX(Math.PI / 2)
    .scale(-1, 0.3 / w, 1)
    .translate(0, eaves, 0);
  vault.computeVertexNormals();
  b.add(vault, C.board);
  for (const z of [-1.7, -0.84, 0.84, 1.7])
    b.add(
      new THREE.TorusGeometry(w - 0.02, 0.03, 4, 12, Math.PI)
        .scale(1, 0.3 / w, 1)
        .translate(0, eaves, z),
      C.boardDark
    );
  // The lantern on its hook.
  const [x, y, z] = LANTERN;
  b.beam([x, 3.48, z], [x, y + 0.17, z], 0.008, C.iron);
  b.cylinder(0.035, 0.075, 0.07, [x, y + 0.12, z], C.iron, 10);
  b.cylinder(0.075, 0.08, 0.035, [x, y - 0.11, z], C.iron, 10);
  for (const [dx, dz] of [
    [0.07, 0],
    [-0.07, 0],
    [0, 0.07],
    [0, -0.07],
  ])
    b.beam([x + dx, y - 0.1, z + dz], [x + dx, y + 0.09, z + dz], 0.007, C.iron);
  b.glow = 1;
  b.cylinder(0.05, 0.06, 0.17, [x, y - 0.005, z], '#ffdf9e', 10);
  b.glow = 0;
  // A sack truck leans by the doorway.
  const foot = { x: 0.72, z: -0.52 };
  for (const dz of [-0.17, 0.17]) {
    b.beam(
      [foot.x, floor + 0.1, foot.z + dz],
      [foot.x - 0.32, floor + 1.2, foot.z + dz],
      0.022,
      '#7a5330'
    );
    b.cylinder(0.1, 0.1, 0.035, [foot.x - 0.06, floor + 0.1, foot.z + dz * 1.25], C.iron, 14, 'z');
  }
  for (const t of [0.22, 0.5, 0.78])
    b.beam(
      [foot.x - 0.32 * t, floor + 0.1 + 1.1 * t, foot.z - 0.17],
      [foot.x - 0.32 * t, floor + 0.1 + 1.1 * t, foot.z + 0.17],
      0.016,
      '#7a5330'
    );
  b.slab(
    [foot.x - 0.02, floor + 0.03, foot.z - 0.19],
    [foot.x + 0.2, floor + 0.042, foot.z + 0.19],
    C.steel,
    0.4
  );
  const geometry = lightInside(b, vanLight, 'goods-van-inside', 0.4);
  // The sacks' weight on the floor: no light reaches in under their edges.
  const { position, normal, color, uv1 } = geometry.attributes;
  const at = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    if (normal.getY(i) < 0.5 || position.getY(i) > floor + 0.001) continue;
    const open = clearOfSacks(at.fromBufferAttribute(position, i));
    const paint = 0.28 + 0.72 * open;
    color.setXYZ(i, color.getX(i) * paint, color.getY(i) * paint, color.getZ(i) * paint);
    const light = 0.3 + 0.7 * open;
    uv1.setXY(i, 0.25 + (uv1.getX(i) - 0.25) * light, 0.25 + (uv1.getY(i) - 0.25) * light);
  }
  return geometry;
}

const jog = (n: number) => {
  const v = Math.sin(n * 91.7) * 4375.5;
  return v - Math.floor(v) - 0.5;
};

/** Where the sacks lie: a stack at each end and a low one across from the door. */
export function vanSacks(): THREE.Matrix4[] {
  const out: THREE.Matrix4[] = [];
  const put = (x: number, course: number, z: number, yaw: number) => {
    const n = out.length + 1;
    out.push(
      new THREE.Matrix4()
        .makeRotationY(yaw + jog(n) * 0.07)
        .setPosition(
          x + jog(n + 40) * 0.03,
          VAN.floor + 0.125 + course * 0.225,
          z + jog(n + 80) * 0.04
        )
    );
  };
  for (const [s, high] of [
    [1, 6],
    [-1, 5],
  ])
    for (let course = 0; course < high; course++)
      for (const row of [0, 1, 2])
        for (const x of [-0.56, 0.56]) {
          // The rows nearest the door step down, as they were left.
          if (row === 0 && course > high - 2 - (x > 0 ? 1 : 0)) continue;
          // Nothing behind a full row can be seen.
          if (row > 0 && course < high - 3) continue;
          put(x, course, s * (1.08 + row * 0.565), Math.PI / 2);
        }
  for (let course = 0; course < 3; course++) put(-0.82, course, course === 2 ? 0.1 : 0.27, 0);
  put(-0.28, 0, 0.42, 0.5);
  return out;
}

/** All the sacks as one, in the mill's own print and by the van's own light. */
export function buildVanSacks(): THREE.BufferGeometry {
  const parts = vanSacks().map((matrix) => {
    // Strong white ahead and by the wall, community behind.
    const product = matrix.elements[14] > 0 ? 'strong' : 'community';
    const g = getMillSackGeometry(product, true).clone().applyMatrix4(matrix);
    const { position } = g.attributes;
    const paper = new Float32Array(position.count * 3);
    // Its lower half turns under, into its own shade: the full shade 10 cm below its middle.
    for (let i = 0; i < position.count; i++) {
      const under = THREE.MathUtils.clamp((matrix.elements[13] - position.getY(i)) / 0.1, 0, 1);
      paper.fill(1 - 0.55 * under, 3 * i, 3 * i + 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(paper, 3));
    const marks = g.getAttribute('uv');
    // `lightOf` reads a part's own glow from `uv`, which here is the print.
    g.deleteAttribute('uv');
    g.setAttribute('uv1', lightOf(g, vanLight, 0.42));
    g.setAttribute('uv', marks);
    return g;
  });
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  if (!merged) throw new Error('The sacks do not go together');
  merged.name = 'goods-van-sacks';
  return merged;
}
