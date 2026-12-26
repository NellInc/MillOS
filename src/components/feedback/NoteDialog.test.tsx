import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pkg from '../../../package.json';
import { setLocale } from '../../i18n';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { forgetLastError } from '../../utils/lastError';
import { logger } from '../../utils/logger';
import { NoteDialog } from './NoteDialog';

const box = () => screen.getByRole<HTMLTextAreaElement>('textbox');
const sent = {
  fetch: vi.fn(),
  open: vi.fn(),
  beacon: vi.fn(),
  request: vi.fn(),
  copy: vi.fn(),
};

beforeEach(() => {
  Object.values(sent).forEach((spy) => spy.mockReset());
  sent.copy.mockResolvedValue(undefined);
  vi.stubGlobal('fetch', sent.fetch);
  vi.stubGlobal('open', sent.open);
  vi.spyOn(XMLHttpRequest.prototype, 'open').mockImplementation(sent.request);
  Object.defineProperty(navigator, 'sendBeacon', { value: sent.beacon, configurable: true });
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: sent.copy },
    configurable: true,
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  setLocale('en');
  forgetLastError();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Send a note', () => {
  it.each([
    ['en', 'Send a note', 'Your note', 'Copy', 'Open a GitHub issue', /public.*GitHub account/],
    [
      'pt-BR',
      'Enviar um recado',
      'Seu recado',
      'Copiar',
      'Abrir uma issue no GitHub',
      /públicas.*conta no GitHub/,
    ],
  ] as const)(
    'shows everything it would send, and sends nothing by itself, in %s',
    (locale, title, label, copy, issue, warning) => {
      setLocale(locale);
      logger.error(
        'Load failed',
        new Error('https://www.millos.net/v0.40/?key=abc /Users/ann/mill.json refused')
      );
      render(<NoteDialog isOpen onClose={vi.fn()} />);

      expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
      expect(box()).toHaveAccessibleName(label);
      const text = box().value;
      expect(text).toContain(pkg.version);
      expect(text).toContain('development');
      expect(text).toContain(locale === 'en' ? 'English' : 'Português (Brasil)');
      expect(text).toContain('Load failed');
      expect(text).toContain('refused');
      expect(text).not.toMatch(/https?:|key=|ann|mill\.json/);

      fireEvent.change(box(), { target: { value: `The dock froze.${text}` } });
      const link = screen.getByRole('link', { name: issue });
      expect(link).toHaveAccessibleDescription(warning);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      const href = new URL(link.getAttribute('href') ?? '');
      expect(href.origin + href.pathname).toBe('https://github.com/NellInc/MillOS/issues/new');
      expect(href.searchParams.get('title')).toBe('The dock froze.');
      expect(href.searchParams.get('body')).toBe(box().value);

      expect(screen.getByRole('button', { name: copy })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /mail/i })).toBeNull();
      expect(sent.fetch).not.toHaveBeenCalled();
      expect(sent.open).not.toHaveBeenCalled();
      expect(sent.beacon).not.toHaveBeenCalled();
      expect(sent.request).not.toHaveBeenCalled();
      expect(sent.copy).not.toHaveBeenCalled();
    }
  );

  it('names the graphics quality in the player’s language, and no error when there was none', () => {
    setLocale('pt-BR');
    const graphics = useGraphicsStore.getState().graphics;
    useGraphicsStore.setState({ graphics: { ...graphics, quality: 'medium' } });
    render(<NoteDialog isOpen onClose={vi.fn()} />);
    expect(box().value).toContain('Qualidade gráfica: média');
    expect(box().value).not.toContain('Último erro');
    useGraphicsStore.setState({ graphics });
  });

  it('is worked by keyboard: the box first, every control in Tab’s circle, Escape out', async () => {
    const onClose = vi.fn();
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const { rerender } = render(<NoteDialog isOpen onClose={onClose} />);
    expect(box()).toHaveFocus();
    await waitFor(() => expect(box().selectionStart).toBe(0));

    const last = screen.getByRole('link', { name: 'Open a GitHub issue' });
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();

    fireEvent.keyDown(last, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<NoteDialog isOpen={false} onClose={onClose} />);
    await waitFor(() => expect(opener).toHaveFocus());
    opener.remove();
  });

  it('copies the note, and selects it when the browser refuses', async () => {
    render(<NoteDialog isOpen onClose={vi.fn()} />);
    fireEvent.change(box(), { target: { value: 'Lovely mill.' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy' })));
    expect(sent.copy).toHaveBeenCalledWith('Lovely mill.');
    expect(screen.getByRole('status')).toHaveTextContent('Copied');

    sent.copy.mockRejectedValue(new Error('denied'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy' })));
    expect(screen.getByRole('status')).toHaveTextContent('Copying failed');
    expect(box()).toHaveFocus();
    expect(box().selectionEnd).toBe('Lovely mill.'.length);
  });

  it('keeps the player’s words when closed and opened again, and refreshes a note nobody touched', () => {
    const { rerender } = render(<NoteDialog isOpen onClose={vi.fn()} />);
    rerender(<NoteDialog isOpen={false} onClose={vi.fn()} />);
    logger.error('Later trouble');
    rerender(<NoteDialog isOpen onClose={vi.fn()} />);
    expect(box().value).toContain('Later trouble');

    fireEvent.change(box(), { target: { value: 'Half a thought' } });
    rerender(<NoteDialog isOpen={false} onClose={vi.fn()} />);
    rerender(<NoteDialog isOpen onClose={vi.fn()} />);
    expect(box().value).toBe('Half a thought');
  });

  it('says when a long note will be shortened by the link', () => {
    render(<NoteDialog isOpen onClose={vi.fn()} />);
    expect(screen.queryByText(/arrive shortened/)).toBeNull();
    fireEvent.change(box(), { target: { value: 'a long day '.repeat(2000) } });
    expect(screen.getByText(/arrive shortened/)).toBeInTheDocument();
  });

  it('offers e-mail only once there is an address to write to', () => {
    render(<NoteDialog isOpen onClose={vi.fn()} email="owner@example.invalid" />);
    expect(screen.getByRole('link', { name: 'Send by email' }).getAttribute('href')).toMatch(
      /^mailto:owner@example\.invalid\?subject=/
    );
  });
});
