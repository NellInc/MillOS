import { useEffect, type RefObject } from 'react';

/** An alert that appears within this long of a press is taken as its answer. */
const ANSWER_MS = 1000;

/**
 * Held sideways, a phone leaves a sheet's body some 160 px, so a refusal or a
 * question shown under the pressed control was out of sight, and the press looked
 * as if it had done nothing. An alert that appears after one is scrolled into view.
 * Only the alert itself counts, or a line that wraps it: a tab that opens with an
 * alert far down stays at its top.
 * Working if a refused start shows why without a scroll.
 */
export function useAnswerInView(sheet: RefObject<HTMLElement | null>, open: boolean): void {
  useEffect(() => {
    const body = sheet.current;
    if (!open || !body || typeof MutationObserver === 'undefined') return;
    let pressedAt = Number.NEGATIVE_INFINITY;
    const press = () => {
      pressedAt = performance.now();
    };
    const observer = new MutationObserver((records) => {
      if (performance.now() - pressedAt > ANSWER_MS) return;
      for (const { addedNodes } of records)
        for (const node of addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          const answer = [node, node.firstElementChild].find((element) =>
            element?.matches('[role="alert"]')
          );
          if (!answer) continue;
          answer.scrollIntoView?.({ block: 'nearest' });
          return;
        }
    });
    body.addEventListener('click', press, true);
    body.addEventListener('change', press, true);
    observer.observe(body, { childList: true, subtree: true });
    return () => {
      body.removeEventListener('click', press, true);
      body.removeEventListener('change', press, true);
      observer.disconnect();
    };
  }, [sheet, open]);
}
