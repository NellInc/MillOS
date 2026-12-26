import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SOUNDTRACK_DIRECTORY,
  catalogueAudioFiles,
  compareShippedAudio,
  listAudioFiles,
} from './shipped-audio.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const catalogue = catalogueAudioFiles(read('src/audio/millosSoundtrackCatalog.ts'));

let scratch = null;
afterEach(() => {
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
  scratch = null;
});

function buildWith(files) {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'millos-audio-'));
  for (const file of files) {
    const target = path.join(scratch, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, '');
  }
  return compareShippedAudio(listAudioFiles(scratch), catalogue);
}

describe('the sound files a build carries', () => {
  it('reads the eight songs from the catalogue, and all of them are in public/', () => {
    expect(catalogue).toHaveLength(8);
    for (const file of catalogue) {
      expect(file.startsWith(`${SOUNDTRACK_DIRECTORY}/`)).toBe(true);
      expect(fs.existsSync(path.join(root, 'public', file)), file).toBe(true);
    }
  });

  it('passes a build that holds exactly the catalogue', () => {
    expect(buildWith(catalogue)).toEqual({ unexpected: [], missing: [] });
  });

  it('finds a stray song at the root, in a folder or in another format', () => {
    const strays = ['Space Jazz.mp3', 'assets/hum.ogg', 'landing/media/intro.WAV'];
    expect(buildWith([...catalogue, ...strays]).unexpected).toEqual(strays);
  });

  it('finds a missing song', () => {
    expect(buildWith(catalogue.slice(1)).missing).toEqual([catalogue[0]]);
  });

  it('keeps the older versions’ ten songs in public/, out of this build', () => {
    const rootSongs = fs
      .readdirSync(path.join(root, 'public'))
      .filter((name) => /\.mp3$/i.test(name));
    expect(rootSongs).toHaveLength(10);
    const notices = read('THIRD_PARTY_NOTICES.md');
    for (const song of rootSongs) {
      expect(read('vite.config.ts')).not.toContain(song);
      expect(read('scripts/validate-bundle.mjs')).not.toContain(song);
      expect(notices).toContain(song.replace(/( Feat James Gavins)?\.mp3$/, ''));
    }
  });
});
