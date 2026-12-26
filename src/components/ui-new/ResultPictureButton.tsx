import { useRef, useState } from 'react';
import { Download, Share2 } from 'lucide-react';
import { useT } from '../../i18n';
import { isBenchmarkRuntime } from '../../runtime/runtimeMode';
import type { PictureWords } from '../../utils/pictureWords';
import { drawResultPicture, type ResultPicture } from '../../utils/resultPicture';
import { requestScenePng } from '../../utils/sceneCapture';
import { deliverPicture, sharesPictures } from '../../utils/sharePicture';
import { pictureFileName, sayPicture } from '../../utils/takePicture';
import { pictureMessages } from './picture.messages';

/** How long a finished picture is still the scene as the player sees it. */
const KEPT_MS = 15_000;

interface Kept {
  key: string;
  work: Promise<ResultPicture | null>;
  /** When it was finished; never old while it is being drawn. */
  at: number;
}

/**
 * One press shares a picture of a result, or saves it where the browser cannot
 * share a file; the word on the button says which. A browser shares only within
 * a moment of the press and drawing can outlast it, so the picture is begun as
 * the pointer or the focus arrives, and a finished one is kept for a second press.
 * Working if the sheet opens on the first press, and on the second at the latest.
 */
export function ResultPictureButton({
  kind,
  words,
  className,
}: {
  kind: 'chronicle' | 'shift';
  /** Read when the picture is drawn, in the language active then. */
  words: () => PictureWords;
  className: string;
}) {
  const t = useT(pictureMessages);
  const [shares] = useState(sharesPictures);
  const kept = useRef<Kept | null>(null);
  const busy = useRef(false);
  if (isBenchmarkRuntime()) return null;

  const prepare = (): Kept['work'] => {
    const current = words();
    const key = JSON.stringify(current);
    const last = kept.current;
    if (last?.key === key && Date.now() - last.at < KEPT_MS) return last.work;
    const next: Kept = {
      key,
      at: Infinity,
      work: requestScenePng()
        .catch(() => null)
        .then((scene) => drawResultPicture(current, scene))
        .catch(() => null)
        .then((picture) => {
          next.at = picture ? Date.now() : -Infinity;
          return picture;
        }),
    };
    kept.current = next;
    return next.work;
  };
  const begin = () => void prepare();

  const press = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const picture = await prepare();
      const outcome = picture
        ? await deliverPicture(
            new File([picture.blob], pictureFileName(kind), { type: 'image/png' }),
            picture.text
          )
        : 'failed';
      if (outcome === 'saved' || outcome === 'failed') sayPicture(outcome === 'saved');
    } finally {
      busy.current = false;
    }
  };

  const Icon = shares ? Share2 : Download;
  return (
    <button
      type="button"
      className={className}
      onPointerEnter={begin}
      onFocus={begin}
      onClick={() => void press()}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {t(shares ? 'share' : 'save')}
    </button>
  );
}
