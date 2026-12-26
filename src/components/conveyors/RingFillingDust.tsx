import { useMemo, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { RING } from '../../constants/palletLineLayout';
import { visualTerm } from '../../runtime/visualTerms';
import { sackBreath, sampleBreath, type BreathSource } from '../machines/sackBreath';
import { type PlumeStyle } from '../trouble/plume';
import { Plumes } from '../trouble/Plumes';
import { FILL_FROM, FILL_TO, isSack, RING_STEP, ringTurn, SACK_SECONDS } from './palletLineMotion';

/** The puffs' own strength, shared with the hand spouts (`machines/FillingDust.tsx`). */
const strength = visualTerm('artB4puff');
const SEEN = 34;
/** A small breath under each spout while its flour falls, drawn up under the tank. */
const RING_PUFF: PlumeStyle = {
  puffs: 7,
  life: 0.8,
  speed: [0, 0, 0],
  drag: 0,
  pull: 0,
  size: [0.04, 0.12],
  stretch: 0.92,
  wander: 0,
  mouth: 0.07,
  alpha: 0.46,
  fade: 0.8,
  from: '#f6f0e3',
  to: '#efe8d9',
};
/** Spouts that can be filling at once. */
const FILLING = Math.ceil(FILL_TO - FILL_FROM) + 1;

/**
 * The turning packer's own dust (B4 with B1): a puff at every filling spout, once for
 * each place it is carried round. It reads the ring's own count, so it stops with it.
 */
export function RingFillingDust({ sent }: { readonly sent: RefObject<number> }) {
  const sources = useMemo<BreathSource[]>(
    () =>
      Array.from({ length: FILLING }, (_, i) => {
        const source = sackBreath(i * 5.1, RING_PUFF);
        source.sample = sampleBreath;
        return source;
      }),
    []
  );
  useFrame(({ camera }) => {
    const now = sent.current ?? 0;
    const near = Math.hypot(camera.position.x - RING.x, camera.position.z - RING.z) < SEEN;
    const turn = ringTurn(now);
    // The first sack that is still filling, and those behind it on the ring.
    const first = Math.ceil(now - FILL_TO);
    for (let i = 0; i < sources.length; i++) {
      const source = sources[i];
      const k = first + i;
      const filled = now - k - FILL_FROM;
      if (!near || strength.value <= 0 || filled < 0 || !isSack(k)) {
        source.strength = 0;
        continue;
      }
      const at = turn + (k % RING.spouts) * RING_STEP;
      source.strength = strength.value;
      source.round = k * 7 + Math.floor(filled);
      source.since = (filled - Math.floor(filled)) * SACK_SECONDS;
      source.time = 1;
      source.x = RING.x + Math.sin(at) * RING.radius;
      source.z = RING.z + Math.cos(at) * RING.radius;
      source.y = RING.mouthY + 0.01;
      source.toX = RING.x + Math.sin(at) * (RING.radius - 0.18);
      source.toZ = RING.z + Math.cos(at) * (RING.radius - 0.18);
      source.toY = 1.9;
    }
  }, -0.5);
  return <Plumes name="ring-filling-dust" sources={sources} capacity={FILLING * RING_PUFF.puffs} />;
}
