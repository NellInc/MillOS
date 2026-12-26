/**
 * The lettering of the world's signs, asked for with the first downloads.
 *
 * drei's <Text> waits for its font inside the render, under a key of its own. The world stands
 * under one Suspense boundary, so the first sign in each font threw away the whole unfinished
 * world and had it built again: three times over in a start on GitHub's Mac (26 December 2026),
 * some five seconds each. With drei's own cache already filled, the render walks past.
 *
 * Working if no <Text> of the opening world makes it start over. `startupFontPreload.test.ts`
 * holds this list against the fonts and characters the scene's files name, and the key against
 * drei's.
 */
import { preload } from 'suspend-react';

const fontUrl = (file: string) => `${import.meta.env.BASE_URL}fonts/${file}`;

/** What the scene's signs pass to drei. */
export const STARTUP_FONTS: ReadonlyArray<{ font: string; characters?: string }> = [
  { font: fontUrl('Inter-Regular.ttf') },
  { font: fontUrl('MedievalSharp.ttf') },
  { font: fontUrl('RiversideRosario-Regular.ttf') },
  // The bus shelter's notice names its characters, which makes a key of its own.
  {
    font: fontUrl('Inter-Regular.ttf'),
    characters: 'ROUTE INFORMATIONBUS AT THE STOPSERVICE HOURS06:00 TO 22:00',
  },
];

export function preloadStartupFonts(): void {
  const library = import('troika-three-text');
  for (const { font, characters } of STARTUP_FONTS)
    preload(
      () =>
        library
          .then(
            ({ preloadFont }) =>
              new Promise<void>((done) => preloadFont({ font, characters }, () => done()))
          )
          // The sign asks for its letters again when it is drawn. Kept as an error, one lost
          // download would be thrown at every sign, and the world with them.
          .catch(() => undefined),
      ['troika-text', font, characters]
    );
}
