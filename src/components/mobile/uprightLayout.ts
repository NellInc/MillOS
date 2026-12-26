import { useLayoutEffect, type RefObject } from 'react';

/**
 * The measures of the upright phone screen, in rem, so they grow with the
 * interface scale. src/index.css lays the screen out from the custom properties
 * made of them here; uprightLayout.test.ts adds up the boxes from the same
 * numbers.
 *
 * Top to bottom: one stack (the programme, clock and bell; a stop's title,
 * guidance and Release; the partner's question; the last result; the music
 * player and the camera button; a public address line), the view, one card at a
 * time (the guide, a Chronicle decision, an inspector), the season's notice, the
 * dock.
 */
export const UPRIGHT = {
  /** From the screen's sides. */
  edge: 0.75,
  /** Between the rows of the stack. */
  gap: 0.375,
  /** The dock's top edge above the bottom of the screen, without its inset padding. */
  dock: 4.625,
  /** Clear of the stack and of the dock. */
  clear: 0.5,
  /** A 44 px notice above the dock, and the space over it. */
  notice: 3.25,
  /** The same over two rows, where large text leaves it under 23rem. */
  noticeWrapped: 4.25,
} as const;

const PROPERTIES = {
  '--upright-edge': `${UPRIGHT.edge}rem`,
  '--upright-gap': `${UPRIGHT.gap}rem`,
  '--upright-clear': `${UPRIGHT.clear}rem`,
  '--upright-notice': `clamp(${UPRIGHT.notice}rem, calc((23rem - 100vw) * 1000), ${UPRIGHT.noticeWrapped}rem)`,
  '--upright-floor': `calc(${UPRIGHT.dock + UPRIGHT.clear}rem + max(0.5rem, env(safe-area-inset-bottom)))`,
} as const;

/**
 * Turns the upright layout on for as long as `upright` holds, and keeps
 * `--upright-stack`, where the stack ends, measured: its rows come and go, and
 * wrap by language, so what sits under it cannot know. Where it reaches the
 * target button (a stop at large interface text on a short screen) the page is
 * marked `data-upright-full`, and the button waits.
 * Working if a card under the stack never meets it, nor the target button, and
 * landscape and desktop carry none of this.
 */
export function useUprightLayout(upright: boolean, stackRef: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const stack = stackRef.current;
    if (!upright || !stack) return;
    const page = document.documentElement;
    for (const [name, value] of Object.entries(PROPERTIES)) page.style.setProperty(name, value);
    page.dataset.upright = '';
    const measure = () => {
      const end = Math.ceil(stack.getBoundingClientRect().bottom);
      page.style.setProperty('--upright-stack', `${end}px`);
      const target = document.querySelector("[data-target-tracker='launcher']");
      page.toggleAttribute(
        'data-upright-full',
        target !== null && end > target.getBoundingClientRect().top
      );
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(stack);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      delete page.dataset.upright;
      delete page.dataset.uprightFull;
      for (const name of [...Object.keys(PROPERTIES), '--upright-stack'])
        page.style.removeProperty(name);
    };
  }, [upright, stackRef]);
}
