/**
 * RARE DAYS WORTH COMING BACK FOR (art E18). Nothing is loaded, mounted or worked out
 * on an ordinary day but one look at the calendar; on a special one its scenery is
 * fetched and put in its place while nobody is looking (`stage.ts`). Nothing in the
 * interface tells of it.
 */
import { Suspense, useCallback, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { rareDayNow } from '../../runtime/rareDay';
import type { RareDay } from '../../simulation/rareDays';
import { recoverableLazy } from '../../utils/recoverableLazy';

export interface RareDayProps {
  /** False once the day is over: what is still there may go when it can. */
  readonly on: boolean;
  /** Tells whether anything of it is still in its place. */
  readonly standing: (yes: boolean) => void;
}

const SCENERY = {
  supper: recoverableLazy(() => import('./Supper').then((m) => ({ default: m.Supper }))),
  balloon: recoverableLazy(() => import('./Balloon').then((m) => ({ default: m.Balloon }))),
  fair: recoverableLazy(() => import('./Fair').then((m) => ({ default: m.Fair }))),
  geese: recoverableLazy(() => import('./Geese').then((m) => ({ default: m.Geese }))),
} satisfies Record<RareDay, React.ComponentType<RareDayProps>>;

export function RareDays() {
  const [now, setNow] = useState<{ kind: RareDay; on: boolean } | null>(null);
  const stands = useRef(false);
  const standing = useCallback((yes: boolean) => {
    stands.current = yes;
  }, []);
  useFrame(() => {
    const today = rareDayNow();
    if (now ? now.on && now.kind === today : !today) return;
    // Yesterday's tables are still out: they go first.
    if (now && stands.current) {
      if (now.on) setNow({ ...now, on: false });
      return;
    }
    stands.current = false;
    setNow(today && { kind: today, on: true });
  });
  if (!now) return null;
  const Scenery = SCENERY[now.kind];
  return (
    <group name="rare-day" userData={{ noStaticBatch: true, dynamic: true }}>
      <Suspense fallback={null}>
        <Scenery key={now.kind} on={now.on} standing={standing} />
      </Suspense>
    </group>
  );
}
