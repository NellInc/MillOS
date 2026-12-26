/**
 * One way to save the view as it stands, for the 9 key, the More menu, and the
 * buttons in Overview and Settings: the same file name, the same one line said
 * afterwards. The game sends nothing: the picture goes to the player's own
 * downloads.
 * Working if every one of them saves one file per press and says so once.
 */
import { create } from 'zustand';
import { saveScenePng } from './sceneCapture';

const two = (value: number) => String(value).padStart(2, '0');

/** millos-2026-12-23-141530.png, on the player's own clock; a result names its kind after the first word. */
export function pictureFileName(kind?: 'chronicle' | 'shift', at = new Date()): string {
  const day = [at.getFullYear(), two(at.getMonth() + 1), two(at.getDate())].join('-');
  const time = [at.getHours(), at.getMinutes(), at.getSeconds()].map(two).join('');
  return ['millos', ...(kind ? [kind] : []), day, time].join('-') + '.png';
}

interface PictureNoticeState {
  /** The last outcome, new for each picture so the same words are said again. */
  notice: { saved: boolean } | null;
}
export const usePictureNotice = create<PictureNoticeState>(() => ({ notice: null }));
export const sayPicture = (saved: boolean) => usePictureNotice.setState({ notice: { saved } });

export type PictureOutcome = 'saved' | 'noFrame' | 'failed';

let taking: Promise<PictureOutcome> | null = null;

/**
 * Saves the frame on screen. A press while one is being read back joins it. A
 * caller with its own place for a failure passes `saysFailure` and words it there.
 */
export function takePicture(saysFailure = false): Promise<PictureOutcome> {
  taking ??= saveScenePng(pictureFileName())
    .then(
      (saved): PictureOutcome => (saved ? 'saved' : 'noFrame'),
      (): PictureOutcome => 'failed'
    )
    .then((outcome) => {
      taking = null;
      if (outcome === 'saved' || !saysFailure) sayPicture(outcome === 'saved');
      return outcome;
    });
  return taking;
}
