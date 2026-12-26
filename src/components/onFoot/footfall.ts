/**
 * The player's own footfalls (art entry H2): a heel, then the ball of the foot,
 * on what is under them. Quiet, below the machines; on the master bus, so the
 * volume, the mute and a hidden tab all hold.
 *
 * Each floor has five steps, rendered once from a seed the first time it is
 * walked on and taken in turn, so no two in a row are alike and none is chance.
 */
import { pathSection } from '../../constants/stepFreePaths';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { audioManager } from '../../utils/audioManager';
import { isInsideHall } from '../../utils/walkingPace';
import { MILLOS_TERRAIN_REGIONS, signedDistanceToShape } from '../terrain/splatMapGenerator';
import { TerrainChannel } from '../terrain/terrainTypes';

export type Floor = 'concrete' | 'steel' | 'stone' | 'grass' | 'gravel';

/** The village's own paving, which the terrain's map leaves to it. */
const VILLAGE_PAVED = 17;
const BY_PRIORITY = [...MILLOS_TERRAIN_REGIONS].sort(
  (a, b) => (b.priority ?? 0) - (a.priority ?? 0)
);

/** What somebody's boots are on at (x, z), their soles `height` up. */
export function floorUnder(x: number, z: number, height: number): Floor {
  if (isInsideHall(x, z)) return height > 0.5 ? 'steel' : 'concrete';
  if (pathSection(x, z)) return 'stone';
  const [vx, , vz] = SITE_LAYOUT.landmarks.village.position;
  if (Math.hypot(x - vx, z - vz) < VILLAGE_PAVED) return 'stone';
  for (const { channel, shape, worn } of BY_PRIORITY)
    if (signedDistanceToShape(x, z, worn ?? shape) < 0)
      return channel === TerrainChannel.DIRT
        ? 'gravel'
        : channel === TerrainChannel.GRASS
          ? 'grass'
          : 'stone';
  return 'grass';
}

interface Voice {
  /** The boot's own weight: pitch, seconds to fade, level. */
  thud: readonly [hz: number, fade: number, level: number];
  /** The sole on the surface: how bright (0 to 1), seconds to fade, level. */
  scuff: readonly [bright: number, fade: number, level: number];
  /** What rings under it. */
  ring: readonly (readonly [hz: number, fade: number, level: number])[];
  /** Small contacts as the heel settles. The sole stirs up half as many. */
  grains: number;
}
const VOICES: Record<Floor, Voice> = {
  concrete: {
    thud: [92, 0.034, 0.62],
    scuff: [0.42, 0.017, 0.3],
    ring: [[410, 0.012, 0.12]],
    grains: 0,
  },
  steel: {
    thud: [118, 0.04, 0.45],
    scuff: [0.55, 0.012, 0.22],
    ring: [
      [289, 0.095, 0.12],
      [391, 0.068, 0.09],
      [727, 0.06, 0.1],
      [1263, 0.035, 0.065],
      [2217, 0.021, 0.04],
    ],
    grains: 0,
  },
  stone: {
    thud: [101, 0.03, 0.55],
    scuff: [0.5, 0.022, 0.32],
    ring: [[520, 0.009, 0.1]],
    grains: 3,
  },
  grass: { thud: [70, 0.04, 0.48], scuff: [0.12, 0.06, 0.55], ring: [], grains: 9 },
  gravel: { thud: [82, 0.036, 0.4], scuff: [0.4, 0.05, 0.2], ring: [], grains: 24 },
};
const RATE = 24000;
const SECONDS = 0.34;
const VARIANTS = 5;

/** One step on one floor, -1 to 1. */
export function footfallWave(floor: Floor, variant: number): Float32Array {
  const { thud, scuff, ring, grains } = VOICES[floor];
  const samples = new Float32Array(Math.round(RATE * SECONDS));
  let seed = (0x51f15e ^ (variant * 7919 + floor.length * 104729 + floor.charCodeAt(1))) >>> 0;
  const chance = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // The heel, then the ball of the foot, a little later and softer.
  const pitch = 0.94 + chance() * 0.12;
  const strikes = [
    { at: 0.004, level: 0.85 + chance() * 0.15 },
    { at: 0.088 + chance() * 0.022, level: 0.34 + chance() * 0.16 },
  ];
  // The plate stays put as the boot changes pitch. Different landing points
  // bring out different modes, with a little of the heel still ringing at toe-down.
  const modes = ring.map(([hz, fade, loud]) => ({
    hz: floor === 'steel' ? hz : hz * pitch,
    fade,
    loud: loud * (0.86 + chance() * 0.28),
  }));
  const damp = floor === 'grass';
  for (const [index, { at, level }] of strikes.entries()) {
    const sole = index === 1;
    const start = Math.ceil(at * RATE);
    const weight = thud[0] * pitch * (sole ? 0.85 : 1);
    const rise = damp ? 280 : sole ? 640 : 1800;
    let soft = 0;
    let body = 0;
    for (let i = start; i < samples.length; i += 1) {
      const t = i / RATE - at;
      const white = chance() * 2 - 1;
      soft += (white - soft) * (0.06 + scuff[0] * 0.6);
      body += (soft - body) * 0.085;
      // A brief compression of the boot, then a lower, rougher thump.
      const phase = 2 * Math.PI * weight * (t + 0.003 * (1 - Math.exp(-125 * t)));
      let hit = thud[2] * (0.98 * Math.sin(phase) + body * 0.85) * Math.exp(-t / thud[1]);
      const rub = sole ? 1.45 * scuff[1] : scuff[1];
      hit += scuff[2] * (soft - body * 0.6) * Math.exp(-t / rub) * (sole ? 1.55 : 1);
      for (const mode of modes)
        hit += mode.loud * Math.sin(2 * Math.PI * mode.hz * t) * Math.exp(-t / mode.fade);
      samples[i] += hit * (1 - Math.exp(-t * rise)) * level;
    }

    // Scatter individual grit clicks under pressure. In grass the blades
    // brush together in slower overlapping swishes with no hard click.
    const count = Math.ceil(grains * (sole ? 0.5 : 1));
    for (let g = 0; g < count; g += 1) {
      const offset = chance() ** 2 * (sole ? 0.105 : 0.085);
      const first = start + Math.round(offset * RATE);
      const duration = Math.round(
        RATE * (damp ? 0.025 + chance() * 0.04 : 0.003 + chance() * 0.01)
      );
      const gain = level * (0.3 + chance() * 0.7) * (damp ? 0.15 : 0.36);
      const hz = 850 + chance() * 3000;
      let rustle = 0;
      for (let j = 0; j < duration && first + j < samples.length; j += 1) {
        const age = j / duration;
        rustle += (chance() * 2 - 1 - rustle) * (damp ? 0.26 : 0.64);
        const click = damp ? 0 : Math.sin((2 * Math.PI * hz * j) / RATE) * 0.45;
        const envelope = damp ? Math.sin(Math.PI * age) : (1 - age) ** 3;
        samples[first + j] += gain * (rustle + click) * envelope;
      }
    }
  }
  let peak = 0.95;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  for (let i = 0; i < samples.length; i += 1) {
    const tail = Math.min(1, (samples.length - 1 - i) / 400);
    samples[i] *= (0.95 / peak) * tail;
  }
  return samples;
}

/** At a walk, on the master bus. */
const LEVEL = 0.05;
const buffers = new WeakMap<BaseAudioContext, Partial<Record<Floor, AudioBuffer[]>>>();
let taken = 0;

/** One foot comes down: `side` 0 left, 1 right; `speed` m/s. */
export function playFootfall(floor: Floor, side: 0 | 1, speed: number): void {
  if (audioManager.muted) return;
  const ctx = audioManager.getAudioContext();
  const out = audioManager.getAnalyzerMasterGain();
  if (!ctx || !out || ctx.state !== 'running') return;
  let kept = buffers.get(ctx);
  if (!kept) buffers.set(ctx, (kept = {}));
  const steps = (kept[floor] ??= Array.from({ length: VARIANTS }, (_, variant) => {
    const wave = footfallWave(floor, variant);
    const buffer = ctx.createBuffer(1, wave.length, RATE);
    buffer.getChannelData(0).set(wave);
    return buffer;
  }));
  const source = ctx.createBufferSource();
  source.buffer = steps[taken++ % VARIANTS];
  const gain = ctx.createGain();
  gain.gain.value = LEVEL * Math.min(1.5, 0.55 + speed * 0.32);
  const pan = ctx.createStereoPanner?.();
  if (pan) {
    pan.pan.value = side ? 0.14 : -0.14;
    source.connect(gain).connect(pan).connect(out);
  } else source.connect(gain).connect(out);
  source.onended = () => {
    source.disconnect();
    gain.disconnect();
    pan?.disconnect();
  };
  source.start();
}
