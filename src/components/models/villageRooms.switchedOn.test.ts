import { vi } from 'vitest';

// The village's and the farm's own tests once more, with the rooms, the school
// yard and the farmhouse door on (ART F3, F8).
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=F3,F8'));
await import('../VillageArea.test');
await import('../scenery/VillageGardens.test');
await import('../terrain/__tests__/groundCharacter.test');
await import('../../utils/__tests__/walkingObstacles.test');
await import('../../utils/__tests__/capsuleWalk.routes.test');
await import('../../shaders/__tests__/shaderContracts.test');
await import('../../constants/__tests__/placementFootprints.test');
