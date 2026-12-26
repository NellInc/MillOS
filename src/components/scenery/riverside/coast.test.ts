import { FogExp2, Mesh, Scene, ShaderMaterial } from 'three';
import { expect, it } from 'vitest';
import { type AtmosphereWeather, sampleAtmosphere } from '../../../simulation/atmosphere';
import { coast, coastalLight } from './coast';

const at = (hour: number, weather: AtmosphereWeather = 'clear') =>
  coastalLight(sampleAtmosphere(2, hour, weather));

it('moves the key across the coach and hands the tables over to the lamps at night', () => {
  const dawn = at(6.5),
    noon = at(12),
    dusk = at(17.5),
    night = at(22);
  expect(dawn.sun.x).toBeLessThan(0);
  expect(dusk.sun.x).toBeGreaterThan(0);
  expect(dawn.amber).toBeGreaterThan(0);
  expect(dusk.amber).toBeGreaterThan(dawn.amber);
  expect(noon.amber).toBe(0);
  expect(night.amber).toBe(0);
  expect(noon.fill.b).toBeGreaterThan(at(12, 'cloudy').fill.b);
  expect(noon.lamps).toBeLessThan(at(12, 'storm').lamps);
  expect(night.lamps).toBeGreaterThan(dusk.lamps);
  expect(at(24)).toEqual(at(0));
});

it('relights the same coastal view without changing the journey position', () => {
  const scene = new Scene();
  const train = coast(scene);
  const dome = scene.children.find(
    (o) => o instanceof Mesh && o.material instanceof ShaderMaterial
  );
  if (!(dome instanceof Mesh) || !(scene.fog instanceof FogExp2))
    throw new Error('Missing coastal sky or mist');
  const u = dome.material.uniforms;
  train.move(22);
  const distance = u.journey.value;
  train.illuminate(at(17.5));
  const clear = scene.fog.density;
  expect(u.sunDisk.value).toBeGreaterThan(0);
  for (const weather of ['rain', 'storm'] as const) {
    train.illuminate(at(17.5, weather));
    expect(u.sunDisk.value).toBe(0);
    expect(u.amber.value).toBe(0);
    expect(scene.fog.density).toBeGreaterThan(clear);
    train.illuminate(at(22, weather));
    expect(u.moonDisk.value).toBe(0);
    expect(u.stars.value).toBe(0);
  }
  train.illuminate(at(22));
  expect(u.moonDisk.value).toBeGreaterThan(0);
  expect(u.stars.value).toBeGreaterThan(0);
  train.illuminate(at(12));
  expect(u.sunDisk.value).toBeGreaterThan(0);
  expect(u.stars.value).toBe(0);
  expect(u.journey.value).toBe(distance);
});
