/**
 * THINGS TO WORK ON (art entry C1): the rounds' instrument posts, the
 * supervisor's shift desk, and what the hands at a post hold. Vertex-coloured
 * shapes in metres, joined into one draw for paint and one for bright metal.
 *
 * A post is drawn as the person at it has it (`workers/postJobs.ts`): +z ahead,
 * +x to their left, the floor at 0, so every grip and every shape share numbers.
 * A held thing is drawn in the hand: +y along the fingers, -z out of the palm,
 * and a bar in the fist lies along x.
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';
import { HALL_WALL } from '../infrastructure/hallMasonry';
import {
  ROUND_LANE,
  ROUND_POST,
  ROUND_POSTS,
  SHIFT_DESK,
  WORK_POSTS,
} from '../../constants/workPosts';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  bar,
  bentBar,
  lathe,
  place,
  ring,
  softBox,
  turned,
  type V3,
} from '../facilities/roomCraft';
import { ROUND_REACH, WRITING_GRIP } from '../workers/postJobs';

const PIPE = '#5c93b4';
const IRON = '#39434b';
const BRASS = '#c79a45';
const STEEL = '#b9c1c6';
const OAK = '#8f6338';

interface Coat {
  readonly paint: PlotGeometry;
  readonly metal: PlotGeometry;
}
const coat = (): Coat => ({ paint: new PlotGeometry(), metal: new PlotGeometry() });

/** Towards the person: a disc or a cylinder whose flat end looks back along -z. */
const facing = (geometry: THREE.BufferGeometry, at: V3, back = 0) =>
  geometry.rotateX(-Math.PI / 2 - back).translate(...at);

/** `endHall`: the posts are on the air main. Each stood on its plate and joined nothing. */
const AIR_LINE = artOn('endHall');
/** The side wall's painted face and its steel columns' inner one, from the hall's middle. */
const WALL_FACE = SITE_LAYOUT.factory.bounds.maxX - HALL_WALL.half;
const COLUMN_FACE = SITE_LAYOUT.factory.bounds.maxX - 0.66;

/**
 * From the wall to the post: the main comes in through a flange over the dado,
 * drops down the wall, and crosses under the walkway in a duct with a flush
 * steel lid that wheels roll over.
 */
function airLine({ paint, metal }: Coat, z: number) {
  const { foot } = ROUND_REACH;
  // By a column it runs down the steel instead of the wall behind it.
  const atColumn = Math.abs(Math.abs(z) - 10) < 0.7 || Math.abs(Math.abs(z) - 30) < 0.7;
  const face = -((atColumn ? COLUMN_FACE : WALL_FACE) - ROUND_LANE);
  const pipe = face + 0.075;
  const top = 0.98;
  const from = pipe - 0.07;
  const to = foot - 0.13;
  // The lid in lengths, each with its two lifting holes, in a galvanised frame.
  const lids = 5;
  for (let i = 0; i < lids; i++) {
    const long = (to - from) / lids;
    const at = from + (i + 0.5) * long;
    paint.add(new THREE.BoxGeometry(0.15, 0.012, long - 0.008).translate(0, 0.0145, at), '#6e777a');
    for (const s of [-1, 1])
      paint.add(
        new THREE.PlaneGeometry(0.05, 0.014)
          .rotateX(-Math.PI / 2)
          .translate(0, 0.0212, at + s * (long / 2 - 0.05)),
        '#22282b'
      );
  }
  for (const s of [-1, 1])
    paint.add(
      new THREE.BoxGeometry(0.022, 0.018, to - from).translate(s * 0.088, 0.01, (from + to) / 2),
      '#a5adae'
    );
  // The drop down the wall, its two clips, and the flange where it comes in.
  paint.add(
    bentBar(
      [
        [0, 0.012, pipe],
        [0, 0.3, pipe],
        [0, top - 0.07, pipe],
        [0, top, pipe - 0.02],
        [0, top + 0.01, face - 0.01],
      ],
      0.027,
      9,
      8
    ),
    PIPE
  );
  for (const y of [0.34, 0.76]) {
    paint.add(turned([0, y, pipe], 0.036, 0.036, 0.04, 8), IRON);
    paint.add(new THREE.BoxGeometry(0.05, 0.036, 0.09).translate(0, y + 0.02, pipe - 0.05), IRON);
  }
  metal.add(bar([0, top + 0.01, face], [0, top + 0.01, face + 0.016], 0.06, 14), STEEL);
}

/** The air main's own post: a gauge, a valve, a filter with a drain cock, a loop to hold. */
function instrumentPost({ paint, metal }: Coat) {
  const { gauge: g, valve: v, drain: d, foot } = ROUND_REACH;
  // Foot plate, four bolts, and the column with its swan neck.
  paint.add(softBox([0.25, 0.018, 0.25], [0, 0.009, foot], 0.004), IRON);
  for (const dx of [-0.09, 0.09])
    for (const dz of [-0.09, 0.09])
      metal.add(turned([dx, 0.018, foot + dz], 0.013, 0.013, 0.014, 6), STEEL);
  paint.add(
    bentBar(
      [
        [0, 0.015, foot],
        [0, 0.7, foot],
        [0, 1.2, foot],
        [0.02, 1.33, foot - 0.07],
        [g[0], 1.33, foot - 0.2],
        [g[0], g[1], g[2] + 0.05],
      ],
      0.027,
      36,
      12
    ),
    PIPE
  );
  for (const y of [0.3, 0.92]) paint.add(turned([0, y, foot], 0.036, 0.036, 0.045, 12), PIPE);
  // The branch comes forward to a cross pipe.
  const cross = 0.965;
  const fore = v[2] + 0.02;
  paint.add(
    bentBar(
      [
        [0, cross, foot],
        [0, cross, foot - 0.15],
        [0, cross, fore],
      ],
      0.02,
      4,
      8
    ),
    PIPE
  );
  paint.add(bar([v[0] - 0.045, cross, fore], [d[0] + 0.045, cross, fore], 0.019, 10), PIPE);
  for (const x of [v[0] - 0.045, d[0] + 0.045])
    metal.add(bar([x - 0.008, cross, fore], [x + 0.008, cross, fore], 0.027, 8), BRASS);
  paint.add(turned([0, cross - 0.03, fore], 0.031, 0.031, 0.06, 10), PIPE);
  // The valve: a body, a bonnet, a stem and a small brass wheel lying flat.
  metal.add(turned([v[0], cross - 0.034, fore], 0.032, 0.032, 0.06, 12), BRASS);
  metal.add(turned([v[0], cross + 0.026, fore], 0.02, 0.012, 0.03, 10), BRASS);
  metal.add(bar([v[0], cross + 0.05, fore], [v[0], v[1] + 0.012, fore], 0.006, 6), STEEL);
  metal.add(ring([v[0], v[1], fore], 0.046, 0.0075, 14), '#b2342c');
  for (const a of [0, 1.05, 2.1])
    metal.add(
      bar(
        [v[0] - 0.045 * Math.cos(a), v[1], fore - 0.045 * Math.sin(a)],
        [v[0] + 0.045 * Math.cos(a), v[1], fore + 0.045 * Math.sin(a)],
        0.0045,
        5
      ),
      '#b2342c'
    );
  // The filter: a cap, a clear bowl with water in the foot, and the cock below it.
  metal.add(turned([d[0], cross - 0.036, fore], 0.038, 0.038, 0.07, 14), STEEL);
  paint.add(turned([d[0], cross - 0.125, fore], 0.028, 0.033, 0.09, 14), '#a9c4c4');
  paint.add(turned([d[0], cross - 0.126, fore], 0.0285, 0.03, 0.03, 14), '#8a8f62');
  metal.add(turned([d[0], cross - 0.15, fore], 0.011, 0.014, 0.026, 8), BRASS);
  metal.add(
    bar([d[0] - 0.022, cross - 0.138, fore], [d[0] + 0.022, cross - 0.138, fore], 0.005, 6),
    BRASS
  );
  // The loop between the filter and the neck: a hand rests on it.
  metal.add(
    bentBar(
      [
        [d[0] - 0.035, cross, fore],
        [d[0] - 0.035, 1.12, fore],
        [d[0] - 0.035, 1.27, fore + 0.01],
        [d[0] - 0.05, 1.345, fore + 0.06],
        [d[0] - 0.09, 1.35, foot - 0.19],
        [g[0], 1.33, foot - 0.17],
      ],
      0.0135,
      26,
      8
    ),
    STEEL
  );
  // The gauge, leaning back a little so that it reads from a chair and from on foot.
  const back = 0.16;
  const face: V3 = [g[0], g[1], g[2]];
  metal.add(
    facing(new THREE.CylinderGeometry(0.066, 0.066, 0.045, 20), [g[0], g[1], g[2] + 0.024], back),
    BRASS
  );
  metal.add(
    new THREE.TorusGeometry(0.063, 0.007, 5, 22).rotateX(back).translate(g[0], g[1], g[2]),
    BRASS
  );
  const dial = (geometry: THREE.BufferGeometry, lift: number, turn = 0) =>
    geometry
      .rotateZ(turn)
      .rotateY(Math.PI)
      .rotateX(back)
      .translate(face[0], face[1] + lift * Math.sin(back), face[2] - lift);
  paint.add(dial(new THREE.CircleGeometry(0.059, 20), 0.001), '#f3f0e4');
  // The good part of the scale is green, the last of it red.
  paint.add(dial(new THREE.RingGeometry(0.043, 0.053, 16, 1, 0.5, 2.1), 0.002), '#3e8a55');
  paint.add(dial(new THREE.RingGeometry(0.043, 0.053, 8, 1, -0.75, 1.1), 0.002), '#b8382c');
  for (let i = 0; i < 11; i++) {
    const a = -0.75 + (i / 10) * 4.65;
    paint.add(
      dial(
        new THREE.PlaneGeometry(0.0026, i % 5 ? 0.008 : 0.013).translate(0, 0.05, 0),
        0.0028,
        a - Math.PI / 2
      ),
      '#22282b'
    );
  }
  paint.add(
    dial(new THREE.PlaneGeometry(0.005, 0.054).translate(0, 0.019, 0), 0.0036, 0.05),
    '#1b1f22'
  );
  metal.add(dial(new THREE.CircleGeometry(0.0075, 10), 0.0044), BRASS);
}

/** The desk where one shift tells the next: a sloping oak top, the open book, a tray, a mug. */
function shiftDesk({ paint, metal }: Coat) {
  const middle = WORK_POSTS.shiftDesk.stand[0] - SHIFT_DESK.x;
  const near = middle - SHIFT_DESK.halfX;
  const half = SHIFT_DESK.halfZ;
  const slope = 0.24;
  // Two iron ends on feet, a stretcher, and a shelf with bound books.
  for (const x of [-half + 0.05, half - 0.05]) {
    paint.add(softBox([0.045, 0.05, 0.46], [x, 0.025, middle], 0.008), IRON);
    paint.add(softBox([0.04, 0.96, 0.06], [x, 0.52, middle - 0.09], 0.006), IRON);
    paint.add(softBox([0.04, 1.0, 0.06], [x, 0.54, middle + 0.13], 0.006), IRON);
  }
  paint.add(softBox([2 * half - 0.12, 0.03, 0.34], [0, 0.52, middle + 0.01], 0.006), OAK);
  paint.add(
    bar([-half + 0.06, 0.2, middle + 0.13], [half - 0.06, 0.2, middle + 0.13], 0.013),
    IRON
  );
  (
    [
      [-0.24, 0.075, 0.25, '#7b2f2b'],
      [-0.155, 0.06, 0.23, '#2d4f63'],
      [-0.09, 0.05, 0.25, '#7b2f2b'],
      [-0.03, 0.055, 0.22, '#48603a'],
    ] as const
  ).forEach(([x, thick, tall, colour]) => {
    paint.add(softBox([thick * 0.92, tall, 0.21], [x, 0.535 + tall / 2, middle], 0.006), colour);
    paint.add(
      softBox([thick * 0.74, tall * 0.94, 0.012], [x, 0.535 + tall / 2, middle - 0.106], 0.002),
      '#e8dfc6'
    );
  });
  paint.add(softBox([0.2, 0.09, 0.24], [0.17, 0.58, middle], 0.01), '#c8c2b2');
  // The top, as one slope: up away from the reader.
  const top = (geometry: THREE.BufferGeometry, x: number, along: number, lift: number, yaw = 0) =>
    place(geometry, [0, 0, 0], yaw)
      .translate(x, lift, along)
      .rotateX(-slope)
      .translate(0, SHIFT_DESK.top - 0.012, near);
  const deep = 0.5;
  paint.add(top(new THREE.BoxGeometry(2 * half, 0.026, deep), 0, deep / 2 - 0.02, -0.013), OAK);
  paint.add(top(softBox([2 * half, 0.032, 0.018], [0, 0, 0], 0.005), 0, -0.014, 0.006), '#77502c');
  for (const x of [-half + 0.009, half - 0.009])
    paint.add(
      top(softBox([0.018, 0.012, deep], [0, 0, 0], 0.004), x, deep / 2 - 0.02, 0.004),
      '#77502c'
    );
  // The book: a cloth cover, two blocks of leaves, lines of writing and a ribbon.
  paint.add(top(softBox([0.47, 0.008, 0.33], [0, 0, 0], 0.003), 0, 0.2, 0.004), '#7b2f2b');
  for (const s of [-1, 1]) {
    const leaves = new THREE.BoxGeometry(0.222, 0.02, 0.31, 8, 1, 1);
    const at = leaves.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      // Each block swells and dips to the fold.
      const u = 0.5 - (s * at.getX(i)) / 0.222;
      if (at.getY(i) > 0)
        at.setY(
          i,
          0.004 + 0.013 * Math.sin(Math.PI * Math.min(1, u * 1.5 + 0.06)) * (1 - 0.35 * u)
        );
      else at.setY(i, -0.006);
    }
    leaves.computeVertexNormals();
    paint.add(top(leaves, s * 0.1115, 0.2, 0.013), '#f2ecd9');
    for (let row = 0; row < 11; row++) {
      if (s < 0 && row > 6) break;
      const long = 0.17 - 0.05 * ((row * 7 + (s > 0 ? 3 : 0)) % 4) * 0.5;
      const line = new THREE.PlaneGeometry(long, 0.0045).rotateX(-Math.PI / 2);
      // Read from the near side: left to right goes from +x to -x.
      paint.add(top(line, s * 0.112 + (0.175 - long) / 2, 0.325 - row * 0.0235, 0.0315), '#46506e');
    }
  }
  paint.add(top(new THREE.BoxGeometry(0.008, 0.002, 0.36), 0.004, 0.175, 0.027), '#2d4f63');
  // At the top edge: a brass rail, a ruler, spare pencils, a bell.
  metal.add(
    bentBar(
      [
        [-half + 0.03, SHIFT_DESK.top + 0.1, near + deep - 0.03],
        [-half + 0.03, SHIFT_DESK.top + 0.16, near + deep - 0.03],
        [half - 0.03, SHIFT_DESK.top + 0.16, near + deep - 0.03],
        [half - 0.03, SHIFT_DESK.top + 0.1, near + deep - 0.03],
      ],
      0.006,
      24,
      6
    ),
    BRASS
  );
  paint.add(top(new THREE.BoxGeometry(0.3, 0.004, 0.03), -0.05, 0.44, 0.003, 0.03), '#d9b46a');
  for (const [x, c] of [
    [0.2, '#c9432f'],
    [0.23, '#2f6f8f'],
  ] as const)
    paint.add(
      top(bar([-0.07, 0, 0], [0.07, 0, 0], 0.004, 6), x, 0.42 + (x - 0.2) * 0.6, 0.005, 0.1),
      c
    );
  metal.add(
    top(
      lathe(
        [0, 0, 0],
        [
          [0.036, 0],
          [0.034, 0.012],
          [0.024, 0.026],
          [0.006, 0.031],
          [0.006, 0.04],
          [0, 0.041],
        ],
        16
      ),
      -0.32,
      0.38,
      0.002
    ),
    BRASS
  );
}

/** One post in its person's own frame, for a close look (`jobs/motion/posts.tsx`). */
export function buildOnePost(kind: 'round' | 'desk'): PostGeometry {
  const one = coat();
  (kind === 'round' ? instrumentPost : shiftDesk)(one);
  return { paint: one.paint.finish(), metal: one.metal.finish() };
}
export interface PostGeometry {
  readonly paint: THREE.BufferGeometry;
  readonly metal: THREE.BufferGeometry;
}
/** Every drawn post, in the world. */
export function buildWorkPosts(): PostGeometry {
  const all = coat();
  const stand = (make: (into: Coat) => void, x: number, z: number, yaw: number) => {
    const one = coat();
    make(one);
    for (const kind of ['paint', 'metal'] as const)
      for (const part of one[kind].parts)
        all[kind].parts.push(part.rotateY(yaw).translate(x, 0, z));
  };
  for (const { side, z } of ROUND_POSTS)
    stand(
      (into) => {
        instrumentPost(into);
        if (AIR_LINE) airLine(into, z);
      },
      side * ROUND_LANE,
      z,
      (-side * Math.PI) / 2
    );
  const desk = WORK_POSTS.shiftDesk;
  stand(shiftDesk, desk.stand[0], desk.stand[2], desk.facing);
  const done = {
    paint: all.paint.finish({ keepIndices: true }),
    metal: all.metal.finish({ keepIndices: true }),
  };
  done.paint.name = 'work-posts-paint';
  done.metal.name = 'work-posts-metal';
  return done;
}
/** The foot of a round post from its lane, for the test that the two files agree. */
export const ROUND_FOOT = ROUND_LANE - ROUND_POST.x;

// ---------------------------------------------------------------------------
// In the hand
// ---------------------------------------------------------------------------

const named = (b: PlotGeometry, name: string) => {
  const g = b.finish({ keepIndices: true });
  g.name = name;
  return g;
};
/** How far off the palm's bones a thing lies when it lies on the skin. */
const SKIN = 0.024;

/** A wiping cloth bunched under a flat hand, its corners out past the fingers. */
function cloth() {
  const b = new PlotGeometry();
  const n = 12;
  for (const lower of [false, true]) {
    const g = new THREE.PlaneGeometry(1, 1, n, n);
    const at = g.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const u = at.getX(i) * 2;
      const v = at.getY(i) * 2;
      const edge = Math.max(Math.abs(u), Math.abs(v));
      const fold = 0.007 * Math.sin(5.2 * u + 2.1 * v) + 0.006 * Math.sin(3.4 * v - 4.4 * u + 1);
      at.setXYZ(
        i,
        u * (0.092 + 0.012 * Math.sin(4 * v + 1)),
        0.012 + v * (0.098 + 0.014 * Math.sin(3.1 * u)),
        -SKIN -
          0.009 +
          (lower ? -0.007 * (1 - edge ** 4) : 0.006 * (1 - edge ** 4)) +
          fold * (0.4 + edge)
      );
    }
    if (lower) {
      const index = g.index!;
      for (let i = 0; i < index.count; i += 3) {
        const q = index.getX(i + 1);
        index.setX(i + 1, index.getX(i + 2));
        index.setX(i + 2, q);
      }
    }
    g.computeVertexNormals();
    const sheet = g.toNonIndexed();
    g.dispose();
    b.add(sheet, '#e6dcc2');
    // Two woven stripes along the hem and one across from them. Each is a whole square of the
    // weave in one colour, and none lies at the rim: a stripe that shades from corner to corner
    // turns to black and yellow specks where the cloth is seen edge-on.
    const paint = sheet.getAttribute('color');
    const stripe = new THREE.Color('#3b6d94');
    for (let i = 0; i < paint.count; i++) {
      const column = Math.floor(i / 6) % n;
      if (column === 2 || column === 4 || column === n - 3)
        paint.setXYZ(i, stripe.r, stripe.g, stripe.b);
    }
  }
  return named(b, 'work-cloth');
}

/** A sack trier: a brass half-pipe with a point, on a wooden handle. */
function trier() {
  const b = new PlotGeometry();
  const z = -SKIN - 0.006;
  b.add(
    lathe(
      [0, 0, 0],
      [
        [0, -0.066],
        [0.016, -0.06],
        [0.019, -0.03],
        [0.014, 0.02],
        [0.016, 0.052],
        [0.012, 0.062],
        [0, 0.062],
      ],
      12
    )
      .rotateZ(Math.PI / 2)
      .translate(0, 0.01, z),
    '#7a4a26'
  );
  // Pointed, with the slot that takes the flour along its upper side.
  b.add(
    lathe(
      [0, 0, 0],
      [
        [0, 0.33],
        [0.005, 0.315],
        [0.012, 0.27],
        [0.0125, 0.075],
        [0.017, 0.07],
        [0.017, 0.056],
      ],
      10
    )
      .rotateZ(Math.PI / 2)
      .translate(0, 0.01, z),
    BRASS
  );
  b.add(softBox([0.17, 0.006, 0.011], [-0.18, 0.0005, z], 0.002), '#3a2f1c');
  return named(b, 'work-trier');
}

/** A pencil from the fingertips to the page and back over the web of the thumb. */
function pencil() {
  const b = new PlotGeometry();
  const { grip, tip } = WRITING_GRIP;
  const f = new THREE.Vector3(grip[3], grip[4], grip[5]).normalize();
  const palm = new THREE.Vector3(grip[6], grip[7], grip[8]);
  palm.addScaledVector(f, -palm.dot(f)).normalize();
  const back = palm.clone().negate();
  const across = new THREE.Vector3().crossVectors(f, back);
  const into = new THREE.Matrix4().makeBasis(across, f, back).transpose();
  const point = new THREE.Vector3(...tip).applyMatrix4(into);
  const up = new THREE.Vector3(-0.2, 0.86, -0.42).normalize().applyMatrix4(into);
  const at = (s: number): V3 => {
    const p = point.clone().addScaledVector(up, s);
    return [p.x, p.y, p.z];
  };
  b.add(bar(at(0.016), at(0.165), 0.0042, 6), '#d9a227');
  b.add(bar(at(0.165), at(0.178), 0.0044, 6), '#b8463a');
  b.add(
    new THREE.CylinderGeometry(0.0042, 0.0008, 0.017, 6)
      .translate(0, 0.0085, 0)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up))
      .translate(...at(0)),
    '#e3c79a'
  );
  return named(b, 'work-pencil');
}

/** A bench brush, its bristles the way the fingers point. */
function brush() {
  const b = new PlotGeometry();
  const z = -SKIN - 0.008;
  b.add(
    bentBar(
      [
        [0.075, 0.004, z],
        [0.03, 0.012, z],
        [-0.04, 0.012, z],
        [-0.1, 0.02, z],
      ],
      0.0125,
      10,
      8
    ),
    '#a8713a'
  );
  b.add(softBox([0.21, 0.024, 0.042], [-0.195, 0.026, z], 0.008), '#a8713a');
  for (let i = 0; i < 13; i++)
    for (const row of [-1, 1])
      b.add(
        new THREE.CylinderGeometry(0.007, 0.0105, 0.05, 5, 1)
          .rotateX(Math.PI)
          .translate(-0.288 + i * 0.0155, 0.06 + 0.003 * ((i * 5 + row) % 3), z + row * 0.0105),
        i % 3 ? '#d9c08c' : '#cbae76'
      );
  return named(b, 'work-bench-brush');
}

/** A spoonful of flour on the open palm. */
function pinch() {
  const b = new PlotGeometry();
  b.add(
    lathe(
      [0, 0, 0],
      [
        [0.04, 0],
        [0.034, 0.008],
        [0.019, 0.022],
        [0.008, 0.029],
        [0, 0.03],
      ],
      14
    )
      .scale(1, 1, 1.15)
      .rotateX(-Math.PI / 2)
      .translate(0, 0.016, -SKIN + 0.002),
    '#eadbb8'
  );
  return named(b, 'work-flour');
}

export const HELD_SHAPES = { cloth, trier, pencil, brush, pinch } as const;

/** One empty sack, flat, its mouth at the origin and hanging down, print outward on both faces. */
export const EMPTY_SACK_SIZE = [0.42, 0.62, 0.014] as const;
export function emptySack(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, 8, 10, 1);
  const at = g.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i);
    const y = at.getY(i);
    // It bellies between the two hands and curls at the foot.
    const slack = Math.cos(Math.PI * x) * (0.5 - Math.abs(y)) * 2.2;
    const curl = 3 * (0.5 - y) ** 3 * (y < 0 ? 1 : 0.4);
    at.setZ(i, at.getZ(i) + slack + curl + 0.5 * Math.sin(7 * y + 3 * x) * 0.6);
    if (y > 0.49) at.setY(i, y - 0.03 * Math.cos(Math.PI * x));
  }
  g.computeVertexNormals();
  return g;
}

/**
 * The same sack in two hands: its mouth droops between them, folds run down from both grips,
 * and the foot comes after the hands. `loose` is 0 lying and 1 hanging, `sway` how far the
 * foot has swung, metres. `rest` is the flat sack's own points; only `g`'s are written.
 */
export function hangSack(
  g: THREE.BufferGeometry,
  rest: ArrayLike<number>,
  loose: number,
  sway: number
) {
  const at = g.getAttribute('position');
  const [, tall, thick] = EMPTY_SACK_SIZE;
  for (let i = 0; i < at.count; i++) {
    const x = rest[i * 3],
      y = rest[i * 3 + 1];
    const down = Math.min(1, Math.max(0, 0.5 - y));
    const between = Math.cos(Math.PI * Math.max(-0.5, Math.min(0.5, x)));
    const droop = 0.075 * between * between * Math.exp(-down * 5);
    // Two folds fall from the hands and run together lower down.
    const fold =
      0.02 * Math.sin(Math.min(1, down * 3) * 1.57) * Math.cos(x * (15 - 6 * down) + 1.3 * down);
    const belly = -0.045 * between * Math.sin(Math.min(1, down * 1.25) * Math.PI);
    const foot = down * down * (sway - 0.05) + 0.03 * down ** 6 * Math.sin(5 * x + 0.8);
    at.setXYZ(
      i,
      x * (1 - loose * 0.13 * Math.sin(down * 2.6)),
      y - (loose * droop) / tall,
      rest[i * 3 + 2] * (1 + loose * 0.6 * between) + (loose * (fold + belly + foot)) / thick
    );
  }
  at.needsUpdate = true;
  g.computeVertexNormals();
}
