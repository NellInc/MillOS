/**
 * THE MILL'S RAILINGS (art entry D18): painted iron, on the line and at the height
 * the three bare rails had, and as solid to walk into (`PERIMETER_FENCE_RUNS`).
 *
 * Every bay keeps its cast post at either end, a turned cap on it and a plate at
 * its foot. Between them stand three panels of upright bars: two slim standards
 * and the posts carry each joint of the rails, lugged and bolted.
 *
 * A bar is 18 mm, thinner than one point of the picture from some 15 m on, where
 * 5,000 of them would crawl. So the bars are iron near by, and further off one sheet
 * with a picture of them: its small copies are their average, a thin even veil, and
 * it closes up as one looks along it, as a row of bars does. The rails and standards
 * are iron at every distance.
 *
 * Shapes only; `EstateRailings.tsx` draws them. A panel runs along x about 0.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { PERIMETER_FENCE, PERIMETER_FENCE_RUNS } from '../../utils/walkingObstacles';

const { green, greenDeep, cream, gold } = MILL_LIVERY;
/** What a row of bars sends back in the mean: half of each is turned from the light. */
export const RAILING_VEIL = '#0b2c2b';
/** The livery's deep green, as gloss on iron that has stood outdoors for years. */
export const RAILING_PAINT = greenDeep;

export const RAILING = {
  /** A cast post to each bay, as far apart as the old ones. */
  bay: 8,
  /** Panels to a bay, and the length one is drawn at. */
  panels: 3,
  panel: 2.8,
  /** Bars to a panel, counting the place of its standard. */
  bars: 24,
  bar: 0.018,
  barTop: 2.3,
  /** Foot, breast and top rail: height and depth of section. */
  rails: [
    { y: 0.17, tall: 0.045 },
    { y: 1.78, tall: 0.045 },
    { y: 2.12, tall: 0.05 },
  ],
  post: 2.4,
} as const;

type XZ = readonly [number, number];
type FenceRun = readonly [XZ, XZ];

/** How many bays a run is cut into: the old fence's own rule. */
const baysOf = (length: number) => Math.max(1, Math.floor(length / RAILING.bay));

export interface RailingPlan {
  readonly posts: readonly THREE.Matrix4[];
  readonly panels: readonly THREE.Matrix4[];
}

/** Where every post and panel stands. Two runs that meet at a corner share its post. */
export function railingPlan(runs: readonly FenceRun[] = PERIMETER_FENCE_RUNS): RailingPlan {
  const posts = new Map<string, THREE.Matrix4>();
  const panels: THREE.Matrix4[] = [];
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (const [[x0, z0], [x1, z1]] of runs) {
    const length = Math.hypot(x1 - x0, z1 - z0);
    const bays = baysOf(length);
    const count = bays * RAILING.panels;
    turn.setFromAxisAngle(up, -Math.atan2(z1 - z0, x1 - x0));
    const at = (t: number) => new THREE.Vector3(x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t);
    for (let i = 0; i <= bays; i += 1) {
      const p = at(i / bays);
      // A gate's own pier stands where a run ends at one.
      if (Math.abs(Math.abs(p.x) - PERIMETER_FENCE.vehicleGateX) < 0.01) continue;
      const key = `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
      if (!posts.has(key))
        posts.set(key, new THREE.Matrix4().compose(p, turn, new THREE.Vector3(1, 1, 1)));
    }
    const stretch = new THREE.Vector3(length / count / RAILING.panel, 1, 1);
    for (let i = 0; i < count; i += 1)
      panels.push(new THREE.Matrix4().compose(at((i + 0.5) / count), turn, stretch));
  }
  return { posts: [...posts.values()], panels };
}

/** The four piers of the two lorry gates. */
export const RAILING_PIERS: readonly XZ[] = [85, -85].flatMap((z) =>
  [-1, 1].map((side) => [side * PERIMETER_FENCE.vehicleGateX, z] as const)
);

/** A square section standing up, its hidden ends left off: eight triangles. */
function upright(
  g: PlotGeometry,
  half: number,
  x: number,
  bottom: number,
  top: number,
  colour: string,
  turned = 0
) {
  const shaft = new THREE.CylinderGeometry(
    half * Math.SQRT2,
    half * Math.SQRT2,
    top - bottom,
    4,
    1,
    true
  );
  g.add(shaft.rotateY(turned).translate(x, (top + bottom) / 2, 0), colour);
}
const SQUARE = Math.PI / 4;
/** Four flat slopes from one half width up to a smaller: a shoulder or a cap. */
function hip(top: number, bottom: number, height: number) {
  const slopes = new THREE.CylinderGeometry(
    top * Math.SQRT2,
    bottom * Math.SQRT2,
    height,
    4,
    1,
    true
  )
    .rotateY(SQUARE)
    .toNonIndexed();
  slopes.computeVertexNormals();
  return slopes;
}

/** A cast post: foot plate, plinth, shaft, cap and ball. */
export function railingPostGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const half = PERIMETER_FENCE.postHalfWidth;
  g.box([0.25, 0.03, 0.25], [0, 0.005, 0], RAILING_PAINT);
  upright(g, half, 0, 0.02, 0.46, RAILING_PAINT, SQUARE);
  // The plinth's shoulder leans in to the shaft.
  g.add(hip(0.052, half, 0.05).translate(0, 0.485, 0), green);
  upright(g, 0.052, 0, 0.5, 2.2, RAILING_PAINT, SQUARE);
  g.box([0.15, 0.035, 0.15], [0, 2.2, 0], RAILING_PAINT);
  g.add(hip(0.02, 0.07, 0.055).translate(0, 2.244, 0), green);
  g.add(new THREE.SphereGeometry(0.066, 7, 4).translate(0, RAILING.post - 0.066, 0), RAILING_PAINT);
  const post = g.finish({ keepIndices: true });
  post.name = 'estate-railing-post';
  return post;
}

/** The same post from further off: its outline, without the plate and the shoulders. */
export function railingFarPostGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  upright(g, PERIMETER_FENCE.postHalfWidth, 0, 0, 0.48, RAILING_PAINT, SQUARE);
  upright(g, 0.052, 0, 0.48, 2.2, RAILING_PAINT, SQUARE);
  upright(g, 0.075, 0, 2.18, 2.23, RAILING_PAINT, SQUARE);
  g.add(new THREE.SphereGeometry(0.066, 6, 3).translate(0, RAILING.post - 0.066, 0), RAILING_PAINT);
  const post = g.finish({ keepIndices: true });
  post.name = 'estate-railing-far-post';
  return post;
}

/** A gate pier in the old gate post's footprint: plinth, panelled shaft, cornice, gilt ball. */
export function railingPierGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const wide = PERIMETER_FENCE.gatePostHalfWidth * 2;
  g.box([wide, 0.5, wide], [0, 0.23, 0], RAILING_PAINT);
  g.rolled([wide - 0.02, 0.06, wide - 0.02], [0, 0.51, 0], green, 0.02);
  g.box([0.34, 2.2, 0.34], [0, 1.6, 0], RAILING_PAINT);
  // Four corner fillets leave a sunk panel on each face, with a gold bead round it.
  for (const x of [-1, 1])
    for (const z of [-1, 1]) g.box([0.06, 2.16, 0.06], [x * 0.164, 1.62, z * 0.164], green);
  for (const face of [0, 1, 2, 3]) {
    const turned = (size: readonly [number, number], at: readonly [number, number]) =>
      g.add(
        new THREE.PlaneGeometry(...size)
          .translate(at[0], at[1], 0.176)
          .rotateY((face * Math.PI) / 2),
        gold
      );
    for (const side of [-1, 1]) turned([0.012, 1.9], [side * 0.112, 1.62]);
    for (const y of [0.67, 2.57]) turned([0.236, 0.012], [0, y]);
  }
  g.rolled([0.4, 0.07, 0.4], [0, 2.72, 0], cream, 0.02);
  g.box([0.35, 0.09, 0.35], [0, 2.79, 0], RAILING_PAINT);
  g.rolled([0.4, 0.06, 0.4], [0, 2.86, 0], cream, 0.02);
  g.add(hip(0.035, 0.17, 0.13).translate(0, 2.95, 0), RAILING_PAINT);
  g.add(new THREE.CylinderGeometry(0.04, 0.05, 0.07, 10).translate(0, 3.04, 0), RAILING_PAINT);
  g.add(new THREE.SphereGeometry(0.15, 11, 7).translate(0, 3.2, 0), gold);
  const pier = g.finish({ keepIndices: true });
  pier.name = 'estate-railing-pier';
  return pier;
}

/** The middle of each bar along a panel; the first place is its standard's. */
export const railingBars = (): number[] =>
  Array.from(
    { length: RAILING.bars - 1 },
    (_, i) => RAILING.panel * ((i + 1) / RAILING.bars - 0.5)
  );

/** A panel's standard at the -x end and its three rails. */
function frame(g: PlotGeometry) {
  const { panel, rails } = RAILING;
  for (const { y, tall } of rails) {
    // The two ends are inside a standard.
    const rail = new THREE.CylinderGeometry(1, 1, panel, 4, 1, true)
      .rotateY(SQUARE)
      .scale(Math.SQRT1_2, 1, Math.SQRT1_2)
      .rotateZ(Math.PI / 2)
      .scale(1, tall, 0.036);
    g.add(rail.translate(0, y, 0), RAILING_PAINT);
  }
  upright(g, 0.0225, -panel / 2, 0, 2.24, RAILING_PAINT, SQUARE);
}
/** What joins a panel far away, where its bars are a sheet. */
export function railingFrameGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  frame(g);
  const made = g.finish({ keepIndices: true });
  made.name = 'estate-railing-frame';
  return made;
}

/** A panel near by: the frame, the bars, and the standard's foot plate, cap and lugs. */
export function railingPanelGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { panel, rails, bar, barTop } = RAILING;
  const end = -panel / 2;
  frame(g);
  for (const x of railingBars()) {
    // Set corner on, so that one side of every bar takes the light.
    upright(g, bar / 2, x, 0.09, barTop - 0.09, RAILING_PAINT);
    g.add(
      new THREE.CylinderGeometry(0, bar * 0.92, 0.09, 4).translate(x, barTop - 0.045, 0),
      RAILING_PAINT
    );
  }
  g.box([0.14, 0.02, 0.12], [end, 0, 0], RAILING_PAINT);
  g.add(
    new THREE.CylinderGeometry(0.008, 0.045, 0.04, 4).rotateY(SQUARE).translate(end, 2.26, 0),
    RAILING_PAINT
  );
  for (const { y } of rails) g.box([0.11, 0.075, 0.05], [end, y, 0], green);
  const made = g.finish({ keepIndices: true });
  made.name = 'estate-railing-panel';
  return made;
}

/** The far panel's sheet, over the same ground. */
const SHEET = { bottom: -0.02, top: 2.36 } as const;
export function railingSheetGeometry(): THREE.BufferGeometry {
  const height = SHEET.top - SHEET.bottom;
  const sheet = new THREE.PlaneGeometry(RAILING.panel, height).translate(
    0,
    SHEET.bottom + height / 2,
    0
  );
  sheet.name = 'estate-railing-sheet';
  return sheet;
}

export const RAILING_PICTURE = { width: 512, height: 256 } as const;
/**
 * How much of each point of the panel its bars cover, as a share of the point, so
 * that nothing is lost between two of them.
 */
export function railingPicture(): Uint8Array {
  const { width, height } = RAILING_PICTURE;
  const { panel, bar, barTop } = RAILING;
  const wide = panel / width;
  const tall = (SHEET.top - SHEET.bottom) / height;
  /** The share of a cell about `at`, `size` across, that a thing about `middle` covers. */
  const share = (at: number, size: number, middle: number, half: number) =>
    Math.max(0, Math.min(at + size / 2, middle + half) - Math.max(at - size / 2, middle - half)) /
    size;
  const standing = new Float32Array(width);
  for (let i = 0; i < width; i += 1) {
    const x = (i + 0.5) * wide - panel / 2;
    // Corner on, a bar is as wide as its diagonal.
    for (const at of railingBars()) standing[i] += share(x, wide, at, (bar * Math.SQRT2) / 2);
  }
  const data = new Uint8Array(width * height * 4);
  for (let j = 0; j < height; j += 1) {
    const y = SHEET.bottom + (j + 0.5) * tall;
    const up = share(y, tall, (barTop - 0.03) / 2 + 0.03, (barTop - 0.03) / 2);
    for (let i = 0; i < width; i += 1) {
      const at = (j * width + i) * 4;
      data[at] = Math.round(255 * Math.min(1, standing[i] * up));
      data[at + 3] = 255;
    }
  }
  return data;
}
