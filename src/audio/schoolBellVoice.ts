/**
 * The school bell's voice: a synthesised bronze strike.
 *
 * A cast bell does not ring a harmonic series. Its tuned partials are the hum
 * (an octave below the strike note), the prime, a minor-third tierce, a quint
 * and the nominal an octave above the prime, each decaying at its own rate:
 * the high partials die within a couple of seconds and the hum carries on long
 * after. Hum and prime are each a slightly detuned pair, which gives the slow
 * beat ("warble") of a real casting that is never perfectly round. A short
 * band-passed noise burst is the clapper's strike.
 *
 * It plays on audioManager's shared context into its master gain, as
 * critterAudio does, so the master volume, mute and hidden-tab silence all
 * apply. Muted, it creates no nodes at all. Distance is the caller's: the
 * level falls off as an inverse distance past `SCHOOL_BELL_REF_DISTANCE`, with
 * a floor so that a bell the player has just clicked from the far orbit camera
 * is still heard, quietly.
 */
import { audioManager } from '../utils/audioManager';

/** Strike note (the prime), Hz: E4, a small school bell's voice. */
export const SCHOOL_BELL_PRIME_HZ = 330;

export interface BellPartial {
  name: string;
  /** Frequency as a multiple of the prime. */
  ratio: number;
  /** Peak level relative to the strike. */
  gain: number;
  /** Seconds from the strike to -80 dB. */
  decay: number;
  /** Detune of the beating pair, as a fraction of the frequency; 0 for one oscillator. */
  beat: number;
}

export const SCHOOL_BELL_PARTIALS: readonly BellPartial[] = [
  { name: 'hum', ratio: 0.5, gain: 0.3, decay: 7.5, beat: 0.0022 },
  { name: 'prime', ratio: 1, gain: 0.24, decay: 5, beat: 0.0014 },
  { name: 'tierce', ratio: 1.2, gain: 0.28, decay: 3.6, beat: 0 },
  { name: 'quint', ratio: 1.5, gain: 0.1, decay: 2.6, beat: 0 },
  { name: 'nominal', ratio: 2, gain: 0.22, decay: 2.2, beat: 0 },
  { name: 'superquint', ratio: 3.01, gain: 0.07, decay: 1.2, beat: 0 },
  { name: 'octave nominal', ratio: 4.03, gain: 0.04, decay: 0.8, beat: 0 },
];

/** Full level inside this distance, m. */
export const SCHOOL_BELL_REF_DISTANCE = 14;
/** Overall level at or inside the reference distance. */
export const SCHOOL_BELL_LEVEL = 0.14;
/** The farthest listener still hears this fraction of the full level. */
export const SCHOOL_BELL_LEVEL_FLOOR = 0.15;

/** Level for a listener `distance` metres from the bell. */
export function schoolBellLevel(distance: number): number {
  const d = Number.isFinite(distance) ? Math.max(0, distance) : SCHOOL_BELL_REF_DISTANCE;
  const rolloff = SCHOOL_BELL_REF_DISTANCE / Math.max(SCHOOL_BELL_REF_DISTANCE, d);
  return SCHOOL_BELL_LEVEL * Math.max(SCHOOL_BELL_LEVEL_FLOOR, rolloff);
}

const SILENT = 0.0001;

/** Beyond this the bell rung by itself is not heard at all (ART F8), m. */
export const SCHOOL_BELL_EARSHOT = 160;

/**
 * Level when the school rings its own bell: nobody asked for it, so it has no
 * floor, and fades to nothing at the edge of the village.
 */
export function schoolBellOwnLevel(distance: number): number {
  if (!Number.isFinite(distance) || distance >= SCHOOL_BELL_EARSHOT) return 0;
  const rolloff = SCHOOL_BELL_REF_DISTANCE / Math.max(SCHOOL_BELL_REF_DISTANCE, distance);
  return SCHOOL_BELL_LEVEL * 0.7 * rolloff * (1 - distance / SCHOOL_BELL_EARSHOT);
}

/**
 * Strike the bell once. `pan` is -1 (left) to 1 (right) from the listener.
 * `byItself`: rung by the school day, not by the player.
 * Returns false, creating nothing, when muted or before audio exists.
 */
export function playSchoolBell({
  distance,
  pan = 0,
  byItself = false,
}: {
  distance: number;
  pan?: number;
  byItself?: boolean;
}): boolean {
  if (audioManager.muted) return false;
  const level = byItself ? schoolBellOwnLevel(distance) : schoolBellLevel(distance);
  if (level <= 0) return false;
  // A click or key activation is a gesture, so it may resume audio.
  if (!byItself) void audioManager.resume().catch(() => undefined);
  if (byItself && audioManager.getAudioContext()?.state !== 'running') return false;
  return strikeBell({ level, pan });
}

/**
 * One stroke on a cast bell. `prime` is its strike note, Hz; a larger bell also
 * rings longer, `ring` times as long as the school's (the mill's bell, ART F9).
 * Returns false, creating nothing, when muted or before audio exists.
 */
export function strikeBell({
  level,
  pan = 0,
  prime = SCHOOL_BELL_PRIME_HZ,
  ring = 1,
}: {
  level: number;
  pan?: number;
  prime?: number;
  ring?: number;
}): boolean {
  if (audioManager.muted || !(level > 0)) return false;
  const ctx = audioManager.getAudioContext();
  const out = audioManager.getAnalyzerMasterGain();
  if (!ctx || !out || ctx.state === 'closed' || !Number.isFinite(ctx.currentTime)) return false;

  const safeDisconnect = (node: AudioNode | null | undefined): void => {
    try {
      node?.disconnect();
    } catch {
      /* already disconnected */
    }
  };

  const createdNodes: AudioNode[] = [];
  const track = <T extends AudioNode>(node: T): T => {
    createdNodes.push(node);
    return node;
  };

  try {
    const t = ctx.currentTime + 0.005;
    const bus = track(ctx.createGain());
    bus.gain.setValueAtTime(level, t);
    const panner =
      typeof ctx.createStereoPanner === 'function' ? track(ctx.createStereoPanner()) : null;
    if (panner) {
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, Number.isFinite(pan) ? pan : 0)), t);
      bus.connect(panner);
      panner.connect(out);
    } else {
      bus.connect(out);
    }

    let last: AudioScheduledSourceNode | null = null;
    let lastEnd = 0;
    for (const partial of SCHOOL_BELL_PARTIALS) {
      const frequency = prime * partial.ratio;
      const decay = partial.decay * ring;
      const detunes = partial.beat > 0 ? [-partial.beat / 2, partial.beat / 2] : [0];
      for (const detune of detunes) {
        const osc = track(ctx.createOscillator());
        const gain = track(ctx.createGain());
        osc.type = 'sine';
        osc.frequency.setValueAtTime(frequency * (1 + detune), t);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(partial.gain / detunes.length, t + 0.004);
        gain.gain.exponentialRampToValueAtTime(SILENT, t + decay);
        osc.connect(gain);
        gain.connect(bus);
        const end = t + decay + 0.05;
        osc.start(t);
        osc.stop(end);
        osc.onended = () => {
          safeDisconnect(osc);
          safeDisconnect(gain);
        };
        if (end > lastEnd) {
          lastEnd = end;
          last = osc;
        }
      }
    }

    // The clapper's strike: 25 ms of noise through a band around the nominal.
    const sampleRate =
      Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 44100;
    const samples = Math.max(1, Math.floor(sampleRate * 0.025));
    const buffer = ctx.createBuffer(1, samples, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < samples; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / samples);
    const strike = track(ctx.createBufferSource());
    const band = track(ctx.createBiquadFilter());
    const strikeGain = track(ctx.createGain());
    strike.buffer = buffer;
    band.type = 'bandpass';
    band.frequency.setValueAtTime(prime * 4, t);
    band.Q.setValueAtTime(1.2, t);
    strikeGain.gain.setValueAtTime(0.35, t);
    strike.connect(band);
    band.connect(strikeGain);
    strikeGain.connect(bus);
    strike.start(t);
    strike.onended = () => {
      safeDisconnect(strike);
      safeDisconnect(band);
      safeDisconnect(strikeGain);
    };

    if (last) {
      const previous = last.onended;
      last.onended = (event) => {
        if (typeof previous === 'function') previous.call(last!, event);
        safeDisconnect(bus);
        safeDisconnect(panner);
      };
    }
    return true;
  } catch {
    for (const node of createdNodes) safeDisconnect(node);
    return false;
  }
}
