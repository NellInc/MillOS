import type React from 'react';

/**
 * WAI-ARIA roving keyboard navigation for `role="tablist"` and `role="radiogroup"`.
 * Moves focus across enabled items on Arrow keys, Home, and End, and activates
 * the newly focused item (automatic activation for tabs and radio buttons).
 */
export function handleRovingKeyDown(
  event: React.KeyboardEvent<HTMLElement>,
  role: 'tab' | 'radio'
): void {
  if (
    event.nativeEvent?.isComposing ||
    event.keyCode === 229 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return;
  const { key } = event;
  const isNext = key === 'ArrowRight' || (role === 'radio' && key === 'ArrowDown');
  const isPrev = key === 'ArrowLeft' || (role === 'radio' && key === 'ArrowUp');
  const isHome = key === 'Home';
  const isEnd = key === 'End';
  if (!isNext && !isPrev && !isHome && !isEnd) return;

  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(
      `[role="${role}"]:not([disabled]):not([aria-disabled="true"])`
    )
  );
  if (items.length === 0) return;

  const currentIndex = items.indexOf(document.activeElement as HTMLElement);
  if (currentIndex === -1) return;

  let nextIndex: number;
  if (isHome) nextIndex = 0;
  else if (isEnd) nextIndex = items.length - 1;
  else if (isNext) nextIndex = (currentIndex + 1) % items.length;
  else nextIndex = (currentIndex - 1 + items.length) % items.length;

  event.preventDefault();
  const target = items[nextIndex];
  target.focus();
  target.click();
}
