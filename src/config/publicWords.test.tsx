import fs from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { KeyboardShortcutsModal } from '../components/ui/KeyboardShortcutsModal';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const readme = read('README.md');

interface KeySection {
  category: string;
  rows: Array<{ key: string; action: string }>;
}

/** The key list as the game itself shows it, so there is no second copy to go stale. */
function keysInTheGame(): KeySection[] {
  render(<KeyboardShortcutsModal isOpen onClose={vi.fn()} />);
  return screen.getAllByRole('heading', { level: 3 }).map((heading) => ({
    category: heading.textContent!.trim(),
    rows: [...heading.parentElement!.querySelectorAll('kbd')].map((kbd) => ({
      key: kbd.textContent!.trim(),
      action: kbd.previousElementSibling!.textContent!.trim(),
    })),
  }));
}

const asMarkdown = (sections: KeySection[]) =>
  sections
    .map(
      ({ category, rows }) =>
        `### ${category}\n\n| Key | Action |\n|-----|--------|\n${rows
          .map(({ key, action }) => `| \`${key}\` | ${action} |`)
          .join('\n')}`
    )
    .join('\n\n');

describe('what a newcomer reads first', () => {
  let game: KeySection[] = [];
  beforeAll(() => {
    game = keysInTheGame();
    cleanup();
  });
  afterEach(cleanup);

  it('says that people drive the forklifts (D-002)', () => {
    for (const file of ['index.html', 'README.md']) {
      expect(read(file), file).not.toMatch(/autonomous\s+(?:\w+\s+)?(?:forklift|vehicle)/i);
    }
  });

  it('describes running a mill with an AI partner in all four of the page’s descriptions', () => {
    const page = new DOMParser().parseFromString(read('index.html'), 'text/html');
    const structured = JSON.parse(
      page.querySelector('script[type="application/ld+json"]')!.textContent!
    ) as { '@graph': Array<Record<string, string>> };
    const descriptions = [
      page.querySelector('meta[name="description"]')?.getAttribute('content'),
      page.querySelector('meta[property="og:description"]')?.getAttribute('content'),
      page.querySelector('meta[name="twitter:description"]')?.getAttribute('content'),
      structured['@graph'].find((entry) => entry['@type'] === 'WebApplication')?.description,
    ];
    for (const description of descriptions) expect(description).toMatch(/with an AI partner/);
  });

  // When this fails, the key list in the game has changed: paste the received
  // block into README.md's Controls section.
  it('lists the game’s keys in the README exactly as the game does', () => {
    expect(game.flatMap(({ rows }) => rows).length).toBeGreaterThan(30);
    const controls = readme.split('\n## Controls\n')[1]!.split('\n---\n')[0]!;
    const table = controls.slice(controls.indexOf('### ')).trim();
    expect(table).toBe(asMarkdown(game));
  });

  it('shows only keys the game has on the front page', () => {
    const page = new DOMParser().parseFromString(read('public/landing/index.html'), 'text/html');
    const strip = [...page.querySelectorAll('.controls-strip kbd')].flatMap((kbd) =>
      kbd.textContent!.trim().split(/\s+/)
    );
    expect(strip.length).toBeGreaterThan(4);
    const known = new Set(
      game.flatMap(({ rows }) => rows.flatMap(({ key }) => key.split(/[\s/]+/)))
    );
    expect(strip.filter((key) => !known.has(key))).toEqual([]);
  });

  it('names the versions, the repository and the pictures as they are', () => {
    const { dependencies, devDependencies } = JSON.parse(read('package.json')) as Record<
      'dependencies' | 'devDependencies',
      Record<string, string>
    >;
    const installed = { ...devDependencies, ...dependencies };
    const part = (name: string, index: number) =>
      /[\d.]+/.exec(installed[name])![0].split('.')[index];
    expect(readme).toContain(`Three.js-r${part('three', 1)}-`);
    expect(readme).toContain(`React-${part('react', 0)}-`);
    expect(readme).toContain(`Vite-${part('vite', 0)}-`);
    expect(readme).toContain(`TypeScript-${part('typescript', 0)}.${part('typescript', 1)}-`);
    for (const file of ['README.md', 'docs/development.md', 'SECURITY.md'])
      expect(read(file), file).not.toContain('NellWatson/MillOS');
    for (const [, picture] of readme.matchAll(/<img src="(?!https?:)([^"]+)"/g))
      expect(fs.existsSync(path.join(root, decodeURIComponent(picture))), picture).toBe(true);
  });

  it('says how to report a security problem without printing an address', () => {
    const security = read('SECURITY.md');
    expect(security).toContain('Report a vulnerability');
    expect(security).toMatch(/Give no details/);
    expect(security).not.toMatch(/[\w.+-]+@[\w-]+\.\w+/);
  });
});
