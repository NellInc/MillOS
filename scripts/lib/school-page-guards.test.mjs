import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stageSchool, validateSchoolBuild, withStableSchoolLinks } from './school-page-guards.mjs';

let root;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'millos-school-'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function write(files) {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}
const manifest = (imports = ['_shared.js']) =>
  JSON.stringify({
    'index.html': { file: 'assets/main-a.js', isEntry: true, imports: ['_three-core.js'] },
    'school/index.html': {
      file: 'assets/school-a.js',
      css: ['assets/school-a.css'],
      isEntry: true,
      imports,
    },
    '_shared.js': { file: 'assets/MillSchoolCases-a.js' },
    '_three-core.js': { file: 'assets/three-core-a.js' },
  });
const build = (prefix = '') => ({
  [`${prefix}school/index.html`]: '<script type="module" src="/v0.40/assets/school-a.js"></script>',
  [`${prefix}landing/index.html`]: '<a href="../school/">Mill School</a>',
  [`${prefix}landing/teachers.html`]: '<a href="../school/?case=grey">x</a><a href="../">y</a>',
  [`${prefix}landing/teachers.pt-BR.html`]: '<a href="../school/?case=grey&amp;lang=pt-BR">x</a>',
  [`${prefix}.vite/manifest.json`]: manifest(),
  [`${prefix}assets/school-a.js`]: 'a',
  [`${prefix}assets/school-a.css`]: 'a',
  [`${prefix}assets/MillSchoolCases-a.js`]: 'a',
  [`${prefix}assets/three-core-a.js`]: 'a',
});

describe('Mill School in a finished build', () => {
  it('passes a build whose School stands alone', () => {
    write(build());
    expect(validateSchoolBuild(root)).toEqual([]);
  });

  it('fails when the page, a guide, the front-page link or its manifest entry is missing', () => {
    write(build());
    fs.rmSync(path.join(root, 'landing/teachers.pt-BR.html'));
    write({ 'landing/index.html': '<a href="../">Launch</a>' });
    expect(validateSchoolBuild(root)).toEqual([
      expect.stringContaining('landing/teachers.pt-BR.html'),
      expect.stringContaining('front page'),
    ]);
    write({ ...build(), '.vite/manifest.json': '{}' });
    expect(validateSchoolBuild(root)).toEqual([expect.stringContaining('no entry')]);
    fs.rmSync(path.join(root, 'school'), { recursive: true });
    expect(validateSchoolBuild(root)).toEqual([expect.stringContaining('missing from the build')]);
  });

  it('fails when the School would download the mill, or loads a file that is not there', () => {
    write({ ...build(), '.vite/manifest.json': manifest(['_shared.js', '_three-core.js']) });
    expect(validateSchoolBuild(root)).toEqual([expect.stringContaining('three-core-a.js')]);
    write({ ...build(), '.vite/manifest.json': manifest(['index.html']) });
    expect(validateSchoolBuild(root).join()).toContain('main-a.js');
    write(build());
    fs.rmSync(path.join(root, 'assets/school-a.css'));
    expect(validateSchoolBuild(root)).toEqual([expect.stringContaining('school-a.css')]);
  });

  it('fails when a stylesheet names a font the build does not hold', () => {
    const font = (url) => ({
      ...build(),
      'assets/inter-a.woff2': 'a',
      'assets/school-a.css': `@font-face{src:url(${url}) format("woff2")}.x{fill:url(#a)}.y{background:url("data:,")}`,
    });
    for (const found of [
      '/v0.40/assets/inter-a.woff2',
      '/assets/inter-a.woff2',
      './inter-a.woff2',
    ]) {
      write(font(found));
      expect(validateSchoolBuild(root), found).toEqual([]);
    }
    for (const lost of ['./assets/fonts/inter-a.woff2', '/assets/inter-b.woff2']) {
      write(font(lost));
      expect(validateSchoolBuild(root)).toEqual([expect.stringContaining(lost)]);
    }
  });
});

describe('the School’s address', () => {
  it('is /school/ in every release, and links lead there', () => {
    write(build('v0.40/'));
    stageSchool(root, 'v0.40');
    const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
    expect(read('school/index.html')).toBe(read('v0.40/school/index.html'));
    expect(read('v0.40/landing/teachers.html')).toBe(
      '<a href="/school/?case=grey">x</a><a href="../">y</a>'
    );
    expect(withStableSchoolLinks('<a href="../school/">')).toBe('<a href="/school/">');
    expect(() => stageSchool(root, 'v0.41')).toThrow();
    write({ 'v0.40/school/index.html': '<script src="/assets/school-a.js">' });
    expect(() => stageSchool(root, 'v0.40')).toThrow('not built for v0.40');
  });
});
