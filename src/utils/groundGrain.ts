/**
 * THE GROUND BY YOUR FEET (art entry D13): the stone chips in tarmac and the
 * pores and sand of poured concrete, drawn only where a pixel is small enough to
 * hold them.
 *
 * The tiled maps carry detail down to about 6 mm a texel, so at eye height the
 * nearest metre was a blur. This adds the last octave as arithmetic: no texture
 * read, no draw, sampled in world metres so nothing swims or repeats. It works
 * on the tone, the sheen and the slope together, because a chip that is only a
 * colour reads as print.
 *
 * It cannot shimmer: every feature is faded by the pixel's own footprint on the
 * ground before it reaches two pixels across, and each fades to the mean it was
 * varying about, so the ground's colour does not move as it goes. Working if
 * single chips show in the nearest metre and nothing sparkles while walking.
 *
 * `groundGrainAt` is the same arithmetic in TypeScript, line for line, for the
 * tests (its means, its fades) and for looking at the pattern without a GPU.
 */
import type * as THREE from 'three';

/** What a surface's grain is; carried in `uSurfFibre.z`, whose 1 means ploughed earth. */
export const GROUND_GRAIN = { none: 0, tarmac: 2, concrete: 3 } as const;
export type GroundGrainKind = (typeof GROUND_GRAIN)[keyof typeof GROUND_GRAIN];

/** `Texture.userData` key by which a tarmac map asks for its chips. Clones carry it. */
export const TARMAC_GRAIN_KEY = 'millosTarmacGrain';

/**
 * How much of the grain is drawn, one object shared by every ground material:
 * 0 with D13 off and on Low, where the shader skips it whole. `GroundFine.tsx`
 * sets it.
 */
export const GROUND_GRAIN_STRENGTH = { value: 0 };

/** The grain a treated ground surface takes, from its profile and its albedo map. */
export function groundGrainKind(material: THREE.Material, profile: string): GroundGrainKind {
  if (profile === 'exteriorSlab') return GROUND_GRAIN.concrete;
  return (material as THREE.MeshStandardMaterial).map?.userData?.[TARMAC_GRAIN_KEY]
    ? GROUND_GRAIN.tarmac
    : GROUND_GRAIN.none;
}

/** Feature sizes in metres, and the pixel footprints between which each fades out. */
export const GRAIN = {
  /** Mean spacing of the chips in a tarmac's face. */
  chip: 0.0135,
  chipFade: [0.0022, 0.0066],
  /** Clots of light and dark stone: what the chips leave behind as they go. */
  clot: 0.019,
  clotFade: [0.0045, 0.0094],
  /** The odd pale flint standing proud, one cell in four. */
  flint: 0.062,
  flintFade: [0.005, 0.013],
  /** Spacing of the gravel a concrete's worn skin lets through. */
  gravel: 0.0122,
  gravelFade: [0.0022, 0.006],
  /** Blowholes in concrete. */
  pore: 0.043,
  poreFade: [0.003, 0.0066],
  /** The sand in its skin. */
  sand: 0.0042,
  sandFade: [0.0011, 0.0022],
} as const;

/** How much of the ground each scattered feature covers, so its tone averages out. */
const FLINT_MEAN = 0.0048;
const GRAVEL_MEAN = -0.0152;
const TAN_MEAN = 0.179;
const PORE_MEAN = 0.0064;

const num = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value));

/**
 * `millosGroundGrain( metres, kind, pixel footprint in metres, ... )`: a tone to
 * multiply the albedo by, a change of roughness, and the slope of the surface
 * (dh/dx, dh/dz). Outputs already faded. Takes no derivatives, so it may sit in
 * a branch.
 */
export const GROUND_GRAIN_GLSL = /* glsl */ `
uniform float uGroundGrain;
vec2 grainHash( vec2 c ) {
  // Cells wrap at 1024, so the hash keeps its precision far from the origin.
  vec3 q = fract( mod( c, 1024.0 ).xyx * vec3( 0.1031, 0.1030, 0.0973 ) );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.xx + q.yz ) * q.zy );
}
float grainNoise( vec2 p ) {
  vec2 c = floor( p );
  vec2 f = p - c;
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( grainHash( c ).x, grainHash( c + vec2( 1.0, 0.0 ) ).x, f.x ),
    mix( grainHash( c + vec2( 0.0, 1.0 ) ).x, grainHash( c + vec2( 1.0, 1.0 ) ).x, f.x ),
    f.y
  );
}
// Nearest chip: xy from its middle to here, z its face (1) or the gap (0), w its number.
vec4 grainChip( vec2 q ) {
  vec2 cell = floor( q );
  vec2 best = vec2( 0.0 );
  float near = 9.0;
  float next = 9.0;
  float id = 0.0;
  for ( int j = -1; j <= 1; j ++ ) {
    for ( int i = -1; i <= 1; i ++ ) {
      vec2 c = cell + vec2( float( i ), float( j ) );
      vec2 h = grainHash( c );
      vec2 to = q - c - 0.02 - 0.96 * h;
      float d = dot( to, to );
      if ( d < near ) {
        next = near;
        near = d;
        best = to;
        id = fract( h.x * 71.3 + h.y * 33.7 );
      } else if ( d < next ) {
        next = d;
      }
    }
  }
  return vec4( best, smoothstep( 0.05, 0.26, sqrt( next ) - sqrt( near ) ), id );
}
void millosGroundGrain( vec2 p, float kind, float px, out vec3 tint, out float rough, out vec2 slope ) {
  tint = vec3( 1.0 );
  rough = 0.0;
  slope = vec2( 0.0 );
  float clots = 1.0 - smoothstep( ${num(GRAIN.clotFade[0])}, ${num(GRAIN.clotFade[1])}, px );
  float clot = clots > 0.0 ? ( grainNoise( p / ${num(GRAIN.clot)} + 5.0 ) - 0.5 ) * clots : 0.0;
  if ( kind < 2.5 ) {
    tint += 0.5 * clot;
    float keep = 1.0 - smoothstep( ${num(GRAIN.chipFade[0])}, ${num(GRAIN.chipFade[1])}, px );
    if ( keep > 0.0 ) {
      vec4 chip = grainChip( p / ${num(GRAIN.chip)} );
      // Where tyres have rubbed the binder off, the stones stand clear; where it
      // still lies over them they only just show.
      float worn = 0.45 + 0.75 * smoothstep( 0.25, 0.75, grainNoise( p * 1.7 + 31.0 ) );
      float stone = 0.62 + 0.95 * chip.w * chip.w + 0.32 * step( 0.9, chip.w );
      float tone = mix( 0.6, stone, chip.z ) - 0.8405;
      vec3 warm = mix( vec3( 1.0 ), vec3( 1.06, 1.0, 0.9 ), step( 0.55, chip.w ) * chip.z );
      tint += ( tone * worn * warm + ( warm - 1.0 ) * 0.4 - vec3( 0.0123, 0.0, -0.0217 ) ) * keep;
      rough += ( 0.05 - 0.16 * chip.z * chip.w ) * worn * keep;
      slope -= chip.xy * ( 0.75 * chip.z * worn * keep );
    }
    float far = 1.0 - smoothstep( ${num(GRAIN.flintFade[0])}, ${num(GRAIN.flintFade[1])}, px );
    if ( far > 0.0 ) {
      vec2 q = p / ${num(GRAIN.flint)};
      vec2 c = floor( q );
      vec2 h = grainHash( c + 57.0 );
      vec2 k = fract( h * vec2( 41.7, 17.3 ) );
      vec2 to = q - c - 0.2 - 0.6 * vec2( h.y, k.x );
      float size = 0.06 + 0.12 * k.y;
      float flint = step( h.x, 0.25 ) * ( 0.2 + 3.2 * h.x )
        * ( 1.0 - smoothstep( size * 0.8, size, length( to * vec2( 1.0, 1.25 ) ) ) );
      tint += vec3( 0.66, 0.62, 0.54 ) * ( flint - ${num(FLINT_MEAN)} ) * far;
      rough -= 0.12 * flint * far;
      slope -= to * ( 2.2 * flint * far );
    }
    return;
  }
  // CONCRETE: a trowelled skin worn to its gravel, thinly nearly everywhere and
  // bare in patches, with blowholes where the skin still holds.
  tint += 0.2 * clot;
  float keep = 1.0 - smoothstep( ${num(GRAIN.gravelFade[0])}, ${num(GRAIN.gravelFade[1])}, px );
  float open = 1.0 - smoothstep( ${num(GRAIN.poreFade[0])}, ${num(GRAIN.poreFade[1])}, px );
  if ( open > 0.0 ) {
    float bare = 0.28 + 0.72 * smoothstep( 0.42, 0.72, grainNoise( p * 1.15 + 11.0 ) );
    if ( keep > 0.0 ) {
      // Every other cell is a stone; the cement lies flush between them.
      vec4 gravel = grainChip( p / ${num(GRAIN.gravel)} );
      float stone = step( 0.5, gravel.w );
      float id = gravel.w * 2.0 - 1.0;
      float tone = stone * mix( -0.2, 0.6 * id - 0.24, gravel.z ) - ${num(GRAVEL_MEAN)};
      vec3 warm = vec3( 0.06, 0.0, -0.1 ) * ( stone * gravel.z * step( 0.45, id ) - ${num(TAN_MEAN)} );
      tint += ( tone + warm ) * bare * keep;
      rough += ( 0.03 - 0.12 * stone * gravel.z ) * bare * keep;
      slope -= gravel.xy * ( 0.6 * stone * gravel.z * bare * keep );
    }
    vec2 q = p / ${num(GRAIN.pore)};
    vec2 c = floor( q );
    vec2 h = grainHash( c + 13.0 );
    vec2 k = fract( h * vec2( 41.7, 17.3 ) );
    vec2 to = q - c - 0.2 - 0.6 * vec2( h.y, k.x );
    float size = 0.035 + 0.13 * k.y * k.y;
    float pore = step( h.x, 0.42 ) * ( 1.0 - smoothstep( size * 0.6, size, length( to ) ) );
    tint -= 0.6 * ( pore - ${num(PORE_MEAN)} ) * open;
    rough += 0.06 * pore * open;
    slope += to * ( 3.4 * pore * open );
    float sand = 1.0 - smoothstep( ${num(GRAIN.sandFade[0])}, ${num(GRAIN.sandFade[1])}, px );
    if ( sand > 0.0 ) {
      float speck = grainNoise( p / ${num(GRAIN.sand)} ) - 0.5;
      tint += 0.42 * speck * ( 1.0 - 0.6 * bare ) * sand;
      rough += 0.08 * speck * sand;
    }
  }
}
`;

// ---------------------------------------------------------------------------
// The same arithmetic in TypeScript.
// ---------------------------------------------------------------------------

const fract = (v: number) => v - Math.floor(v);
const mod = (a: number, b: number) => a - b * Math.floor(a / b);
const step = (edge: number, v: number) => (v < edge ? 0 : 1);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function hash(cx: number, cy: number): [number, number] {
  let x = fract(mod(cx, 1024) * 0.1031);
  let y = fract(mod(cy, 1024) * 0.103);
  let z = fract(mod(cx, 1024) * 0.0973);
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  x += d;
  y += d;
  z += d;
  return [fract((x + y) * z), fract((x + z) * y)];
}

function noise(x: number, y: number): number {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const fx = smooth(0, 1, x - cx);
  const fy = smooth(0, 1, y - cy);
  return mix(
    mix(hash(cx, cy)[0], hash(cx + 1, cy)[0], fx),
    mix(hash(cx, cy + 1)[0], hash(cx + 1, cy + 1)[0], fx),
    fy
  );
}

function chipAt(qx: number, qy: number): [number, number, number, number] {
  const cx = Math.floor(qx);
  const cy = Math.floor(qy);
  let bx = 0;
  let by = 0;
  let near = 9;
  let next = 9;
  let id = 0;
  for (let j = -1; j <= 1; j += 1)
    for (let i = -1; i <= 1; i += 1) {
      const [h0, h1] = hash(cx + i, cy + j);
      const tx = qx - cx - i - 0.02 - 0.96 * h0;
      const ty = qy - cy - j - 0.02 - 0.96 * h1;
      const d = tx * tx + ty * ty;
      if (d < near) {
        next = near;
        near = d;
        bx = tx;
        by = ty;
        id = fract(h0 * 71.3 + h1 * 33.7);
      } else if (d < next) next = d;
    }
  return [bx, by, smooth(0.05, 0.26, Math.sqrt(next) - Math.sqrt(near)), id];
}

/** The one spot a cell may hold: metres-in-cells from its middle, its number, its size. */
function spotAt(qx: number, qz: number, seed: number): [number, number, number, number] {
  const cx = Math.floor(qx);
  const cz = Math.floor(qz);
  const [h0, h1] = hash(cx + seed, cz + seed);
  return [qx - cx - 0.2 - 0.6 * h1, qz - cz - 0.2 - 0.6 * fract(h0 * 41.7), h0, fract(h1 * 17.3)];
}

export interface GroundGrainSample {
  readonly tint: [number, number, number];
  readonly rough: number;
  readonly slope: [number, number];
}

/** What `millosGroundGrain` answers at a point, for a pixel `px` metres wide. */
export function groundGrainAt(
  x: number,
  z: number,
  kind: GroundGrainKind,
  px: number
): GroundGrainSample {
  const tint: [number, number, number] = [1, 1, 1];
  let rough = 0;
  let sx = 0;
  let sz = 0;
  const add = (v: number) => {
    tint[0] += v;
    tint[1] += v;
    tint[2] += v;
  };
  if (kind === GROUND_GRAIN.none) return { tint, rough, slope: [0, 0] };
  const clots = 1 - smooth(GRAIN.clotFade[0], GRAIN.clotFade[1], px);
  const clot = clots > 0 ? (noise(x / GRAIN.clot + 5, z / GRAIN.clot + 5) - 0.5) * clots : 0;
  if (kind < 2.5) {
    add(0.5 * clot);
    const keep = 1 - smooth(GRAIN.chipFade[0], GRAIN.chipFade[1], px);
    if (keep > 0) {
      const [cx, cz, face, id] = chipAt(x / GRAIN.chip, z / GRAIN.chip);
      const worn = 0.45 + 0.75 * smooth(0.25, 0.75, noise(x * 1.7 + 31, z * 1.7 + 31));
      const stone = 0.62 + 0.95 * id * id + 0.32 * step(0.9, id);
      const tone = mix(0.6, stone, face) - 0.8405;
      const warm = step(0.55, id) * face;
      [0.06, 0, -0.1].forEach((shift, k) => {
        const cast = 1 + shift * warm;
        tint[k] += (tone * worn * cast + (cast - 1) * 0.4 - [0.0123, 0, -0.0217][k]) * keep;
      });
      rough += (0.05 - 0.16 * face * id) * worn * keep;
      sx -= cx * 0.75 * face * worn * keep;
      sz -= cz * 0.75 * face * worn * keep;
    }
    const far = 1 - smooth(GRAIN.flintFade[0], GRAIN.flintFade[1], px);
    if (far > 0) {
      const [tx, tz, h0, k1] = spotAt(x / GRAIN.flint, z / GRAIN.flint, 57);
      const size = 0.06 + 0.12 * k1;
      const flint =
        step(h0, 0.25) *
        (0.2 + 3.2 * h0) *
        (1 - smooth(size * 0.8, size, Math.hypot(tx, tz * 1.25)));
      [0.66, 0.62, 0.54].forEach((c, k) => {
        tint[k] += c * (flint - FLINT_MEAN) * far;
      });
      rough -= 0.12 * flint * far;
      sx -= tx * 2.2 * flint * far;
      sz -= tz * 2.2 * flint * far;
    }
    return { tint, rough, slope: [sx, sz] };
  }
  add(0.2 * clot);
  const keep = 1 - smooth(GRAIN.gravelFade[0], GRAIN.gravelFade[1], px);
  const open = 1 - smooth(GRAIN.poreFade[0], GRAIN.poreFade[1], px);
  if (open > 0) {
    const bare = 0.28 + 0.72 * smooth(0.42, 0.72, noise(x * 1.15 + 11, z * 1.15 + 11));
    if (keep > 0) {
      const [gx, gz, face, w] = chipAt(x / GRAIN.gravel, z / GRAIN.gravel);
      const stone = step(0.5, w);
      const id = w * 2 - 1;
      const tone = stone * mix(-0.2, 0.6 * id - 0.24, face) - GRAVEL_MEAN;
      const tan = stone * face * step(0.45, id) - TAN_MEAN;
      [0.06, 0, -0.1].forEach((shift, k) => {
        tint[k] += (tone + shift * tan) * bare * keep;
      });
      rough += (0.03 - 0.12 * stone * face) * bare * keep;
      sx -= gx * 0.6 * stone * face * bare * keep;
      sz -= gz * 0.6 * stone * face * bare * keep;
    }
    const [tx, tz, h0, k1] = spotAt(x / GRAIN.pore, z / GRAIN.pore, 13);
    const size = 0.035 + 0.13 * k1 * k1;
    const pore = step(h0, 0.42) * (1 - smooth(size * 0.6, size, Math.hypot(tx, tz)));
    add(-0.6 * (pore - PORE_MEAN) * open);
    rough += 0.06 * pore * open;
    sx += tx * 3.4 * pore * open;
    sz += tz * 3.4 * pore * open;
    const sand = 1 - smooth(GRAIN.sandFade[0], GRAIN.sandFade[1], px);
    if (sand > 0) {
      const speck = noise(x / GRAIN.sand, z / GRAIN.sand) - 0.5;
      add(0.42 * speck * (1 - 0.6 * bare) * sand);
      rough += 0.08 * speck * sand;
    }
  }
  return { tint, rough, slope: [sx, sz] };
}
