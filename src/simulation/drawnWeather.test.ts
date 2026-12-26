import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/**
 * The store says storm from the minute its incident opens, and the rain is some minutes away then
 * (`liveSky.ts`). So whatever is drawn asks `shownWeather`: otherwise the pigeons go to shelter and
 * the garden beds turn dark under a clear sky.
 */
const STORE_WORD =
  /\b(?:state|s|game|getState\(\))\.weather\s*[!=]==\s*'(?:clear|cloudy|rain|storm)'/;
/** The driver of the drawn weather itself: it has to know what the store says. */
const DRIVER = 'environment/weather/WeatherDriver.tsx';

it('compares the sky that is drawn, never the word in the store', () => {
  const asks = readdirSync('src/components', { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file))
    .filter((file) => STORE_WORD.test(readFileSync(`src/components/${file}`, 'utf8')));
  expect(asks).toEqual([DRIVER]);
});
