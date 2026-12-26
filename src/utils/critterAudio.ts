// Minimal WebAudio synthesizer for critter sounds
// Avoids loading assets, keeps performance high.
// Voices run on audioManager's shared context and master bus, so mute, volume,
// hidden-tab silence and the audio-reactive analyser all apply to them.
import { audioManager } from './audioManager';
import { playEffect } from '../audio/effects';

type CritterType =
  | 'cat'
  | 'dog'
  | 'duck'
  | 'goose'
  | 'frog'
  | 'chicken'
  | 'pig'
  | 'cow'
  | 'horse'
  | 'sheep'
  | 'crow'
  | 'bird'
  | 'bell';

const safeDisconnect = (node: AudioNode | null | undefined): void => {
  try {
    node?.disconnect();
  } catch {
    // Already disconnected
  }
};

export const playCritterSound = (type: CritterType) => {
  if (audioManager.muted) return;
  // The flock and farm also call from their own motion. Only gestures may wake audio.
  if (navigator.userActivation?.isActive) void audioManager.resume().catch(() => undefined);
  const ctx = audioManager.getAudioContext();
  const out = audioManager.getAnalyzerMasterGain();
  if (!ctx || !out || ctx.state === 'closed') return;

  const t = ctx.currentTime;
  if (!Number.isFinite(t)) return;

  if (type !== 'bell' && playEffect(out, type, 0.19, 0.93 + Math.random() * 0.14)) return;
  const createdNodes: AudioNode[] = [];
  const detachOnEnd = (node: OscillatorNode, gainNode: GainNode) => {
    node.onended = () => {
      safeDisconnect(node);
      safeDisconnect(gainNode);
    };
  };

  const createVoice = (): { osc: OscillatorNode; gain: GainNode } => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    createdNodes.push(osc, gain);
    osc.connect(gain);
    gain.connect(out);
    detachOnEnd(osc, gain);
    return { osc, gain };
  };

  try {
    const { osc, gain } = createVoice();

    // Default volume (can be clamped)
    const vol = 0.1;

    switch (type) {
      case 'cat': // Meow: High pitch falling to low
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(800, t);
        osc.frequency.exponentialRampToValueAtTime(300, t + 0.4);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.1);
        gain.gain.linearRampToValueAtTime(0, t + 0.4);
        osc.start(t);
        osc.stop(t + 0.4);
        break;

      case 'duck': // Quack: Sawtooth, fast vibrato or just short burst
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(400, t);
        osc.frequency.linearRampToValueAtTime(300, t + 0.15);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.05);
        gain.gain.linearRampToValueAtTime(0, t + 0.15);
        osc.start(t);
        osc.stop(t + 0.15);
        break;

      case 'goose': {
        // Honk: two-part "ha-ronk", lower than the duck's 400 to 300 Hz quack.
        // A short sawtooth "ha", then a longer square "ronk": the square's odd
        // harmonics give it the nasal edge. The whole call ends at t + 0.35.
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(300, t);
        osc.frequency.linearRampToValueAtTime(260, t + 0.09);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol * 0.8, t + 0.02);
        gain.gain.linearRampToValueAtTime(0, t + 0.09);
        osc.start(t);
        osc.stop(t + 0.09);

        const { osc: ronk, gain: ronkGain } = createVoice();
        ronk.type = 'square';
        ronk.frequency.setValueAtTime(330, t + 0.11);
        ronk.frequency.linearRampToValueAtTime(345, t + 0.16);
        ronk.frequency.exponentialRampToValueAtTime(220, t + 0.35);
        ronkGain.gain.setValueAtTime(0, t + 0.11);
        ronkGain.gain.linearRampToValueAtTime(vol, t + 0.14);
        ronkGain.gain.linearRampToValueAtTime(vol * 0.6, t + 0.28);
        ronkGain.gain.linearRampToValueAtTime(0, t + 0.35);
        ronk.start(t + 0.11);
        ronk.stop(t + 0.35);
        break;
      }

      case 'frog': {
        // Ribbit: Low square wave, short
        osc.type = 'square';
        osc.frequency.setValueAtTime(150, t);
        osc.frequency.linearRampToValueAtTime(100, t + 0.1);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.02);
        gain.gain.linearRampToValueAtTime(0, t + 0.1);
        osc.start(t);
        osc.stop(t + 0.1);

        // Double ribbit
        const { osc: osc2, gain: gain2 } = createVoice();
        osc2.type = 'square';
        osc2.frequency.setValueAtTime(150, t + 0.15);
        osc2.frequency.linearRampToValueAtTime(100, t + 0.25);
        gain2.gain.setValueAtTime(0, t + 0.15);
        gain2.gain.linearRampToValueAtTime(vol, t + 0.17);
        gain2.gain.linearRampToValueAtTime(0, t + 0.25);
        osc2.start(t + 0.15);
        osc2.stop(t + 0.25);
        break;
      }

      case 'chicken': // Cluck: Short sine burst
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, t);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.05);
        gain.gain.linearRampToValueAtTime(0, t + 0.1);
        osc.start(t);
        osc.stop(t + 0.1);
        break;

      case 'pig': // Oink: Low sawtooth, snort
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(100, t);
        osc.frequency.linearRampToValueAtTime(80, t + 0.2);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.05);
        gain.gain.linearRampToValueAtTime(0, t + 0.2);
        osc.start(t);
        osc.stop(t + 0.2);
        break;

      case 'cow': // Moo: Long low triangle
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(150, t);
        osc.frequency.linearRampToValueAtTime(120, t + 1.0);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.2);
        gain.gain.linearRampToValueAtTime(0, t + 1.0);
        osc.start(t);
        osc.stop(t + 1.0);
        break;

      case 'sheep': // Baa: Tremolo square/saw
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(200, t);
        // Simple tremolo via gain modulation would be better but this is simple:
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.01, t + 0.6);
        osc.start(t);
        osc.stop(t + 0.6);
        break;

      case 'horse': // Neigh: High pitch wobble
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(600, t);
        osc.frequency.linearRampToValueAtTime(400, t + 0.5);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.1);
        gain.gain.linearRampToValueAtTime(0, t + 0.5);
        osc.start(t);
        osc.stop(t + 0.5);
        break;

      case 'crow': // Caw: Noisy (approximated with dissonant oscillators)
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(500, t);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.1);
        gain.gain.linearRampToValueAtTime(0, t + 0.3);
        osc.start(t);
        osc.stop(t + 0.3);
        break;

      case 'dog': // Woof
        osc.type = 'square';
        osc.frequency.setValueAtTime(120, t);
        osc.frequency.exponentialRampToValueAtTime(80, t + 0.15);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.05);
        gain.gain.linearRampToValueAtTime(0, t + 0.15);
        osc.start(t);
        osc.stop(t + 0.15);
        break;

      case 'bird': // Tweet: High sine chirp
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1500, t);
        osc.frequency.linearRampToValueAtTime(2000, t + 0.1);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.05);
        gain.gain.linearRampToValueAtTime(0, t + 0.2);
        osc.start(t);
        osc.stop(t + 0.2);
        break;

      case 'bell': {
        // School bell: Deep Church Bell
        // Fundamental (Deep A3)
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220.0, t); // A3 (Much deeper)
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol * 1.2, t + 0.02); // Slightly louder attack
        gain.gain.exponentialRampToValueAtTime(0.001, t + 4.0); // Very long resonant decay
        osc.start(t);
        osc.stop(t + 4.0);

        // Overtone 1: The "clang" (Minor 3rd up + high inharmonics)
        const { osc: oscBell2, gain: gainBell2 } = createVoice();
        oscBell2.type = 'sine';
        oscBell2.frequency.setValueAtTime(220.0 * 1.2, t); // Minor 3rdish dissonance
        gainBell2.gain.setValueAtTime(0, t);
        gainBell2.gain.linearRampToValueAtTime(vol * 0.6, t + 0.05);
        gainBell2.gain.exponentialRampToValueAtTime(0.001, t + 2.5); // Longer metallic ring
        oscBell2.start(t);
        oscBell2.stop(t + 2.5);

        // Overtone 2: High shimmer
        const { osc: oscBell3, gain: gainBell3 } = createVoice();
        oscBell3.type = 'sine';
        oscBell3.frequency.setValueAtTime(220.0 * 2.6, t);
        gainBell3.gain.setValueAtTime(0, t);
        gainBell3.gain.linearRampToValueAtTime(vol * 0.3, t + 0.01); // Fast attack
        gainBell3.gain.exponentialRampToValueAtTime(0.001, t + 1.0); // Shorter high ring
        oscBell3.start(t);
        oscBell3.stop(t + 1.0);
        break;
      }

      default:
        safeDisconnect(osc);
        safeDisconnect(gain);
        break;
    }
  } catch {
    for (const node of createdNodes) safeDisconnect(node);
  }
};
