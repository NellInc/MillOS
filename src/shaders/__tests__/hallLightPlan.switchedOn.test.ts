import { vi } from 'vitest';

// The hall light's own tests once more, with B16 and B22 on over the walls they were tuned in.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=A2gables,A6,B14,B15,D20,B16,B22'));
await import('./interiorLighting.test');
await import('./indoorSky.test');
await import('./shaderInjectionAnchors.test');
await import('../../components/environment/InteriorLightRig.test');
await import('../../components/infrastructure/MillFrontage.test');
await import('../../components/infrastructure/glazingFresnel.test');
await import('../../components/truckbay/yardGroundLayout.test');
