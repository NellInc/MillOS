import { vi } from 'vitest';

// The wash's own tests and its neighbours' once more, with it standing in the relaid yard.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=D5,D7,D8,D20'));
await import('./millTruckWash.test');
await import('./yardGroundLayout.test');
await import('./dockYardDressingLayout.test');
