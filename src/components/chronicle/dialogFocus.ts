/** Where the player's focus is their own: a field they type in, or a modal they opened. */
export const PLAYER_OWNED_FOCUS =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"][aria-modal="true"]';
