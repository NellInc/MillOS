/**
 * The last error the game logged, kept in this page's memory so that a player
 * who chooses to send a note can include it. It is never stored or sent from
 * here, and it goes when the page does. The words are kept as they came:
 * playerNote.ts cleans them before anyone sees them.
 */
const MAX_KEPT_CHARACTERS = 2000;

let lastError: string | null = null;

const describe = (value: unknown): string => {
  if (value instanceof Error) return value.message ? `${value.name}: ${value.message}` : value.name;
  return typeof value === 'string' ? value : '';
};

/** Remember a logged error by its message and the first thing logged with it that has words. */
export function rememberError(message: string, details: readonly unknown[] = []): void {
  const cause = details.map(describe).find(Boolean) ?? '';
  const text = [message, cause].filter(Boolean).join(' ').trim();
  if (text) lastError = text.slice(0, MAX_KEPT_CHARACTERS);
}

export const getLastError = (): string | null => lastError;

export function forgetLastError(): void {
  lastError = null;
}
