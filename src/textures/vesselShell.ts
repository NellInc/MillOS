/**
 * Painted-steel shell maps for the horizontal storage tanks, laid out in METRES
 * on one vessel lathe.
 *
 * WHY MAPS AND NOT THE WORLD-SURFACE PROFILE. The tank-farm vessels read as
 * moulded plastic: one even satin sheen, no weld seams, no streaks, no
 * roughness break-up (final3-med-12, the rubric's weakest frame). The analytic
 * world-surface terms cannot give a tank what makes it steel, because those
 * things are LAYOUT, not grain: the shell is rolled from plate courses welded
 * end to end, each course closed by a longitudinal seam, and rain carries
 * run-off down the barrel from the fittings on the crown. When the `painted`
 * terms were tried instead, the shells turned to cotton. So the vessel finish
 * stays the near-silent `vessel` profile and the steel lives here.
 *
 * UV CONVENTION (pinned by `vesselShell.test.ts`). `vesselShellUvs` rewrites a
 * lathe's uv: u is the angle round the axis (three's lathe column, u 0.25 is
 * the crown once the tank lies on its side), v is ARC LENGTH along the profile
 * from the bottom pole over the total. Three's own v is the profile POINT
 * index, which gives the 12.8 m barrel - one segment between the two beads -
 * the same share of the map as one 6 cm step of a head.
 *
 * TEXEL DENSITY. 1024 round x 768 along: about 1.8 cm round and 2.3 cm along
 * a 3 m tank. Weld lines are 6-7 cm and rivulets 5-10 cm, three or more texels
 * each; every noise period is above 0.3 m (CLAUDE.md procedural rule 5).
 * Noise round the axis is periodic, so the lathe's u 0/1 column has no seam.
 */
import * as THREE from 'three';
import {
  createColorDataTexture,
  createLinearDataTexture,
  getTexture,
} from '../utils/textureGenerator';

const intHash = (x: number, y: number): number => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/** Value noise whose lattice wraps every `period` cells in x. */
const periodicNoise = (x: number, y: number, period: number): number => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const a = intHash(x0, iy);
  const b = intHash(x1, iy);
  const c = intHash(x0, iy + 1);
  const d = intHash(x1, iy + 1);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
};

/** Plain signed fBm in two dimensions, about [-0.5, 0.5]. */
const fbmFlat = (x: number, y: number, octaves: number, seed: number): number => {
  let value = 0;
  let amplitude = 0.5;
  let total = 0;
  let frequency = 1;
  for (let i = 0; i < octaves; i += 1) {
    value +=
      periodicNoise(x * frequency + seed * 17.3, y * frequency + seed * 5.9, 1 << 20) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return value / total - 0.5;
};

/**
 * Signed fBm, about [-0.5, 0.5], wrapping round the axis. `u` is 0-1 round,
 * `along` is metres; `periodMetres` is the base feature size. Lacunarity is
 * exactly 2 so every octave's lattice still closes round the circumference.
 */
const fbmRound = (
  u: number,
  along: number,
  circumference: number,
  periodMetres: number,
  octaves: number,
  seed: number
): number => {
  let value = 0;
  let amplitude = 0.5;
  let total = 0;
  let cells = Math.max(1, Math.round(circumference / periodMetres));
  for (let i = 0; i < octaves; i += 1) {
    const scale = cells / circumference;
    value +=
      periodicNoise(u * cells, (along + seed * 13.7) * scale + seed * 3.1, cells) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    cells *= 2;
  }
  return value / total - 0.5;
};

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A fitting on the crown that sheds run-off: its axial position (lathe y) and footprint radius. */
export interface VesselNozzle {
  readonly y: number;
  readonly radius: number;
}

export interface VesselShellLayout {
  /** Shell radius, metres. */
  readonly radius: number;
  /** The lathe profile, pole to pole, as (radius, axial y). */
  readonly profile: readonly THREE.Vector2[];
  /** Axial distance of each head-to-shell seam from the centre. */
  readonly seamOffset: number;
  /** Fittings on the crown. */
  readonly nozzles: readonly VesselNozzle[];
  /**
   * Saddle stations (lathe y) and the cradle: its wear plate's axial width and
   * the half-angle from the underside it wraps. The shell is darker and rougher
   * where it beds in the cradle.
   */
  readonly saddles?: {
    readonly ys: readonly number[];
    readonly width: number;
    readonly halfAngle: number;
  };
  /**
   * Fittings on a flank that shed run-off down the shell: the ladder's shell
   * brackets. Lathe y, lathe u, and the axial half-span of the fitting.
   */
  readonly flankFittings?: readonly {
    readonly y: number;
    readonly u: number;
    readonly span: number;
  }[];
}

/** Target plate-course width; the barrel is split into whole courses near this. */
export const VESSEL_COURSE_WIDTH = 2.4;
/**
 * Half-width of a weld line's core and of its shoulder, metres, and how much
 * darker than the plate it is painted. Round 4's 0.3 over a 6 cm shoulder read
 * as a near-black ring at med-12; a weld under two-pack is the shell's own
 * paint over a bead, a shade darker, one crisp line.
 */
export const VESSEL_WELD = { core: 0.012, shoulder: 0.032, shade: 0.075 } as const;
/** The crown's u, once the lathe lies on its side (three's lathe: x = r sin(2 pi u)). */
export const VESSEL_CROWN_U = 0.25;

/** Cumulative arc length at every profile point, and the total. */
export function profileArcLengths(profile: readonly THREE.Vector2[]): {
  at: number[];
  total: number;
} {
  const at = [0];
  for (let i = 1; i < profile.length; i += 1)
    at.push(at[i - 1] + profile[i].distanceTo(profile[i - 1]));
  return { at, total: at[at.length - 1] };
}

/** Rewrite a lathe's v as profile arc length over the total (see the header). */
export function vesselShellUvs(
  geometry: THREE.LatheGeometry,
  profile: readonly THREE.Vector2[]
): THREE.LatheGeometry {
  const { at, total } = profileArcLengths(profile);
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const rows = profile.length;
  for (let i = 0; i < uv.count; i += 1) uv.setY(i, at[i % rows] / total);
  uv.needsUpdate = true;
  return geometry;
}

/** Axial positions of the circumferential course welds between the two head seams. */
export function vesselCourseSeams(seamOffset: number): number[] {
  const barrel = 2 * seamOffset;
  const courses = Math.max(1, Math.round(barrel / VESSEL_COURSE_WIDTH));
  return Array.from({ length: courses - 1 }, (_, k) => -seamOffset + ((k + 1) * barrel) / courses);
}

/**
 * The u of each course's longitudinal weld, staggered either side of the
 * underside as plate courses are. Round 4 staggered them either side of the
 * crown, where alternate courses' seams read from the tank-farm camera as a
 * doubled line wandering along the barrel (final4 med-22, med-1830).
 */
export function vesselLongitudinalSeamU(course: number): number {
  return VESSEL_CROWN_U + 0.5 + (course % 2 === 0 ? -0.08 : 0.08);
}

export interface VesselShellSample {
  /** Albedo multiplier, linear 0-1 (applied to the sRGB bytes as a display tint). */
  readonly tint: readonly [number, number, number];
  readonly roughness: number;
  /** Height in metres for the normal map. */
  readonly height: number;
}

/** Everything one texel knows: where it is on the vessel, and what is painted there. */
export function sampleVesselShell(
  layout: VesselShellLayout,
  courseSeams: readonly number[],
  u: number,
  y: number,
  r: number
): VesselShellSample {
  const { radius, seamOffset, nozzles } = layout;
  const circumference = 2 * Math.PI * radius;
  const onHead = Math.abs(y) > seamOffset;
  let tone = 1;
  let roughness = 0.42;
  let height = 0;

  // Paint drift and mottle: the two-pack has been touched up and has weathered
  // unevenly. Faint in albedo; most of it goes into roughness, where it breaks
  // the one long highlight into a satin that varies along the barrel. On a
  // head the field is sampled flat across the dish: round the axis the head's
  // circumference shrinks to nothing at the pole, and (u, y) noise there
  // collapses into a pinwheel of radial streaks.
  let macro: number;
  let mottle: number;
  let canning: number;
  if (onHead) {
    const angle = u * 2 * Math.PI;
    const hx = r * Math.cos(angle) + (y > 0 ? 101 : 0);
    const hz = r * Math.sin(angle);
    macro = fbmFlat(hx / 3.2, hz / 3.2, 2, 1);
    mottle = fbmFlat(hx / 0.6, hz / 0.6, 2, 2);
    canning = 0;
  } else {
    macro = fbmRound(u, y, circumference, 3.2, 2, 1);
    mottle = fbmRound(u, y, circumference, 0.6, 2, 2);
    // Plate distortion between the welds ("oil canning"): a few mm over a metre.
    canning = fbmRound(u, y, circumference, 1.3, 2, 3);
  }
  tone += macro * 0.06 + mottle * 0.03;
  roughness += macro * 0.36 + mottle * 0.14;
  height += canning * 0.004;

  // Distance round the shell from the crown, metres (wraps through u 0/1).
  const du = Math.abs(u - VESSEL_CROWN_U);
  const fromCrown = Math.min(du, 1 - du) * circumference;
  // The crown chalks and roughens in the sun; the underside stays glossier.
  const crown = 1 - smoothstep(0.15 * circumference, 0.3 * circumference, fromCrown);
  roughness += crown * 0.08;
  tone -= crown * 0.015;

  // Signed fraction of a turn from the crown, -0.5..0.5: its sign is the flank.
  const turn = ((((u - VESSEL_CROWN_U + 0.5) % 1) + 1) % 1) - 0.5;
  const flank = turn < 0 ? -1 : 1;

  // Weld lines: each plate-course weld round the barrel and each course's
  // longitudinal weld (on the underside), as ONE crisp line in the shell's own
  // paint, a shade darker over a low bead. The head-to-shell seams are not
  // painted here: the seam band (`VesselSeams`) stands over them, and a map
  // line beside a proud band read as a doubled, near-black ring (final4).
  let weld = 0;
  if (!onHead) {
    for (const s of courseSeams)
      weld = Math.max(
        weld,
        1 - smoothstep(VESSEL_WELD.core, VESSEL_WELD.shoulder, Math.abs(y - s))
      );
    // The longitudinal weld of the course this texel is on.
    const bounds = [-seamOffset, ...courseSeams, seamOffset];
    let course = 0;
    while (course < bounds.length - 2 && y > bounds[course + 1]) course += 1;
    const seamU = vesselLongitudinalSeamU(course);
    const dSeam = Math.min(Math.abs(u - seamU), 1 - Math.abs(u - seamU)) * circumference;
    weld = Math.max(weld, 1 - smoothstep(VESSEL_WELD.core, VESSEL_WELD.shoulder, dSeam));
  }
  tone -= weld * VESSEL_WELD.shade;
  roughness += weld * 0.12;
  height += weld * 0.0015;

  // Run-off: a few broad, straight streaks down the shell under each fitting
  // that sheds water - the crown fittings down both flanks, the ladder's shell
  // brackets down theirs. Round 4 laid six narrow wandering rivulets per
  // fitting and a 0.15 m rain field over every flank; from the tank-farm
  // camera those aliased into vertical creases and a soft diagonal smear
  // (final4 med-22, med-1830, med-06, med-19).
  const sources: { y: number; turn: number; span: number; seed: number }[] = [];
  nozzles.forEach((nozzle, n) => {
    const start = (nozzle.radius * 0.7) / circumference;
    sources.push({ y: nozzle.y, turn: -start, span: nozzle.radius, seed: n * 2 });
    sources.push({ y: nozzle.y, turn: start, span: nozzle.radius, seed: n * 2 + 1 });
  });
  (layout.flankFittings ?? []).forEach((fitting, n) => {
    const t = ((((fitting.u - VESSEL_CROWN_U + 0.5) % 1) + 1) % 1) - 0.5;
    sources.push({ y: fitting.y, turn: t, span: fitting.span, seed: 40 + n });
  });
  let streak = 0;
  if (!onHead) {
    for (const source of sources) {
      if (Math.sign(source.turn) !== flank) continue;
      const fall = (Math.abs(turn) - Math.abs(source.turn)) * circumference;
      if (fall < 0 || Math.abs(y - source.y) > source.span + 0.5) continue;
      for (let k = 0; k < 3; k += 1) {
        const centre =
          source.y + (k - 1) * source.span * 0.75 + (intHash(source.seed, k) - 0.5) * 0.1;
        const width = 0.1 + 0.12 * intHash(source.seed + 7, k);
        const length = radius * (0.45 + 0.45 * intHash(source.seed + 13, k));
        const strength = 0.55 + 0.35 * intHash(source.seed + 19, k);
        streak = Math.max(
          streak,
          (1 - smoothstep(width * 0.35, width, Math.abs(y - centre))) *
            smoothstep(0, 0.12, fall) *
            (1 - smoothstep(length * 0.35, length, fall)) *
            strength
        );
      }
    }
  }

  // Where the shell beds in a saddle: darker and rougher over the cradle's
  // wear plate and a hand's width above its horns, where water stands and
  // grime collects against the plate (the rubric's "no darker band at the
  // saddle contact").
  let cradle = 0;
  if (!onHead && layout.saddles) {
    const fromBottom = (0.5 - Math.abs(turn)) * circumference;
    const horn = layout.saddles.halfAngle * radius;
    const bed = 1 - smoothstep(horn, horn + 0.3, fromBottom);
    for (const ys of layout.saddles.ys) {
      const axial = Math.abs(y - ys) - layout.saddles.width / 2;
      cradle = Math.max(cradle, (1 - smoothstep(0.03, 0.25, axial)) * bed);
    }
  }

  // Splash and road film on the lower shell, faint: below the equator the
  // paint dulls and greys a little.
  const lower = onHead ? 0 : smoothstep(0.3, 0.46, Math.abs(turn));
  tone -= lower * 0.08;
  roughness += lower * 0.08;

  // The head: grime settles toward the knuckle and the crown of the dish
  // keeps its gloss, and the relief carries the dish's fall-off a little
  // further than the 2:1 profile alone, so in flat light (18:30) it reads as
  // a dome rather than a disc. The height is zero at the rim, so the head
  // meets the barrel's field without a step.
  if (onHead) {
    const t = r / radius;
    const knuckle = smoothstep(0.35, 1, t);
    tone -= knuckle * 0.16;
    roughness += knuckle * 0.08 - (1 - t) * 0.1;
    height += 0.1 * radius * (1 - t * t);
  }

  // Weathering in the sheen only: broad bands that follow the shell round
  // from the crown, half a metre apart along the axis (23 texels, CLAUDE.md
  // procedural rule 5), in roughness and not in albedo, so the long highlight
  // breaks into a worn satin without drawing a line.
  if (!onHead) {
    const fall = Math.abs(turn);
    // fbmRound's lattice runs 1/3 per metre along at a 3 m period; x6 makes it 0.5 m.
    const weather = fbmRound(u, y * 6, circumference, 3, 1, 4);
    const band = smoothstep(0.02, 0.06, fall) * (1 - smoothstep(0.18, 0.3, fall));
    roughness += weather * band * 0.2;
  }
  roughness += streak * 0.18 + cradle * 0.22;
  tone -= cradle * 0.2;
  const dirt = streak * 0.8 + cradle * 0.12;
  return {
    tint: [
      clamp01(tone * (1 - dirt * 0.85)),
      clamp01(tone * (1 - dirt * 0.95)),
      clamp01(tone * (1 - dirt * 1.1)),
    ],
    roughness: Math.min(0.85, Math.max(0.3, roughness)),
    height,
  };
}

export interface VesselShellMaps {
  readonly map: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
}

export const VESSEL_SHELL_SIZE = { width: 1024, height: 768 } as const;
export const VESSEL_SHELL_ANISOTROPY = 8;

/** Bake the three maps for one vessel size in one pass (cached by layout). */
export function generateVesselShellMaps(
  layout: VesselShellLayout,
  width: number = VESSEL_SHELL_SIZE.width,
  height: number = VESSEL_SHELL_SIZE.height
): VesselShellMaps {
  const key = `vessel-shell-${layout.radius}-${layout.seamOffset.toFixed(4)}-${layout.nozzles
    .map((n) => `${n.y}:${n.radius}`)
    .join(',')}-${JSON.stringify(layout.saddles ?? null)}-${(layout.flankFittings ?? [])
    .map((f) => `${f.y}:${f.u.toFixed(4)}:${f.span}`)
    .join(',')}-v2-${width}x${height}`;
  let baked: { color: Uint8Array; rough: Uint8Array; normal: Uint8Array } | null = null;
  const bake = () => {
    if (baked) return baked;
    const { at, total } = profileArcLengths(layout.profile);
    const seams = vesselCourseSeams(layout.seamOffset);
    const color = new Uint8Array(width * height * 4);
    const rough = new Uint8Array(width * height * 4);
    const heights = new Float32Array(width * height);
    let segment = 0;
    for (let row = 0; row < height; row += 1) {
      const s = ((row + 0.5) / height) * total;
      while (segment < at.length - 2 && at[segment + 1] < s) segment += 1;
      const span = at[segment + 1] - at[segment] || 1;
      const f = (s - at[segment]) / span;
      const a = layout.profile[segment];
      const b = layout.profile[segment + 1];
      const y = a.y + (b.y - a.y) * f;
      const r = a.x + (b.x - a.x) * f;
      for (let col = 0; col < width; col += 1) {
        const u = (col + 0.5) / width;
        const sample = sampleVesselShell(layout, seams, u, y, r);
        const i = (row * width + col) * 4;
        // The tint is authored linear; store it as the sRGB byte that decodes to it.
        for (let c = 0; c < 3; c += 1)
          color[i + c] = Math.round(255 * linearToSrgb(sample.tint[c]));
        color[i + 3] = 255;
        const g = Math.round(sample.roughness * 255);
        rough[i] = g;
        rough[i + 1] = g;
        rough[i + 2] = g;
        rough[i + 3] = 255;
        heights[row * width + col] = sample.height;
      }
    }
    // Normals from the height field, in metres per texel on each axis.
    const metresU = (2 * Math.PI * layout.radius) / width;
    const metresV = total / height;
    const normal = new Uint8Array(width * height * 4);
    for (let row = 0; row < height; row += 1)
      for (let col = 0; col < width; col += 1) {
        const left = heights[row * width + ((col + width - 1) % width)];
        const right = heights[row * width + ((col + 1) % width)];
        const down = heights[Math.max(0, row - 1) * width + col];
        const up = heights[Math.min(height - 1, row + 1) * width + col];
        const dx = (right - left) / (2 * metresU);
        const dy = (up - down) / (2 * metresV);
        const length = Math.hypot(dx, dy, 1);
        const i = (row * width + col) * 4;
        normal[i] = Math.round((-dx / length) * 127.5 + 127.5);
        normal[i + 1] = Math.round((-dy / length) * 127.5 + 127.5);
        normal[i + 2] = Math.round((1 / length) * 127.5 + 127.5);
        normal[i + 3] = 255;
      }
    baked = { color, rough, normal };
    return baked;
  };
  // The tank-farm camera sees the barrels obliquely: anisotropic filtering
  // keeps a course weld one line instead of a mip smear (three clamps the
  // request to the renderer's maximum).
  const filtered = (texture: THREE.DataTexture) => {
    texture.anisotropy = VESSEL_SHELL_ANISOTROPY;
    return texture;
  };
  return {
    map: getTexture(`${key}-color`, () =>
      filtered(createColorDataTexture(bake().color, width, height))
    ),
    roughnessMap: getTexture(`${key}-roughness`, () =>
      filtered(createLinearDataTexture(bake().rough, width, height))
    ),
    normalMap: getTexture(`${key}-normal`, () =>
      filtered(createLinearDataTexture(bake().normal, width, height))
    ),
  };
}

/** Linear 0-1 to the sRGB-encoded 0-1 value that decodes back to it. */
function linearToSrgb(value: number): number {
  const v = clamp01(value);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
}

/** 2:1 semi-ellipsoidal head depth as a fraction of vessel radius. */
export const VESSEL_HEAD_DEPTH = 0.5;
/** Straight flange between the head's tangent line and the seam, x radius. */
export const VESSEL_FLANGE = 0.04;
/** Head-to-shell weld bead: width and height proud of the shell, x radius. */
export const VESSEL_BEAD = { width: 0.035, height: 0.012 } as const;
const VESSEL_HEAD_STEPS = 12;

/** Axial distance of each head-to-shell seam from the vessel's centre. */
export function vesselSeamOffset(radius: number, length: number): number {
  return length / 2 + radius - VESSEL_HEAD_DEPTH * radius - VESSEL_FLANGE * radius;
}

/** Lathe profile, pole to pole along +y, as (radius, y). */
export function vesselProfile(radius: number, length: number): THREE.Vector2[] {
  const half = length / 2 + radius;
  const depth = VESSEL_HEAD_DEPTH * radius;
  const seam = vesselSeamOffset(radius, length);
  const bead = VESSEL_BEAD.width * radius;
  const proud = radius * (1 + VESSEL_BEAD.height);
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= VESSEL_HEAD_STEPS; i += 1) {
    const t = (i / VESSEL_HEAD_STEPS) * (Math.PI / 2);
    points.push(new THREE.Vector2(radius * Math.sin(t), -half + depth * (1 - Math.cos(t))));
  }
  const beadAt = (y: number) => {
    points.push(new THREE.Vector2(radius, y - bead / 2));
    points.push(new THREE.Vector2(proud, y - bead / 4));
    points.push(new THREE.Vector2(proud, y + bead / 4));
    points.push(new THREE.Vector2(radius, y + bead / 2));
  };
  beadAt(-seam);
  beadAt(seam);
  for (let i = VESSEL_HEAD_STEPS; i >= 0; i -= 1) {
    const t = (i / VESSEL_HEAD_STEPS) * (Math.PI / 2);
    points.push(new THREE.Vector2(radius * Math.sin(t), half - depth * (1 - Math.cos(t))));
  }
  return points;
}

/**
 * Pure-TS storage-tank shell layout in lathe coordinates so startup texture
 * bake workers can pre-bake the 1024 x 768 tank-farm shell maps off-thread.
 * Matches `utilityTankNozzles`, `VESSEL_SADDLE`, and `utilityLadderLayout`
 * in `src/components/exterior/utilityVesselDetails.tsx`.
 */
export function storageTankShellLayout(radius: number, length: number): VesselShellLayout {
  const ladderMountFractions = [-0.6, 0, 0.6] as const;
  return {
    radius,
    profile: vesselProfile(radius, length),
    seamOffset: vesselSeamOffset(radius, length),
    nozzles: [
      { y: 1, radius: 0.39 },
      { y: -length / 4, radius: 0.23 },
    ],
    saddles: {
      ys: [-length / 3, length / 3],
      width: 0.62,
      halfAngle: Math.PI / 3 + 0.1,
    },
    flankFittings: ladderMountFractions.map((t) => {
      const dy = radius * t;
      const dz = -radius * Math.sqrt(Math.max(0.04, 1 - t * t));
      return {
        y: 0,
        u: (Math.atan2(dy, dz) / (2 * Math.PI) + 1) % 1,
        span: 0.3,
      };
    }),
  };
}
