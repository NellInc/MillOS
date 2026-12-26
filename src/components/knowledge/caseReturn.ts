/**
 * Where a case was opened from, so that closing it puts the player back on the
 * same row. It lasts from the press to the close and is never saved.
 */
export type CasePlace = 'alarms' | 'record';

interface Opened {
  place: CasePlace;
  /** Names the button if the list has been drawn again since. */
  link: string;
  /** The button, its row and the panels around it, nearest first. */
  path: HTMLElement[];
}

let opened: Opened | null = null;

export function rememberCasePlace(place: CasePlace, button: HTMLElement) {
  const path = [button];
  for (
    let around = button.parentElement?.closest<HTMLElement>('[tabindex]');
    around;
    around = around.parentElement?.closest<HTMLElement>('[tabindex]')
  )
    path.push(around);
  opened = { place, link: button.dataset.caseLink ?? '', path };
}

export const casePlace = (): CasePlace | null => opened?.place ?? null;

/**
 * Focus the button that opened the case. The alarms and the record keep moving
 * while a case is open, so if it has gone the nearest thing still there that
 * can hold focus takes it.
 */
export function returnToCasePlace() {
  if (!opened) return;
  const { link, path } = opened;
  opened = null;
  const button = path[0].isConnected
    ? path[0]
    : [...document.querySelectorAll<HTMLElement>('[data-case-link]')].find(
        (candidate) => candidate.dataset.caseLink === link
      );
  (button ?? path.find((around) => around.isConnected))?.focus();
}
