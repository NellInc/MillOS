import { create } from 'zustand';

/**
 * Trouble with the page itself, not with the mill: the browser dropped the 3D
 * view, once or again and again, or the plant's own update keeps failing. Only
 * a reload mends any of them.
 * One at a time; PageTroubleCard shows it. Never saved.
 */
export type PageTrouble = 'viewLost' | 'viewUnsteady' | 'gameError';

interface PageTroubleState {
  trouble: PageTrouble | null;
  /** The mill cannot be saved, so a reload loses what came after its last save. */
  unsaved: boolean;
}

const NO_TROUBLE: PageTroubleState = { trouble: null, unsaved: false };

export const usePageTrouble = create<PageTroubleState>(() => NO_TROUBLE);

export const showPageTrouble = (trouble: PageTrouble, unsaved = false): void =>
  usePageTrouble.setState({ trouble, unsaved });

/** Takes down only the trouble named, so one ending never hides the other. */
export const clearPageTrouble = (trouble: PageTrouble): void => {
  if (usePageTrouble.getState().trouble === trouble) usePageTrouble.setState(NO_TROUBLE);
};
