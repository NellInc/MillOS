import { useRef, useState } from 'react';
import { ArchiveRestore, Download, FolderClock, Save, Upload } from 'lucide-react';
import { useT } from '../../../i18n';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useSavedShiftStore } from '../../../stores/savedShiftStore';
import { shiftWritesBlocked } from '../../../stores/storage';
import { formatPlantStamp } from '../../../utils/timeFormatting';
import { GameCopyError, type GameCopy } from '../../../utils/gameCopy';
import {
  bringBackSetAside,
  copyThisGame,
  downloadCopy,
  loadCopy,
  readableSetAsides,
  readCopy,
  saveThisMill,
  usableStorage,
  type SetAsideSave,
} from '../../../utils/savedGame';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { WayBackButton } from '../../WayBackButton';
import { savedGameMessages } from './SavedGameSection.messages';

/** Far past any copy the save gates allow, so a wrong file is not read into memory. */
const MAX_COPY_FILE_BYTES = 20_000_000;

type Trouble =
  | { key: 'cannotCopy' | 'storageBlocked' | 'notACopy' | 'damaged' | 'noRoom' | 'asideGone' }
  | { key: 'otherVersion'; version: string };

const readText = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('File not read'));
    reader.readAsText(file);
  });

const BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400';

/**
 * Settings > Saved game. `reload` clears what the old game left outside its
 * records (the SCADA history) and reloads, as Reset Simulation does.
 */
export function SavedGameSection({ reload }: { reload: () => void }) {
  const t = useT(savedGameMessages);
  const refused = useSavedShiftStore((s) => s.refused);
  // A mill that stops being saved after every reload is one to go back from. A
  // tab that gave way to another only needs its reload.
  const stuck = useSavedShiftStore((s) => s.failing && !s.refused) && !shiftWritesBlocked();
  const [setAsides, setSetAsides] = useState(readableSetAsides);
  const [copy, setCopy] = useState<GameCopy | null>(null);
  const [bringingBack, setBringingBack] = useState<(SetAsideSave & { saved: boolean }) | null>(
    null
  );
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [reloading, setReloading] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);

  // The records are in place and nothing writes again; the clock stops until
  // the page has gone.
  const finish = (changed: boolean) => {
    if (changed) {
      setReloading(true);
      useGameSimulationStore.getState().setGameSpeed(0);
      reload();
      return;
    }
    setCopy(null);
    setBringingBack(null);
    if (!usableStorage()) {
      setTrouble({ key: 'storageBlocked' });
      return;
    }
    // Another tab can have brought the same game back, or cleared it.
    const left = readableSetAsides();
    setSetAsides(left);
    const gone = bringingBack && !left.some(({ text }) => text === bringingBack.text);
    setTrouble({ key: gone ? 'asideGone' : 'noRoom' });
  };

  const chooseFile = async (file: File | undefined) => {
    if (!file) return;
    setTrouble(null);
    if (!usableStorage()) {
      setTrouble({ key: 'storageBlocked' });
      return;
    }
    try {
      if (file.size > MAX_COPY_FILE_BYTES) throw new GameCopyError('notACopy');
      setCopy(readCopy(await readText(file)));
    } catch (error) {
      const reason = error instanceof GameCopyError ? error.reason : 'damaged';
      setTrouble(
        reason === 'otherVersion'
          ? { key: reason, version: (error as GameCopyError).version }
          : { key: reason }
      );
    }
  };

  return (
    <section>
      <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
        <FolderClock size={14} className="text-cyan-400" aria-hidden="true" />
        {t('savedGame')}
      </h3>
      <div className="millos-card space-y-2 rounded-xl p-3.5">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              const text = copyThisGame();
              setTrouble(text === null ? { key: 'cannotCopy' } : null);
              if (text !== null) downloadCopy(text);
            }}
            className={`${BUTTON} bg-emerald-700 text-white hover:bg-emerald-600`}
          >
            <Download size={14} aria-hidden="true" />
            {t('saveCopy')}
          </button>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className={`${BUTTON} bg-slate-700 text-slate-100 hover:bg-slate-600`}
          >
            <Upload size={14} aria-hidden="true" />
            {t('loadCopy')}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            aria-label={t('copyFile')}
            tabIndex={-1}
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              // The same file can be chosen again after a refusal.
              event.target.value = '';
              void chooseFile(file);
            }}
          />
        </div>
        {refused?.setAside && (
          <button
            type="button"
            onClick={() => {
              refused.setAside?.();
              // The last good save goes with it, and can be brought back.
              setSetAsides(readableSetAsides());
            }}
            className={`${BUTTON} w-full bg-amber-900/30 text-amber-300 hover:bg-amber-900/50`}
          >
            <Save size={14} aria-hidden="true" />
            {t('setSaveAside')}
          </button>
        )}
        {setAsides.map((save) => (
          <button
            key={save.key}
            type="button"
            onClick={() => {
              setTrouble(null);
              setBringingBack({ ...save, saved: saveThisMill() });
            }}
            className={`${BUTTON} w-full bg-amber-900/30 text-amber-300 hover:bg-amber-900/50`}
          >
            <ArchiveRestore size={14} aria-hidden="true" />
            {t('bringBack', { when: formatPlantStamp(save.clock) ?? '' })}
          </button>
        ))}
        {stuck && <WayBackButton onScreen reload={reload} />}
        {trouble && (
          <p role="alert" className="text-xs leading-5 text-amber-200">
            {trouble.key === 'otherVersion'
              ? t('otherVersion', { version: trouble.version })
              : t(trouble.key)}
          </p>
        )}
      </div>

      <ConfirmDialog
        isOpen={copy !== null}
        title={t('loadCopy')}
        tone="red"
        busy={reloading}
        confirmLabel={reloading ? t('reloading') : t('replaceGame')}
        message={
          copy
            ? t('loadMessage', {
                when: formatPlantStamp({ day: copy.day, hour: copy.hour }) ?? '',
                shift: copy.chronicleShift,
              })
            : null
        }
        onCancel={() => setCopy(null)}
        onConfirm={() => {
          if (copy) finish(loadCopy(copy));
        }}
      />
      <ConfirmDialog
        key={bringingBack?.saved === false ? 'loss' : 'preserve'}
        isOpen={bringingBack !== null}
        title={t('bringBackTitle')}
        tone={bringingBack?.saved === false ? 'red' : 'amber'}
        busy={reloading}
        confirmLabel={reloading ? t('reloading') : t('bringBackConfirm')}
        message={
          bringingBack
            ? t('bringBackMessage', {
                when: formatPlantStamp(bringingBack.clock) ?? '',
                saved: bringingBack.saved,
              })
            : null
        }
        onCancel={() => setBringingBack(null)}
        onConfirm={() => {
          if (!bringingBack) return;
          const result = bringBackSetAside(bringingBack);
          if (result === 'warn') setBringingBack({ ...bringingBack, saved: false });
          else finish(result);
        }}
      />
    </section>
  );
}
