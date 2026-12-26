import { vi } from 'vitest';

// The inn, the forge, the fountain, the pond and the inn's door as they are with
// `finPub` on: the tests round them once more (ART finPub). A test file that mocks its
// modules cannot be brought in this way, so the pond's own is not here.
vi.hoisted(() => {
  const replace = window.history.replaceState.bind(window.history);
  // Tests that ask for terms of their own get this one too.
  window.history.replaceState = (data, unused, url) =>
    replace(data, unused, String(url).includes('terms=') ? `${String(url)},finPub` : url);
  window.history.replaceState(null, '', '/?terms=C15,F2,C10,C2,F3,F8,G5');
});
await import('../../VillageArea.test');
await import('../../models/GeneratedLighting.test');
await import('../../scenery/HeritageSignage.test');
await import('../../scenery/CommunityDetails.test');
await import('../../../simulation/doorways.test');
await import('../../../simulation/__tests__/routeWalking.test');
await import('../doors/doors.test');
