import { vi } from 'vitest';

// What is fetched at the start, with the new fence, stations and livery in place.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=D18,D14'));
await import('./startupAssetPreload.test');
