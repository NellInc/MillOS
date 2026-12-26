// Original Sound recordings, edited for MillOS. One same-origin download per bed,
// two cue sheets for the small impacts and calls. The build reads this list too.
const asset = (path: string) => import.meta.env.BASE_URL + path;
export const effects = {
  work: { file: asset('audio/effects/work.mp3') },
  rolls: { file: asset('audio/effects/rolls.mp3') },
  sieve: { file: asset('audio/effects/sieve.mp3') },
  packer: { file: asset('audio/effects/packer.mp3') },
  belt: { file: asset('audio/effects/belt.mp3') },
  wheat: { file: asset('audio/effects/wheat.mp3') },
  diesel: { file: asset('audio/effects/diesel.mp3') },
  lift: { file: asset('audio/effects/lift.mp3') },
  animals: { file: asset('audio/effects/animals.mp3') },
  hedge: { file: asset('audio/effects/hedge.mp3') },
  wind: { file: asset('audio/effects/wind.mp3') },
  river: { file: asset('audio/effects/river.mp3') },
  rain: { file: asset('audio/effects/rain.mp3') },
  thunder: { file: asset('audio/effects/thunder.mp3') },
};
type Recording = keyof typeof effects;
export type Bed = Exclude<Recording, 'work' | 'animals' | 'thunder'>;

// Start and length in seconds. The gaps keep encoder ringing out of adjacent cues.
const cues = {
  click: ['work', 0, 0.27],
  switchOn: ['work', 0.38, 0.42],
  bell: ['work', 0.91, 0.58],
  pick: ['work', 1.6, 0.53],
  drop: ['work', 2.24, 0.57],
  button: ['work', 2.92, 0.54],
  shutter: ['work', 3.57, 1.17],
  plate: ['work', 4.85, 1.27],
  brake: ['work', 6.23, 0.69],
  dog: ['animals', 0, 0.84],
  frog: ['animals', 0.95, 0.7],
  horse: ['animals', 1.76, 0.83],
  cow: ['animals', 2.7, 1.91],
  duck: ['animals', 4.72, 1.7],
  chicken: ['animals', 6.53, 0.97],
  goose: ['animals', 7.61, 1.27],
  pig: ['animals', 8.99, 0.69],
  sheep: ['animals', 9.79, 1.95],
  cat: ['animals', 11.85, 1.18],
  crow: ['animals', 13.14, 1.58],
  bird: ['animals', 14.83, 1.12],
  thunder: ['thunder', 0, 7.47],
} as const;
export type Cue = keyof typeof cues;

// Trim codec padding on either side. Fold the end into the head at equal power,
// so the wrap lands between adjacent samples even after browser resampling.
export function loopBuffer(ctx: BaseAudioContext, input: AudioBuffer): AudioBuffer {
  const rate = input.sampleRate;
  const pad = Math.round(rate * 0.06);
  const fade = Math.round(rate * 0.16);
  const length = input.length - 2 * pad - fade;
  if (length < fade) throw new Error('Short effect loop');
  const output = ctx.createBuffer(1, length, rate);
  const pcm = input.getChannelData(0);
  const data = output.getChannelData(0);
  data.set(pcm.subarray(pad, pad + length));
  for (let i = 0; i < fade; i++) {
    const angle = (i / (fade - 1)) * (Math.PI / 2);
    data[i] = pcm[pad + length + i] * Math.cos(angle) + data[i] * Math.sin(angle);
  }
  return output;
}

interface Bank {
  loading?: boolean;
  retryOnDrain?: boolean;
  canLoad?: () => boolean;
  abort: AbortController;
  buffers: Partial<Record<Recording, AudioBuffer>>;
  waiting: Map<Recording, Set<(buffer: AudioBuffer) => void>>;
}
const banks = new WeakMap<BaseAudioContext, Bank>();

// Vehicles can already be idling at zero master volume. Queue their detail
// without fetching anything until the user actually raises the volume.
function bankFor(ctx: BaseAudioContext) {
  if (!ctx?.decodeAudioData) return;
  let bank = banks.get(ctx);
  if (!bank) {
    bank = { abort: new AbortController(), buffers: {}, waiting: new Map() };
    banks.set(ctx, bank);
  }
  return bank;
}

// Called only after sound is unlocked. Keep the PA and alarm path independent
// of downloads. A missing recording leaves the existing Web Audio voice intact.
export function loadEffects(ctx: BaseAudioContext, canLoad = () => true) {
  const bank = bankFor(ctx);
  if (!bank || bank.loading || typeof fetch !== 'function' || ctx.state !== 'running' || !canLoad())
    return;
  const network = (globalThis.navigator as Navigator & { connection?: { saveData?: boolean } })
    ?.connection;
  if (network?.saveData) return;
  const queue = (Object.keys(effects) as Recording[]).filter((name) => !bank.buffers[name]);
  if (!queue.length) return;
  const { signal } = bank.abort;
  if (!bank.canLoad && typeof window !== 'undefined') {
    // A connection can return while the last failed requests are still settling.
    window.addEventListener(
      'online',
      () => {
        if (bank.loading) bank.retryOnDrain = true;
        else loadEffects(ctx, bank.canLoad);
      },
      { signal }
    );
  }
  bank.canLoad = canLoad;
  bank.loading = true;
  const load = async () => {
    while (queue.length && !signal.aborted && canLoad()) {
      const name = queue.shift()!;
      try {
        const response = await fetch(effects[name].file, { signal });
        if (!response.ok || signal.aborted) continue;
        const data = await response.arrayBuffer();
        if (signal.aborted) return;
        const decoded = await ctx.decodeAudioData(data);
        if (signal.aborted || ctx.state === 'closed') return;
        const buffer =
          name === 'work' || name === 'animals' || name === 'thunder'
            ? decoded
            : loopBuffer(ctx, decoded);
        bank.buffers[name] = buffer;
        const waiting = bank.waiting.get(name);
        bank.waiting.delete(name);
        waiting?.forEach((start) => start(buffer));
      } catch {
        // Only live loops stay subscribed. One-shots never replay on recovery.
      }
    }
  };
  void Promise.all([load(), load(), load()]).then(() => {
    bank.loading = false;
    if (bank.retryOnDrain && !signal.aborted) {
      bank.retryOnDrain = false;
      loadEffects(ctx, bank.canLoad);
    }
  });
}

export function releaseEffects(ctx: BaseAudioContext) {
  const bank = banks.get(ctx);
  bank?.abort.abort();
  bank?.waiting.clear();
  banks.delete(ctx);
}

export function effectBuffer(ctx: BaseAudioContext, name: Recording) {
  return banks.get(ctx)?.buffers[name];
}

/** One dry event on the caller's bus. False lets the caller play its synth immediately. */
export function playEffect(
  output: AudioNode,
  cue: Cue,
  level: number,
  rate = 1,
  pan = 0,
  delay = 0
) {
  const ctx = output.context;
  if (!ctx || ctx.state !== 'running' || !Number.isFinite(level + rate + pan + delay)) return false;
  const [name, start, seconds] = cues[cue];
  const buffer = effectBuffer(ctx, name);
  if (!buffer || !(level > 0)) return false;
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  const stereo = pan ? ctx.createStereoPanner?.() : null;
  source.buffer = buffer;
  source.playbackRate.value = Math.min(2, Math.max(0.5, rate));
  gain.gain.value = level;
  source.connect(gain);
  if (stereo) {
    stereo.pan.value = Math.min(1, Math.max(-1, pan));
    gain.connect(stereo);
    stereo.connect(output);
  } else gain.connect(output);
  source.onended = () => {
    source.disconnect();
    gain.disconnect();
    stereo?.disconnect();
  };
  source.start(ctx.currentTime + delay, start, seconds);
  return true;
}

/** Blend detail into a persistent bed before its distance fader. The procedural
 * source owns its layer, including a decode still in flight when it stops. */
export function textureLoop(
  owner: AudioBufferSourceNode,
  output: GainNode,
  name: Bed,
  level: number
) {
  const ctx = output.context;
  const bank = bankFor(ctx);
  if (!bank) return;
  let layer: AudioBufferSourceNode | undefined;
  let speed = 0.97 + Math.random() * 0.06;
  const attach = (buffer: AudioBuffer) => {
    if (ctx.state === 'closed' || bank.abort.signal.aborted) return;
    layer = ctx.createBufferSource();
    const fade = ctx.createGain();
    layer.buffer = buffer;
    layer.loop = true;
    layer.playbackRate.value = speed;
    fade.gain.value = 0;
    fade.gain.setTargetAtTime(level, ctx.currentTime, 0.18);
    layer.connect(fade);
    fade.connect(output);
    layer.onended = () => {
      layer?.disconnect();
      fade.disconnect();
    };
    layer.start(0, Math.random() * buffer.duration);
  };
  const buffer = bank.buffers[name];
  if (buffer) attach(buffer);
  else {
    if (!bank.waiting.has(name)) bank.waiting.set(name, new Set());
    bank.waiting.get(name)!.add(attach);
  }
  owner.onended = () => {
    bank.waiting.get(name)?.delete(attach);
    layer?.stop();
  };
  return (rate: number) => {
    speed = rate;
    layer?.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.26);
  };
}
