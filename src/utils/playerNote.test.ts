import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetLastError, getLastError } from './lastError';
import { logger } from './logger';
import {
  FEEDBACK_EMAIL,
  MAX_NOTE_URL_CHARACTERS,
  NEW_ISSUE_URL,
  cleanErrorText,
  composeNote,
  issueAddress,
  mailAddress,
  playerWords,
} from './playerNote';

const read = (href: string) => new URL(href).searchParams;

afterEach(() => {
  forgetLastError();
  vi.restoreAllMocks();
});

describe('the last error', () => {
  it('is remembered when the game logs one, in words, not as the error object', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(getLastError()).toBeNull();
    logger.error('[window.error]', new TypeError('silo is undefined'));
    expect(getLastError()).toBe('[window.error] TypeError: silo is undefined');
    logger.scada.error('Connection lost', { code: 4 }, 'socket closed');
    expect(getLastError()).toBe('Connection lost socket closed');
  });

  it('is not made of warnings, nor of errors a logger is told to keep quiet', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    logger.warn('slow frame');
    const quiet = logger.child('quiet');
    quiet.setEnabled(false);
    quiet.error('unheard');
    expect(getLastError()).toBeNull();
  });
});

describe('cleaning an error', () => {
  it.each([
    ['a page address and its query', 'Failed at https://www.millos.net/v0.40/?seed=9&name=Ann end'],
    ['an address on this computer', 'fetch http://localhost:3000/private/Ann failed'],
    ['a connection address', 'closed wss://ann:pw@plant.example.com/line failed'],
    ['a query string on its own', 'route ?name=Ann&token=abc failed'],
    ['a Mac file path', 'open /Users/Ann/Documents/plant.json failed'],
    ['a Mac file path with a space in the name', 'open /Users/Ann Lee/Documents/plant.json failed'],
    ['a Windows file path', 'open C:\\Users\\Ann Lee\\plant.json failed'],
    ['a path from home', 'open ~/Ann/plant.json failed'],
    ['an e-mail address', 'rejected ann@example.com failed'],
    ['a user name', 'username: Ann failed'],
    ['a named secret', 'api_key="Ann123" failed'],
    ['a bearer token', 'Authorization: Bearer Ann.123.abc failed'],
    ['a provider key', 'bad key sk-ant-Ann123456789012345678901234 failed'],
    ['a short provider key', 'bad key sk-Ann failed'],
    ['a long token', 'got 9f8e7d6c5bAnn4a3b2c1d0e9f8 failed'],
  ])('removes %s', (_what, text) => {
    const cleaned = cleanErrorText(text);
    expect(cleaned).not.toMatch(/Ann|Lee|plant|localhost|example|seed|token=|123/);
    expect(cleaned).toMatch(/…/);
  });

  it('keeps the words that say what went wrong, and which part of the game', () => {
    expect(cleanErrorText('[caught] TypeError: Cannot read properties of undefined')).toBe(
      '[caught] TypeError: Cannot read properties of undefined'
    );
    expect(
      cleanErrorText(
        'Failed to fetch dynamically imported module: https://www.millos.net/v0.40/assets/SCADAPanel-Bx3k2j1aQ.js?v=2'
      )
    ).toBe('Failed to fetch dynamically imported module: SCADAPanel-Bx3k2j1aQ.js');
  });

  it('is one short line', () => {
    const cleaned = cleanErrorText(`first\n  second ${'word '.repeat(200)}`);
    expect(cleaned.startsWith('first second word')).toBe(true);
    expect([...cleaned].length).toBeLessThanOrEqual(301);
  });

  it('cannot name a GitHub user', () => {
    expect(cleanErrorText('no provider for @someone here')).toBe('no provider for someone here');
  });
});

describe('the addresses the buttons open', () => {
  const details = composeNote(['Version: 1', 'Last error: none of note']);

  it('is a new issue on the MillOS repository, holding the note as it stands', () => {
    const { href, shortened } = issueAddress(`The dock froze.\nTwice.${details}`, 'A note');
    expect(href.startsWith(`${NEW_ISSUE_URL}?`)).toBe(true);
    expect(read(href).get('title')).toBe('The dock froze.');
    expect(read(href).get('body')).toBe(`The dock froze.\nTwice.${details}`);
    expect(shortened).toBe(false);
  });

  it('has a title even before the player has written anything', () => {
    expect(playerWords(details)).toBe('');
    expect(read(issueAddress(details, 'A note').href).get('title')).toBe('A note');
  });

  it('shortens a long note to a safe length and keeps the game’s own lines', () => {
    const { href, shortened } = issueAddress(
      `${'maçã & pão \u{1D11E} '.repeat(2000)}${details}`,
      'A'
    );
    expect(shortened).toBe(true);
    expect(href.length).toBeLessThanOrEqual(MAX_NOTE_URL_CHARACTERS);
    const body = read(href).get('body') ?? '';
    expect(body.startsWith('maçã & pão')).toBe(true);
    expect(body.endsWith(`…${details}`)).toBe(true);
    expect(body).not.toContain('\uFFFD');
  });

  it('survives half an emoji, and a note whose own lines are the long part', () => {
    expect(() => issueAddress('cut \uD83C here', 'A')).not.toThrow();
    const { href } = issueAddress(`hello${composeNote(['x'.repeat(20000)])}`, 'A');
    expect(href.length).toBeLessThanOrEqual(MAX_NOTE_URL_CHARACTERS);
  });

  it('writes the same note as an e-mail once there is an address, and there is none', () => {
    expect(FEEDBACK_EMAIL).toBe('');
    const { href } = mailAddress('owner@example.invalid', `Hello${details}`, 'A');
    expect(href.startsWith('mailto:owner@example.invalid?subject=Hello&body=Hello')).toBe(true);
  });
});
