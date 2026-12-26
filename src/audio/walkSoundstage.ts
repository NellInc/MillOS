import { MachineType } from '../types';
import { effectBuffer, type Bed } from './effects';
import { GRAIN_INTAKE_NOW } from '../components/truckbay/grainTipMotion';
import { GRATE, RECEIVING_STAND } from '../components/truckbay/grainIntakeParts';
import { ELEVATOR_HOPPER } from '../constants/grainElevatorLayout';
import { artOn } from '../runtime/artSwitches';
import { valleyTrafficNow } from '../components/yardLife/valleyTrafficNow';
import { getMachineOperationalState } from '../simulation/machineMotion';
import { lineMotionRate } from '../simulation/lineFlow';
import { selectSafetyHoldActive, useGameSimulationStore } from '../stores/gameSimulationStore';
import { useProductionStore } from '../stores/productionStore';
import { useMaterialFlowStore } from '../stores/materialFlowStore';
import { route42 } from '../stores/route42Ride';
import { firstPersonPose } from '../utils/firstPersonPose';

// Walk and orbit share one directional field above the diffuse mill bed. One voice per bank,
// never one synthesiser per motor. All energy passes through the machinery
// fader, including the modulations. No independent AudioContext or timer.
type Sound = 'roller' | 'sieve' | 'packer' | 'coach' | 'air' | 'pit' | 'elevator' | 'passing';
const recordings: Partial<Record<Sound, Bed>> = {
  roller: 'rolls',
  sieve: 'sieve',
  packer: 'packer',
  coach: 'diesel',
  pit: 'wheat',
  elevator: 'belt',
  passing: 'diesel',
};
const sampleRate = 16000;

export function walkWave(kind: Sound) {
  const samples = new Float32Array(2 * sampleRate);
  let state = 723,
    brown = 0,
    air = 0;
  for (let i = 0; i < samples.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const white = state / 2147483648 - 1;
    brown += 0.053 * (white - brown);
    air += (white - air) * 0.42;
    const t = i / sampleRate,
      phase = t * Math.PI * 2;
    let v: number;
    switch (kind) {
      case 'roller': {
        // Two slightly detuned meshing rolls, with air passing the nip.
        const mesh =
          Math.sin(phase * 93) + 0.64 * Math.sin(phase * 94.5) + 0.22 * Math.sin(phase * 279);
        v = 0.146 * mesh + 0.68 * brown + 0.084 * air * (1 + 0.53 * Math.sin(phase * 23.5));
        break;
      }
      case 'elevator':
      case 'sieve': {
        const orbit = Math.sin(phase * 3.5),
          stroke = 0.53 + 0.43 * orbit;
        v = 0.079 * Math.sin(phase * 105 + 1.3 * orbit) + stroke * (0.27 * air + 0.83 * brown);
        break;
      }
      case 'packer': {
        // Air valve opening, then the bag clamp closing on its stop.
        const valve = Math.max(0, Math.min(1, (t - 0.03) * 70, (0.44 - t) * 9));
        const d = Math.max(0, t - 0.44);
        const latch = (1 - Math.exp(-540 * d)) * Math.exp(-12 * d);
        v =
          0.27 * (air + 0.28 * white) * valve +
          latch * (1.18 * brown + 0.47 * Math.sin(phase * 103)) +
          0.33 * brown;
        break;
      }
      case 'passing':
      case 'coach':
        v =
          0.126 * Math.sin(phase * 58) +
          0.059 * Math.sin(phase * 116 + 0.23 * Math.sin(phase * 2)) +
          0.9 * brown +
          0.071 * air;
        break;
      case 'pit':
      case 'air':
        v = 0.52 * air + 0.081 * white;
        break;
    }
    // Silence and zero slope at the loop seam.
    const fade = Math.min(1, i / 150, (samples.length - i - 1) / 150);
    samples[i] = Math.max(-1, Math.min(1, v)) * fade * fade * (3 - 2 * fade);
  }
  return samples;
}

const samples = new WeakMap<BaseAudioContext, Map<Sound, AudioBuffer>>();
function voice(output: GainNode, kind: Sound, recording?: AudioBuffer) {
  const ctx = output.context;
  let buffers = samples.get(ctx);
  if (!buffers) {
    buffers = new Map();
    samples.set(ctx, buffers);
  }
  let buffer = recording ?? buffers.get(kind);
  if (!buffer) {
    const pcm = walkWave(kind);
    buffer = ctx.createBuffer(1, pcm.length, sampleRate);
    buffer.getChannelData(0).set(pcm);
    buffers.set(kind, buffer);
  }
  const source = ctx.createBufferSource(),
    gain = ctx.createGain(),
    stereo = ctx.createStereoPanner?.();
  source.buffer = buffer;
  source.loop = true;
  gain.gain.value = 0;
  source.connect(gain);
  if (stereo) {
    gain.connect(stereo);
    stereo.connect(output);
  } else gain.connect(output);
  source.onended = () => {
    source.disconnect();
    gain.disconnect();
    stereo?.disconnect();
  };
  source.start(0, recording ? Math.random() * recording.duration : 0);
  return { source, gain, stereo, recording };
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const types = [MachineType.ROLLER_MILL, MachineType.PLANSIFTER, MachineType.PACKER];
const sound: Sound[] = ['roller', 'sieve', 'packer'];
const rates = [1400, 200, 24];

export class WalkSoundstage {
  private output: GainNode | null = null;
  private voices = new Map<Sound, ReturnType<typeof voice>>();
  private door = NaN;
  private deck = NaN;
  private busX = NaN;
  private busZ = NaN;

  private mix(kind: Sound, amp: number, pan = 0, pitch = 1) {
    let v = this.voices.get(kind);
    if (!this.output || !(amp > 0.0004) || !Number.isFinite(pan + pitch + amp)) {
      if (v) {
        const at = this.output?.context.currentTime ?? 0;
        v.gain.gain.setTargetAtTime(0, at, 0.007);
        v.source.stop(at + 0.045);
        this.voices.delete(kind);
      }
      return;
    }
    const key = recordings[kind];
    const recording = key && effectBuffer(this.output.context, key);
    // A late decode replaces only a voice still in earshot, on the next mix tick.
    if (v && recording && !v.recording) {
      const at = this.output.context.currentTime;
      v.gain.gain.setTargetAtTime(0, at, 0.045);
      v.source.stop(at + 0.28);
      v = undefined;
    }
    if (!v) {
      v = voice(this.output, kind, recording);
      this.voices.set(kind, v);
    }
    const now = this.output.context.currentTime;
    v.gain.gain.setTargetAtTime(amp, now, 0.042);
    v.stereo?.pan.setTargetAtTime(clamp(pan, -0.92, 0.92), now, 0.044);
    v.source.playbackRate.setTargetAtTime(clamp(pitch, 0.55, 1.64), now, 0.076);
  }

  clear() {
    for (const kind of this.voices.keys()) this.mix(kind, 0);
    this.output = null;
    this.door = this.deck = this.busX = this.busZ = NaN;
  }

  update(
    output: GainNode | null,
    eye: { x: number; y: number; z: number },
    elapsed: number,
    rightX: number,
    rightZ: number,
    basis?: readonly number[]
  ) {
    if (this.output !== output) this.clear();
    const walking = firstPersonPose.active;
    if (!output || (!walking && !basis)) {
      if (this.output) this.clear();
      return;
    }
    this.output = output;
    const game = useGameSimulationStore.getState();
    if (game.gameSpeed <= 0 || selectSafetyHoldActive(game)) {
      this.clear();
      return;
    }
    const { machines, productionSpeed } = useProductionStore.getState();
    const moving = lineMotionRate(productionSpeed, game.gameSpeed, false) > 0;
    const buffers = useMaterialFlowStore.getState().machineBuffers;
    // On foot detail belongs to the nearest ten metres. An orbit camera can
    // sit 150 m away. Bring forward what it looks at and leave the rear quiet.
    const outside = Math.abs(eye.x) > 60 || Math.abs(eye.z) > 50;
    for (let k = 0; k < types.length; k++) {
      let weight = 0,
        balance = 0,
        rate = 0;
      if (moving)
        for (const m of machines) {
          if (
            m.type !== types[k] ||
            getMachineOperationalState(m.status, buffers.get(m.id)) !== 'operating'
          )
            continue;
          const dx = m.position[0] - eye.x,
            dz = m.position[2] - eye.z,
            dy = m.position[1] + 1.22 - eye.y;
          const r2 = dx * dx + dz * dz + dy * dy;
          if (!(r2 < (walking ? 100 : 210 * 210))) continue;
          let g = (1 - r2 / 100) ** 2 / (1 + r2 / 38);
          if (!walking && basis) {
            const forward = -(dx * basis[8] + dy * basis[9] + dz * basis[10]) / Math.sqrt(1 + r2);
            const focus = clamp((forward - 0.65) / 0.35, 0, 1);
            g =
              (((0.1 + 0.9 * focus ** 2) * (1 - r2 / (210 * 210)) ** 2) /
                (1 + Math.sqrt(r2) / 29)) *
              (outside && eye.y < 14 ? 0.08 : 1);
          }
          weight += g;
          balance += (g * (dx * rightX + dz * rightZ)) / Math.sqrt(1 + r2);
          const rpm = m.metrics.rpm;
          rate += g * (Number.isFinite(rpm) && rpm > 0 ? clamp(rpm / rates[k], 0.62, 1.37) : 1);
        }
      if (weight > 0) {
        const strength = walking ? 0.156 * Math.min(1, weight) : (0.128 * weight) / (1 + weight);
        this.mix(sound[k], strength, (balance / weight) * (walking ? 1 : 1.8), rate / weight);
      } else this.mix(sound[k], 0);
    }

    const flow = artOn('D6') && moving;
    const pitZ = RECEIVING_STAND.z - GRATE.z;
    const px = RECEIVING_STAND.x - eye.x,
      pz = pitZ - eye.z;
    const pitRange = Math.hypot(px, pz, eye.y, 1);
    const ex = ELEVATOR_HOPPER.x - eye.x,
      ez = ELEVATOR_HOPPER.z - eye.z;
    const elevatorRange = Math.hypot(ex, ez, eye.y - ELEVATOR_HOPPER.rim, 1);
    const belt = flow ? GRAIN_INTAKE_NOW.belt : 0;
    this.mix(
      'pit',
      flow ? 0.24 * GRAIN_INTAKE_NOW.pour * Math.max(0, 1 - pitRange / 39) ** 2 : 0,
      (px * rightX + pz * rightZ) / pitRange,
      1.06
    );
    this.mix(
      'elevator',
      0.135 * belt * Math.max(0, 1 - elevatorRange / 42) ** 2,
      (ex * rightX + ez * rightZ) / elevatorRange,
      0.61 + 0.45 * belt
    );

    // The nearest moving road vehicle, separate from Route 42 and dock lorries.
    let nearest = 35,
      side = 0,
      rev = 1;
    for (const car of valleyTrafficNow.vehicles) {
      if (!car.present || Math.abs(car.speed) < 0.25) continue;
      const dx = car.x - eye.x,
        dz = car.z - eye.z;
      const range = Math.hypot(dx, dz, eye.y, 1);
      if (range >= nearest) continue;
      nearest = range;
      side = (dx * rightX + dz * rightZ) / range;
      const radial = (car.speed * (dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw))) / range;
      rev = 1 + Math.min(0.38, Math.abs(car.speed) * 0.024) - radial / 343;
    }
    this.mix('passing', (outside ? 0.076 : 0.009) * (1 - nearest / 35) ** 2, side, rev);

    const bus = route42.bus;
    const d2 = (eye.x - bus.x) ** 2 + (eye.z - bus.z) ** 2;
    const near = route42.active && bus.visible && d2 < 196;
    const gain = near ? (1 - d2 / 196) ** 2 : 0;
    const door = bus.doorProgress,
      deck = bus.liftHeight;
    const continuous = near && Number.isFinite(this.busX) && elapsed > 0 && elapsed < 0.55;
    const speed = continuous ? Math.hypot(bus.x - this.busX, bus.z - this.busZ) / elapsed : 0;
    const motion = continuous
      ? (Math.abs(door - this.door) + Math.abs(deck - this.deck)) / elapsed
      : 0;
    const pan = route42.riding
      ? 0
      : ((bus.x - eye.x) * rightX + (bus.z - eye.z) * rightZ) / Math.sqrt(1 + d2);
    this.mix(
      'coach',
      gain * (0.061 + 0.035 * Math.min(1, speed / 4)),
      pan,
      0.83 + Math.min(0.66, speed * 0.082)
    );
    this.mix('air', gain * Math.min(0.13, motion * 0.49), pan, 0.76 + Math.min(0.45, motion));
    this.busX = near ? bus.x : NaN;
    this.busZ = bus.z;
    this.deck = deck;
    this.door = door;
  }
}
