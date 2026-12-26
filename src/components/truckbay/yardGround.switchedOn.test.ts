import { vi } from 'vitest';

// The yard-ground lane's own tests once more, with its three switches on.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=D20,D13,D16'));
await import('./yardGroundLayout.test');
await import('./groundFine.test');
await import('../../utils/groundGrain.test');
await import('../../utils/__tests__/walkingObstacles.test');
await import('../../constants/__tests__/yardGroundStack.test');
await import('../../shaders/__tests__/shaderContracts.test');
