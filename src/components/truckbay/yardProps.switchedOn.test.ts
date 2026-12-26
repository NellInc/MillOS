import { vi } from 'vitest';

// The yard's own tests once more, with the new fence, stations and livery in place.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=D18,D14'));
await import('../exterior/estateRailing.test');
await import('./millSigns.test');
await import('./DumpsterLabelFixture.test');
await import('./GuardShackFixture.test');
await import('./yardTrailerFrame.test');
await import('./yardDetailFaces.test');
await import('../models/forkliftPointing.test');
await import('../../constants/__tests__/placementFootprints.test');
