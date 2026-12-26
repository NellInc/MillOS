import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { listFontFiles, readFontNames } from './font-names.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const notices = read('THIRD_PARTY_NOTICES.md');
const relative = (file) => path.relative(root, file);

/** The archived versions (public/v0.10 and so on) are sealed copies and stay as they were. */
const isArchive = (name) => /^v\d+\.\d+$/.test(name);
const fonts = ['public', 'src/assets']
  .flatMap((folder) => listFontFiles(path.join(root, folder), isArchive))
  .map((file) => ({ file, names: readFontNames(file) }));

const licencesIn = (folder) =>
  fs
    .readdirSync(folder)
    .filter((name) => /-OFL\.txt$/.test(name))
    .map((name) => fs.readFileSync(path.join(folder, name), 'utf8'));

const carriesFullLicence = (text) =>
  text.includes('SIL OPEN FONT LICENSE Version 1.1') &&
  text.includes('PERMISSION & CONDITIONS') &&
  text.includes('OTHER DEALINGS IN THE FONT SOFTWARE.');

describe('fonts and their licences', () => {
  it('finds the fonts it is meant to check', () => {
    expect(new Set(fonts.map(({ file }) => relative(path.dirname(file))))).toEqual(
      new Set(['public/fonts', 'public/landing/fonts', 'src/assets/fonts'])
    );
  });

  it('keeps the full licence beside every font, under the font’s own copyright line', () => {
    const unlicensed = fonts.filter(
      ({ file, names }) =>
        !licencesIn(path.dirname(file)).some(
          (text) => carriesFullLicence(text) && text.split('PREAMBLE')[0].includes(names.copyright)
        )
    );
    expect(unlicensed.map(({ file }) => relative(file))).toEqual([]);
  });

  it('ships the licence of the fonts bundled from src, which carry no text of their own', () => {
    const shipped = licencesIn(path.join(root, 'public/fonts'));
    for (const { file, names } of fonts.filter((font) => relative(font.file).startsWith('src/'))) {
      expect(
        shipped.some((text) => text.includes(names.copyright)),
        relative(file)
      ).toBe(true);
    }
  });

  it('names every font in the notices', () => {
    const missing = fonts.filter(
      ({ names }) =>
        !notices.includes(names.family.replace(/(?: (?:SemiBold|Regular|Light))+$/, ''))
    );
    expect(missing.map(({ file, names }) => `${relative(file)}: ${names.family}`)).toEqual([]);
  });
});

describe('THIRD_PARTY_NOTICES.md', () => {
  it('lists every library the app depends on', () => {
    const { dependencies } = JSON.parse(read('package.json'));
    const listed = new Set(notices.match(/@?[\w.-]+(?:\/[\w.-]+)?/g));
    expect(Object.keys(dependencies).filter((name) => !listed.has(name))).toEqual([]);
  });

  it('lists every AI model a player can download', () => {
    const profiles = read('src/utils/webgpuClient.ts')
      .split('export const WEBGPU_MODEL_PROFILES')[1]
      .split('} as const satisfies')[0];
    const models = [...profiles.matchAll(/^ {2}'([^']+-MLC)':/gm)].map((match) => match[1]);
    expect(models.length).toBeGreaterThan(0);
    expect(models.filter((model) => !notices.includes(`\`${model}\``))).toEqual([]);
  });

  it('lists the announcer’s voice models, with their non-commercial licence', () => {
    const models = [...read('src/audio/paVoice.ts').matchAll(/'(phonon-40m-\w+)'/g)];
    expect(models.length).toBeGreaterThan(0);
    for (const [, model] of models) expect(notices).toContain(`gradium/${model}`);
    expect(notices).toContain('CC BY-NC 4.0');
  });

  it('credits every model file that came from somebody else', () => {
    const { assets } = JSON.parse(read('public/models/asset-manifest.json'));
    const others = assets.filter(({ license }) => !license.startsWith('MillOS '));
    const evidence = {
      'CC-BY-4.0': /Forklift by Mantas Stankaitis.*CC BY 4\.0/,
      'CC0-1.0': /Quaternius \| CC0 1\.0/,
      MIT: /ProcThreeTree.*\| MIT/,
      'Tripo3D API-plan output': /Tripo3D \| Tripo3D API-plan output/,
    };
    for (const { id, license, attribution } of others) {
      expect(evidence[license], `${id}: ${license} (${attribution})`).toBeDefined();
      expect(notices).toMatch(evidence[license]);
    }
  });

  it('points at files that exist', () => {
    const paths = [...notices.matchAll(/`((?:public|src|assets|scripts|vendor)\/[^`]+)`/g)];
    expect(paths.length).toBeGreaterThan(10);
    const missing = paths
      .map((match) => match[1])
      .filter((file) => !fs.existsSync(path.join(root, file)));
    expect(missing).toEqual([]);
  });
});
