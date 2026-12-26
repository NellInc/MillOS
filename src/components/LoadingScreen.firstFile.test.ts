/**
 * The cover in index.html is all a player sees until React starts, and React never
 * starts when the game's first file does not arrive or cannot run. The bar then
 * moved for ever over a game that was not coming. Working if the cover says so in
 * the words LoadingScreen has for it, and offers Reload.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadingScreenMessages } from './LoadingScreen.messages';

const page = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html');
const watch = [...page.querySelectorAll('body script')]
  .map((script) => script.textContent ?? '')
  .find((code) => code.includes('loading-reload'))!;

const entry = document.createElement('script');
entry.type = 'module';
const status = () => document.querySelector('.loading-status');
const bar = () => document.querySelector('.loading-bar');

beforeEach(() => {
  document.body.innerHTML = page.querySelector('#root')!.outerHTML;
  document.body.append(entry);
  new Function(watch)();
});
afterEach(() => {
  document.documentElement.lang = 'en';
  document.body.innerHTML = '';
});

describe('the first cover when the game cannot start', () => {
  it.each(['en', 'pt-BR'] as const)('says so and offers Reload (%s)', (locale) => {
    document.documentElement.lang = locale;
    entry.dispatchEvent(new Event('error'));
    const words = loadingScreenMessages[locale];
    expect(status()?.textContent).toBe(words.couldNotFinish);
    expect(status()?.hasAttribute('aria-hidden')).toBe(false);
    expect(document.querySelector('button')?.textContent).toBe(words.reload);
    expect(bar()).toBeNull();
    // A second file of the same start says nothing new.
    entry.dispatchEvent(new Event('error'));
    expect(document.querySelectorAll('button')).toHaveLength(1);
  });

  it('says so when the file arrives and the browser cannot run it', () => {
    const filename = `${window.location.origin}/assets/main-abc.js`;
    window.dispatchEvent(new ErrorEvent('error', { filename }));
    expect(status()?.textContent).toBe(loadingScreenMessages.en.couldNotFinish);
  });

  it('leaves the bar alone for a picture or for somebody else’s script', () => {
    document.querySelector('.loading-logo')!.dispatchEvent(new Event('error'));
    window.dispatchEvent(new ErrorEvent('error', { filename: 'chrome-extension://abc/page.js' }));
    expect(bar()).not.toBeNull();
    expect(status()?.textContent).toBe('');
  });

  it('is silent once React has taken the cover over', () => {
    const cover = document.querySelector('.loading-screen')!;
    cover.remove();
    entry.dispatchEvent(new Event('error'));
    expect(cover.querySelector('button')).toBeNull();
  });
});

describe('a stylesheet that does not arrive', () => {
  it('is asked for again, a little later each time, and five times at most', () => {
    vi.useFakeTimers();
    try {
      const again = [...page.querySelectorAll('head script')]
        .map((script) => script.textContent ?? '')
        .find((code) => code.includes('cloneNode'))!;
      new Function(again)();
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.setAttribute('href', '/assets/main-abc.css');
      document.head.append(link);
      const links = () => document.head.querySelectorAll('link[href="/assets/main-abc.css"]');
      for (let ask = 1; ask <= 5; ask += 1) {
        const missing = links()[0];
        missing.dispatchEvent(new Event('error'));
        vi.advanceTimersByTime(1000 * ask - 1);
        expect(links()[0]).toBe(missing);
        vi.advanceTimersByTime(1);
        expect(links()).toHaveLength(1);
        expect(links()[0]).not.toBe(missing);
      }
      const last = links()[0];
      last.dispatchEvent(new Event('error'));
      vi.advanceTimersByTime(60_000);
      expect(links()[0]).toBe(last);
      last.remove();
    } finally {
      vi.useRealTimers();
    }
  });
});
