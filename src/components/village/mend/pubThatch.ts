/**
 * The inn's thatch (ART finPub, village-6 to 9): a hipped coat of long straw with a
 * crisp cut eave, and a block ridge standing proud of it, its lower edge cut in points
 * and scallops and pinned with hazel rods.
 *
 * The coat is one curved skin: `ring(place, up)` gives the point `up` of the way from the
 * eave (0) to the ridge (1), `place` going round the house, a whole number at each end of
 * a straight side or a rounded corner. Everything else is laid on that skin.
 */
import {
  along,
  between,
  cross,
  sheetUv,
  sub,
  unit,
  type Corner,
  type MeshMend,
  type Uv,
  type Vec,
} from './meshMend';

/** Half the coat's size at the eave, half the ridge, their heights, m: a slope of 44 degrees. */
const EAVE = { x: 4.6, z: 3.66, y: 5.42 };
const RIDGE = { x: 1.95, y: 9 };
/** Two pictures of straw side by side, twice over, and the cut ends of it. */
const STRAW = [4, 2] as const;
const ENDS = 9;
const HAZEL = 6;
const STONE = 1;
/** What one picture of straw covers, m: across, and down the slope. */
const WIDE = 1.5;
const ROWS = 7;
const TURN = 4;

function ring(place: number, up: number): Vec {
  const down = 1 - up;
  const x = RIDGE.x + (EAVE.x - RIDGE.x) * down;
  const z = EAVE.z * down;
  const round = Math.min(z, 0.85 * Math.max(down, 0) ** 0.6);
  const side = Math.floor(place) % 8;
  const t = place - Math.floor(place);
  const y = EAVE.y + (RIDGE.y - EAVE.y) * (up + 0.028 * Math.sin(Math.PI * up));
  let px: number;
  let pz: number;
  // From the front, seen from above: along the front, round the right corner, and so on.
  const quarter = side >> 1;
  const [a, b] = quarter % 2 ? [z, x] : [x, z];
  if (side % 2 === 0) {
    px = -(a - round) + 2 * (a - round) * t;
    pz = b;
  } else {
    const angle = (t * Math.PI) / 2;
    px = a - round + round * Math.sin(angle);
    pz = b - round + round * Math.cos(angle);
  }
  const turned: readonly [number, number] = [
    [px, pz],
    [pz, -px],
    [-px, -pz],
    [-pz, px],
  ][quarter] as [number, number];
  // An old ridge sits a hand lower in the middle than at its ends.
  const settle = 0.07 * up * up * (1 - Math.min(1, Math.abs(turned[0]) / RIDGE.x) ** 2);
  return [turned[0], y - settle, turned[1]];
}

function outward(place: number, up: number): Vec {
  const u = Math.min(up, 0.96);
  const e = 0.004;
  // A corner's own turn is wide enough to difference over; a straight's end is not.
  const side = Math.floor(place + 1e-6);
  const p = Math.min(side + 1 - 1e-3, Math.max(side + 1e-3, place));
  const round = sub(ring(p + 5e-4, u), ring(p - 5e-4, u));
  const rise = sub(ring(p, u + e), ring(p, Math.max(0, u - e)));
  return unit(cross(round, rise));
}

/** Stops round the house: the ends of the straights and `turn` steps round each corner. */
function stops(turn: number, straight = 1): number[] {
  const out: number[] = [];
  for (let side = 0; side < 8; side += 1) {
    const steps = side % 2 ? turn : straight;
    for (let k = 0; k < steps; k += 1) out.push(side + k / steps);
  }
  out.push(8);
  return out;
}

/** Straw lies straight down each slope: across it by x in front and behind, by z at the ends. */
const across = (place: number, at: Vec) => {
  const quarter = Math.floor(((place + 0.5) % 8) / 2);
  return quarter % 2 ? at[2] * (quarter === 1 ? -1 : 1) : at[0] * (quarter === 0 ? 1 : -1);
};

const mixCorner = (a: Corner, b: Corner, t: number): Corner => ({
  at: between(a.at, b.at, t),
  normal: unit(between(a.normal, b.normal, t)),
  uv: [a.uv[0] + (b.uv[0] - a.uv[0]) * t, a.uv[1] + (b.uv[1] - a.uv[1]) * t],
  tint: between(a.tint!, b.tint!, t),
});

/** Cut a face where one picture ends and the next begins, and lay each piece on its own. */
function lay(
  mesh: MeshMend,
  face: readonly Corner[],
  wide: number,
  shift: number,
  picture: (n: number, u: number, v: number) => Uv
) {
  const us = face.map(({ uv }) => (uv[0] + shift) / wide);
  const from = Math.floor(Math.min(...us) + 1e-6);
  const to = Math.ceil(Math.max(...us) - 1e-6);
  let rest = face.map((corner, k) => ({ ...corner, uv: [us[k], corner.uv[1]] as Uv }));
  for (let n = from; n < to; n += 1) {
    const piece: Corner[] = [];
    const beyond: Corner[] = [];
    rest.forEach((corner, k) => {
      const next = rest[(k + 1) % rest.length];
      const [d, e] = [corner.uv[0] - (n + 1), next.uv[0] - (n + 1)];
      if (d <= 1e-6) piece.push(corner);
      if (d >= -1e-6) beyond.push(corner);
      if ((d < -1e-6 && e > 1e-6) || (d > 1e-6 && e < -1e-6)) {
        const mid = mixCorner(corner, next, d / (d - e));
        piece.push(mid);
        beyond.push(mid);
      }
    });
    if (piece.length > 2)
      mesh.face(
        piece.map((corner) => ({
          ...corner,
          uv: picture(n, Math.min(1, Math.max(0, corner.uv[0] - n)), corner.uv[1]),
        }))
      );
    rest = beyond;
    if (rest.length < 3) break;
  }
}

/** Weather on the straw: darker towards the eave and in slow patches. */
const weather = ([x, y, z]: Vec, up: number): Vec => {
  const patch = Math.sin(x * 1.7 + z * 0.9) * Math.sin(z * 1.3 - x * 0.6 + y);
  const tone = 0.8 + 0.2 * up + 0.05 * patch;
  return [tone, tone * (0.985 + 0.015 * up), tone * (1.02 - 0.04 * up)];
};

function coat(mesh: MeshMend) {
  const round = stops(TURN);
  for (let row = 0; row < ROWS; row += 1) {
    const [low, high] = [row / ROWS, (row + 1) / ROWS];
    const shift = [0, 0.8, 0.35, 1.1, 0.55, 1.3, 0.2][row];
    for (let k = 0; k + 1 < round.length; k += 1) {
      const [p, q] = [round[k], round[k + 1]];
      const inner = q - 1e-6;
      const corner = (place: number, up: number, v: number): Corner => {
        const at = ring(place, up);
        return {
          at,
          normal: outward(place, up),
          // Down a hip the reeds follow it, closing up towards the ridge.
          uv: [p % 2 >= 1 ? place * 1.35 : across((p + q) / 2, at), v],
          tint: weather(at, up),
        };
      };
      const face = [corner(p, low, 1), corner(inner, low, 1), corner(inner, high, 0)];
      const last = corner(p, high, 0);
      // The straights shrink to nothing at the ridge's two ends.
      if (Math.hypot(...sub(last.at, face[2].at)) > 1e-4) face.push(last);
      lay(mesh, face, WIDE, shift, (n, u, v) => sheetUv(STRAW[(n + row) & 1], u, v, 2));
    }
  }
}

/** The eave: a shaved arris, a straight cut face leaning in, and the underside to the wall. */
function eave(mesh: MeshMend) {
  const round = stops(TURN);
  const edge: readonly (readonly [inset: number, y: number, v: number, tone: number])[] = [
    [0, EAVE.y, 0, 0.9],
    [0.012, EAVE.y - 0.05, 0.06, 0.78],
    [0.15, 5.05, 0.52, 0.56],
    [0.6, 4.99, 0.98, 0.35],
  ];
  const at = (place: number, line: number): Vec => {
    const [x, , z] = ring(place, 0);
    const [nx, , nz] = unit([outward(place, 0)[0], 0, outward(place, 0)[2]]);
    const [inset, y] = edge[line];
    return [x - nx * inset, y, z - nz * inset];
  };
  for (let k = 0; k + 1 < round.length; k += 1) {
    const [p, q] = [round[k], round[k + 1] - 1e-6];
    for (let line = 0; line < 3; line += 1) {
      const down = edge[line][0] - edge[line + 1][0];
      const drop = edge[line][1] - edge[line + 1][1];
      const normalAt = (place: number): Vec => {
        const n = unit([outward(place, 0)[0], 0, outward(place, 0)[2]]);
        return unit([n[0] * drop, down, n[2] * drop]);
      };
      const corner = (place: number, l: number): Corner => ({
        at: at(place, l),
        normal: normalAt(place),
        uv: [across((p + q) / 2, at(place, l)), edge[l][2]],
        tint: [edge[l][3], edge[l][3] * 1.02, edge[l][3] * 1.5],
      });
      lay(
        mesh,
        [corner(p, line + 1), corner(q, line + 1), corner(q, line), corner(p, line)],
        0.75,
        0,
        (_n, u, v) => sheetUv(ENDS, u, v)
      );
    }
  }
}

/** How far down the slope from the ridge, m, as a share of the skin. */
const fromRidge = (metres: number) => 1 - metres / 5.12;
const PROUD = 0.12;

/** Even steps round the ridge, by the way there is to go just below it. */
function roundRidge(steps: number): number[] {
  const places: number[] = [];
  const far: number[] = [0];
  const fine = 24;
  for (let i = 0; i <= 8 * fine; i += 1) {
    places.push(Math.min(i / fine, 8 - 1e-6));
    if (i) {
      const [a, b] = [ring(places[i - 1], fromRidge(0.4)), ring(places[i], fromRidge(0.4))];
      far.push(far[i - 1] + Math.hypot(b[0] - a[0], b[2] - a[2]));
    }
  }
  const whole = far[far.length - 1];
  let i = 0;
  return Array.from({ length: steps + 1 }, (_, k) => {
    const want = (whole * k) / steps;
    while (i < far.length - 2 && far[i + 1] < want) i += 1;
    const t = (want - far[i]) / (far[i + 1] - far[i] || 1);
    return places[i] + (places[i + 1] - places[i]) * Math.min(1, t);
  });
}

/** The ridge's cut edge: a point, then a scallop. Shares of one pair, and metres down. */
const CUT: readonly (readonly [share: number, down: number])[] = [
  [0, 0.42],
  [0.25, 0.68],
  [0.5, 0.42],
  [0.55, 0.56],
  [0.64, 0.635],
  [0.75, 0.66],
  [0.86, 0.635],
  [0.95, 0.56],
];
const PAIRS = 14;
const FINE = 40;

function ridge(mesh: MeshMend) {
  const fine = roundRidge(PAIRS * FINE);
  const cut: { place: number; down: number; far: number }[] = [];
  for (let pair = 0; pair < PAIRS; pair += 1)
    for (const [share, down] of CUT)
      cut.push({ place: fine[Math.round((pair + share) * FINE)], down, far: pair + share });
  cut.push({ place: fine[PAIRS * FINE], down: CUT[0][1], far: PAIRS });

  const lift = (place: number, down: number, by: number) =>
    along(ring(place, fromRidge(down)), outward(place, fromRidge(down)), by);
  const crown = (place: number): Vec => {
    const [x, y] = ring(place, 1 - 1e-4);
    return [x, y + PROUD + 0.075, 0];
  };
  for (let k = 0; k + 1 < cut.length; k += 1) {
    const [a, b] = [cut[k], cut[k + 1]];
    const strip = (from: number, to: number, line: (c: typeof a, end: 0 | 1) => Corner) => {
      const face = [line(a, 0), line(b, 0), line(b, 1), line(a, 1)];
      lay(mesh, face, 2, 0, (n, u, v) =>
        sheetUv(STRAW[n & 1], u, Math.min(1, from + (to - from) * v), 2)
      );
    };
    const straw = (c: typeof a, down: number, by = PROUD): Corner => {
      const tone = 1.08 - 0.12 * (down / 0.66);
      return {
        at: lift(c.place, down, by),
        normal: outward(c.place, fromRidge(down)),
        uv: [c.far, down / 0.75],
        tint: [tone * 1.02, tone * 0.98, tone * 0.86],
      };
    };
    // The coat of the ridge, then the turn over its top.
    strip(0, 1, (c, end) => straw(c, end ? 0.12 : c.down));
    strip(0, 1, (c, end) =>
      end
        ? {
            ...straw(c, 0.0),
            at: crown(c.place),
            normal: unit([0, 1, outward(c.place, 0.9)[2] * 0.4]),
          }
        : straw(c, 0.12)
    );
    // Its cut edge, shaved back so that it takes the light, down to the coat: straw a little
    // browner than the ridge. Dark and square to the slope it was a black line from the street.
    const face = outward((a.place + b.place) / 2, fromRidge(0.5));
    const run = sub(lift(b.place, b.down, 0), lift(a.place, a.down, 0));
    const down = unit(cross(run, face));
    const shaved = unit(along(down, face, 1.1));
    const end = (c: typeof a, by: number, u: number, v: number): Corner => ({
      at: lift(c.place, by === PROUD ? c.down : c.down + 0.075, by),
      normal: shaved,
      uv: sheetUv(ENDS, u, v),
      tint: by === PROUD ? [1.0, 0.94, 0.8] : [0.8, 0.74, 0.62],
    });
    const [ua, ub] = [(a.far * 2) % 1, (b.far * 2) % 1 || 1];
    mesh.face([
      end(a, -0.01, ua, 0.16),
      end(b, -0.01, ub, 0.16),
      end(b, PROUD, ub, 0),
      end(a, PROUD, ua, 0),
    ]);
  }
  rods(mesh, lift);
}

/** Split hazel: two rows round the ridge and crossed spars between them. */
function rods(mesh: MeshMend, lift: (place: number, down: number, by: number) => Vec) {
  const tint: Vec = [1.55, 1.9, 1.85];
  const rod = (a: readonly [number, number], b: readonly [number, number], wide = 0.017) => {
    const [from, to] = [lift(...a, PROUD - 0.004), lift(...b, PROUD - 0.004)];
    const out = outward((a[0] + b[0]) / 2, fromRidge((a[1] + b[1]) / 2));
    const side = unit(cross(out, sub(to, from)));
    const top = (at: Vec) => along(at, out, 0.025);
    const [l, r] = [-wide, wide].map((by) => [along(from, side, by), along(to, side, by)]);
    // Counter-clockwise from outside: turned the other way round they were drawn near black.
    mesh.quad(l[1], top(to), top(from), l[0], HAZEL, [0.9, 0.12], tint);
    mesh.quad(top(to), r[1], r[0], top(from), HAZEL, [0.9, 0.12], tint);
  };
  const round = stops(4, 3);
  for (const down of [0.13, 0.37])
    for (let k = 0; k + 1 < round.length; k += 1)
      rod([round[k], down], [round[k + 1] - 1e-6, down]);
  const cross28 = roundRidge(PAIRS * 2);
  for (let k = 0; k + 1 < cross28.length; k += 1) {
    rod([cross28[k], 0.13], [cross28[k + 1], 0.37], 0.012);
    rod([cross28[k], 0.37], [cross28[k + 1], 0.13], 0.012);
  }
}

/** The straw's height over a place on the ends of the house, where the stack stands. */
function strawAt(x: number): number {
  return ring(2.5, Math.min(1, (EAVE.x - x) / (EAVE.x - RIDGE.x)))[1];
}

/** Mortar round the foot of the stack, laid on the straw. */
function flashing(mesh: MeshMend, x: number, half: number) {
  const [h, o] = [half + 0.004, half + 0.12];
  const at = (sx: number, sz: number, r: number, up: number): Vec => [
    x + sx * r,
    strawAt(x + sx * r) + up,
    sz * r,
  ];
  for (const [a, b] of [
    [
      [-1, 1],
      [1, 1],
    ],
    [
      [1, 1],
      [1, -1],
    ],
    [
      [1, -1],
      [-1, -1],
    ],
    [
      [-1, -1],
      [-1, 1],
    ],
  ])
    mesh.quad(
      at(a[0], a[1], o, 0.0),
      at(b[0], b[1], o, 0.0),
      at(b[0], b[1], h, 0.17),
      at(a[0], a[1], h, 0.17),
      STONE,
      [0.6, 0.12],
      [0.8, 0.8, 0.8]
    );
}

export function thatchPub(mesh: MeshMend, stack: { x: number; half: number }) {
  coat(mesh);
  eave(mesh);
  ridge(mesh);
  flashing(mesh, stack.x, stack.half);
}
