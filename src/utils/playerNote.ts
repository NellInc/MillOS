/**
 * The words behind "Send a note": what the game adds under the player's own,
 * how an error is cleaned before anyone sees it, and the addresses the two
 * buttons open. Nothing here sends anything.
 */

/**
 * The owner's address for notes. While it is empty no mail button shows; put an
 * address here only if it may be public, because the page's code carries it.
 */
export const FEEDBACK_EMAIL: string = '';

export const NEW_ISSUE_URL = 'https://github.com/NellInc/MillOS/issues/new';

/** GitHub and mail programs refuse very long addresses; this leaves room under both. */
export const MAX_NOTE_URL_CHARACTERS = 6000;
const MAX_ERROR_CHARACTERS = 300;
const MAX_TITLE_CHARACTERS = 80;

/** The line that separates the player's words from what the game added. */
export const NOTE_RULE = '\n\n---\n';

const REMOVED = '…';

/**
 * Take out of an error everything that could say who or where the player is:
 * page addresses with their query strings, file paths and the user names in
 * them, e-mail addresses, and anything shaped like a key. It would rather lose
 * a harmless word than keep a private one.
 */
export function cleanErrorText(text: string): string {
  const cleaned = text
    .replace(/\s+/g, ' ')
    // The game's own bundle files say which part failed; everything else in an address goes.
    .replace(/\b[a-z][a-z\d+.-]*:\/\/[^\s"'<>)]*/gi, (url) => {
      const file = /\/assets\/([\w.-]+\.(?:js|css|wasm))(?:[?#]|$|:\d)/.exec(url);
      return file ? file[1] : REMOVED;
    })
    .replace(/\b(?:data|blob|mailto|about):[^\s"'<>)]+/gi, REMOVED)
    // Home folders first: a user name in one can hold a space.
    .replace(/(?:\b[a-z]:)?[\\/](?:users|home)[\\/][^\\/"'<>]+(?=[\\/])/gi, REMOVED)
    .replace(/[^\s"'<>()]*[\\/][^\s"'<>()]*/g, REMOVED)
    .replace(/[^\s"'<>()]+@[^\s"'<>()]+/g, REMOVED)
    // A bare @name would notify whoever holds it on GitHub.
    .replace(/@(?=\w)/g, '')
    .replace(/\bbearer\s+[^\s"',;)]+/gi, REMOVED)
    .replace(
      /\b((?:api[-_ ]?)?key|token|secret|password|passwd|pwd|authorization|user(?:[-_ ]?name)?|login|account)["']?\s*[:=]\s*["']?[^\s"',;)]+["']?/gi,
      `$1 ${REMOVED}`
    )
    .replace(/\?[\w%.[\]-]+=\S*/g, REMOVED)
    .replace(/\b(?:sk-|AIza)[\w-]+/g, REMOVED)
    // Any long run of letters and digits together: a key, a token or an account id.
    .replace(/\b(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{20,}(?![\w-])(?!\.(?:js|css|wasm)\b)/gi, REMOVED)
    .replace(/(?:…\s*){2,}/g, `${REMOVED} `)
    .trim();
  const characters = [...cleaned];
  return characters.length > MAX_ERROR_CHARACTERS
    ? `${characters.slice(0, MAX_ERROR_CHARACTERS).join('')}…`
    : cleaned;
}

/** The note as first shown: room for the player's words, then what the game knows. */
export function composeNote(details: readonly string[]): string {
  return `${NOTE_RULE}${details.join('\n')}`;
}

/** The player's own words, without the part the game added. */
export function playerWords(note: string): string {
  const rule = note.lastIndexOf(NOTE_RULE.trimEnd());
  return (rule >= 0 ? note.slice(0, rule) : note).trim();
}

/**
 * Shorten raw text until its encoded form fits, so an escape is never cut in
 * half. The player's words give way first; the game's own lines are kept.
 */
function fitEncoded(note: string, room: number): string {
  if (encodeURIComponent(note).length <= room) return note;
  const rule = note.lastIndexOf(NOTE_RULE);
  let tail = rule >= 0 ? note.slice(rule) : '';
  if (encodeURIComponent(tail).length > room / 2) tail = '';
  const head = [...(tail ? note.slice(0, rule) : note)];
  let kept = 0;
  let refused = head.length;
  while (refused - kept > 1) {
    const middle = Math.floor((kept + refused) / 2);
    const candidate = `${head.slice(0, middle).join('')}…${tail}`;
    if (encodeURIComponent(candidate).length <= room) kept = middle;
    else refused = middle;
  }
  return `${head.slice(0, kept).join('')}…${tail}`;
}

function noteTitle(note: string, fallback: string): string {
  const firstLine = [...(playerWords(note).split('\n')[0]?.trim() ?? '')];
  if (firstLine.length === 0) return fallback;
  return firstLine.length > MAX_TITLE_CHARACTERS
    ? `${firstLine.slice(0, MAX_TITLE_CHARACTERS).join('').trimEnd()}…`
    : firstLine.join('');
}

export interface NoteAddress {
  href: string;
  /** The note was too long for an address, so the page it opens holds a shorter one. */
  shortened: boolean;
}

/** Half of a surrogate pair, which a cut can leave behind, would make encodeURIComponent throw. */
const wellFormed = (text: string): string =>
  text.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');

function address(start: string, titleKey: string, note: string, fallback: string): NoteAddress {
  const text = wellFormed(note).trimEnd();
  const head = `${start}?${titleKey}=${encodeURIComponent(noteTitle(text, fallback))}&body=`;
  const body = fitEncoded(text, MAX_NOTE_URL_CHARACTERS - head.length);
  return { href: `${head}${encodeURIComponent(body)}`, shortened: body !== text };
}

export const issueAddress = (note: string, fallbackTitle: string): NoteAddress =>
  address(NEW_ISSUE_URL, 'title', note, fallbackTitle);

export const mailAddress = (email: string, note: string, fallbackTitle: string): NoteAddress =>
  address(`mailto:${email}`, 'subject', note, fallbackTitle);
