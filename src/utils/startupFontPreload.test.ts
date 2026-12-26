import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const asked = vi.hoisted(() => ({ fonts: [] as unknown[], offline: false }));
vi.mock('troika-three-text', () => ({
  preloadFont: (request: unknown, done: () => void) => {
    if (asked.offline) throw new Error('no such file');
    asked.fonts.push(request);
    done();
  },
}));

import { clear, suspend } from 'suspend-react';
import { preloadStartupFonts, STARTUP_FONTS } from './startupFontPreload';

const sources = readdirSync('src/components', { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.tsx') && !file.includes('.test.'))
  .map((file) => readFileSync(path.join('src/components', file), 'utf8'));
const named = (pattern: RegExp) =>
  new Set(sources.flatMap((source) => [...source.matchAll(pattern)].map((match) => match[1])));

/** What drei's <Text> does with a sign in this font: throws while it has to wait. */
const draw = ({ font, characters }: (typeof STARTUP_FONTS)[number]) => {
  const load = vi.fn(() => new Promise(() => {}));
  suspend(load, ['troika-text', font, characters]);
  return load;
};

afterEach(() => {
  clear();
  asked.fonts.length = 0;
  asked.offline = false;
});

describe('the fonts of the opening world', () => {
  it('lists every font and every set of characters the scene’s signs name', () => {
    const fonts = named(/fonts\/([\w-]+\.ttf)/g);
    expect(fonts.size).toBeGreaterThan(2);
    for (const file of fonts)
      expect(STARTUP_FONTS, file).toContainEqual({
        font: `${import.meta.env.BASE_URL}fonts/${file}`,
      });
    for (const characters of named(/\bcharacters="([^"]+)"/g))
      expect(STARTUP_FONTS).toContainEqual({ font: expect.any(String), characters });
  });

  it('uses the key drei’s <Text> waits under', () => {
    expect(readFileSync('node_modules/@react-three/drei/core/Text.js', 'utf8')).toContain(
      "['troika-text', font, characters]"
    );
  });

  it('lets each sign be drawn without waiting, and asks for each font once', async () => {
    expect(() => draw(STARTUP_FONTS[0])).toThrow();
    clear();
    preloadStartupFonts();
    preloadStartupFonts();
    await vi.waitFor(() => expect(asked.fonts).toEqual(STARTUP_FONTS));
    await vi.waitFor(() => {
      for (const sign of STARTUP_FONTS) expect(draw(sign)).not.toHaveBeenCalled();
    });
  });

  it('does not turn a font that could not be fetched into an error for the world', async () => {
    asked.offline = true;
    preloadStartupFonts();
    await vi.waitFor(() => {
      for (const sign of STARTUP_FONTS) expect(draw(sign)).not.toHaveBeenCalled();
    });
    expect(asked.fonts).toEqual([]);
  });

  it('starts with the other downloads, before the scene’s own files are fetched', () => {
    expect(readFileSync('src/App.tsx', 'utf8')).toMatch(
      /^preloadStartupWorldAssets\([^;]*\);\npreloadStartupFonts\(\);$/m
    );
  });
});
