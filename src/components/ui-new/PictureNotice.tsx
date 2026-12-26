import { useEffect } from 'react';
import { useT } from '../../i18n';
import { isBenchmarkRuntime } from '../../runtime/runtimeMode';
import { usePictureNotice } from '../../utils/takePicture';
import { LiveRegionPortal } from '../ui/LiveRegionPortal';
import { pictureMessages } from './picture.messages';

const SHOWN_MS = 2500;

/**
 * The one quiet line after a picture is taken. The line and the announcement
 * are the same element, which stays on the page so its change is read out; it
 * has no `status` role, which belongs to the shortcut notice beside it. It
 * sits a little above the middle: clear of the crosshair and its prompts on
 * foot, and over the dialog whose button asked for the picture.
 */
export function PictureNotice() {
  const t = useT(pictureMessages);
  const notice = usePictureNotice((state) => state.notice);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => usePictureNotice.setState({ notice: null }), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);
  if (isBenchmarkRuntime()) return null;
  return (
    <LiveRegionPortal>
      <div
        aria-live="polite"
        aria-atomic="true"
        data-picture-notice=""
        className="pointer-events-none fixed inset-x-0 top-[38%] z-[120] flex justify-center px-4"
      >
        {notice && (
          <span className="rounded-lg border border-slate-600 bg-slate-950/95 px-3 py-1.5 text-center text-sm text-slate-100 shadow-lg">
            {t(notice.saved ? 'saved' : 'failed')}
          </span>
        )}
      </div>
    </LiveRegionPortal>
  );
}
