import { vi } from 'vitest';

// What B13 touches, once more with it on.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=A25,G8,B13'));
// First, as `sunReach.test` puts every other entry on as well.
await import('./contactOcclusion.test');
await import('./sunReach.test');
await import('./shaderInjectionAnchors.test');
await import('../../components/shade/moverShade.test');
await import('../../components/shade/lowCast.test');
