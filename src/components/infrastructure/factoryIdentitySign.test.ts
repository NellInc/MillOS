import { describe, expect, it } from 'vitest';
import { IDENTITY_SIGN_FACE, identitySignGlow } from './OptimizedFactoryInfrastructure';
import { getExteriorLampLevel } from '../exterior/ExteriorLighting';

describe('backlit MillOS fascia sign', () => {
  it('is dark by day and reads as a light source at night', () => {
    // base-med-22 overview: the fascia sign was lit only by the night fill and
    // vanished into the facade.
    expect(identitySignGlow(getExteriorLampLevel(12))).toBe(0);
    expect(identitySignGlow(getExteriorLampLevel(22))).toBeGreaterThan(1);
    expect(identitySignGlow(Number.NaN)).toBe(0);
  });

  it('has a matt face so a low sun cannot veil the panel and letters alike', () => {
    // shipping at 17.25: at roughness 0.42 the sheen washed "Mill" out.
    expect(IDENTITY_SIGN_FACE.roughness).toBeGreaterThanOrEqual(0.9);
  });
});
