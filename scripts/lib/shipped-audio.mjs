import fs from 'node:fs';
import path from 'node:path';

/** The album lives here. Effects have their own catalogue and directory. */
export const SOUNDTRACK_DIRECTORY = 'audio/millos-originals';

const AUDIO_EXTENSIONS = new Set([
  '.aac',
  '.aif',
  '.aiff',
  '.flac',
  '.m4a',
  '.mp3',
  '.oga',
  '.ogg',
  '.opus',
  '.wav',
  '.weba',
]);

export function isAudioFile(file) {
  return AUDIO_EXTENSIONS.has(path.extname(file).toLowerCase());
}

/**
 * The files the game can play, read out of the catalogue's own source rather
 * than copied from it: a second list is how ten tracks nothing plays went on
 * being shipped.
 */
export function catalogueAudioFiles(catalogueSource) {
  return [...catalogueSource.matchAll(/\bfile:\s*asset\('([^']+)'\)/g)].map((match) => match[1]);
}

/** Every audio file under a directory, at any depth, as sorted forward-slash paths. */
export function listAudioFiles(directory) {
  return fs
    .readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && isAudioFile(entry.name))
    .map((entry) =>
      path.relative(directory, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')
    )
    .sort();
}

/** What a build carries that the game never plays, and what it plays that is missing. */
export function compareShippedAudio(shipped, catalogue) {
  const wanted = new Set(catalogue);
  const present = new Set(shipped);
  return {
    unexpected: shipped.filter((file) => !wanted.has(file)),
    missing: catalogue.filter((file) => !present.has(file)),
  };
}
