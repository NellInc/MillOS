import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  ListMusic,
  MicVocal,
  Music2,
  Pause,
  Play,
  Shuffle,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { formatMusicTime } from '../../audio/millosSoundtrackCatalog';
import type {
  MillosSoundtrackLyrics,
  MillosTimedLyricLine,
} from '../../audio/millosSoundtrackLyrics';
import { useMusicPlayerState } from '../../hooks/useAudioState';
import { useMobileDetection } from '../../hooks/useMobileDetection';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useUIStore } from '../../stores/uiStore';
import { useT } from '../../i18n';
import { millOSMusicPlayerMessages } from './MillOSMusicPlayer.messages';
import { focusDockItem } from './dock/focusDockItem';

type LyricsModule = typeof import('../../audio/millosSoundtrackLyrics');

let cachedLyricsModule: LyricsModule | null = null;
let pendingLyricsModule: Promise<LyricsModule> | null = null;

function loadLyricsModule(): Promise<LyricsModule> {
  if (cachedLyricsModule) return Promise.resolve(cachedLyricsModule);
  if (!pendingLyricsModule) {
    pendingLyricsModule = import('../../audio/millosSoundtrackLyrics').then(
      (mod) => {
        cachedLyricsModule = mod;
        return mod;
      },
      (error: unknown) => {
        // A failed chunk fetch is retried on the next open, not cached.
        pendingLyricsModule = null;
        throw error;
      }
    );
  }
  return pendingLyricsModule;
}

const LIVE_LYRICS_STORAGE_KEY = 'millos-music-live-lyrics';

/**
 * A critical alert, a drill or a stop holds the player, closing the playlist
 * and the lyrics under a keyboard player. Focus inside fell to <body>, where
 * Space stops every forklift, and the expand button is disabled while held.
 * A layout cleanup runs while the closing part is still in the document, and
 * before a safety panel that opens focuses itself, so it hands focus to the
 * dock. The player's own close returns focus itself, so only a hold hands on.
 * Working if Tab continues from the dock after a hold closes the playlist.
 */
const HeldFocusHandoff: React.FC<{ held: React.RefObject<boolean> }> = ({ held }) => {
  const markerRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const container = markerRef.current?.parentElement ?? null;
    return () => {
      if (held.current && container?.contains(document.activeElement)) focusDockItem('overview');
    };
  }, [held]);
  return <span ref={markerRef} hidden />;
};

function readLiveLyricsPreference(): boolean {
  try {
    return localStorage.getItem(LIVE_LYRICS_STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

export const MillOSMusicPlayer: React.FC<{
  distractionFree?: boolean;
  /**
   * A tour or the delivery journey holds attention, so the live lyric line hides
   * as well. Narrower than `distractionFree`, which also covers safety, alerts
   * and an open sidebar; defaults to it.
   */
  attentionHeld?: boolean;
  sidebarVisible?: boolean;
}> = ({ distractionFree = false, attentionHeld = distractionFree, sidebarVisible = false }) => {
  const t = useT(millOSMusicPlayerMessages);
  const player = useMusicPlayerState();
  const [expanded, setExpanded] = useState(false);
  const playlistId = useId();
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [liveLyrics, setLiveLyricsState] = useState(readLiveLyricsPreference);
  // Read by HeldFocusHandoff's unmount cleanup, which only sees its last props.
  const heldRef = useRef(distractionFree);
  heldRef.current = distractionFree;
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const collapseButtonRef = useRef<HTMLButtonElement>(null);
  // Whichever control opened the dialog: the playlist's lyrics button or the
  // mini player's live line.
  const lyricsReturnRef = useRef<HTMLButtonElement | null>(null);
  const pendingFocus = useRef<number | null>(null);
  const cancelPendingFocus = useCallback(() => {
    if (pendingFocus.current !== null) cancelAnimationFrame(pendingFocus.current);
    pendingFocus.current = null;
  }, []);
  const queueFocus = useCallback(
    (target: React.RefObject<HTMLButtonElement | null>) => {
      cancelPendingFocus();
      pendingFocus.current = requestAnimationFrame(() => {
        pendingFocus.current = null;
        target.current?.focus();
      });
    },
    [cancelPendingFocus]
  );
  useEffect(() => cancelPendingFocus, [cancelPendingFocus]);
  const openLyrics = (event: React.MouseEvent<HTMLButtonElement>) => {
    lyricsReturnRef.current = event.currentTarget;
    setLyricsOpen(true);
  };
  const closeLyrics = useCallback(() => {
    setLyricsOpen(false);
    queueFocus(lyricsReturnRef);
  }, [queueFocus]);
  const setLiveLyrics = (next: boolean) => {
    setLiveLyricsState(next);
    try {
      localStorage.setItem(LIVE_LYRICS_STORAGE_KEY, next ? 'on' : 'off');
    } catch {
      // Storage can be blocked; the toggle still works for this session.
    }
  };
  const setPlayerExpanded = (next: boolean) => {
    setExpanded(next);
    if (!next) setLyricsOpen(false);
    queueFocus(next ? collapseButtonRef : expandButtonRef);
  };

  useEffect(() => {
    if (lyricsOpen) cancelPendingFocus();
  }, [lyricsOpen, cancelPendingFocus]);

  // Hiding or restoring a song unmounts the button that was pressed. Land on
  // the same song's opposite control, so a keyboard user keeps their place.
  const playlistRef = useRef<HTMLDivElement>(null);
  const visibilityFocus = useRef<string | null>(null);
  const setTrackVisibility = (trackId: string, hidden: boolean) => {
    visibilityFocus.current = `${trackId}:${hidden ? 'show' : 'hide'}`;
    player.setTrackHidden(trackId, hidden);
  };
  useEffect(() => {
    const target = visibilityFocus.current;
    if (!target) return;
    visibilityFocus.current = null;
    const buttons =
      playlistRef.current?.querySelectorAll<HTMLButtonElement>('[data-track-visibility]');
    [...(buttons ?? [])].find((button) => button.dataset.trackVisibility === target)?.focus();
  }, [player.availableTracks, player.hiddenTracks]);

  useEffect(() => {
    if (!distractionFree) return;
    cancelPendingFocus();
    setExpanded(false);
    // Do not restore focus to music when a safety panel or the tour owns it.
    setLyricsOpen(false);
  }, [distractionFree, cancelPendingFocus]);

  const playlistVisible = expanded && !distractionFree;
  /*
   * On a phone held sideways the bar lay over the movement pad's forward button:
   * a browser's own bars leave the page about 340 px. Until it is opened it is
   * only its picture there, in the row of the clock and the bell; held, that is
   * the pause button. Working if all of the pad can be pressed at 320 px. On
   * foot a small tablet's does the same: the open map stands where it was.
   */
  const { isMobile, isUpright } = useMobileDetection();
  const onFoot = useUIStore((state) => state.fpsMode);
  const folded =
    isMobile && !isUpright && !playlistVisible && (onFoot || window.innerHeight <= 500);
  const pausesOnly = folded && distractionFree;
  const liveLyricsVisible = liveLyrics && !attentionHeld && !folded;
  const PictureIcon = pausesOnly ? (player.playing ? Pause : Play) : Music2;
  const lastVisibleTrack = player.availableTracks.length <= 1;
  const [lyricsModule, setLyricsModule] = useState<LyricsModule | null>(cachedLyricsModule);
  useEffect(() => {
    if ((!liveLyricsVisible && !lyricsOpen) || lyricsModule) return;
    let active = true;
    loadLyricsModule().then(
      (mod) => {
        if (active) setLyricsModule(mod);
      },
      () => undefined
    );
    return () => {
      active = false;
    };
  }, [liveLyricsVisible, lyricsOpen, lyricsModule]);

  return (
    <>
      <section
        aria-label={t('musicPlayer')}
        // src/index.css places it on small screens by this hook: the label is translated.
        data-music-player=""
        data-folded={folded ? '' : undefined}
        style={
          {
            '--millos-view-width': sidebarVisible
              ? 'calc(100vw - var(--millos-sidebar-width, min(24rem, 42vw)))'
              : '100vw',
          } as React.CSSProperties
        }
        onKeyDown={(event) => {
          if (
            event.key === 'Escape' &&
            !event.nativeEvent.isComposing &&
            event.keyCode !== 229 &&
            playlistVisible &&
            !lyricsOpen
          ) {
            event.preventDefault();
            event.stopPropagation();
            setPlayerExpanded(false);
          }
        }}
        className={`pointer-events-auto fixed left-[max(0.75rem,env(safe-area-inset-left))] ${folded ? 'top-[max(12px,env(safe-area-inset-top))] w-auto!' : 'top-[calc(4rem+env(safe-area-inset-top))] w-[min(20rem,calc(var(--millos-view-width)-1.5rem))]'} ${playlistVisible ? 'z-[60]' : 'z-40'} millos-glass rounded-2xl border-cyan-300/25 ${folded ? '' : '[&_button]:min-h-11'}`}
      >
        <div className={folded ? 'contents' : 'flex items-center gap-0.5 p-1.5'}>
          <button
            ref={playlistVisible ? collapseButtonRef : expandButtonRef}
            type="button"
            onClick={pausesOnly ? player.togglePlayback : () => setPlayerExpanded(!playlistVisible)}
            disabled={distractionFree && !folded}
            aria-label={
              pausesOnly
                ? t(player.playing ? 'pauseMusic' : 'playMusic')
                : t(playlistVisible ? 'collapsePlaylist' : 'expandPlaylist')
            }
            aria-expanded={pausesOnly ? undefined : playlistVisible}
            aria-controls={pausesOnly ? undefined : playlistId}
            title={player.currentTrack.name}
            className={`flex items-center rounded-xl ${folded ? 'size-[48px] justify-center' : 'min-w-0 flex-1 px-1.5 text-left'} transition-colors motion-reduce:transition-none hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:pointer-events-none`}
          >
            {/* One row in sight. On a phone at large text the name has no room
                beside its picture, so it wraps under the row's edge with the arrow. */}
            <span
              className={`flex items-center overflow-hidden ${folded ? 'h-[40px]' : 'h-10 min-w-0 flex-1 flex-wrap content-start gap-x-1.5'}`}
            >
              <span className={`flex shrink-0 items-center ${folded ? 'h-[40px]' : 'h-10'}`}>
                <span className="relative flex h-7 w-7 items-center justify-center rounded-lg border border-cyan-300/25 bg-cyan-400/12">
                  <PictureIcon className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                  {player.playing && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-400"
                    />
                  )}
                </span>
              </span>
              <span className={folded ? 'sr-only' : 'min-w-[4.5rem] flex-1'}>
                {/* One line in Portuguese too: both labels are 13 letters there. */}
                <span className="block overflow-hidden whitespace-nowrap text-[0.6875rem] font-semibold uppercase tracking-[0.04em] leading-4 text-slate-300">
                  {player.playing ? t('nowPlaying') : t('soundtrack')}
                </span>
                <span className="block truncate text-xs font-medium text-white" aria-live="polite">
                  {player.currentTrack.name}
                </span>
              </span>
              {!distractionFree &&
                !folded &&
                (playlistVisible ? (
                  <ChevronUp size={14} className="shrink-0 text-slate-300" aria-hidden="true" />
                ) : (
                  <ChevronDown size={14} className="shrink-0 text-slate-300" aria-hidden="true" />
                ))}
            </span>
          </button>
          {!folded && (
            <>
              <button
                type="button"
                onClick={() => setLiveLyrics(!liveLyrics)}
                aria-label={t('showLyrics')}
                aria-pressed={liveLyrics}
                title={liveLyrics ? t('hideLyrics') : t('showLyrics')}
                className={`flex min-w-[44px] shrink-0 items-center justify-center rounded-xl transition-colors motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                  liveLyrics
                    ? 'border border-cyan-300/35 bg-cyan-400/18 text-cyan-200'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <MicVocal size={17} aria-hidden="true" />
              </button>
              <PlayerButton
                label={player.playing ? t('pauseMusic') : t('playMusic')}
                onClick={player.togglePlayback}
              >
                {player.playing ? (
                  <Pause size={17} aria-hidden="true" />
                ) : (
                  <Play size={17} aria-hidden="true" />
                )}
              </PlayerButton>
              <PlayerButton label={t('nextSong')} onClick={player.nextTrack}>
                <SkipForward size={17} aria-hidden="true" />
              </PlayerButton>
            </>
          )}
        </div>

        {liveLyricsVisible && (
          <MiniLyricLine
            sheet={
              lyricsModule
                ? lyricsModule.getMillosSoundtrackLyrics(player.currentTrack.trackNumber ?? 1)
                : null
            }
            findActiveWord={lyricsModule?.findActiveMillosLyricWord ?? null}
            positionSeconds={player.positionSeconds}
            onOpen={distractionFree ? undefined : openLyrics}
            held={heldRef}
          />
        )}

        {playlistVisible && (
          <div
            ref={playlistRef}
            id={playlistId}
            role="region"
            aria-label={t('playlist')}
            className="flex max-h-[min(25rem,calc(100dvh-14rem))] flex-col overflow-y-auto overscroll-contain border-t border-cyan-200/15 p-2"
          >
            <HeldFocusHandoff held={heldRef} />
            <div className="shrink-0 [@media(max-height:500px)]:order-2">
              <p
                className="truncate px-1 text-[0.6875rem] text-slate-300"
                title={player.currentTrack.artist}
              >
                {player.currentTrack.artist}
              </p>
              <div className="flex items-center gap-2">
                <PlayerButton label={t('previousSong')} onClick={player.prevTrack}>
                  <SkipBack size={16} aria-hidden="true" />
                </PlayerButton>
                <input
                  type="range"
                  min={0}
                  max={Math.max(
                    Number.isFinite(player.durationSeconds) ? player.durationSeconds : 0,
                    1
                  )}
                  step={1}
                  value={Math.min(
                    Math.max(
                      0,
                      Number.isFinite(player.positionSeconds) ? player.positionSeconds : 0
                    ),
                    Math.max(
                      Number.isFinite(player.durationSeconds) ? player.durationSeconds : 0,
                      1
                    )
                  )}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    if (Number.isFinite(next)) player.seek(next);
                  }}
                  aria-label={t('songPosition')}
                  aria-valuetext={t('positionOfDuration', {
                    position: formatMusicTime(player.positionSeconds),
                    duration: formatMusicTime(player.durationSeconds),
                  })}
                  className="h-11 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-transparent accent-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                />
                <span className="shrink-0 text-[0.6875rem] tabular-nums text-slate-300">
                  {formatMusicTime(player.positionSeconds)} /{' '}
                  {formatMusicTime(player.durationSeconds)}
                </span>
              </div>
              <div className="mb-2 flex items-center justify-end gap-1">
                <button
                  type="button"
                  onClick={() => player.setShuffle(!player.shuffle)}
                  aria-label={t('shuffleSongs')}
                  aria-pressed={player.shuffle}
                  title={player.shuffle ? t('shuffleOn') : t('shuffleOff')}
                  className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl transition-colors motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                    player.shuffle
                      ? 'border border-cyan-300/35 bg-cyan-400/18 text-cyan-200'
                      : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <Shuffle size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={openLyrics}
                  aria-haspopup="dialog"
                  title={t('openLyrics')}
                  aria-label={t('openLyrics')}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-slate-300 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
                >
                  <ListMusic size={17} aria-hidden="true" />
                </button>
              </div>
            </div>
            <ol aria-label={t('songs')} className="shrink-0 space-y-1">
              {player.availableTracks.map((track, index) => (
                <li key={track.id} className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => player.selectTrack(index)}
                    aria-current={index === player.trackIndex ? 'true' : undefined}
                    title={track.name}
                    className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2.5 text-left text-xs transition-colors motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                      index === player.trackIndex
                        ? 'millos-well border-cyan-300/35 text-cyan-100'
                        : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <span className="w-5 shrink-0 text-[0.6875rem] tabular-nums text-slate-300">
                      {String(track.trackNumber ?? index + 1).padStart(2, '0')}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{track.name}</span>
                    {track.durationSeconds !== undefined && (
                      <span className="shrink-0 text-[0.6875rem] tabular-nums text-slate-300">
                        {formatMusicTime(track.durationSeconds)}
                      </span>
                    )}
                  </button>
                  <TrackVisibilityButton
                    label={t('hideSong', { name: track.name })}
                    disabled={lastVisibleTrack}
                    focusKey={`${track.id}:hide`}
                    onClick={() => setTrackVisibility(track.id, true)}
                  >
                    <EyeOff size={14} aria-hidden="true" />
                  </TrackVisibilityButton>
                </li>
              ))}
            </ol>
            {player.hiddenTracks.length > 0 && (
              <ul
                aria-label={t('hiddenSongs')}
                className="mt-1 shrink-0 space-y-0.5 border-t border-white/10 pt-1"
              >
                {player.hiddenTracks.map((track) => (
                  <li key={track.id} className="flex items-center gap-0.5">
                    <span className="flex min-w-0 flex-1 items-center gap-2 px-2 text-xs text-slate-400 line-through">
                      <span className="w-5 shrink-0 text-[0.6875rem] tabular-nums">
                        {String(track.trackNumber ?? 0).padStart(2, '0')}
                      </span>
                      <span className="min-w-0 flex-1 truncate" title={track.name}>
                        {track.name}
                      </span>
                    </span>
                    <TrackVisibilityButton
                      label={t('showSong', { name: track.name })}
                      focusKey={`${track.id}:show`}
                      onClick={() => setTrackVisibility(track.id, false)}
                    >
                      <Eye size={14} aria-hidden="true" />
                    </TrackVisibilityButton>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
      {lyricsOpen && !distractionFree && (
        <LyricsDialog onClose={closeLyrics} held={heldRef} lyricsModule={lyricsModule} />
      )}
    </>
  );
};

const PlayerButton: React.FC<{
  label: string;
  onClick: () => void;
  prominent?: boolean;
  buttonRef?: React.Ref<HTMLButtonElement>;
  expanded?: boolean;
  children: React.ReactNode;
}> = ({ label, onClick, prominent = false, buttonRef, expanded, children }) => (
  <button
    ref={buttonRef}
    type="button"
    onClick={onClick}
    aria-label={label}
    aria-expanded={expanded}
    title={label}
    className={`flex min-h-11 min-w-[44px] shrink-0 items-center justify-center rounded-xl transition-colors motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${
      prominent
        ? 'bg-cyan-400 text-cyan-950 hover:bg-cyan-300'
        : 'text-slate-300 hover:bg-white/10 hover:text-white'
    }`}
  >
    {children}
  </button>
);

const TrackVisibilityButton: React.FC<{
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** Where focus lands after the opposite control hides or restores this song. */
  focusKey: string;
  children: React.ReactNode;
}> = ({ label, onClick, disabled = false, focusKey, children }) => (
  <button
    type="button"
    data-track-visibility={focusKey}
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    title={label}
    className="flex min-w-11 shrink-0 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-35"
  >
    {children}
  </button>
);

// Memoised so the 10 Hz progress ticks re-render only the lines whose active
// word changed, not every line and word span in the song.
const LyricLine = React.memo<{
  line: MillosTimedLyricLine;
  lineIndex: number;
  /** Index of the highlighted word in this line, or -1 when the line is inactive. */
  activeWordIndex: number;
  onSeek: (positionSeconds: number) => void;
  buttonRef?: React.Ref<HTMLButtonElement>;
}>(({ line, lineIndex, activeWordIndex, onSeek, buttonRef }) => {
  const isActiveLine = activeWordIndex >= 0;
  const firstTimedWord = line.words.find((word) => word.startSeconds !== null);
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={() => {
        if (firstTimedWord?.startSeconds !== null && firstTimedWord?.startSeconds !== undefined) {
          onSeek(firstTimedWord.startSeconds);
        }
      }}
      className={`block min-h-11 w-full rounded-xl px-3 py-2 text-left text-xl font-semibold leading-relaxed transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:text-2xl ${
        isActiveLine
          ? 'bg-cyan-400/10 text-white'
          : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
      }`}
    >
      {line.words.map((word, wordIndex) => (
        <React.Fragment key={`${lineIndex}-${wordIndex}`}>
          <span className={wordIndex === activeWordIndex ? 'text-cyan-300' : undefined}>
            {word.text}
          </span>{' '}
        </React.Fragment>
      ))}
    </button>
  );
});
LyricLine.displayName = 'LyricLine';

/**
 * The sung line, word-highlighted in time. Between lines it shows the next one
 * dimmed, so the strip never sits empty through an intro or a break.
 */
const MiniLyricLine: React.FC<{
  sheet: MillosSoundtrackLyrics | null;
  findActiveWord: LyricsModule['findActiveMillosLyricWord'] | null;
  positionSeconds: number;
  /** Absent while the full dialog cannot open; the line is then plain text. */
  onOpen?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  /**
   * A hold hides the line, or (an opened sidebar) makes it plain text: either
   * way the focused button leaves, so it hands focus on as the playlist does.
   */
  held: React.RefObject<boolean>;
}> = ({ sheet, findActiveWord, positionSeconds, onOpen, held }) => {
  const t = useT(millOSMusicPlayerMessages);
  const shown = useMemo(() => {
    if (!sheet || !findActiveWord) return null;
    const active = findActiveWord(sheet, positionSeconds);
    if (active) return { lineIndex: active.lineIndex, wordIndex: active.wordIndex };
    const upcoming = sheet.lines.findIndex(
      (line) =>
        line.kind === 'lyric' &&
        line.words.some((word) => word.startSeconds !== null && word.startSeconds > positionSeconds)
    );
    return upcoming >= 0 ? { lineIndex: upcoming, wordIndex: -1 } : null;
  }, [findActiveWord, positionSeconds, sheet]);
  const line = shown && sheet ? sheet.lines[shown.lineIndex] : null;
  const sung = shown !== null && shown.wordIndex >= 0;
  const text = (
    <span
      aria-hidden="true"
      className={`line-clamp-2 ${sung ? 'text-slate-200' : 'text-slate-300'}`}
    >
      {line?.words.map((word, wordIndex) => (
        <React.Fragment key={`${shown?.lineIndex}-${wordIndex}`}>
          <span className={wordIndex === shown?.wordIndex ? 'text-cyan-300' : undefined}>
            {word.text}
          </span>{' '}
        </React.Fragment>
      )) ?? ' '}
    </span>
  );
  const frame =
    'block min-h-11 w-full border-t border-white/10 px-3 py-1.5 text-left text-sm font-medium leading-snug';

  if (!onOpen) {
    return (
      <div data-testid="live-lyric" className={frame}>
        {text}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t('openFullLyrics')}
      title={t('openFullLyrics')}
      data-testid="live-lyric"
      className={`${frame} hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300`}
    >
      <HeldFocusHandoff held={held} />
      {text}
    </button>
  );
};

const LyricsDialog: React.FC<{
  onClose: () => void;
  held: React.RefObject<boolean>;
  lyricsModule: LyricsModule | null;
}> = ({ onClose, held, lyricsModule }) => {
  const t = useT(millOSMusicPlayerMessages);
  const player = useMusicPlayerState();
  const reducedMotion = useReducedMotion();
  const dialogRef = useRef<HTMLDivElement>(null);
  const activeLineRef = useRef<HTMLButtonElement>(null);
  const sheet = lyricsModule
    ? lyricsModule.getMillosSoundtrackLyrics(player.currentTrack.trackNumber ?? 1)
    : null;
  const activeWord = useMemo(
    () =>
      sheet && lyricsModule
        ? lyricsModule.findActiveMillosLyricWord(sheet, player.positionSeconds)
        : null,
    [lyricsModule, player.positionSeconds, sheet]
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), select:not([disabled]), input:not([disabled])'
        )
      ).filter((el) => !el.closest('[hidden], [inert]'));
    (focusable()[0] ?? dialog).focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !event.isComposing &&
        event.keyCode !== 229
      ) {
        event.preventDefault();
        onClose();
        return;
      }
      if (
        event.key !== 'Tab' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229
      )
        return;
      const items = focusable();
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items.at(-1);
      const focusOutside = !items.includes(document.activeElement as HTMLElement);
      if (event.shiftKey && (document.activeElement === first || focusOutside)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (document.activeElement === last || focusOutside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const activeLine = activeLineRef.current;
    if (activeLine && typeof activeLine.scrollIntoView === 'function') {
      activeLine.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }, [activeWord?.lineIndex, reducedMotion]);

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="millos-lyrics-title"
        tabIndex={-1}
        className="flex h-[min(52rem,calc(100dvh-1.5rem))] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-slate-950 shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        <HeldFocusHandoff held={held} />
        <header className="flex shrink-0 items-center gap-3 border-b border-white/10 p-3 sm:p-4">
          {player.currentTrack.artwork && (
            <img
              src={player.currentTrack.artwork}
              alt=""
              className="h-14 w-14 rounded-xl object-cover sm:h-16 sm:w-16"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-cyan-300">Songs of the Living Mill</p>
            <h2
              id="millos-lyrics-title"
              className="truncate text-lg font-bold text-white sm:text-xl"
            >
              {sheet?.title ?? player.currentTrack.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('closeLyrics')}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 md:grid-cols-[16rem_minmax(0,1fr)]">
          <aside
            aria-label={t('originalSoundtrackSongs')}
            className="border-b border-white/10 p-3 overscroll-contain md:overflow-y-auto md:border-b-0 md:border-r"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs uppercase tracking-wider text-slate-300">
                {t('playOrder')}
              </span>
              <button
                type="button"
                onClick={() => player.setShuffle(!player.shuffle)}
                aria-pressed={player.shuffle}
                className={`flex min-h-11 items-center gap-2 rounded-xl px-3 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                  player.shuffle ? 'bg-cyan-400 text-cyan-950' : 'bg-slate-800 text-white'
                }`}
              >
                <Shuffle size={14} aria-hidden="true" />
                {t('shuffle')}
              </button>
            </div>
            <div
              role="group"
              className="mt-3 hidden space-y-1 md:block"
              aria-label={t('originalSoundtrackSongs')}
            >
              {player.availableTracks.map((track, index) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => player.selectTrack(index)}
                  aria-current={index === player.trackIndex ? 'true' : undefined}
                  className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-2.5 text-left text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                    index === player.trackIndex
                      ? 'bg-cyan-400/15 text-cyan-100'
                      : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <span className="w-5 shrink-0 font-mono tabular-nums text-[0.6875rem] text-slate-300">
                    {String(track.trackNumber ?? index + 1).padStart(2, '0')}
                  </span>
                  <span className="truncate">{track.name}</span>
                </button>
              ))}
            </div>
          </aside>

          <div
            className="select-text overflow-y-auto overscroll-contain px-4 py-8 sm:px-10 sm:py-12"
            aria-live="off"
          >
            {(sheet?.lines ?? []).map((line, lineIndex) => {
              if (line.kind === 'blank') return <div key={`blank-${lineIndex}`} className="h-5" />;
              if (line.kind === 'section') {
                return (
                  <p
                    key={`section-${lineIndex}`}
                    className="mb-3 mt-5 text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-cyan-300/90"
                  >
                    {line.text.replace(/^\[|\]$/g, '')}
                  </p>
                );
              }
              const isActiveLine = activeWord?.lineIndex === lineIndex;
              return (
                <LyricLine
                  key={`lyric-${lineIndex}`}
                  line={line}
                  lineIndex={lineIndex}
                  activeWordIndex={isActiveLine ? activeWord.wordIndex : -1}
                  onSeek={player.seek}
                  buttonRef={isActiveLine ? activeLineRef : undefined}
                />
              );
            })}
          </div>
        </div>

        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-white/10 p-3 sm:flex-nowrap sm:px-5">
          <PlayerButton label={t('previousSong')} onClick={player.prevTrack}>
            <SkipBack size={17} aria-hidden="true" />
          </PlayerButton>
          <PlayerButton
            label={player.playing ? t('pauseMusic') : t('playMusic')}
            onClick={player.togglePlayback}
            prominent
          >
            {player.playing ? (
              <Pause size={18} aria-hidden="true" />
            ) : (
              <Play size={18} aria-hidden="true" />
            )}
          </PlayerButton>
          <PlayerButton label={t('nextSong')} onClick={player.nextTrack}>
            <SkipForward size={17} aria-hidden="true" />
          </PlayerButton>
          <span className="ml-2 font-mono tabular-nums text-[0.6875rem] text-slate-300">
            {formatMusicTime(player.positionSeconds)} / {formatMusicTime(player.durationSeconds)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(Number.isFinite(player.durationSeconds) ? player.durationSeconds : 0, 1)}
            step={1}
            value={Math.min(
              Math.max(0, Number.isFinite(player.positionSeconds) ? player.positionSeconds : 0),
              Math.max(Number.isFinite(player.durationSeconds) ? player.durationSeconds : 0, 1)
            )}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (Number.isFinite(next)) player.seek(next);
            }}
            aria-label={t('songPosition')}
            aria-valuetext={t('positionOfDuration', {
              position: formatMusicTime(player.positionSeconds),
              duration: formatMusicTime(player.durationSeconds),
            })}
            className="h-11 min-w-0 flex-1 basis-full cursor-pointer appearance-none rounded-full bg-transparent accent-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:basis-auto"
          />
        </footer>
      </div>
    </div>
  );
};
