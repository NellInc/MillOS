/**
 * Hands a finished picture to the player: the device's own share sheet where the
 * browser can share a file, a download everywhere else. The player picks where
 * it goes, so nothing leaves the page by itself.
 */
import { triggerDownload } from './sceneCapture';

function canShare(file: File): boolean {
  try {
    return (
      typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] }) === true
    );
  } catch {
    return false;
  }
}

/** Whether this browser shares pictures, asked with a picture file as it wants to be. */
export const sharesPictures = () =>
  canShare(new File([new Uint8Array(1)], 'millos.png', { type: 'image/png' }));

/** Long enough for a slow browser to have started the download it was given. */
const RELEASE_MS = 60_000;

function save(file: File): boolean {
  try {
    const url = URL.createObjectURL(file);
    window.setTimeout(() => URL.revokeObjectURL(url), RELEASE_MS);
    triggerDownload(url, file.name);
    return true;
  } catch {
    return false;
  }
}

/**
 * Closing the sheet is an answer, not a failure. Anything else that stops a
 * share, a press the browser thinks too long ago included, saves the file.
 */
export async function deliverPicture(
  file: File,
  text: string
): Promise<'shared' | 'closed' | 'saved' | 'failed'> {
  if (canShare(file)) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') return 'closed';
    }
  }
  return save(file) ? 'saved' : 'failed';
}
