import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n';
import { AboutModal } from './AboutModal';

// Commit 849f51e0 credits the MillOS soundtrack to Nell Watson alone, in the
// catalogue and the lyric files; the About dialog said so too late.
describe('About dialog soundtrack credit', () => {
  afterEach(() => {
    cleanup();
    setLocale('en');
  });

  it.each([
    ['en', 'Original MillOS soundtrack by Nell Watson'],
    ['pt-BR', 'Trilha sonora original do MillOS por Nell Watson'],
  ] as const)('credits Nell Watson alone in %s', (locale, credit) => {
    setLocale(locale);
    render(<AboutModal isOpen onClose={vi.fn()} theme="dark" />);
    const line = screen.getByText(credit, { exact: false });
    expect(line.textContent?.trim()).toBe(credit);
    expect(screen.queryByText(/Suno/)).toBeNull();
    expect(document.querySelector('a[href*="suno.com"]')).toBeNull();
  });
});

// The ten MacLeod songs left this build (SL5); v0.10 and v0.20 still play them,
// so the credit stays and says whose it is.
describe('About dialog archive music credit', () => {
  afterEach(() => {
    cleanup();
    setLocale('en');
  });

  it.each([
    ['en', 'Music by Kevin MacLeod (CC BY 4.0), in versions 0.10 and 0.20'],
    ['pt-BR', 'Música de Kevin MacLeod (CC BY 4.0), nas versões 0.10 e 0.20'],
  ] as const)('says which versions it is for in %s', (locale, credit) => {
    setLocale(locale);
    render(<AboutModal isOpen onClose={vi.fn()} theme="dark" />);
    const line = screen.getByRole('link', { name: 'Kevin MacLeod' }).closest('li');
    expect(line?.textContent?.replace(/\s+/g, ' ').trim()).toBe(credit);
  });
});

describe('About dialog data page', () => {
  afterEach(() => {
    cleanup();
    setLocale('en');
  });

  it.each([
    ['en', 'What leaves your computer', 'landing/your-data.html'],
    ['pt-BR', 'O que sai do seu computador', 'landing/your-data.pt-BR.html'],
  ] as const)('is linked beside the version in %s', (locale, name, file) => {
    setLocale(locale);
    render(<AboutModal isOpen onClose={vi.fn()} theme="dark" />);
    expect(screen.getByRole('link', { name })).toHaveAttribute(
      'href',
      `${import.meta.env.BASE_URL}${file}`
    );
  });
});
