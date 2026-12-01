import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { RAIN_RINGS_GLSL, RAIN_RING_CELL, RAIN_RING_PERIOD, RAIN_RING_SPEED } from '../rainRings';

describe('rain rings', () => {
  it('keeps rings small and quick, like real drop rings', () => {
    // A ring's front travels one period at RAIN_RING_SPEED: 20-40 cm.
    const reach = RAIN_RING_SPEED * RAIN_RING_PERIOD;
    expect(reach).toBeGreaterThan(0.2);
    expect(reach).toBeLessThan(0.4);
    // And it stays inside the 3x3 neighbourhood the shader searches.
    expect(reach / RAIN_RING_CELL).toBeLessThan(1.5);
  });

  it('is radial, filtered by footprint and dropped by precipitation', () => {
    expect(RAIN_RINGS_GLSL).toContain('vec2 radial = delta / max( r, 0.001 );');
    expect(RAIN_RINGS_GLSL).toContain('exp( -pow( footprint * 22.0, 2.0 ) )');
    // The envelope term is what keeps rain visible at the site cameras (~55 m):
    // the first build faded everything on the capillary scale and measured
    // exactly zero changed pixels in water, village and square.
    expect(RAIN_RINGS_GLSL).toContain('exp( -pow( footprint * 4.0, 2.0 ) )');
    expect(RAIN_RINGS_GLSL).toContain('step( millosRainHash( event + 4.4 ), precipitation )');
  });

  it('replaces the in-phase tile in the water shader and reaches the pond', () => {
    const exterior = readFileSync('src/components/FactoryExterior.tsx', 'utf8');
    expect(exterior).not.toContain('rainDistance * 46.0');
    expect(exterior).toContain(
      'millosRainRings(vWorldPosition.xz, uTime, uPrecipitation * uRainRings)'
    );
    expect(exterior).toContain('WATER_PRECIPITATION.value = atmosphere.precipitation;');
    const pond = readFileSync('src/components/scenery/NaturalDuckPond.tsx', 'utf8');
    expect(pond).toContain('if (pondRain > 0.0)');
    expect(pond).toContain("'millos-retained-pond-water-v5'");
    const lit = readFileSync('src/utils/waterAppearance.ts', 'utf8');
    expect(lit).toContain('millosRainRings(vMillosWaterPosition.xz, millosWaterTime, waterRain)');
    expect(lit).toContain("'millos-lit-water-ripples-v3'");
  });
});
