import { vi } from 'vitest';

// The railings' own tests once more with the farm's field gate (B24) in the front fence.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=D18,B24'));
await import('./estateRailing.test');
