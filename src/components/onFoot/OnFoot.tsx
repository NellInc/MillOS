import { lazy, Suspense } from 'react';
import type { WalkRig } from '../../utils/walkRig';

/** Its own file, fetched on the first walk: the game's first load stays as it is. */
const PlayerBody = lazy(() => import('./PlayerBody'));

/** What the player sees of themselves on foot (art entry H2). */
export function OnFoot({ rig, chair }: { rig: WalkRig; chair: boolean }) {
  return (
    <Suspense fallback={null}>
      <PlayerBody rig={rig} chair={chair} />
    </Suspense>
  );
}
