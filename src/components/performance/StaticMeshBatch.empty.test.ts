import { describe, expect, it } from 'vitest';
import { shouldReleaseEmptyStaticBatch } from './StaticMeshBatch';

// A root whose children all failed (ErrorBoundary fallback={null}) or are
// hidden has nothing to batch; it must not hold the loading cover forever.
describe('StaticMeshBatch empty roots', () => {
  const settled = { pendingAssets: 0, pendingTasks: 2 };

  it('releases an empty root once loading has settled and it stayed empty', () => {
    expect(shouldReleaseEmptyStaticBatch(3, settled, 2)).toBe(true);
  });

  it('keeps waiting while the root may still fill', () => {
    // Not yet stable.
    expect(shouldReleaseEmptyStaticBatch(2, settled, 2)).toBe(false);
    // An asset is still loading.
    expect(shouldReleaseEmptyStaticBatch(9, { pendingAssets: 1, pendingTasks: 2 }, 2)).toBe(false);
    // A lazy import or other startup task is still pending.
    expect(shouldReleaseEmptyStaticBatch(9, { pendingAssets: 0, pendingTasks: 3 }, 2)).toBe(false);
  });
});
