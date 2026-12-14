import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  ENVIRONMENT_INTENSITY,
  HEMISPHERE_INTENSITY,
  hemisphereFillIntensity,
  daylightHemisphereGain,
  applyGroundBouncePalette,
  METALLIC_ENVMAP_THRESHOLD,
  SUN_DISC_GAIN,
  SUN_DISC_RADIANS,
  adoptEnvironmentMap,
  colorDistanceSquared,
  createEnvironmentSource,
  releaseEnvironmentMap,
  shouldAdoptEnvironmentMap,
  writeEnvironmentBands,
  neutraliseNightFill,
  neutraliseDaylightFill,
  DAYLIGHT_FILL_NEUTRALISE_STRENGTH,
  BLUE_HOUR_FILL_INTENSITY,
  blueHourFillWeight,
  lowSunExposureCut,
  moonFillLift,
  MOON_FILL_LIFT,
} from './SceneEnvironmentIBL';
import { setVisualTerm, visualTermSnapshot } from '../../runtime/visualTerms';

it('lifts only the night fill, by darkness, and only as far as its term (litMoonFill)', () => {
  const authored = visualTermSnapshot().litMoonFill;
  try {
    for (const value of [0, 1]) {
      setVisualTerm('litMoonFill', value);
      expect(moonFillLift(1)).toBe(0);
      expect(moonFillLift(0)).toBeCloseTo(MOON_FILL_LIFT * value, 10);
      expect(moonFillLift(Number.NaN)).toBe(0);
    }
    expect(moonFillLift(0.5)).toBeCloseTo(MOON_FILL_LIFT * 0.5, 10);
  } finally {
    setVisualTerm('litMoonFill', authored);
  }
});
import { getSkyBlueHourWeight } from './OptimizedSkySystem';
import { sampleAtmosphere, sampleCelestial } from '../../simulation/atmosphere';

it('the low-sun arm drops the golden exposure lift only while the sun is up', () => {
  const sunHeight = (hour: number) =>
    sampleCelestial(sampleAtmosphere(1, hour, 'clear')).sunDirection[1];
  expect(lowSunExposureCut(sunHeight(17.25))).toBe(1);
  // Twilight keeps the contract's lift (litGoldenExposure).
  expect(lowSunExposureCut(sunHeight(18.5))).toBe(0);
  expect(lowSunExposureCut(Number.NaN)).toBe(0);
});

/** Sample the equirect the way `equirectUv` in three's shader chunk does. */
function sampleEquirect(texture: THREE.DataTexture, direction: THREE.Vector3): THREE.Color {
  const width = texture.image.width;
  const height = texture.image.height;
  const data = texture.image.data as Float32Array;
  const normalized = direction.clone().normalize();
  const u = Math.atan2(normalized.z, normalized.x) / (2 * Math.PI) + 0.5;
  const v = Math.asin(THREE.MathUtils.clamp(normalized.y, -1, 1)) / Math.PI + 0.5;
  const x = Math.min(width - 1, Math.max(0, Math.floor(u * width)));
  const y = Math.min(height - 1, Math.max(0, Math.floor(v * height)));
  const offset = (y * width + x) * 4;
  return new THREE.Color(data[offset], data[offset + 1], data[offset + 2]);
}

const luminance = (color: THREE.Color): number =>
  0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;

describe('createEnvironmentSource', () => {
  it('is a linear float equirect, which is what lets the sun disc exceed 1', () => {
    const texture = createEnvironmentSource();
    expect(texture.mapping).toBe(THREE.EquirectangularReflectionMapping);
    expect(texture.type).toBe(THREE.FloatType);
    // Bytes would clamp the disc to a flat white blob, and an sRGB tag would
    // decode the already-linear THREE.Color channels a second time.
    expect(texture.colorSpace).toBe(THREE.LinearSRGBColorSpace);
    expect(texture.image.data).toBeInstanceOf(Float32Array);
    texture.dispose();
  });
});

describe('writeEnvironmentBands', () => {
  const top = new THREE.Color('#79bce6');
  const horizon = new THREE.Color('#b9dce7');
  const ground = new THREE.Color('#6f806c');

  it('models both sides of a cylinder without raising the diffuse sky budget or inventing night light', () => {
    const source = createEnvironmentSource();
    const sun = new THREE.Vector3(1, 1, 0).normalize();
    const black = new THREE.Color(0);
    const energy = () => {
      const { width, height, data } = source.image;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) {
        const y = Math.floor(i / (4 * width));
        sum += (data[i] + data[i + 1] + data[i + 2]) * Math.sin((Math.PI * (y + 0.5)) / height);
      }
      return sum;
    };
    writeEnvironmentBands(source, top, horizon, ground, sun, black);
    const reference = energy();
    writeEnvironmentBands(source, top, horizon, ground, sun, black, 1);
    const key = sampleEquirect(source, new THREE.Vector3(1, 0.3, 0));
    const rim = sampleEquirect(source, new THREE.Vector3(-1, 0.3, 0));
    expect(key.g).toBeGreaterThan(1.5 * rim.g);
    expect(key.r / key.b).toBeGreaterThan(rim.r / rim.b);
    expect(energy() / reference).toBeGreaterThan(0.93);
    expect(energy() / reference).toBeLessThan(1.04);
    expect(source.image.data.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
    writeEnvironmentBands(source, black, black, black, sun, black, 1);
    expect(energy()).toBe(0);
    source.dispose();
  });

  it('places the zenith, horizon and nadir bands on the right latitudes', () => {
    const texture = createEnvironmentSource();
    const sun = new THREE.Vector3(0, -1, 0); // parked below, out of the way
    writeEnvironmentBands(texture, top, horizon, ground, sun, new THREE.Color(0, 0, 0));

    const zenith = sampleEquirect(texture, new THREE.Vector3(0, 1, 0));
    const level = sampleEquirect(texture, new THREE.Vector3(1, 0, 0));
    const nadir = sampleEquirect(texture, new THREE.Vector3(0.001, -1, 0));

    expect(colorDistanceSquared(zenith, top)).toBeLessThan(1e-4);
    expect(colorDistanceSquared(level, horizon)).toBeLessThan(1e-3);
    expect(colorDistanceSquared(nadir, ground)).toBeLessThan(1e-4);
    texture.dispose();
  });

  it('stamps a disc above the display ceiling at the sun, and nowhere else', () => {
    const texture = createEnvironmentSource();
    const sun = new THREE.Vector3(0.5, 0.7, -0.2).normalize();
    const disc = top.clone().multiplyScalar(SUN_DISC_GAIN);
    writeEnvironmentBands(texture, top, horizon, ground, sun, disc);

    const onSun = sampleEquirect(texture, sun);
    expect(luminance(onSun)).toBeGreaterThan(1);

    // Well outside the disc the band is untouched, so the environment does not
    // turn into one bright wash.
    const away = new THREE.Vector3(-0.5, 0.7, 0.2).normalize();
    const offSun = sampleEquirect(texture, away);
    expect(luminance(offSun)).toBeLessThan(1);
    expect(luminance(offSun)).toBeLessThan(luminance(onSun) / 3);
    texture.dispose();
  });

  it('keeps the disc small enough to read as a sun rather than a sky', () => {
    const sun = new THREE.Vector3(0, 0.6, 1).normalize();

    // Differenced against the same bands with no disc, because the bands
    // themselves span a wide range of values and a fixed brightness threshold
    // would just be counting the horizon.
    const baseline = createEnvironmentSource();
    writeEnvironmentBands(baseline, top, horizon, ground, sun, new THREE.Color(0, 0, 0));
    const lit = createEnvironmentSource();
    writeEnvironmentBands(
      lit,
      top,
      horizon,
      ground,
      sun,
      top.clone().multiplyScalar(SUN_DISC_GAIN)
    );

    const flat = baseline.image.data as Float32Array;
    const data = lit.image.data as Float32Array;
    let brightened = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index] > flat[index] + 1e-4) brightened += 1;
    }
    const total = lit.image.width * lit.image.height;
    // A 6 degree cap is a fraction of a percent of the sphere. The equirect
    // grid rounds that up near the equator, but the covered FRACTION is a solid
    // angle and so stays put as the source resolution changes.
    expect(brightened).toBeGreaterThan(0);
    expect(brightened / total).toBeLessThan(0.05);
    expect(SUN_DISC_RADIANS).toBeLessThan(0.2);
    baseline.dispose();
    lit.dispose();
  });

  it('writes only finite, non-negative samples across a full simulated day', () => {
    const texture = createEnvironmentSource();
    const offenders: string[] = [];
    for (let hour = 0; hour < 24; hour += 1) {
      const celestial = sampleCelestial(sampleAtmosphere(0, hour, 'clear'));
      const sun = new THREE.Vector3().fromArray(celestial.sunDirection);
      writeEnvironmentBands(
        texture,
        top,
        horizon,
        ground,
        sun,
        top.clone().multiplyScalar(SUN_DISC_GAIN * (celestial.sunLightIntensity / 3.1))
      );
      const data = texture.image.data as Float32Array;
      for (let index = 0; index < data.length; index += 1) {
        if (!Number.isFinite(data[index]) || data[index] < 0) {
          offenders.push(`hour ${hour} index ${index} = ${data[index]}`);
          break;
        }
      }
    }
    expect(offenders).toEqual([]);
    texture.dispose();
  });
});

describe('fill budget', () => {
  it('keeps the environment on the fill side of the key/fill ratio', () => {
    // `getIBLIrradiance` returns PI * radiance * environmentIntensity. With a
    // daytime sky radiance around 0.35 linear that is roughly 0.33, which has
    // to stay small against the 3.10 key or the IBL undoes the whole point of
    // cutting the ambient term.
    const skyRadiance = 0.35;
    const iblIrradiance = Math.PI * skyRadiance * ENVIRONMENT_INTENSITY;
    const noon = sampleCelestial(sampleAtmosphere(0, 12, 'clear'));
    const fill = noon.ambientLightIntensity + HEMISPHERE_INTENSITY + iblIrradiance;

    expect(iblIrradiance).toBeLessThan(0.4);
    expect(noon.sunLightIntensity / fill).toBeGreaterThan(3.5);
  });

  it('keeps an ADOPTED metal inside the same budget', () => {
    // Extends the assertion above rather than replacing it. Materials at or
    // above METALLIC_ENVMAP_THRESHOLD take the environment at their own
    // envMapIntensity instead of ENVIRONMENT_INTENSITY, so the fill they can
    // contribute is `PI * radiance * envMapIntensity * (1 - metalness)` - the
    // diffuse colour a standard material derives from metalness is what makes
    // the threshold self-limiting. Worst case is a material sitting exactly on
    // the threshold at the physical intensity of 1.0.
    const skyRadiance = 0.35;
    const worstCase = Math.PI * skyRadiance * 1 * (1 - METALLIC_ENVMAP_THRESHOLD);
    const noon = sampleCelestial(sampleAtmosphere(0, 12, 'clear'));
    const fill = noon.ambientLightIntensity + HEMISPHERE_INTENSITY + worstCase;

    expect(noon.sunLightIntensity / fill).toBeGreaterThan(3.5);
    // And the threshold is not quietly loosened to a value that breaks it.
    expect(METALLIC_ENVMAP_THRESHOLD).toBeGreaterThanOrEqual(0.6);
  });
});

describe('shouldAdoptEnvironmentMap', () => {
  it('takes metals and leaves dielectrics on the scene dampener', () => {
    // Real values from the repo: chrome, steel, painted metal, then the control
    // and vehicle materials that authored an envMapIntensity at metalness 0.
    expect(shouldAdoptEnvironmentMap(new THREE.MeshStandardMaterial({ metalness: 0.95 }))).toBe(
      true
    );
    expect(shouldAdoptEnvironmentMap(new THREE.MeshStandardMaterial({ metalness: 0.85 }))).toBe(
      true
    );
    expect(shouldAdoptEnvironmentMap(new THREE.MeshPhysicalMaterial({ metalness: 0.6 }))).toBe(
      true
    );

    // Mixed glTF ORM atlases set scalar metalness: 1 only as the map multiplier
    // while most texels are dielectric (metalnessMap.b = 0). Adopting envMap
    // would lift their diffuse fill 3.3x and wash out shadows.
    const orm = new THREE.Texture();
    expect(
      shouldAdoptEnvironmentMap(new THREE.MeshStandardMaterial({ metalness: 1, metalnessMap: orm }))
    ).toBe(false);
    orm.dispose();

    // 0.5 is the repo's most common unauthored default, not a metal.
    expect(shouldAdoptEnvironmentMap(new THREE.MeshStandardMaterial({ metalness: 0.5 }))).toBe(
      false
    );
    expect(
      shouldAdoptEnvironmentMap(
        new THREE.MeshPhysicalMaterial({ metalness: 0, envMapIntensity: 2.4 })
      )
    ).toBe(false);
  });

  it('ignores materials with no metallic BRDF at all', () => {
    expect(shouldAdoptEnvironmentMap(new THREE.MeshBasicMaterial())).toBe(false);
    expect(shouldAdoptEnvironmentMap(new THREE.PointsMaterial())).toBe(false);
    expect(shouldAdoptEnvironmentMap(new THREE.MeshPhongMaterial())).toBe(false);
  });
});

describe('adoptEnvironmentMap / releaseEnvironmentMap', () => {
  const buildScene = () => {
    const root = new THREE.Group();
    const geometry = new THREE.BufferGeometry();
    const steel = new THREE.MeshStandardMaterial({ metalness: 0.85, envMapIntensity: 1.2 });
    const concrete = new THREE.MeshStandardMaterial({ metalness: 0.1 });
    const cloth = new THREE.MeshPhysicalMaterial({ metalness: 0, envMapIntensity: 1.8 });
    const chrome = new THREE.MeshStandardMaterial({ metalness: 0.95 });

    const nested = new THREE.Group();
    nested.add(new THREE.Mesh(geometry, chrome));
    root.add(new THREE.Mesh(geometry, steel));
    root.add(new THREE.Mesh(geometry, concrete));
    // Multi-material mesh: the visitor has to walk the array.
    root.add(new THREE.Mesh(geometry, [cloth, chrome]));
    root.add(nested);

    return { root, geometry, steel, concrete, cloth, chrome };
  };

  it('gives the environment only to metals, once', () => {
    const { root, geometry, steel, concrete, cloth, chrome } = buildScene();
    const texture = new THREE.Texture();

    // steel + chrome; chrome appears twice but is one material object.
    expect(adoptEnvironmentMap(root, texture)).toBe(2);
    expect(steel.envMap).toBe(texture);
    expect(chrome.envMap).toBe(texture);
    // Left alone, so the fill budget for everything non-metallic is untouched
    // and the dead envMapIntensity on dielectrics stays dead.
    expect(concrete.envMap).toBeNull();
    expect(cloth.envMap).toBeNull();

    // Idempotent: nothing to do on a second pass, which is what makes the
    // 500 ms re-walk for newly mounted materials cheap.
    expect(adoptEnvironmentMap(root, texture)).toBe(0);

    texture.dispose();
    geometry.dispose();
  });

  it('picks up materials that mount after the first pass', () => {
    const { root, geometry, chrome } = buildScene();
    const texture = new THREE.Texture();
    adoptEnvironmentMap(root, texture);

    const latecomer = new THREE.MeshStandardMaterial({ metalness: 0.8 });
    root.add(new THREE.Mesh(geometry, latecomer));

    expect(adoptEnvironmentMap(root, texture)).toBe(1);
    expect(latecomer.envMap).toBe(texture);
    expect(chrome.envMap).toBe(texture);

    texture.dispose();
    geometry.dispose();
  });

  it('releases by identity so nothing holds a disposed target', () => {
    const { root, geometry, steel, chrome } = buildScene();
    const texture = new THREE.Texture();
    const foreign = new THREE.Texture();
    adoptEnvironmentMap(root, texture);

    // A material someone else pointed elsewhere is not ours to clear, and a
    // metalness changed after adoption must still let go.
    const other = new THREE.MeshStandardMaterial({ metalness: 0.9 });
    other.envMap = foreign;
    root.add(new THREE.Mesh(geometry, other));
    steel.metalness = 0.1;

    expect(releaseEnvironmentMap(root, texture)).toBe(2);
    expect(steel.envMap).toBeNull();
    expect(chrome.envMap).toBeNull();
    expect(other.envMap).toBe(foreign);

    texture.dispose();
    foreign.dispose();
    geometry.dispose();
  });
});

describe('night silhouette fill', () => {
  it('preserves daytime fill and caps the night lift', () => {
    expect(hemisphereFillIntensity(1)).toBe(HEMISPHERE_INTENSITY);
    expect(hemisphereFillIntensity(2)).toBe(HEMISPHERE_INTENSITY);
    expect(hemisphereFillIntensity(0)).toBeCloseTo(1.6);
    expect(hemisphereFillIntensity(-1)).toBeCloseTo(1.6);
  });
  it('keeps the twilight shoulder continuous and bounded', () => {
    for (let n = 0; n < 100; n++) {
      const a = hemisphereFillIntensity(n / 100);
      const b = hemisphereFillIntensity((n + 1) / 100);
      expect(a).toBeGreaterThanOrEqual(HEMISPHERE_INTENSITY);
      expect(a).toBeLessThan(2.9);
      expect(Math.abs(a - b)).toBeLessThan(0.065);
    }
  });
  it('supports civil-twilight shade without changing either endpoint', () => {
    const dusk = sampleAtmosphere(0, 18.5, 'clear').daylight;
    const previous = HEMISPHERE_INTENSITY + 1.38 * (1 - dusk * dusk * (3 - 2 * dusk));
    expect(hemisphereFillIntensity(dusk)).toBeGreaterThan(previous * 1.5);
    expect(hemisphereFillIntensity(dusk)).toBeLessThan(2.9);
    expect(hemisphereFillIntensity(sampleAtmosphere(0, 12, 'clear').daylight)).toBe(
      HEMISPHERE_INTENSITY
    );
    expect(hemisphereFillIntensity(sampleAtmosphere(0, 22, 'clear').daylight)).toBeCloseTo(1.6);
  });
});

describe('blue-hour fill floor', () => {
  const fillAt = (hour: number) => {
    const a = sampleAtmosphere(0, hour, 'clear');
    const sunUp = THREE.MathUtils.smoothstep(a.solarElevation, -0.1, 0.04);
    return {
      with: hemisphereFillIntensity(
        a.daylight,
        sunUp,
        blueHourFillWeight(a.solarElevation, a.twilight)
      ),
      without: hemisphereFillIntensity(a.daylight, sunUp),
    };
  };
  it('restates the sky blue-hour ramp exactly', () => {
    for (let h = 0; h <= 24; h += 0.05) {
      const a = sampleAtmosphere(0, h, 'clear');
      expect(blueHourFillWeight(a.solarElevation, a.twilight)).toBe(
        getSkyBlueHourWeight(a.solarElevation, a.twilight)
      );
    }
    expect(blueHourFillWeight(Number.NaN, 1)).toBe(0);
  });
  it('lifts 19:00 and leaves noon, 18:30, 20:30 and night exact', () => {
    for (const hour of [12, 17.5, 18.5, 20.5, 22, 0]) {
      const { with: lifted, without } = fillAt(hour);
      expect(lifted).toBe(without);
    }
    const dusk = fillAt(19);
    expect(dusk.with).toBeGreaterThan(dusk.without * 1.5);
    expect(dusk.with).toBeLessThan(2.9);
    expect(hemisphereFillIntensity(0, 0, 1)).toBe(BLUE_HOUR_FILL_INTENSITY);
  });
  it('stays continuous through the evening', () => {
    for (let h = 17; h < 21; h += 0.01) {
      expect(Math.abs(fillAt(h + 0.01).with - fillAt(h).with)).toBeLessThan(0.08);
    }
  });
});

describe('shared masonry and earth bounce', () => {
  it('warms grass-only daylight bounce while preserving energy and night colours', () => {
    const source = new THREE.Color('#6f806c');
    const original = source.clone();
    const luminance = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    for (const daylight of [0, 0.25, 0.5, 0.75, 1]) {
      const result = applyGroundBouncePalette(new THREE.Color(), source, daylight);
      expect(luminance(result)).toBeCloseTo(luminance(source), 12);
      if (daylight > 0) expect(result.r / result.g).toBeGreaterThan(source.r / source.g);
    }
    expect(source.equals(original)).toBe(true);
    expect(applyGroundBouncePalette(new THREE.Color(), source, 0).equals(source)).toBe(true);
  });
});

describe('daylight hemisphere energy', () => {
  it('keeps twilight, night and invalid samples exactly unchanged', () => {
    for (const daylight of [-100, 0, 0.25, 0.5, 0.85, NaN, Infinity, -Infinity]) {
      expect(daylightHemisphereGain(daylight)).toBe(1);
    }
    for (const hour of [0, 5.5, 6, 18, 18.25, 18.5, 22]) {
      expect(daylightHemisphereGain(sampleAtmosphere(0, hour, 'clear').daylight)).toBe(1);
    }
    expect(daylightHemisphereGain(100)).toBe(daylightHemisphereGain(1));
  });

  it('bounds clear-noon directional luminance by the existing hemisphere budget', () => {
    const sky = new THREE.Color('#a3cce2');
    const ground = applyGroundBouncePalette(new THREE.Color(), new THREE.Color('#6f806c'), 1);
    const gain = daylightHemisphereGain(sampleAtmosphere(0, 12, 'clear').daylight);
    const oldVertical = HEMISPHERE_INTENSITY * (luminance(sky) + luminance(ground)) * 0.5;
    sky.multiplyScalar(gain);
    ground.multiplyScalar(gain);
    expect(luminance(sky) * HEMISPHERE_INTENSITY).toBeCloseTo(HEMISPHERE_INTENSITY, 12);
    expect(luminance(ground)).toBeLessThan(luminance(sky));
    // Three's hemisphere equation is mix(ground, sky, normal.y * 0.5 + 0.5).
    for (let normalY = -1; normalY <= 1; normalY += 0.05) {
      const irradiance = ground.clone().lerp(sky, normalY * 0.5 + 0.5);
      expect(luminance(irradiance) * HEMISPHERE_INTENSITY).toBeLessThanOrEqual(
        HEMISPHERE_INTENSITY + 1e-12
      );
    }
    const newVertical = HEMISPHERE_INTENSITY * (luminance(sky) + luminance(ground)) * 0.5;
    expect(newVertical).toBeCloseTo(oldVertical * gain, 12);
    expect(newVertical).toBeLessThan(HEMISPHERE_INTENSITY);
    expect(gain).toBeGreaterThan(1.7);
    expect(gain).toBeLessThan(1.8);
  });

  it('preserves sky/ground chromaticity and relative storm attenuation', () => {
    const sky = new THREE.Color('#a3cce2');
    const ground = applyGroundBouncePalette(new THREE.Color(), new THREE.Color('#6f806c'), 1);
    const ratio = luminance(ground) / luminance(sky);
    const gain = daylightHemisphereGain(1);
    for (const weatherAttenuation of [1, 0.7, 0.4]) {
      const litSky = sky.clone().multiplyScalar(weatherAttenuation * gain);
      const litGround = ground.clone().multiplyScalar(weatherAttenuation * gain);
      expect(luminance(litSky)).toBeCloseTo(weatherAttenuation, 12);
      expect(luminance(litGround) / luminance(litSky)).toBeCloseTo(ratio, 12);
      for (const [source, lit] of [
        [sky, litSky],
        [ground, litGround],
      ]) {
        expect(lit.r / lit.g).toBeCloseTo(source.r / source.g, 12);
        expect(lit.b / lit.g).toBeCloseTo(source.b / source.g, 12);
      }
    }
  });

  it('enters full daylight monotonically with smooth, finite endpoints', () => {
    let previous = 1;
    for (let step = 0; step <= 100; step += 1) {
      const gain = daylightHemisphereGain(0.85 + (0.15 * step) / 100);
      expect(Number.isFinite(gain)).toBe(true);
      expect(gain).toBeGreaterThanOrEqual(previous);
      expect(gain).toBeLessThanOrEqual(daylightHemisphereGain(1));
      previous = gain;
    }
    const epsilon = 1e-5;
    expect((daylightHemisphereGain(0.85 + epsilon) - 1) / epsilon).toBeLessThan(0.002);
    expect(
      (daylightHemisphereGain(1) - daylightHemisphereGain(1 - epsilon)) / epsilon
    ).toBeLessThan(0.002);
  });
});

describe('night fill colour', () => {
  const chroma = (c: THREE.Color) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);

  it('leaves dawn, noon and dusk exactly unchanged', () => {
    for (const hour of [6, 12, 18]) {
      const colour = new THREE.Color('#e8a66d');
      const before = colour.clone();
      neutraliseNightFill(colour, sampleAtmosphere(0, hour, 'clear').daylight);
      expect(colour.equals(before), String(hour)).toBe(true);
    }
  });

  it('takes the saturated blue out of the 1.6 night lift while keeping its luminance', () => {
    // The night hemisphere (#384a64 at 1.6) is unoccluded, so it lit the hall's
    // steel deep blue under the work lights and drove the red channel of a blue
    // box in the yard to zero.
    const luminance = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const night = new THREE.Color('#384a64');
    const before = night.clone();
    neutraliseNightFill(night, sampleAtmosphere(0, 22, 'clear').daylight);
    // D-124: 0.55 -> 0.3. The hall now occludes the sky fill (indoor sky
    // term) and the hue-true toe no longer zeroes a weak channel, so the night
    // ground may read blue again (the target: "dark blue but readable").
    expect(chroma(night)).toBeLessThan(chroma(before) * 0.8);
    expect(night.b).toBeGreaterThan(night.r);
    expect(luminance(night)).toBeCloseTo(luminance(before), 6);
  });
});

describe('daylight fill colour', () => {
  const chroma = (c: THREE.Color) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
  const noon = sampleAtmosphere(0, 12, 'clear').daylight;

  it('pulls the noon sky fill toward neutral, keeping it cool and its luminance exact', () => {
    // final-med-12: the shaded hall aisle read sRGB (60, 87, 98) beside a
    // neutral (93, 99, 96), tree shadows on grass went teal, and a fifth of the
    // interior frames had a red channel at or below 5. The ambient, the
    // hemisphere sky and the IBL horizon all carried the raw #a3cce2 horizon.
    const fill = new THREE.Color('#a3cce2');
    const before = fill.clone();
    neutraliseDaylightFill(fill, noon);
    expect(chroma(fill)).toBeLessThan(chroma(before) * 0.5);
    expect(fill.b).toBeGreaterThan(fill.r * 1.2);
    expect(luminance(fill)).toBeCloseTo(luminance(before), 6);
  });

  it('pulls the noon zenith band harder, keeping blue its largest channel', async () => {
    // fx-ab3 (2026-11-06): the raw sky top is the bluest third of an up-facing
    // surface's fill, and the Neutral tone map multiplies a dark pixel's chroma,
    // so shade under the dock canopy read navy (28, 45, 55).
    const { DAYLIGHT_ZENITH_FILL_NEUTRALISE } = await import('./SceneEnvironmentIBL');
    const raw = new THREE.Color('#70aed8');
    const zenith = neutraliseDaylightFill(raw.clone(), noon, DAYLIGHT_ZENITH_FILL_NEUTRALISE);
    const horizonWeight = neutraliseDaylightFill(raw.clone(), noon);
    expect(chroma(zenith)).toBeLessThan(chroma(horizonWeight));
    expect(luminance(zenith)).toBeCloseTo(luminance(raw), 6);
    expect(zenith.b).toBeGreaterThan(zenith.g);
    expect(zenith.b).toBeGreaterThan(zenith.r);
    const night = new THREE.Color('#384a64');
    neutraliseDaylightFill(night, sampleAtmosphere(0, 22, 'clear').daylight, 0.9);
    expect(night.equals(new THREE.Color('#384a64'))).toBe(true);
    const { readFileSync } = await import('node:fs');
    const source = readFileSync('src/components/environment/SceneEnvironmentIBL.tsx', 'utf8');
    // litEnvSkyHue scales the zenith band's pull by (1 - term); the control at 0 restores it whole.
    expect(source).toMatch(
      /neutraliseDaylightFill\(\s*_top,\s*atmosphere\.daylight,\s*DAYLIGHT_ZENITH_FILL_NEUTRALISE \* \(1 - skyHue\)\s*\)/
    );
  });

  it('restoreDaylightHue undoes the ambient pull, luminance kept, and is inert at 0', async () => {
    const { restoreDaylightHue } = await import('./SceneEnvironmentIBL');
    const raw = new THREE.Color('#a3cce2');
    const pulled = neutraliseDaylightFill(raw.clone(), noon);
    const back = restoreDaylightHue(pulled.clone(), noon, 1);
    expect(back.r).toBeCloseTo(raw.r, 6);
    expect(back.b).toBeCloseTo(raw.b, 6);
    expect(restoreDaylightHue(pulled.clone(), noon, 0).equals(pulled)).toBe(true);
  });

  it('is exactly inert at night, where the night neutralisation owns the colour', () => {
    const night = new THREE.Color('#384a64');
    const before = night.clone();
    neutraliseDaylightFill(night, sampleAtmosphere(0, 22, 'clear').daylight);
    expect(night.equals(before)).toBe(true);
  });

  it('hands over from the night term without a step', () => {
    let previous: THREE.Color | null = null;
    for (let daylight = 0; daylight <= 1.0001; daylight += 0.01) {
      const colour = new THREE.Color('#7186ad');
      neutraliseDaylightFill(neutraliseNightFill(colour, daylight), daylight);
      if (previous) {
        expect(colorDistanceSquared(colour, previous), daylight.toFixed(2)).toBeLessThan(0.0004);
      }
      previous = colour;
    }
  });

  it('switches off as one paired control', () => {
    const fill = new THREE.Color('#a3cce2');
    DAYLIGHT_FILL_NEUTRALISE_STRENGTH.value = 0;
    try {
      neutraliseDaylightFill(fill, noon);
    } finally {
      DAYLIGHT_FILL_NEUTRALISE_STRENGTH.value = 1;
    }
    expect(fill.equals(new THREE.Color('#a3cce2'))).toBe(true);
  });
});

describe('sunrise shadow contrast', () => {
  it('trims the twilight shoulder only while the sun is up', () => {
    const daylight = sampleAtmosphere(0, 6, 'clear').daylight;
    expect(hemisphereFillIntensity(daylight, 1)).toBeLessThan(
      hemisphereFillIntensity(daylight) * 0.8
    );
    expect(hemisphereFillIntensity(daylight, 0)).toBe(hemisphereFillIntensity(daylight));
    expect(hemisphereFillIntensity(1, 1)).toBe(HEMISPHERE_INTENSITY);
    expect(hemisphereFillIntensity(0, 0)).toBeCloseTo(1.6);
  });
});

describe('twilight fill colour', () => {
  const chroma = (c: THREE.Color) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
  const luminance = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

  it('greys the mauve horizon fill at 18:30 toward a warm neutral, keeping its luminance', async () => {
    // Measured live at 18:30: hemisphere sky #a5908f at 2.23 carried 56% of
    // the yard tarmac's light and tinted it violet (78.7, 59.7, 52.7).
    const { neutraliseTwilightFill } = await import('./SceneEnvironmentIBL');
    const fill = new THREE.Color('#a5908f');
    const before = fill.clone();
    neutraliseTwilightFill(fill, sampleAtmosphere(0, 18.5, 'clear').solarElevation);
    expect(chroma(fill)).toBeLessThan(chroma(before) * 0.5);
    expect(luminance(fill)).toBeCloseTo(luminance(before), 6);
    // Warm neutral: red at least green, green above blue.
    expect(fill.r).toBeGreaterThanOrEqual(fill.g);
    expect(fill.g).toBeGreaterThan(fill.b);
  });

  it('leaves noon and deep night exactly as they were', async () => {
    const { neutraliseTwilightFill } = await import('./SceneEnvironmentIBL');
    for (const hour of [12, 22]) {
      const fill = new THREE.Color('#a5908f');
      neutraliseTwilightFill(fill, sampleAtmosphere(0, hour, 'clear').solarElevation);
      expect(fill.getHexString()).toBe('a5908f');
    }
  });

  it('is applied to the hemisphere fill in the frame update', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync('src/components/environment/SceneEnvironmentIBL.tsx', 'utf8');
    // D-124: the frame update builds the legacy (sun-down) fill in
    // `_legacySky` and lerps it into `hemisphere.color` with the contract fill.
    expect(source).toMatch(/neutraliseTwilightFill\(_legacySky, atmosphere\.solarElevation\)/);
    expect(source).toMatch(/hemisphere\.color\.copy\(_legacySky\)/);
  });
});

describe('daylight sky fill (D-124)', () => {
  const luma = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

  it('keeps noon, holds over 0.93 of it at a 7 degree sun, falls with elevation, follows weather', async () => {
    const { daySkyFill, skyFillNoonLevel, SKY_FILL_NOON, SKY_FILL_ELEVATION_EXPONENT } =
      await import('./SceneEnvironmentIBL');
    const noonE = sampleAtmosphere(0, 12, 'clear').solarElevation;
    // The contract's noon value, unchanged by the low-sun curve.
    expect(skyFillNoonLevel).toBeCloseTo(
      SKY_FILL_NOON * Math.pow(noonE, SKY_FILL_ELEVATION_EXPONENT),
      12
    );
    expect(daySkyFill(noonE)).toBeCloseTo(skyFillNoonLevel, 12);
    // Lake at 17.25: on level ground at a 7 degree sun the
    // sky gives about what the sun does, so the fill holds about noon's level.
    // (0.75-0.9 before; shaded lawn then read near black on the combined build.)
    const golden = sampleAtmosphere(0, 17.25, 'clear').solarElevation;
    expect(daySkyFill(golden) / skyFillNoonLevel).toBeGreaterThan(0.93);
    expect(daySkyFill(golden) / skyFillNoonLevel).toBeLessThanOrEqual(1);
    expect(daySkyFill(0)).toBe(0);
    expect(daySkyFill(0.6, 0.5)).toBeCloseTo(daySkyFill(0.6) * 0.5, 12);
    let previous = -1;
    for (let e = 0; e <= 1; e += 0.01) {
      expect(daySkyFill(e)).toBeGreaterThanOrEqual(previous);
      previous = daySkyFill(e);
    }
  });

  it('takes over from the legacy fill between daylight 0.5 and 0.8', async () => {
    const { skyFillContractWeight } = await import('./SceneEnvironmentIBL');
    expect(skyFillContractWeight(0.4)).toBe(0);
    expect(skyFillContractWeight(0.9)).toBe(1);
    expect(skyFillContractWeight(Number.NaN)).toBe(1);
  });

  it('carries its energy in the colours, and turns blue-violet at golden hour', async () => {
    const { skyFillColours, daySkyFill } = await import('./SceneEnvironmentIBL');
    const sky = new THREE.Color();
    const ground = new THREE.Color();
    const horizon = new THREE.Color(0.9, 0.75, 0.5);
    const top = new THREE.Color(0.3, 0.5, 0.9);
    const albedo = new THREE.Color(0.3, 0.3, 0.25);
    skyFillColours(sky, ground, horizon, top, albedo, 1, 0.62, 1, 0);
    expect(luma(sky)).toBeCloseTo(daySkyFill(0.62), 6);
    expect(luma(ground)).toBeLessThan(luma(sky));
    skyFillColours(sky, ground, horizon, top, albedo, 0.9, 0.2, 1, 0.8);
    expect(luma(sky)).toBeCloseTo(daySkyFill(0.2), 6);
    expect(sky.b).toBeGreaterThan(sky.g);
    expect(sky.b).toBeGreaterThan(sky.r);
    // D-124: a red sunset horizon never leaves the fill with green lowest.
    skyFillColours(sky, ground, new THREE.Color(1, 0.45, 0.2), top, albedo, 0.9, 0.2, 1, 0.8);
    expect(sky.g).toBeGreaterThanOrEqual(sky.r);
    expect(sky.b).toBeGreaterThan(sky.g);
    expect(luma(sky)).toBeCloseTo(daySkyFill(0.2), 6);
  });
});

describe('reflection level (D-124)', () => {
  const luma = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  // The noon bands as they reach the PMREM: the sky top and the day horizon.
  const top = new THREE.Color('#70aed8');
  const horizon = new THREE.Color('#a3cce2');
  const ground = new THREE.Color('#6f806c');

  it('weights the bands as the real source integrates over the upper hemisphere', async () => {
    const { ENVIRONMENT_HORIZON_WEIGHT } = await import('./SceneEnvironmentIBL');
    const texture = createEnvironmentSource(256, 128);
    const below = new THREE.Vector3(0, -1, 0);
    writeEnvironmentBands(texture, top, horizon, ground, below, new THREE.Color(0, 0, 0));
    const data = texture.image.data as Float32Array;
    const { width, height } = texture.image;
    let weighted = 0;
    let weights = 0;
    for (let y = 0; y < height; y += 1) {
      const elevation = ((y + 0.5) / height - 0.5) * Math.PI;
      const mu = Math.sin(elevation);
      if (mu <= 0) continue;
      // cos(theta) x the row's solid angle, which carries a cos(elevation).
      const w = mu * Math.cos(elevation);
      for (let x = 0; x < width; x += 1) {
        const o = (y * width + x) * 4;
        weighted += w * (0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]);
        weights += w;
      }
    }
    const integrated = weighted / weights;
    const analytic =
      (1 - ENVIRONMENT_HORIZON_WEIGHT) * luma(top) + ENVIRONMENT_HORIZON_WEIGHT * luma(horizon);
    expect(integrated / analytic).toBeGreaterThan(0.99);
    expect(integrated / analytic).toBeLessThan(1.01);
    texture.dispose();
  });

  it('makes the mean reflected sky equal the up-facing fill over pi', async () => {
    const { environmentReflectionLevel, ENVIRONMENT_HORIZON_WEIGHT, skyFillNoonLevel } =
      await import('./SceneEnvironmentIBL');
    const fill = new THREE.Color(1, 1, 1).multiplyScalar(skyFillNoonLevel);
    const level = environmentReflectionLevel(fill, top, horizon);
    const bandMean =
      (1 - ENVIRONMENT_HORIZON_WEIGHT) * luma(top) + ENVIRONMENT_HORIZON_WEIGHT * luma(horizon);
    expect(level * bandMean).toBeCloseTo(skyFillNoonLevel / Math.PI, 6);
    // Noon: the bands are about twice what the 4.3:1 fill implies, so the
    // level sits near 0.5, above the old 0.3 and below the dome's 1.
    expect(level).toBeGreaterThan(ENVIRONMENT_INTENSITY);
    expect(level).toBeLessThan(0.7);
  });

  it('never lets a reflection out-shine its sky, and stays finite on black bands', async () => {
    const { environmentReflectionLevel, ENVIRONMENT_LEVEL_MAX } =
      await import('./SceneEnvironmentIBL');
    const nightFill = new THREE.Color(0.08, 0.09, 0.14);
    const nightTop = new THREE.Color(0.002, 0.004, 0.012);
    expect(environmentReflectionLevel(nightFill, nightTop, nightTop)).toBe(ENVIRONMENT_LEVEL_MAX);
    const black = new THREE.Color(0, 0, 0);
    expect(environmentReflectionLevel(nightFill, black, black)).toBe(ENVIRONMENT_LEVEL_MAX);
    expect(ENVIRONMENT_LEVEL_MAX).toBeLessThanOrEqual(1);
  });

  it('lifts only smooth dielectrics to the dome and dims reflections under the roof', async () => {
    const { readFileSync } = await import('node:fs');
    const shader = readFileSync('src/shaders/interiorLighting.ts', 'utf8');
    expect(shader).toMatch(/litDomeGain = metalnessFactor < 0\.6/);
    expect(shader).toMatch(/radiance \*= mix\( 1\.0, litDomeGain, millosDielectricSpec \)/);
    expect(shader).toMatch(/radiance \*= millosSkyVisibility/);
    expect(shader).not.toMatch(/1\.0 \+ 1\.55 \* millosDielectricSpec/);
  });
});

describe('dusk ceiling (D-124)', () => {
  it('leaves the daytime contract fill alone and holds dusk to a plateau', async () => {
    const { skyFillCeiling, daySkyFill, skyFillNoonLevel, DUSK_FILL_PLATEAU } =
      await import('./SceneEnvironmentIBL');
    // By day the ceiling is the contract's own level, so noon and 17.25 cannot move.
    for (const hour of [9, 12, 15, 17.25]) {
      const e = sampleAtmosphere(0, hour, 'clear').solarElevation;
      expect(skyFillCeiling(e)).toBeGreaterThanOrEqual(daySkyFill(e));
    }
    // Around sunset and after it, never below the plateau and never above golden's.
    const golden = skyFillCeiling(sampleAtmosphere(0, 17.25, 'clear').solarElevation);
    for (const hour of [18, 18.25, 18.5, 19, 22]) {
      const ceiling = skyFillCeiling(sampleAtmosphere(0, hour, 'clear').solarElevation);
      expect(ceiling).toBeGreaterThanOrEqual(skyFillNoonLevel * DUSK_FILL_PLATEAU - 1e-9);
      expect(ceiling).toBeLessThanOrEqual(golden + 1e-9);
    }
    expect(Number.isFinite(skyFillCeiling(Number.NaN))).toBe(true);
  });

  it('caps a fill pair by one scale, keeping its hue and its sky:ground ratio', async () => {
    const { capSkyFill } = await import('./SceneEnvironmentIBL');
    const sky = new THREE.Color(0.9, 0.8, 0.6);
    const ground = new THREE.Color(0.3, 0.25, 0.2);
    const ratio = sky.r / ground.r;
    capSkyFill(sky, ground, 0.4);
    expect(0.2126 * sky.r + 0.7152 * sky.g + 0.0722 * sky.b).toBeCloseTo(0.4, 9);
    expect(sky.r / ground.r).toBeCloseTo(ratio, 9);
    expect(sky.r / sky.b).toBeCloseTo(0.9 / 0.6, 9);
    const dim = new THREE.Color(0.1, 0.1, 0.1);
    capSkyFill(dim, ground, 0.4);
    expect(dim.r).toBe(0.1);
  });
});

describe('golden-hour exposure lift', () => {
  const sinDeg = (d: number) => Math.sin((d * Math.PI) / 180);

  it('is 1 at noon and night, +0.3 stop from 7 degrees to the horizon', async () => {
    const { goldenExposureLift, GOLDEN_EXPOSURE_LIFT } = await import('./SceneEnvironmentIBL');
    expect(GOLDEN_EXPOSURE_LIFT).toBeCloseTo(Math.pow(2, 0.3), 2);
    expect(goldenExposureLift(sinDeg(25))).toBe(1);
    expect(goldenExposureLift(sinDeg(60))).toBe(1);
    expect(goldenExposureLift(sinDeg(7))).toBeCloseTo(GOLDEN_EXPOSURE_LIFT, 9);
    expect(goldenExposureLift(0)).toBeCloseTo(GOLDEN_EXPOSURE_LIFT, 9);
    expect(goldenExposureLift(sinDeg(-6))).toBe(1);
    expect(goldenExposureLift(-1)).toBe(1);
    expect(goldenExposureLift(Number.NaN)).toBe(1);
  });

  it('follows the real sun: noon and 22 untouched, 17.25 lifted', async () => {
    const { goldenExposureLift } = await import('./SceneEnvironmentIBL');
    const height = (hour: number) =>
      sampleCelestial(sampleAtmosphere(0, hour, 'clear')).sunDirection[1];
    expect(goldenExposureLift(height(12))).toBe(1);
    expect(goldenExposureLift(height(22))).toBe(1);
    expect(goldenExposureLift(height(17.25))).toBeGreaterThan(1.15);
  });
});

describe('low-sun arm (litLowSun)', () => {
  const luma = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const height = (hour: number) =>
    sampleCelestial(sampleAtmosphere(0, hour, 'clear')).sunDirection[1];

  it('vanishes from 25 degrees of sun: noon is bit-exact', async () => {
    const { applyLowSunFill, lowSunWeight, lowSunHueWeight, skyFillNoonLevel } =
      await import('./SceneEnvironmentIBL');
    expect(lowSunWeight(Math.sin((25 * Math.PI) / 180))).toBe(0);
    expect(lowSunWeight(height(12))).toBe(0);
    expect(lowSunHueWeight(height(12))).toBe(0);
    const sky = new THREE.Color(0.5, 0.6, 0.9).multiplyScalar(skyFillNoonLevel);
    const ground = new THREE.Color(0.2, 0.2, 0.15);
    const [s0, g0] = [sky.clone(), ground.clone()];
    applyLowSunFill(sky, ground, height(12), 1, 1);
    expect(sky.equals(s0) && ground.equals(g0)).toBe(true);
  });

  it('is bit-exact at 22:00 and when the term is 0', async () => {
    const { applyLowSunFill, lowSunHueWeight } = await import('./SceneEnvironmentIBL');
    expect(lowSunHueWeight(height(22))).toBe(0);
    const sky = new THREE.Color(0.01, 0.015, 0.03);
    const ground = new THREE.Color(0.004, 0.004, 0.005);
    const [s0, g0] = [sky.clone(), ground.clone()];
    applyLowSunFill(sky, ground, height(22), 1, 1);
    expect(sky.equals(s0) && ground.equals(g0)).toBe(true);
    const bright = new THREE.Color(1, 0.8, 0.9);
    const b0 = bright.clone();
    applyLowSunFill(bright, ground, height(17.25), 1, 0);
    expect(bright.equals(b0)).toBe(true);
  });

  it('holds the 17.25 fill near half of noon, skylight-coloured (b > g >= r)', async () => {
    const { applyLowSunFill, skyFillNoonLevel, LOW_SUN_FILL_LEVEL } =
      await import('./SceneEnvironmentIBL');
    // The fill the contract gives at 7 degrees: 0.98 of noon, lilac.
    const sky = new THREE.Color(1, 0.9, 1.05);
    sky.multiplyScalar((0.98 * skyFillNoonLevel) / luma(sky));
    const ground = new THREE.Color(0.3, 0.2, 0.1);
    applyLowSunFill(sky, ground, height(17.25), 1, 1);
    expect(luma(sky) / skyFillNoonLevel).toBeCloseTo(LOW_SUN_FILL_LEVEL, 2);
    expect(sky.b).toBeGreaterThan(sky.g);
    expect(sky.g).toBeGreaterThanOrEqual(sky.r);
  });

  it('reports what the hue step took, signed, for the hall to give back (litHallLowSun)', async () => {
    const { applyLowSunFill } = await import('./SceneEnvironmentIBL');
    const taken = { sky: new THREE.Color(9, 9, 9), ground: new THREE.Color(9, 9, 9) };
    // 17.25: the hue step runs; before = after + taken, channel by channel.
    const sky = new THREE.Color(0.3, 0.29, 0.31);
    const ground = new THREE.Color(0.3, 0.2, 0.1);
    const [s0, g0] = [sky.clone(), ground.clone()];
    applyLowSunFill(sky, ground, height(17.25), 1, 1, taken);
    expect(taken.sky.b).toBeLessThan(0);
    expect(taken.sky.r).toBeGreaterThan(0);
    // The level cap does not bite at this fill, so the hue step is the whole change.
    for (const k of ['r', 'g', 'b'] as const) {
      expect(sky[k] + taken.sky[k]).toBeCloseTo(s0[k], 9);
      expect(ground[k] + taken.ground[k]).toBeCloseTo(g0[k], 9);
    }
    // Noon and 22:00: nothing taken, nothing given back.
    for (const hour of [12, 22]) {
      applyLowSunFill(new THREE.Color(0.3, 0.3, 0.4), ground.clone(), height(hour), 1, 1, taken);
      expect(taken.sky.equals(new THREE.Color(0, 0, 0))).toBe(true);
      expect(taken.ground.equals(new THREE.Color(0, 0, 0))).toBe(true);
    }
  });

  it('keeps the dusk fill falling with the sun (16.5 to 19)', async () => {
    const { lowSunFillCeiling } = await import('./SceneEnvironmentIBL');
    const hours = [16.5, 17.25, 17.75, 18, 18.25, 18.5, 19];
    const caps = hours.map((hour) => lowSunFillCeiling(height(hour)));
    for (let i = 1; i < caps.length; i++) expect(caps[i]).toBeLessThanOrEqual(caps[i - 1]);
  });
});
