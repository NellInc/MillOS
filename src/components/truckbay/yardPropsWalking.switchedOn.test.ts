import { vi } from 'vitest';

// Where a player may walk, with the new fence, stations and livery in place.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=D18,D14'));
await import('../../utils/__tests__/walkingObstacles.test');
