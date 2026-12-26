import { vi } from 'vitest';

// The same switches on what stands round the yard: gate, dock front, ground and hall.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=D18,D14'));
await import('../exterior/checkpointFixture.test');
await import('../exterior/checkpointLogic.test');
await import('../exterior/GroundAlignment.test');
await import('../infrastructure/MillFrontage.test');
await import('../infrastructure/dockOpeningFrame.test');
await import('../infrastructure/hallShell.test');
await import('./maintenanceBayDressing.test');
await import('./dockYardDressingLayout.test');
await import('./dockShelter.test');
