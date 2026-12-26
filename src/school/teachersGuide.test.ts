import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { cases, schoolSearch } from '../components/knowledge/caseList';
import { schoolCopy } from '../components/knowledge/MillSchool.messages';
import { schoolPageMessages } from './School.messages';

const landing = path.resolve(__dirname, '../../public/landing');
const guides = [
  ['en', 'teachers.html', /not yet been piloted with millers or instructors/, /\bminutes?\b/i],
  [
    'pt-BR',
    'teachers.pt-BR.html',
    /ainda não foram testados com moleiros nem instrutores/,
    /\bminutos?\b/i,
  ],
] as const;

it.each(guides)(
  'the %s guide lists every case by its title and link',
  (locale, file, open, time) => {
    const html = fs.readFileSync(path.join(landing, file), 'utf8');
    const page = new DOMParser().parseFromString(html, 'text/html');
    const text = page.body.textContent!.replace(/\s+/g, ' ');
    expect(page.documentElement.lang).toBe(locale);

    const links = [...page.querySelectorAll('ol a')].map((a) => [
      a.getAttribute('href'),
      a.textContent,
    ]);
    expect(links).toEqual(
      cases.map((id) => ['../school/' + schoolSearch(id, locale), schoolCopy[locale][id]])
    );
    // It names the controls as the School names them.
    for (const name of [schoolCopy[locale].instructor, schoolCopy[locale].variant])
      expect(text).toContain(name);
    expect(text).toContain(schoolPageMessages[locale].print);

    // The adoption gates in docs/MILL_SCHOOL.md are open, and no source gives a time.
    expect(text).toMatch(open);
    expect(text).not.toMatch(time);

    for (const node of page.querySelectorAll('[href^="./"], [src^="./"]')) {
      const target = (node.getAttribute('href') ?? node.getAttribute('src'))!;
      expect(fs.existsSync(path.join(landing, target)), target).toBe(true);
    }
  }
);

it('is reached from the front page through the School', () => {
  const front = fs.readFileSync(path.join(landing, 'index.html'), 'utf8');
  expect(front).toContain('href="../school/"');
});
