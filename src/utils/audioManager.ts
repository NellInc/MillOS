// Audio manager for realistic factory sounds using Web Audio API
import { logger } from './logger';
import {
  effectBuffer,
  loadEffects,
  playEffect,
  releaseEffects,
  textureLoop,
} from '../audio/effects';
import { landmarkLocalToWorld, SITE_LAYOUT } from '../constants/siteLayout';
import { WEIR_LIP } from '../components/riverLife/riverPlaces';
import { MILLOS_ORIGINAL_SOUNDTRACK, type MusicTrack } from '../audio/millosSoundtrackCatalog';
import {
  DEFAULT_MUSIC_SETTING,
  levelForMusicSetting,
  MUSIC_DUCK_LEVEL,
  MUSIC_DUCK_STEP_MS,
  MUSIC_SETTING_LIMIT,
  musicLevel,
  musicSettingForLevel,
  OLD_DEFAULT_MUSIC_LEVEL,
  stepMusicDuck,
} from '../audio/musicLevel';
import { isPASafetyHeld, useAnnouncementsStore } from '../stores/announcementsStore';

export type AmbientWeather = 'clear' | 'cloudy' | 'rain' | 'storm';

/** localStorage key for the listener's mute, volume and music preferences. */
export const AUDIO_SETTINGS_KEY = 'millos-audio';

export interface OutdoorAmbientMix {
  birds: number;
  wind: number;
  traffic: number;
  water: number;
  ducks: number;
  pigs: number;
  cows: number;
}

interface CompressorAudioNodes {
  source: AudioBufferSourceNode;
  gain: GainNode;
  lowpass: BiquadFilterNode;
  bandpass: BiquadFilterNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
}

interface OutdoorLayerNodes {
  stereo?: StereoPannerNode;
  source: AudioBufferSourceNode;
  gain: GainNode;
  lfo?: OscillatorNode;
}

const proximity = (
  x: number,
  z: number,
  targetX: number,
  targetZ: number,
  range: number
): number => {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(range) || !(range > 0))
    return 0;
  return Math.max(0, 1 - Math.hypot(x - targetX, z - targetZ) / range);
};

/** No playhead movement and no download progress for this long is a stall. */
const MUSIC_STALL_MS = 10_000;
/** Reloads of one song before the watchdog gives way to the next song. */
const MUSIC_STALL_RELOADS = 2;
/** A stall this close to a song's end skips to the next song instead. */
const MUSIC_STALL_TAIL_SECONDS = 3;

const VILLAGE_POND_POSITION = landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [20, 0, 25]);
const TOWN_HALL_CLOCK_POSITION = landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [0, 12, 20]);

// Use the strongest bed for loudness, but blend bearings where banks meet.
// The four-metre spread keeps a source from flipping sides as we cross it.
function waterAt({ x, z }: { x: number; z: number }) {
  let level = 0,
    weight = 0,
    east = 0,
    south = 0;
  function bank(bx: number, bz: number, range: number, strength: number) {
    const near = proximity(x, z, bx, bz, range);
    const amplitude = near * strength;
    if (amplitude > 0) {
      const dx = bx - x,
        dz = bz - z;
      const share = amplitude * amplitude;
      const direction = share / Math.hypot(dx, dz, 4);
      east += dx * direction;
      south += dz * direction;
      weight += share;
      level = Math.max(level, amplitude);
    }
    return near;
  }
  const { ponds, canal, lake } = SITE_LAYOUT.exteriorFeatures;
  const pond = (position: readonly number[], range: number, strength: number) =>
    bank(position[0], position[2], range, strength);
  const ducks = Math.max(pond(VILLAGE_POND_POSITION, 55, 0.44), pond(ponds[0].position, 45, 0.44));
  pond(ponds[1].position, 38, 0.42);
  pond(lake.position, 70, 0.7);
  const canalZ =
    canal.position[2] +
    Math.max(-canal.length / 2, Math.min(canal.length / 2, z - canal.position[2]));
  bank(canal.position[0], canalZ, 35, 0.56);
  bank(WEIR_LIP.x, WEIR_LIP.z, 64, 1);
  // Mirror getRiverCenterZ in splatMapGenerator without loading the renderer.
  const riverX = Math.max(-140, Math.min(140, x));
  const riverZ = -145 + 10 * Math.sin(((riverX + 140) / 280) * Math.PI * 2.5);
  bank(riverX, riverZ, 50, 0.84);
  return { level, ducks, east: east / (weight || 1), south: south / (weight || 1) };
}

/** Pure spatial and weather mix, kept testable outside Web Audio. */
export function calculateOutdoorAmbientMix(
  camera: { x: number; z: number },
  timeOfDay: 'day' | 'night',
  weather: AmbientWeather,
  water = waterAt(camera)
): OutdoorAmbientMix {
  const insideFactory = camera.x > -60 && camera.x < 60 && camera.z > -50 && camera.z < 50;
  const exterior = insideFactory ? 0.12 : 1;
  const weatherTable = {
    clear: { birds: 1, wind: 1, water: 1, animals: 1 },
    cloudy: { birds: 0.75, wind: 1.25, water: 1, animals: 0.85 },
    rain: { birds: 0.16, wind: 1.7, water: 1.35, animals: 0.25 },
    storm: { birds: 0, wind: 2.8, water: 1.75, animals: 0.08 },
  } as const;
  const weatherMix = Object.prototype.hasOwnProperty.call(weatherTable, weather)
    ? weatherTable[weather]
    : weatherTable.clear;
  const daylight = timeOfDay === 'day' ? 1 : 0.25;
  const farm = SITE_LAYOUT.landmarks.farm.position;
  const farmProximity = proximity(camera.x, camera.z, farm[0], farm[2], 75);

  return {
    birds: 0.011 * exterior * (timeOfDay === 'day' ? 1 : 0) * weatherMix.birds,
    wind: 0.012 * exterior * (timeOfDay === 'night' ? 1.5 : 1) * weatherMix.wind,
    traffic: 0.015 * exterior * (timeOfDay === 'night' ? 0.53 : 1),
    water: 0.019 * exterior * water.level * weatherMix.water,
    ducks: 0.0008 * exterior * water.ducks * daylight * weatherMix.animals,
    pigs: 0.0012 * exterior * farmProximity * weatherMix.animals,
    cows: 0.0008 * exterior * farmProximity * weatherMix.animals,
  };
}

// Use centralized audio logger
const audioLog = {
  debug: (message: string, ...args: unknown[]) => {
    logger.audio.debug(message, ...args);
  },
  info: (message: string, ...args: unknown[]) => {
    logger.audio.info(message, ...args);
  },
  warn: (message: string, ...args: unknown[]) => {
    logger.audio.warn(message, ...args);
  },
  error: (message: string, error?: unknown, ...args: unknown[]) => {
    logger.audio.error(message, error, ...args);
  },
};

class AudioManager {
  private audioContext: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  // Machinery bus under masterGain. The Settings "Machine Sounds" slider scales
  // it, with the 0.5 default at unity so the authored mix is unchanged.
  private machineBus: GainNode | null = null;
  private lastHornTime: Map<string, number> = new Map();
  private _muted: boolean = false;
  private _volume: number = 0.5;
  private listeners: Set<() => void> = new Set();
  private _initialized: boolean = false;
  private _isTabVisible: boolean = true; // Track tab visibility to pause audio when hidden

  // Pre-generated noise buffers to avoid blocking main thread during playback
  private cachedNoiseBuffers: {
    brown4s?: AudioBuffer; // 4-second brown noise for compressor
    pink4s?: AudioBuffer; // Reusable 4-second pink-noise bed
    white1s?: AudioBuffer; // 1-second white noise for various effects
  } = {};
  private noiseBuffersGenerated: boolean = false;
  // Loop-bed buffers of whole-second lengths, generated once per session so the
  // first-click burst of loop starts does not synthesise the same noise twice.
  private loopNoiseBuffers: Map<string, AudioBuffer> = new Map();

  get initialized(): boolean {
    return this._initialized;
  }

  /** Walk detail may borrow an existing live mix, never open an audio device.
   * Master, tab visibility and the machinery slider keep one authority. */
  get walkOutput(): GainNode | null {
    return this._initialized &&
      !this._muted &&
      this._volume > 0 &&
      this._machineVolume > 0 &&
      this._isTabVisible &&
      this.audioContext?.state === 'running'
      ? this.machineBus
      : null;
  }

  // Ambient sound nodes
  private ambientNodes: {
    machineryHum?: { source: AudioBufferSourceNode; gain: GainNode };
    conveyorNoise?: { source: AudioBufferSourceNode; gain: GainNode };
    ventilation?: { source: AudioBufferSourceNode; gain: GainNode };
    grainFlow?: { source: AudioBufferSourceNode; gain: GainNode };
  } = {};

  // Machine-specific sound nodes
  private machineNodes: Map<
    string,
    {
      source: AudioBufferSourceNode;
      gain: GainNode;
      filter?: BiquadFilterNode;
      lfo?: OscillatorNode;
    }
  > = new Map();

  // Forklift engine sounds. `gain` carries the spatial level; `lfoDepth` is the
  // relative tremolo depth, so the idle rhythm scales with distance.
  private forkliftEngines: Map<
    string,
    {
      source: AudioBufferSourceNode;
      gain: GainNode;
      lfo: OscillatorNode;
      lfoDepth: GainNode;
      baseGain: number;
      rev?: (rate: number) => void;
      stereo?: StereoPannerNode;
    }
  > = new Map();
  private backgroundMuted = false;

  // Outdoor ambient sounds
  private outdoorNodes: {
    birds?: OutdoorLayerNodes;
    wind?: OutdoorLayerNodes;
    traffic?: OutdoorLayerNodes;
    water?: OutdoorLayerNodes;
  } = {};
  private waterBearing = { east: 0, south: 0 };
  private lastOutdoorTargets: Partial<OutdoorAmbientMix> = {};

  // Camera position for spatial audio (updated externally)
  private cameraPosition: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 };

  // Sound source positions for spatial calculation
  private soundPositions: Map<string, { x: number; y: number; z: number }> = new Map();

  // Ambient sound spatial attenuation settings
  // Factory center and range for distance-based volume attenuation
  private readonly FACTORY_CENTER = { x: 0, y: 0, z: 0 };
  private readonly FACTORY_AMBIENT_MAX_DISTANCE = 80; // Interior distance falloff
  private readonly AMBIENT_BASE_VOLUMES = {
    machineryHum: 0.08,
    conveyorNoise: 0.03,
    ventilation: 0.015,
    grainFlow: 0.012,
  };

  // Factory physical bounds
  private readonly FACTORY_BOUNDS = {
    minX: -60,
    maxX: 60,
    minZ: -50,
    maxZ: 50,
  };

  // Realistic acoustic physics constants
  private readonly ACOUSTICS = {
    // Wall transmission: how much sound passes through solid walls
    // Industrial walls typically block 20-30 dB = 90-99% reduction
    wallTransmission: 0.08, // 8% passes through solid wall

    // Dock openings let much more sound through (only partial obstruction)
    dockTransmission: 0.55, // 55% passes through open dock bay

    // Exponential decay rate outside (per unit distance)
    // Models inverse-square law: sound drops rapidly with distance
    exteriorDecayRate: 0.04, // ~50% reduction every 17 units

    // Near-wall behavior inside (sound escaping through walls)
    wallProximityZone: 10, // Units from wall where leakage starts
    nearWallMinimum: 0.88, // 12% reduction right at the wall

    // Dock zone detection (matches DOCK_OPENINGS in useCameraPositionStore)
    dockHalfWidth: 12, // Half-width of dock opening
    dockTransitionDepth: 20, // How far outside dock zone extends
  };

  // Background music
  private musicAudio: HTMLAudioElement | null = null;
  private _musicEnabled: boolean = true;
  // The Music slider. What plays is this times the root of Master (musicLevel.ts).
  private _musicVolume: number = DEFAULT_MUSIC_SETTING;
  // 1, or lower while the PA speaks or the stop alarm sounds.
  private musicDuck = 1;
  private musicDuckTimer: ReturnType<typeof setInterval> | null = null;
  private musicDuckSteppedAt = 0;
  private musicDuckReleasedAt: number | null = null;
  private _machineVolume: number = 0.5; // Separate volume for machine sounds
  private _currentTrackIndex: number = 0;
  private _musicShuffle: boolean = false;
  // Songs the listener has taken out of rotation. Persisted; at least one song
  // always stays in the playlist.
  private hiddenMusicTrackIds = new Set<string>();
  // Kept as a stable array so the player snapshot only changes when it does.
  private hiddenMusicTrackList: MusicTrack[] = [];
  // Stable media event handlers for the singleton audio element.
  private musicEndedHandler: (() => void) | null = null;
  private musicErrorHandler: ((e: Event) => void) | null = null;
  private musicListenersAbort: AbortController | null = null;
  private musicStallResumeAbort: AbortController | null = null;
  private musicProgressTimer: ReturnType<typeof setInterval> | null = null;
  // Set when the user pressed Pause, so a tab becoming visible again does not
  // restart music they deliberately stopped.
  private _userPausedMusic = false;
  // Consecutive track load failures; once every track has failed we stop
  // advancing instead of spinning through the playlist as fast as requests fail.
  private consecutiveMusicLoadFailures = 0;
  private mediaSessionConfigured = false;
  // Stall watchdog. A media request the host leaves hanging fires 'stalled',
  // not 'error', so the song sat "playing" in silence and never reached
  // 'ended' (Nell, 2026-11-07: "The music stopped, and didn't repeat at all";
  // reproduced on millos.net, a tail range request timing out after 15 s).
  // Working if a song whose playhead and download both stop for
  // MUSIC_STALL_MS is reloaded where it was, and one that keeps stalling, or
  // stalls in its last seconds, gives way to the next song.
  private musicStallTimer: ReturnType<typeof setInterval> | null = null;
  private musicLastPlayhead = -1;
  private musicLastActivityAt = 0;
  private musicStallRecoveries = 0;

  // Playlist of the songs not hidden. Album order is authoritative unless shuffle is enabled.
  private musicTracks: MusicTrack[];

  // PA tannoy reverb/echo effect chain
  private paReverbChain: {
    inputGain: GainNode;
    delay1: DelayNode;
    delay2: DelayNode;
    feedback: GainNode;
    lowpass: BiquadFilterNode;
    highpass: BiquadFilterNode;
    wetGain: GainNode;
    dryGain: GainNode;
    output: GainNode;
  } | null = null;

  constructor() {
    // Load persisted settings from localStorage
    this.loadSettings();
    this.musicTracks = this.visibleSoundtrack();
    this.hiddenMusicTrackList = this.hiddenSoundtrack();
    if (this._musicShuffle) this.shufflePlaylist();
  }

  // LocalStorage key for audio settings persistence
  private readonly STORAGE_KEY = AUDIO_SETTINGS_KEY;

  // Save audio settings to localStorage
  private saveSettings(): void {
    try {
      const settings = {
        version: 2,
        muted: this._muted,
        volume: this._volume,
        musicEnabled: this._musicEnabled,
        // The setting, and beside it the level it plays at. A build from
        // before musicLevel.ts (an open tab, a cached page) reads and writes
        // only the level, so a record without the setting is one it wrote,
        // and is converted when read.
        musicSetting: this._musicVolume,
        musicVolume: levelForMusicSetting(this._musicVolume, this._volume),
        machineVolume: this._machineVolume,
        musicShuffle: this._musicShuffle,
        hiddenMusicTracks: [...this.hiddenMusicTrackIds],
      };
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // localStorage may not be available in some environments
    }
  }

  // Load audio settings from localStorage
  private loadSettings(): void {
    try {
      const stored = localStorage.getItem(this.STORAGE_KEY);
      if (stored) {
        const settings = JSON.parse(stored);
        if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return;
        if (typeof settings.muted === 'boolean') this._muted = settings.muted;
        if (typeof settings.volume === 'number' && Number.isFinite(settings.volume))
          this._volume = Math.max(0, Math.min(1, settings.volume));
        if (typeof settings.musicEnabled === 'boolean') this._musicEnabled = settings.musicEnabled;
        if (typeof settings.musicSetting === 'number' && Number.isFinite(settings.musicSetting)) {
          this._musicVolume = Math.max(0, Math.min(MUSIC_SETTING_LIMIT, settings.musicSetting));
        } else {
          // From before Master reached the music: keep it as loud as it was.
          const level =
            typeof settings.musicVolume === 'number' && Number.isFinite(settings.musicVolume)
              ? Math.max(0, Math.min(1, settings.musicVolume))
              : OLD_DEFAULT_MUSIC_LEVEL;
          this._musicVolume = musicSettingForLevel(level, this._volume);
        }
        if (typeof settings.machineVolume === 'number' && Number.isFinite(settings.machineVolume))
          this._machineVolume = Math.max(0, Math.min(1, settings.machineVolume));
        if (typeof settings.musicShuffle === 'boolean') this._musicShuffle = settings.musicShuffle;
        if (Array.isArray(settings.hiddenMusicTracks)) {
          const known = new Set<string>(MILLOS_ORIGINAL_SOUNDTRACK.map((track) => track.id));
          const hidden = settings.hiddenMusicTracks.filter(
            (id: unknown): id is string => typeof id === 'string' && known.has(id)
          );
          // Never restore a playlist with nothing left to play.
          if (hidden.length < known.size) this.hiddenMusicTrackIds = new Set(hidden);
        }
      }
    } catch {
      // localStorage may not be available or data may be corrupted
    }
  }

  private visibleSoundtrack(): MusicTrack[] {
    return MILLOS_ORIGINAL_SOUNDTRACK.filter((track) => !this.hiddenMusicTrackIds.has(track.id));
  }

  private hiddenSoundtrack(): MusicTrack[] {
    return MILLOS_ORIGINAL_SOUNDTRACK.filter((track) => this.hiddenMusicTrackIds.has(track.id));
  }

  private shufflePlaylist(): void {
    for (let i = this.musicTracks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.musicTracks[i], this.musicTracks[j]] = [this.musicTracks[j], this.musicTracks[i]];
    }
  }

  get muted(): boolean {
    return this._muted;
  }

  set muted(value: boolean) {
    this._muted = value;
    this.updateMasterVolume();
    this.updateMusicVolume();
    this.updateMachineVolumes();
    this.saveSettings();
    this.notifyListeners();
  }

  get volume(): number {
    return this._volume;
  }

  set volume(value: number) {
    if (!Number.isFinite(value)) return;
    this._volume = Math.max(0, Math.min(1, value));
    this.updateMasterVolume();
    this.updateMusicVolume();
    this.updateMachineVolumes();
    this.saveSettings();
    this.notifyListeners();
  }

  get musicEnabled(): boolean {
    return this._musicEnabled;
  }

  set musicEnabled(value: boolean) {
    this._musicEnabled = value;
    if (value) {
      this.startMusic();
    } else {
      this.stopMusic();
    }
    this.saveSettings();
    this.notifyListeners();
  }

  get musicVolume(): number {
    // A converted record may sit above the slider's end (MUSIC_SETTING_LIMIT).
    return Math.min(1, this._musicVolume);
  }

  set musicVolume(value: number) {
    if (!Number.isFinite(value)) return;
    this._musicVolume = Math.max(0, Math.min(1, value));
    this.updateMusicVolume();
    this.saveSettings();
    this.notifyListeners();
  }

  get machineVolume(): number {
    return this._machineVolume;
  }

  set machineVolume(value: number) {
    if (!Number.isFinite(value)) return;
    this._machineVolume = Math.max(0, Math.min(1, value));
    this.updateMachineVolumes();
    this.saveSettings();
    this.notifyListeners();
  }

  // Update volume for all currently playing machine sounds
  // Note: Each machine type has a different base volume (0.06/0.05/0.045)
  // We use an average base of 0.05 for volume updates
  private updateMachineVolumes(): void {
    const ctx = this.audioContext;
    if (!ctx || ctx.state === 'closed') return;
    const currentTime = ctx.currentTime;
    const effectiveVolume = this._muted ? 0 : this._machineVolume * 0.05;
    this.machineNodes.forEach((node) => {
      if (node.gain) {
        node.gain.gain.setTargetAtTime(effectiveVolume, currentTime, 0.15);
      }
    });
    // Mute is already applied on masterGain, which the bus feeds.
    this.setMachineryLevel();
  }

  // Clear space for a spoken instruction or stop alarm, including when the
  // listener moves the machinery slider while an announcement is playing.
  private setMachineryLevel() {
    const ctx = this.audioContext;
    if (!ctx || ctx.state === 'closed') return;
    const duck = this.paVoiceSource || this.emergencyStopAlarmNode;
    this.machineBus?.gain.setTargetAtTime(
      this._machineVolume * 2 * (duck ? 0.46 : 1),
      ctx.currentTime,
      duck ? 0.04 : 0.15
    );
  }

  get currentTrack(): MusicTrack {
    return this.musicTracks[this._currentTrackIndex];
  }

  get trackCount(): number {
    return this.musicTracks.length;
  }

  get availableMusicTracks(): readonly MusicTrack[] {
    return this.musicTracks;
  }

  get trackIndex(): number {
    return this._currentTrackIndex;
  }

  get hiddenMusicTracks(): readonly MusicTrack[] {
    return this.hiddenMusicTrackList;
  }

  /**
   * Takes a song out of rotation or puts it back. Hiding the song that is
   * playing moves on to the next one; the last song in the playlist cannot be
   * hidden.
   */
  setMusicTrackHidden(trackId: string, hidden: boolean): void {
    const track = MILLOS_ORIGINAL_SOUNDTRACK.find((candidate) => candidate.id === trackId);
    if (!track || hidden === this.hiddenMusicTrackIds.has(trackId)) return;
    if (hidden) {
      if (this.musicTracks.length <= 1) return;
      const removedIndex = this.musicTracks.findIndex((candidate) => candidate.id === trackId);
      const resume = this.musicPlaying;
      this.hiddenMusicTrackIds.add(trackId);
      this.musicTracks = this.musicTracks.filter((candidate) => candidate.id !== trackId);
      if (removedIndex < this._currentTrackIndex) {
        this._currentTrackIndex -= 1;
      } else if (removedIndex === this._currentTrackIndex) {
        // The song that followed now sits at this index.
        this._currentTrackIndex %= this.musicTracks.length;
        this.loadCurrentMusicTrack(resume && this._musicEnabled);
      }
    } else {
      const currentTrackId = this.currentTrack.id;
      this.hiddenMusicTrackIds.delete(trackId);
      this.musicTracks = this._musicShuffle
        ? [...this.musicTracks, track]
        : this.visibleSoundtrack();
      this._currentTrackIndex = Math.max(
        0,
        this.musicTracks.findIndex((candidate) => candidate.id === currentTrackId)
      );
    }
    this.hiddenMusicTrackList = this.hiddenSoundtrack();
    this.saveSettings();
    this.notifyListeners();
  }

  get musicShuffle(): boolean {
    return this._musicShuffle;
  }

  set musicShuffle(value: boolean) {
    if (value === this._musicShuffle) return;
    const currentTrackId = this.currentTrack.id;
    this._musicShuffle = value;
    this.musicTracks = this.visibleSoundtrack();
    if (value) this.shufflePlaylist();
    const currentIndex = Math.max(
      0,
      this.musicTracks.findIndex((track) => track.id === currentTrackId)
    );
    if (value && currentIndex > 0) {
      // Lead the shuffled order with the song already playing, so the rest of
      // the album follows it instead of being skipped until the next wrap.
      [this.musicTracks[0], this.musicTracks[currentIndex]] = [
        this.musicTracks[currentIndex],
        this.musicTracks[0],
      ];
    }
    this._currentTrackIndex = value ? 0 : currentIndex;
    this.saveSettings();
    this.notifyListeners();
  }

  get musicPlaying(): boolean {
    return Boolean(this.musicAudio && !this.musicAudio.paused && !this.musicAudio.ended);
  }

  get musicPositionSeconds(): number {
    const position = this.musicAudio?.currentTime ?? 0;
    return Number.isFinite(position) ? position : 0;
  }

  get musicDurationSeconds(): number {
    const mediaDuration = this.musicAudio?.duration;
    if (Number.isFinite(mediaDuration) && mediaDuration && mediaDuration > 0) return mediaDuration;
    return this.currentTrack.durationSeconds ?? 0;
  }

  get isTabVisible(): boolean {
    return this._isTabVisible;
  }

  set isTabVisible(value: boolean) {
    this._isTabVisible = value;
    // When tab becomes hidden, we let intervals continue but skip playback
    // When tab becomes visible again, intervals will resume normal playback
  }

  nextTrack(autoplay = this.musicPlaying): void {
    const endedTrackId = this.currentTrack.id;
    this._currentTrackIndex += 1;
    if (this._currentTrackIndex >= this.musicTracks.length) {
      this._currentTrackIndex = 0;
      if (this._musicShuffle) {
        this.shufflePlaylist();
        // A fresh shuffle must not replay the song that just finished.
        const last = this.musicTracks.length - 1;
        if (last > 0 && this.musicTracks[0].id === endedTrackId) {
          [this.musicTracks[0], this.musicTracks[last]] = [
            this.musicTracks[last],
            this.musicTracks[0],
          ];
        }
      }
    }
    this.loadCurrentMusicTrack(autoplay && this._musicEnabled);
    this.notifyListeners();
  }

  prevTrack(autoplay = this.musicPlaying): void {
    this._currentTrackIndex =
      (this._currentTrackIndex - 1 + this.musicTracks.length) % this.musicTracks.length;
    this.loadCurrentMusicTrack(autoplay && this._musicEnabled);
    this.notifyListeners();
  }

  selectMusicTrack(index: number): void {
    if (!Number.isFinite(index)) return;
    const normalizedIndex = Math.max(0, Math.min(this.musicTracks.length - 1, Math.trunc(index)));
    if (normalizedIndex === this._currentTrackIndex) {
      // Picking the paused song plays it; picking the one playing leaves it be.
      if (this._musicEnabled && this.musicAudio && !this.musicPlaying) this.startMusic();
      return;
    }
    this._currentTrackIndex = normalizedIndex;
    this.loadCurrentMusicTrack(this._musicEnabled);
    this.notifyListeners();
  }

  seekMusic(positionSeconds: number): void {
    if (!this.musicAudio || !Number.isFinite(positionSeconds)) return;
    try {
      this.musicAudio.currentTime = Math.max(
        0,
        Math.min(this.musicDurationSeconds, positionSeconds)
      );
    } catch {
      // Seeking before metadata loads can throw InvalidStateError in WebKit.
      return;
    }
    this.updateMediaSession();
    this.notifyListeners();
  }

  pauseMusic(): void {
    if (!this.musicPlaying) return;
    this._userPausedMusic = true;
    this.musicAudio?.pause();
    this.notifyListeners();
  }

  toggleMusicPlayback(): void {
    if (this.musicPlaying) {
      this.pauseMusic();
      return;
    }
    if (!this._musicEnabled) {
      this.musicEnabled = true;
      return;
    }
    this.startMusic();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Muted navigation leaves audio dormant; a later unmuted gesture still starts it. */
  onFirstUnmutedGesture(initialize: () => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const cleanup = () => {
      window.removeEventListener('click', handleInteraction);
      window.removeEventListener('keydown', handleInteraction);
    };
    const handleInteraction = () => {
      if (this._muted) return;
      cleanup();
      initialize();
    };
    window.addEventListener('click', handleInteraction);
    window.addEventListener('keydown', handleInteraction);
    return cleanup;
  }

  private notifyListeners(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch (err) {
        audioLog.warn('Audio listener error', err);
      }
    }
  }

  private pendingTimeouts: Set<ReturnType<typeof setTimeout>> = new Set();

  private scheduleTimeout(callback: () => void, delayMs: number): ReturnType<typeof setTimeout> {
    const timer = setTimeout(() => {
      this.pendingTimeouts.delete(timer);
      callback();
    }, delayMs);
    this.pendingTimeouts.add(timer);
    return timer;
  }

  private safeStop(
    node: { stop: (when?: number) => void } | null | undefined,
    when?: number
  ): void {
    if (!node) return;
    try {
      if (when !== undefined) node.stop(when);
      else node.stop();
    } catch {
      // Node may already be stopped or belong to a closed context.
    }
  }

  private safeDisconnect(node: { disconnect: () => void } | null | undefined): void {
    if (!node) return;
    try {
      node.disconnect();
    } catch {
      // Node may already be disconnected.
    }
  }

  private resetClosedContext(): void {
    if (this.audioContext) releaseEffects(this.audioContext);
    this.audioContext = null;
    this.nextCall = 0;
    this.lastStorm = -1;
    this.masterGain = null;
    this.machineBus = null;
    this.paVoiceBus = null;
    this.paReverbChain = null;
    this.compressorNodes = null;
    this.noiseBuffersGenerated = false;
    this.cachedNoiseBuffers = {};
    this.loopNoiseBuffers.clear();
  }

  private getContext(): AudioContext | null {
    if (!this._initialized) {
      return null;
    }
    if (this.audioContext?.state === 'closed') {
      this.resetClosedContext();
    }
    if (!this.audioContext) {
      this.audioContext = new AudioContext();
      this.masterGain = this.audioContext.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.audioContext.destination);
      this.machineBus = this.audioContext.createGain();
      this.machineBus.gain.value = this._machineVolume * 2;
      this.machineBus.connect(this.masterGain);
      this.updateMasterVolume();
      // Pre-generate noise buffers asynchronously to avoid blocking during playback
      this.preGenerateNoiseBuffers();
    }
    return this.audioContext;
  }

  // Pre-generate commonly used noise buffers to prevent main thread blocking
  // during sound playback (which causes music interruption)
  private preGenerateNoiseBuffers(): void {
    if (this.noiseBuffersGenerated || !this.audioContext || this.audioContext.state === 'closed') {
      return;
    }
    this.noiseBuffersGenerated = true;

    // Use requestIdleCallback or setTimeout to generate buffers without blocking
    const generateBuffers = () => {
      if (!this.audioContext || this.audioContext.state === 'closed') return;
      const sampleRate = this.audioContext.sampleRate;
      if (!Number.isFinite(sampleRate) || sampleRate <= 0) return;

      // Generate 4-second brown noise (for compressor)
      this.cachedNoiseBuffers.brown4s =
        this.generateNoiseBufferInternal(4, 'brown', sampleRate) ?? undefined;

      // Generate a reusable 4-second pink-noise bed
      this.cachedNoiseBuffers.pink4s =
        this.generateNoiseBufferInternal(4, 'pink', sampleRate) ?? undefined;

      // Generate 1-second white noise (for various short effects)
      this.cachedNoiseBuffers.white1s =
        this.generateNoiseBufferInternal(1, 'white', sampleRate) ?? undefined;

      audioLog.info('Noise buffers pre-generated');
    };

    // Use requestIdleCallback if available, otherwise use setTimeout
    if (typeof requestIdleCallback !== 'undefined') {
      requestIdleCallback(generateBuffers, { timeout: 2000 });
    } else {
      this.scheduleTimeout(generateBuffers, 100);
    }
  }

  // Internal buffer generation (used by preGenerateNoiseBuffers)
  private generateNoiseBufferInternal(
    duration: number,
    type: 'white' | 'pink' | 'brown',
    sampleRate: number
  ): AudioBuffer | null {
    if (!this.audioContext || this.audioContext.state === 'closed') return null;
    if (
      !Number.isFinite(duration) ||
      duration <= 0 ||
      !Number.isFinite(sampleRate) ||
      sampleRate <= 0
    ) {
      return null;
    }
    const bufferSize = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = this.audioContext.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);

    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;

    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;

      if (type === 'white') {
        data[i] = white;
      } else if (type === 'pink') {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      } else {
        // brown
        data[i] = (b0 = (b0 + 0.02 * white) / 1.02) * 3.5;
      }
    }
    return buffer;
  }

  private getMasterGain(): GainNode | null {
    const ctx = this.getContext();
    if (!ctx) return null;
    return this.masterGain;
  }

  // Output for factory machinery (beds, conveyors, spouts, compressor, clanks).
  private getMachineBus(): GainNode | null {
    const ctx = this.getContext();
    if (!ctx) return null;
    return this.machineBus;
  }

  // A context the browser suspended or interrupted after the first gesture
  // (iOS, audio-device change, long background) stays silent until resumed.
  private ensureRunning(): void {
    const ctx = this.audioContext;
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      void ctx.resume().catch(() => undefined);
    }
  }

  // Roof and walls muffle outdoor sources heard from inside the factory.
  private isCameraInsideFactory(): boolean {
    return this.getFactoryBoundaryInfo(this.cameraPosition.x, this.cameraPosition.z).isInside;
  }

  // Unity-gain tremolo stage: `depth` is relative (0-1), so whatever level the
  // following gain carries, the modulation scales with it instead of adding a
  // fixed amount that survives a mix target of zero.
  private createTremolo(
    ctx: AudioContext,
    lfo: OscillatorNode,
    depth: number
  ): { trem: GainNode; lfoDepth: GainNode } {
    const trem = ctx.createGain();
    trem.gain.value = 1;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = Math.max(0, Math.min(1, Number.isFinite(depth) ? depth : 0));
    lfo.connect(lfoDepth);
    lfoDepth.connect(trem.gain);
    return { trem, lfoDepth };
  }

  // Start a looping noise bed at a random point so beds sharing one cached
  // buffer do not play sample-identical noise.
  private startLoopAtRandomOffset(source: AudioBufferSourceNode): void {
    source.start(0, Math.random() * (source.buffer?.duration ?? 0));
  }

  /**
   * Public accessor for audio context (for audio-reactive visualization)
   * Returns null if audio not yet initialized
   */
  getAudioContext(): AudioContext | null {
    return this.getContext();
  }

  /**
   * Public accessor for master gain node (for audio analyzer connection)
   * Returns null if audio not yet initialized
   */
  getAnalyzerMasterGain(): GainNode | null {
    return this.getMasterGain();
  }

  private updateMasterVolume(): void {
    if (this.masterGain && this.audioContext && this.audioContext.state !== 'closed') {
      // Keep hidden-tab silence intact: backgroundMuted overrides volume/mute changes
      const targetVolume = this.backgroundMuted || this._muted ? 0 : this._volume;
      this.masterGain.gain.setTargetAtTime(
        targetVolume,
        this.audioContext.currentTime || 0,
        targetVolume ? 0.08 : 0.008
      );
      if (targetVolume && this.audioContext.state === 'running')
        loadEffects(this.audioContext, () => this.getEffectiveVolume() > 0);
    }
  }

  // Get or create the PA tannoy reverb/echo effect chain
  // Creates a classic tannoy sound with heavy delay echo, bandpass filtering, and long reverb tail
  private getPAReverbChain(): typeof this.paReverbChain {
    const ctx = this.getContext();
    const masterGain = this.getMasterGain();
    if (!ctx || !masterGain) return null;

    if (!this.paReverbChain) {
      // Input gain for the effect chain
      const inputGain = ctx.createGain();
      inputGain.gain.value = 1.0;

      // Primary delay (short slapback echo - ~80ms for that "room" feel)
      const delay1 = ctx.createDelay(1.0);
      delay1.delayTime.value = 0.08;

      // Secondary delay (longer echo - ~200ms for hall reverb)
      const delay2 = ctx.createDelay(1.0);
      delay2.delayTime.value = 0.2;

      // Feedback gain for echo repeats - higher value = more repeating echoes
      const feedback = ctx.createGain();
      feedback.gain.value = 0.55; // Strong feedback for pronounced echo trail

      // Additional feedback path filter - each echo gets more muffled (realistic)
      const feedbackFilter = ctx.createBiquadFilter();
      feedbackFilter.type = 'lowpass';
      feedbackFilter.frequency.value = 2000; // Each repeat loses high frequencies
      feedbackFilter.Q.value = 0.5;

      // Lowpass filter - simulates speaker frequency response (cuts harsh highs)
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 3200; // Tannoy speakers cut off around 3kHz
      lowpass.Q.value = 0.8;

      // Highpass filter - removes rumble, adds "tinny" PA quality
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 350; // Cuts low bass for that telephone quality
      highpass.Q.value = 0.8;

      // Wet (processed) gain - echo/reverb level
      const wetGain = ctx.createGain();
      wetGain.gain.value = 0.9; // Heavy reverb presence

      // Dry (original) gain - lower to let reverb dominate
      const dryGain = ctx.createGain();
      dryGain.gain.value = 0.5; // Reduced dry signal

      // Output gain
      const output = ctx.createGain();
      output.gain.value = 1.0;

      // Build the effect chain:
      // Input -> Highpass -> Lowpass -> (Dry path + Wet/delay path) -> Output

      // Dry path: input -> filters -> dryGain -> output
      inputGain.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(dryGain);
      dryGain.connect(output);

      // Wet path with echo: cascading delays with filtered feedback loop
      lowpass.connect(delay1);
      delay1.connect(delay2);
      delay2.connect(feedbackFilter);
      feedbackFilter.connect(feedback);
      feedback.connect(delay1); // Feedback loop creates repeating echoes
      delay1.connect(wetGain);
      delay2.connect(wetGain); // Both delays contribute to wet signal
      wetGain.connect(output);

      // Connect output to master
      output.connect(masterGain);

      this.paReverbChain = {
        inputGain,
        delay1,
        delay2,
        feedback,
        lowpass,
        highpass,
        wetGain,
        dryGain,
        output,
      };
    }

    return this.paReverbChain;
  }

  // Reduce audio load when tab is hidden (keep user volume intact)
  setBackgroundVisibility(hidden: boolean): void {
    // Update visibility state to control interval-based sounds
    this._isTabVisible = !hidden;

    const ctx = this.audioContext;
    const gain = this.masterGain;
    if (!ctx || !gain || ctx.state === 'closed') {
      this.backgroundMuted = hidden;
      return;
    }

    if (!hidden) this.ensureRunning();

    if (hidden && !this.backgroundMuted) {
      this.backgroundMuted = true;
      this.updateMasterVolume();
    } else if (!hidden && this.backgroundMuted) {
      this.backgroundMuted = false;
      this.updateMasterVolume();
      if (
        this._musicEnabled &&
        this.musicAudio &&
        this.musicAudio.paused &&
        !this._userPausedMusic
      ) {
        this.musicAudio.play().catch((e) => {
          audioLog.warn('Music resume on tab visibility failed', e);
        });
      }
    }
  }

  private updateMusicVolume(): void {
    if (this.musicAudio) {
      const level = musicLevel(this._musicVolume, this._volume, this.musicDuck);
      // iOS ignores scripted `volume` (it always reads 1) but honours `muted`,
      // so Mute, and either slider at 0, silence it there too. The levels
      // between do not reach an iPhone. A gain node on the element would carry
      // them, but an element handed to Web Audio cannot be taken back, and
      // whether iOS then keeps the music with the screen locked, or after the
      // context is lost, needs a real iPhone to show.
      this.musicAudio.muted = this._muted || level === 0;
      this.musicAudio.volume = level;
    }
  }

  /** Lowers the music while the PA speaks or the stop alarm sounds (musicLevel.ts). */
  private syncMusicDuck(): void {
    this.setMachineryLevel();
    const now = performance.now();
    const held = this.paVoiceSource !== null || this.emergencyStopAlarmNode !== null;
    if (held) this.musicDuckReleasedAt = null;
    else this.musicDuckReleasedAt ??= now;
    if (this.musicDuckTimer || this.musicDuck === (held ? MUSIC_DUCK_LEVEL : 1)) return;
    this.musicDuckSteppedAt = now;
    this.musicDuckTimer = setInterval(() => this.advanceMusicDuck(), MUSIC_DUCK_STEP_MS);
  }

  private advanceMusicDuck(): void {
    const now = performance.now();
    const releasedAt = this.musicDuckReleasedAt;
    this.musicDuck = stepMusicDuck(
      this.musicDuck,
      releasedAt === null ? null : now - releasedAt,
      now - this.musicDuckSteppedAt
    );
    this.musicDuckSteppedAt = now;
    if (this.musicDuck === (releasedAt === null ? MUSIC_DUCK_LEVEL : 1)) this.stopMusicDuckTimer();
    this.updateMusicVolume();
  }

  private stopMusicDuckTimer(): void {
    if (this.musicDuckTimer) clearInterval(this.musicDuckTimer);
    this.musicDuckTimer = null;
  }

  // Track the OS media controls were last given metadata for.
  private lastMediaSessionKey: string | null = null;

  private updateMediaSession(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const artworkSize = this.currentTrack.trackNumber === 7 ? '360x360' : '1024x1024';
    const mediaSessionKey = this.currentTrack.id;
    if (typeof MediaMetadata !== 'undefined' && mediaSessionKey !== this.lastMediaSessionKey) {
      this.lastMediaSessionKey = mediaSessionKey;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.currentTrack.name,
        artist: this.currentTrack.artist,
        album: 'Songs of the Living Mill',
        artwork: this.currentTrack.artwork
          ? [{ src: this.currentTrack.artwork, sizes: artworkSize, type: 'image/jpeg' }]
          : [],
      });
    }
    navigator.mediaSession.playbackState = this.musicPlaying ? 'playing' : 'paused';
    if ('setPositionState' in navigator.mediaSession) {
      const duration = this.musicDurationSeconds;
      if (duration > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration,
            playbackRate: this.musicAudio?.playbackRate ?? 1,
            position: Math.min(this.musicPositionSeconds, Math.max(0, duration - 0.001)),
          });
        } catch {
          // Metadata may arrive before the browser accepts a position state.
        }
      }
    }
  }

  private configureMediaSession(): void {
    if (
      this.mediaSessionConfigured ||
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator)
    ) {
      return;
    }
    const handlers: ReadonlyArray<readonly [MediaSessionAction, MediaSessionActionHandler]> = [
      [
        'play',
        () => {
          if (!this.musicPlaying) this.toggleMusicPlayback();
        },
      ],
      ['pause', () => this.pauseMusic()],
      ['nexttrack', () => this.nextTrack(true)],
      ['previoustrack', () => this.prevTrack(true)],
      ['seekto', (details) => this.seekMusic(details.seekTime ?? 0)],
    ];
    handlers.forEach(([action, handler]) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Some browsers expose Media Session but omit individual actions.
      }
    });
    this.mediaSessionConfigured = true;
  }

  private syncMusicProgressTicker(): void {
    if (this.musicPlaying && !this.musicProgressTimer) {
      // UI progress only. The OS extrapolates Media Session position from
      // playbackRate, so it is refreshed on discrete media events instead.
      this.musicProgressTimer = setInterval(() => this.notifyListeners(), 100);
    } else if (!this.musicPlaying && this.musicProgressTimer) {
      clearInterval(this.musicProgressTimer);
      this.musicProgressTimer = null;
    }
    this.syncMusicStallWatchdog();
    this.updateMediaSession();
    this.notifyListeners();
  }

  /** Runs while a song should be sounding; see musicStallTimer. */
  private syncMusicStallWatchdog(): void {
    if (this.musicPlaying && !this.musicStallTimer) {
      this.markMusicActivity();
      this.musicStallTimer = setInterval(() => this.checkMusicStall(), 2000);
    } else if (!this.musicPlaying && this.musicStallTimer) {
      clearInterval(this.musicStallTimer);
      this.musicStallTimer = null;
    }
  }

  private markMusicActivity(): void {
    this.musicLastActivityAt = Date.now();
    this.musicLastPlayhead = this.musicAudio?.currentTime ?? -1;
  }

  private checkMusicStall(): void {
    const audio = this.musicAudio;
    if (!audio || !this.musicPlaying || audio.seeking) return;
    if (audio.currentTime !== this.musicLastPlayhead) {
      this.markMusicActivity();
      return;
    }
    if (Date.now() - this.musicLastActivityAt < MUSIC_STALL_MS) return;
    const duration = Number.isFinite(audio.duration)
      ? audio.duration
      : (this.currentTrack.durationSeconds ?? 0);
    const nearEnd = duration > 0 && duration - audio.currentTime <= MUSIC_STALL_TAIL_SECONDS;
    if (nearEnd || this.musicStallRecoveries >= MUSIC_STALL_RELOADS) {
      audioLog.warn('Music stalled; moving on to the next song');
      this.nextTrack(true);
      return;
    }
    this.musicStallRecoveries += 1;
    audioLog.warn('Music stalled; reloading the song where it stopped');
    const position = audio.currentTime;
    this.musicStallResumeAbort?.abort();
    const resumeAbort = new AbortController();
    this.musicStallResumeAbort = resumeAbort;
    audio.load();
    audio.addEventListener(
      'loadedmetadata',
      () => {
        if (position > 0) {
          try {
            audio.currentTime = position;
          } catch {
            // Ignore seek failure if the reloaded element is not yet seekable.
          }
        }
      },
      { once: true, signal: resumeAbort.signal }
    );
    this.markMusicActivity();
    audio.play().catch((error) => {
      audioLog.warn('Music playback failed after a stall', error);
    });
  }

  private configureMusicAudio(audio: HTMLAudioElement): void {
    this.musicListenersAbort?.abort();
    const abort = new AbortController();
    this.musicListenersAbort = abort;
    const { signal } = abort;
    audio.loop = false;
    this.musicEndedHandler = () => this.nextTrack(true);
    this.musicErrorHandler = (event: Event) => {
      this.consecutiveMusicLoadFailures += 1;
      if (this.consecutiveMusicLoadFailures >= this.musicTracks.length) {
        audioLog.warn('Every music track failed to load; leaving the player paused', event);
        this.syncMusicProgressTicker();
        return;
      }
      audioLog.warn('Music track failed to load, advancing to next track', event);
      this.nextTrack(this._musicEnabled && !this._userPausedMusic);
    };
    const stateHandler = () => this.syncMusicProgressTicker();
    audio.addEventListener('ended', this.musicEndedHandler, { signal });
    audio.addEventListener('error', this.musicErrorHandler, { signal });
    audio.addEventListener(
      'canplay',
      () => {
        this.consecutiveMusicLoadFailures = 0;
      },
      { signal }
    );
    // Bytes arriving are not a stall, however slowly the playhead starts.
    audio.addEventListener(
      'progress',
      () => {
        this.musicLastActivityAt = Date.now();
      },
      { signal }
    );
    audio.addEventListener(
      'seeked',
      () => {
        this.markMusicActivity();
        this.syncMusicProgressTicker();
      },
      { signal }
    );
    for (const event of ['play', 'pause', 'loadedmetadata', 'durationchange']) {
      audio.addEventListener(event, stateHandler, { signal });
    }
    audio.addEventListener('timeupdate', () => this.notifyListeners(), { signal });
    this.configureMediaSession();
  }

  private loadCurrentMusicTrack(autoplay: boolean): void {
    this.musicStallResumeAbort?.abort();
    this.musicStallResumeAbort = null;
    if (!this.musicAudio) {
      if (autoplay) this.startMusic();
      this.updateMediaSession();
      return;
    }
    this.musicAudio.src = this.currentTrack.file;
    try {
      this.musicAudio.currentTime = 0;
    } catch {
      // Seeking before metadata loads can throw InvalidStateError in WebKit.
    }
    this.musicStallRecoveries = 0;
    this.markMusicActivity();
    this.updateMusicVolume();
    this.updateMediaSession();
    if (autoplay) {
      // A song started by the player (a pick, Next, the media keys) ends their
      // pause, so a returning tab resumes it as startMusic() would.
      this._userPausedMusic = false;
      this.musicAudio.play().catch((error) => {
        // A newer load (the next song, or a stall reload) superseded this play.
        if ((error as { name?: string } | null)?.name === 'AbortError') return;
        audioLog.warn('Music playback failed (likely autoplay policy)', error);
      });
    }
  }

  startMusic(): void {
    if (!this._musicEnabled) return;
    this._userPausedMusic = false;

    if (!this.musicAudio) {
      this.musicAudio = new Audio(this.currentTrack.file);
      this.configureMusicAudio(this.musicAudio);
      this.updateMusicVolume();
    } else {
      const targetSrc =
        typeof window !== 'undefined'
          ? new URL(this.currentTrack.file, window.location.href).href
          : this.currentTrack.file;
      if (this.musicAudio.src !== targetSrc) {
        this.musicStallResumeAbort?.abort();
        this.musicStallResumeAbort = null;
        this.musicAudio.src = this.currentTrack.file;
      }
    }

    // Always ensure volume respects mute state before playing
    this.updateMusicVolume();
    this.updateMediaSession();
    this.musicAudio.play().catch((e) => {
      audioLog.warn('Music playback failed (user interaction required)', e);
    });
  }

  stopMusic(): void {
    this.musicStallResumeAbort?.abort();
    this.musicStallResumeAbort = null;
    if (this.musicAudio) {
      this.musicAudio.pause();
      try {
        this.musicAudio.currentTime = 0;
      } catch {
        // Seeking before metadata loads can throw InvalidStateError in WebKit.
      }
    }
    this.syncMusicProgressTicker();
  }

  private getEffectiveVolume(): number {
    return this._muted || !this._isTabVisible ? 0 : this._volume;
  }

  // Create noise buffer for various industrial sounds
  // Uses pre-generated cached buffers when available to avoid blocking main thread
  private createNoiseBuffer(
    duration: number,
    type: 'white' | 'pink' | 'brown' = 'white'
  ): AudioBuffer | null {
    const ctx = this.getContext();
    if (!ctx) return null;

    // Return cached buffers for common use cases to avoid main thread blocking
    // The cached buffers are longer than needed, which is fine - we just use a portion
    if (type === 'brown' && duration <= 4 && this.cachedNoiseBuffers.brown4s) {
      return this.cachedNoiseBuffers.brown4s;
    }
    if (type === 'pink' && duration <= 4 && this.cachedNoiseBuffers.pink4s) {
      return this.cachedNoiseBuffers.pink4s;
    }
    if (type === 'white' && duration <= 1 && this.cachedNoiseBuffers.white1s) {
      return this.cachedNoiseBuffers.white1s;
    }

    // Whole-second loop-bed lengths are generated once. One-shot and random
    // durations (thunder, hydraulics) stay uncached so the map cannot grow.
    const loopKey = Number.isInteger(duration) && duration <= 8 ? `${type}:${duration}` : null;
    if (loopKey) {
      const cached = this.loopNoiseBuffers.get(loopKey);
      if (cached) return cached;
    }

    // Fall back to generating a new buffer for uncached sizes/types
    const sampleRate = ctx.sampleRate;
    const buffer = this.generateNoiseBufferInternal(duration, type, sampleRate);
    if (loopKey && buffer) this.loopNoiseBuffers.set(loopKey, buffer);
    return buffer;
  }

  // === FORKLIFT SOUNDS ===

  // Play a realistic industrial air horn
  playHorn(forkliftId: string) {
    if (this.getEffectiveVolume() === 0) return;

    const now = Date.now();
    const lastPlayed = this.lastHornTime.get(forkliftId) || 0;
    if (now - lastPlayed < 800) return;
    this.lastHornTime.set(forkliftId, now);

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;

      // Create multiple oscillators for a rich air horn sound
      const frequencies = [220, 277, 330]; // A3, C#4, E4 - creates a major chord
      const gains: GainNode[] = [];
      const oscillators: OscillatorNode[] = [];

      frequencies.forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        // Use sawtooth for richer harmonics
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq * 0.98, currentTime);
        osc.frequency.linearRampToValueAtTime(freq, currentTime + 0.05);

        // Low-pass filter for warmer sound
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(800, currentTime);
        filter.Q.setValueAtTime(2, currentTime);

        // Envelope
        const vol = 0.12 / frequencies.length;
        gain.gain.setValueAtTime(0, currentTime);
        gain.gain.linearRampToValueAtTime(vol, currentTime + 0.02);
        gain.gain.setValueAtTime(vol, currentTime + 0.25);
        gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.4);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.vehicleOutput(masterGain, forkliftId));

        osc.start(currentTime);
        osc.stop(currentTime + 0.45);

        oscillators.push(osc);
        gains.push(gain);
      });

      // Add some noise for air release
      const noiseBuffer = this.createNoiseBuffer(0.5, 'pink');
      if (!noiseBuffer) return;
      const noiseSource = ctx.createBufferSource();
      const noiseGain = ctx.createGain();
      const noiseFilter = ctx.createBiquadFilter();

      noiseSource.buffer = noiseBuffer;
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(400, currentTime);
      noiseFilter.Q.setValueAtTime(1, currentTime);

      noiseGain.gain.setValueAtTime(0, currentTime);
      noiseGain.gain.linearRampToValueAtTime(0.03, currentTime + 0.02);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.4);

      noiseSource.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(masterGain);

      noiseSource.start(currentTime);
      noiseSource.stop(currentTime + 0.45);
    } catch (e) {
      audioLog.warn('Forklift horn playback failed', e);
    }
  }

  // === QC LAB SOUNDS ===

  // === AMBIENT FACTORY SOUNDS ===

  // Start ambient factory soundscape
  startAmbientSounds() {
    if (this.ambientNodes.machineryHum) return; // Already running

    try {
      const ctx = this.getContext();
      const machineBus = this.getMachineBus();
      if (!ctx || !machineBus) return;

      // Machinery hum - low frequency drone
      {
        const buffer = this.createNoiseBuffer(4, 'brown');
        if (!buffer) return;
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        source.buffer = buffer;
        source.loop = true;

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(120, ctx.currentTime);
        filter.Q.setValueAtTime(5, ctx.currentTime);

        gain.gain.setValueAtTime(
          this.plantMoving ? this.AMBIENT_BASE_VOLUMES.machineryHum : 0,
          ctx.currentTime
        );

        source.connect(filter);
        filter.connect(gain);
        gain.connect(machineBus);
        source.start();

        this.ambientNodes.machineryHum = { source, gain };
      }

      // Conveyor belt noise - rhythmic mechanical sound
      {
        const buffer = this.createNoiseBuffer(2, 'pink');
        if (!buffer) return;
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        source.buffer = buffer;
        source.loop = true;

        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(300, ctx.currentTime);
        filter.Q.setValueAtTime(2, ctx.currentTime);

        gain.gain.setValueAtTime(
          this.plantMoving ? this.AMBIENT_BASE_VOLUMES.conveyorNoise : 0,
          ctx.currentTime
        );

        source.connect(filter);
        filter.connect(gain);
        gain.connect(machineBus);
        source.start();

        this.ambientNodes.conveyorNoise = { source, gain };
      }

      // Air through the ducts stays after a line stop. Keep its energy below
      // the belt and the sifter so it doesn't turn every quiet room into hiss.
      {
        const buffer = this.createNoiseBuffer(3, 'white');
        if (!buffer) return;
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        source.buffer = buffer;
        source.loop = true;

        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(380, ctx.currentTime);
        filter.Q.setValueAtTime(0.64, ctx.currentTime);

        gain.gain.setValueAtTime(this.AMBIENT_BASE_VOLUMES.ventilation, ctx.currentTime);

        source.connect(filter);
        filter.connect(gain);
        gain.connect(machineBus);
        source.start();

        this.ambientNodes.ventilation = { source, gain };
      }

      // Grain flow through pipes - continuous subtle trickling sound
      {
        const buffer = this.createNoiseBuffer(2, 'white');
        if (!buffer) return;
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        source.buffer = buffer;
        source.loop = true;

        // High-frequency for grain-like trickling
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(2500, ctx.currentTime);
        filter.Q.setValueAtTime(3, ctx.currentTime);

        gain.gain.setValueAtTime(
          this.plantMoving ? this.AMBIENT_BASE_VOLUMES.grainFlow : 0,
          ctx.currentTime
        );

        source.connect(filter);
        filter.connect(gain);
        gain.connect(machineBus);
        source.start();

        textureLoop(source, gain, 'wheat', 2.1);
        this.ambientNodes.grainFlow = { source, gain };
      }

      // Apply wall and distance attenuation for the current camera now; the
      // tracker only reports again once the camera moves.
      // Resolve the listener's position under the master fade before it opens.
      this.updateAmbientSpatialVolumes(0.01);
    } catch (e) {
      audioLog.warn('Ambient factory sounds initialization failed', e);
    }
  }

  // The machinery hum, conveyor noise and grain flow are plant motion, like
  // the belts, spouts and their own sounds (lineFlow.ts): silent while the line
  // is not moving (clock held, a drill or stop, a 0% line rate). The
  // ventilation runs regardless. PAAnnouncementSystem reports the line.
  private plantMoving = true;
  // The hum's own share while some of the machines stand (audio/hallHum.ts).
  private hallHum = 1;

  setHallHum(level: number): void {
    if (level === this.hallHum || !Number.isFinite(level)) return;
    this.hallHum = level;
    this.updateAmbientSpatialVolumes();
  }

  setPlantMotion(moving: boolean): void {
    if (moving === this.plantMoving) return;
    this.plantMoving = moving;
    this.updateAmbientSpatialVolumes();
    // A compressor run in progress stops with the line; its cycle carries on.
    if (!moving) this.stopCompressorSound();
  }

  stopAmbientSounds() {
    Object.values(this.ambientNodes).forEach((node) => {
      if (node) {
        try {
          node.source.stop();
        } catch (e) {
          audioLog.warn('Failed to stop ambient sound node', e);
        }
        this.safeDisconnect(node.source);
        this.safeDisconnect(node.gain);
      }
    });
    this.ambientNodes = {};
  }

  // === MACHINE-SPECIFIC SOUNDS ===

  // Roller mill grinding sound - deep rumble with rhythmic mechanical churning
  playMillSound(machineId: string, rpm: number = 1400) {
    if (this.machineNodes.has(machineId)) return;
    if (this.getEffectiveVolume() === 0) return;

    let source: AudioBufferSourceNode | null = null;
    let gain: GainNode | null = null;
    let filter: BiquadFilterNode | null = null;
    let lfo: OscillatorNode | null = null;
    let lfoGain: GainNode | null = null;
    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;

      // Brown noise for deep rumble base
      const buffer = this.createNoiseBuffer(2, 'brown');
      if (!buffer) return;
      source = ctx.createBufferSource();
      gain = ctx.createGain();
      filter = ctx.createBiquadFilter();

      source.buffer = buffer;
      source.loop = true;

      // Low-pass filter with slight resonance for mechanical character
      const safeRpm = Number.isFinite(rpm) ? Math.max(0, rpm) : 1400;
      const filterFreq = 100 + safeRpm / 20; // 100-170Hz range
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, ctx.currentTime);
      filter.Q.setValueAtTime(1.5, ctx.currentTime); // Resonance adds body

      // Subtle LFO for rhythmic swishing/churning (slow, gentle modulation)
      lfo = ctx.createOscillator();
      lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(safeRpm / 100, ctx.currentTime); // Slow rhythm
      lfoGain.gain.setValueAtTime(0.012, ctx.currentTime); // Subtle modulation

      // Volume scales with machine volume setting
      const effectiveVolume = 0.06 * this._machineVolume;
      gain.gain.setValueAtTime(effectiveVolume, ctx.currentTime);

      source.connect(filter);
      filter.connect(gain);
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      gain.connect(masterGain);

      source.start();
      lfo.start();

      this.machineNodes.set(machineId, { source, gain, filter, lfo });
    } catch (e) {
      this.safeStop(source);
      this.safeStop(lfo);
      this.safeDisconnect(source);
      this.safeDisconnect(filter);
      this.safeDisconnect(lfo);
      this.safeDisconnect(lfoGain);
      this.safeDisconnect(gain);
      audioLog.warn('Mill sound initialization failed', { machineId }, e);
    }
  }

  // Sifter sound - oscillating mechanical swoosh
  playSifterSound(machineId: string, rpm: number = 200) {
    if (this.machineNodes.has(machineId)) return;
    if (this.getEffectiveVolume() === 0) return;

    let source: AudioBufferSourceNode | null = null;
    let gain: GainNode | null = null;
    let filter: BiquadFilterNode | null = null;
    let lfo: OscillatorNode | null = null;
    let lfoGain: GainNode | null = null;
    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;

      // Brown noise for consistent low rumble
      const buffer = this.createNoiseBuffer(2, 'brown');
      if (!buffer) return;
      source = ctx.createBufferSource();
      gain = ctx.createGain();
      filter = ctx.createBiquadFilter();

      source.buffer = buffer;
      source.loop = true;

      // Low-pass with moderate resonance for swooshing character
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(140, ctx.currentTime);
      filter.Q.setValueAtTime(1.8, ctx.currentTime); // Adds swooshy character

      // LFO for rhythmic swooshing motion (sifters oscillate)
      const safeRpm = Number.isFinite(rpm) ? Math.max(0, rpm) : 200;
      lfo = ctx.createOscillator();
      lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(safeRpm / 40, ctx.currentTime); // Oscillation rate
      lfoGain.gain.setValueAtTime(0.015, ctx.currentTime);

      // Volume scales with machine volume setting
      const effectiveVolume = 0.05 * this._machineVolume;
      gain.gain.setValueAtTime(effectiveVolume, ctx.currentTime);

      source.connect(filter);
      filter.connect(gain);
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      gain.connect(masterGain);

      source.start();
      lfo.start();

      this.machineNodes.set(machineId, { source, gain, filter, lfo });
    } catch (e) {
      this.safeStop(source);
      this.safeStop(lfo);
      this.safeDisconnect(source);
      this.safeDisconnect(filter);
      this.safeDisconnect(lfo);
      this.safeDisconnect(lfoGain);
      this.safeDisconnect(gain);
      audioLog.warn('Sifter sound initialization failed', { machineId }, e);
    }
  }

  // Packer sound - rhythmic mechanical thumping
  playPackerSound(machineId: string) {
    if (this.machineNodes.has(machineId)) return;
    if (this.getEffectiveVolume() === 0) return;

    let source: AudioBufferSourceNode | null = null;
    let gain: GainNode | null = null;
    let filter: BiquadFilterNode | null = null;
    let lfo: OscillatorNode | null = null;
    let lfoGain: GainNode | null = null;
    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;

      // Brown noise for deep mechanical base
      const buffer = this.createNoiseBuffer(3, 'brown');
      if (!buffer) return;
      source = ctx.createBufferSource();
      gain = ctx.createGain();
      filter = ctx.createBiquadFilter();

      source.buffer = buffer;
      source.loop = true;

      // Deep low-pass for heavy bass thump
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(70, ctx.currentTime); // Very low for deep bass
      filter.Q.setValueAtTime(2.5, ctx.currentTime); // Strong resonance for thump

      // Slow triangle wave LFO for spaced-out clunking
      lfo = ctx.createOscillator();
      lfoGain = ctx.createGain();
      lfo.type = 'triangle';
      lfo.frequency.setValueAtTime(0.4, ctx.currentTime); // ~24 clunks/min - slow and deliberate
      lfoGain.gain.setValueAtTime(0.022, ctx.currentTime); // Slightly stronger modulation

      // Volume scales with machine volume setting
      const effectiveVolume = 0.045 * this._machineVolume;
      gain.gain.setValueAtTime(effectiveVolume, ctx.currentTime);

      source.connect(filter);
      filter.connect(gain);
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      gain.connect(masterGain);

      source.start();
      lfo.start();

      this.machineNodes.set(machineId, { source, gain, filter, lfo });
    } catch (e) {
      this.safeStop(source);
      this.safeStop(lfo);
      this.safeDisconnect(source);
      this.safeDisconnect(filter);
      this.safeDisconnect(lfo);
      this.safeDisconnect(lfoGain);
      this.safeDisconnect(gain);
      audioLog.warn('Packer sound initialization failed', { machineId }, e);
    }
  }

  stopMachineSound(machineId: string) {
    const node = this.machineNodes.get(machineId);
    if (node) {
      try {
        node.source.stop();
      } catch (e) {
        audioLog.warn('Failed to stop machine sound', { machineId }, e);
      }
      if (node.lfo) {
        this.safeStop(node.lfo);
      }
      this.safeDisconnect(node.source);
      this.safeDisconnect(node.filter);
      this.safeDisconnect(node.lfo);
      this.safeDisconnect(node.gain);
      this.machineNodes.delete(machineId);
    }
  }

  /**
   * Update the pitch/speed of a running machine sound based on RPM
   * This allows smooth transitions when machine speed changes without restarting the sound
   */
  updateMachinePitch(machineId: string, rpm: number) {
    if (!Number.isFinite(rpm)) return;
    const node = this.machineNodes.get(machineId);
    if (!node || !this.audioContext || this.audioContext.state === 'closed') return;

    const ctx = this.audioContext;
    const currentTime = ctx.currentTime;

    // Update low-pass filter frequency based on RPM (subtle tonal shift)
    // Higher RPM = slightly higher cutoff = marginally brighter rumble
    if (node.filter) {
      const filterFreq = Math.max(10, 80 + Math.max(0, rpm) / 25); // 80-136Hz range
      node.filter.frequency.setTargetAtTime(filterFreq, currentTime, 0.3);
    }
  }

  // === ONE-SHOT SOUNDS ===

  // Alert/warning sound
  playAlert() {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;

      // Two-tone alert
      for (let i = 0; i < 3; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        const startTime = currentTime + i * 0.2;
        osc.frequency.setValueAtTime(880, startTime);
        osc.frequency.setValueAtTime(660, startTime + 0.1);

        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(0.08, startTime + 0.02);
        gain.gain.setValueAtTime(0.08, startTime + 0.15);
        gain.gain.linearRampToValueAtTime(0, startTime + 0.18);

        osc.connect(gain);
        gain.connect(masterGain);

        osc.start(startTime);
        osc.stop(startTime + 0.2);
      }
    } catch (e) {
      audioLog.warn('Alert sound failed', e);
    }
  }

  // === TRUCK SOUNDS ===

  // Truck engine idle/running sound
  private truckEngines: Map<
    string,
    {
      source: AudioBufferSourceNode;
      gain: GainNode;
      filter: BiquadFilterNode;
      lfo: OscillatorNode;
      lfoDepth: GainNode;
      baseGain: number;
      rev?: (rate: number) => void;
      stereo?: StereoPannerNode;
    }
  > = new Map();
  // Reference distance for the inverse rolloff (full level inside it).
  private readonly TRUCK_ENGINE_REF_DISTANCE = 15;

  // Persistent loop: started even while muted, because masterGain already
  // silences it and callers ask only once. Unmuting then brings it back.
  startTruckEngine(truckId: string, isMoving: boolean = false) {
    if (this.truckEngines.has(truckId)) return;

    let source: AudioBufferSourceNode | null = null;
    let gain: GainNode | null = null;
    let filter: BiquadFilterNode | null = null;
    let lfo: OscillatorNode | null = null;
    let trem: GainNode | null = null;
    let lfoDepth: GainNode | null = null;
    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;

      // Deep rumbling engine sound
      const buffer = this.createNoiseBuffer(3, 'brown');
      if (!buffer) return;
      source = ctx.createBufferSource();
      gain = ctx.createGain();
      filter = ctx.createBiquadFilter();
      lfo = ctx.createOscillator();

      source.buffer = buffer;
      source.loop = true;

      // Low frequency for diesel engine rumble
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(isMoving ? 150 : 80, ctx.currentTime);
      filter.Q.setValueAtTime(3, ctx.currentTime);

      // LFO for engine rhythm: a fixed 0.01 swing, expressed relative to the
      // base level so spatial attenuation scales the rhythm with the engine.
      const baseGain = isMoving ? 0.04 : 0.025;
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(isMoving ? 25 : 15, ctx.currentTime);
      ({ trem, lfoDepth } = this.createTremolo(ctx, lfo, 0.01 / baseGain));

      gain.gain.setValueAtTime(
        this.calculateVehicleEngineVolume(truckId, baseGain, this.TRUCK_ENGINE_REF_DISTANCE),
        ctx.currentTime
      );

      source.connect(filter);
      filter.connect(trem);
      trem.connect(gain);
      const stereo = ctx.createStereoPanner?.();
      gain.connect(stereo ?? masterGain);
      stereo?.connect(masterGain);

      source.start();
      lfo.start();

      const rev = textureLoop(source, gain, 'diesel', 1.8);
      rev?.(isMoving ? 1.21 : 0.92);
      this.truckEngines.set(truckId, {
        source,
        gain,
        filter,
        lfo,
        lfoDepth,
        baseGain,
        rev,
        stereo,
      });
    } catch (e) {
      this.safeStop(source);
      this.safeStop(lfo);
      this.safeDisconnect(source);
      this.safeDisconnect(filter);
      this.safeDisconnect(lfo);
      this.safeDisconnect(lfoDepth);
      this.safeDisconnect(trem);
      this.safeDisconnect(gain);
      audioLog.warn('Truck engine start failed', { truckId }, e);
    }
  }

  updateTruckEngine(truckId: string, isMoving: boolean) {
    const engine = this.truckEngines.get(truckId);
    if (engine && this.audioContext && this.audioContext.state !== 'closed') {
      const now = this.audioContext.currentTime;
      engine.baseGain = isMoving ? 0.04 : 0.025;
      engine.rev?.(isMoving ? 1.21 : 0.92);
      engine.lfoDepth.gain.setTargetAtTime(Math.min(1, 0.01 / engine.baseGain), now, 0.3);
      this.updateTruckSpatialVolume(truckId);
      engine.filter.frequency.setTargetAtTime(isMoving ? 150 : 80, now, 0.35);
      engine.lfo.frequency.setTargetAtTime(isMoving ? 25 : 15, now, 0.35);
    }
  }

  // Re-apply distance and wall attenuation after registerSoundPosition(truckId).
  updateTruckSpatialVolume(truckId: string) {
    const engine = this.truckEngines.get(truckId);
    if (engine && this.audioContext && this.audioContext.state !== 'closed') {
      const spatialGain = this.calculateVehicleEngineVolume(
        truckId,
        engine.baseGain,
        this.TRUCK_ENGINE_REF_DISTANCE
      );
      const pos = this.soundPositions.get(truckId);
      if (pos)
        engine.stereo?.pan.setTargetAtTime(
          this.panTo(pos.x, pos.z),
          this.audioContext.currentTime,
          0.08
        );
      engine.gain.gain.setTargetAtTime(spatialGain, this.audioContext.currentTime, 0.3);
    }
  }

  stopTruckEngine(truckId: string) {
    const engine = this.truckEngines.get(truckId);
    if (engine) {
      try {
        engine.source.stop();
      } catch (e) {
        audioLog.warn('Truck engine stop failed', { truckId }, e);
      }
      this.safeStop(engine.lfo);
      this.safeDisconnect(engine.source);
      this.safeDisconnect(engine.filter);
      this.safeDisconnect(engine.lfo);
      this.safeDisconnect(engine.lfoDepth);
      this.safeDisconnect(engine.gain);
      this.safeDisconnect(engine.stereo);
      this.truckEngines.delete(truckId);
    }
  }

  // Truck air brake release
  playAirBrake(truckId?: string) {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.dockOutput(truckId);
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;
      if (playEffect(masterGain, 'brake', 0.145, 0.76 + Math.random() * 0.2)) return;

      const buffer = this.createNoiseBuffer(0.8, 'white');
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      source.buffer = buffer;

      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1500, currentTime);
      filter.frequency.exponentialRampToValueAtTime(500, currentTime + 0.5);

      gain.gain.setValueAtTime(0.08, currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.6);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      source.start(currentTime);
      source.stop(currentTime + 0.7);
    } catch (e) {
      audioLog.warn('Air brake sound failed', e);
    }
  }

  // Backup beeper for trucks reversing
  private backupBeepers: Map<
    string,
    { oscillator: OscillatorNode; gain: GainNode; interval: ReturnType<typeof setTimeout> }
  > = new Map();

  startBackupBeeper(truckId: string) {
    if (this.backupBeepers.has(truckId)) return;
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;

      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();

      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(1200, ctx.currentTime);

      gain.gain.setValueAtTime(0, ctx.currentTime);

      oscillator.connect(gain);
      gain.connect(this.vehicleOutput(masterGain, truckId));
      oscillator.start();

      // Beep pattern: on for 0.3s, off for 0.5s - only beep twice then stop
      let beepCount = 0;
      const maxBeeps = 2;
      let isOn = false;

      // Self-rescheduling so each phase picks its own length; a setInterval
      // evaluates the delay once and ran a flat 500/500 cadence.
      const step = () => {
        if (
          !this.audioContext ||
          this.audioContext.state === 'closed' ||
          this.backupBeepers.get(truckId) !== record
        ) {
          return;
        }
        isOn = !isOn;
        gain.gain.setTargetAtTime(isOn ? 0.03 : 0, this.audioContext.currentTime, 0.01);

        // Count completed beeps (when turning off after being on)
        if (!isOn) {
          beepCount++;
          if (beepCount >= maxBeeps) {
            this.stopBackupBeeper(truckId);
            return;
          }
        }
        record.interval = setTimeout(step, isOn ? 300 : 500);
      };

      const record = { oscillator, gain, interval: setTimeout(step, 500) };
      this.backupBeepers.set(truckId, record);
    } catch (e) {
      audioLog.warn('Backup beeper start failed', e);
    }
  }

  stopBackupBeeper(truckId: string) {
    const beeper = this.backupBeepers.get(truckId);
    if (beeper) {
      clearTimeout(beeper.interval);
      try {
        beeper.oscillator.stop();
      } catch (e) {
        audioLog.warn('Backup beeper stop failed', e);
      }
      this.safeDisconnect(beeper.oscillator);
      this.safeDisconnect(beeper.gain);
      this.backupBeepers.delete(truckId);
    }
  }

  // === AI DECISION SOUNDS ===

  // === UI SOUNDS ===

  // Click sound for UI interactions
  playClick() {
    // Always runs inside a user gesture, the one moment a resume is allowed.
    this.ensureRunning();
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;
      if (playEffect(masterGain, 'click', 0.065, 0.96 + Math.random() * 0.08)) return;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, currentTime);
      osc.frequency.exponentialRampToValueAtTime(400, currentTime + 0.05);

      gain.gain.setValueAtTime(0.08, currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.06);

      osc.connect(gain);
      gain.connect(masterGain);

      osc.start(currentTime);
      osc.stop(currentTime + 0.08);
    } catch (e) {
      audioLog.warn('UI click sound failed', e);
    }
  }

  private lastQuestionToneAt = Number.NEGATIVE_INFINITY;

  /**
   * The partner has asked something: one soft note that swells and fades,
   * under half the cycle bell's first partial and outside the PA's tannoy. Two
   * questions raised in one tick sound once.
   */
  playQuestionTone() {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      // A context not yet running would play it late, for a question long gone.
      if (!ctx || !masterGain || ctx.state !== 'running') return;
      const currentTime = ctx.currentTime;
      if (Math.abs(currentTime - this.lastQuestionToneAt) < 1) return;
      this.lastQuestionToneAt = currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(523, currentTime);

      gain.gain.setValueAtTime(0, currentTime);
      gain.gain.linearRampToValueAtTime(0.016, currentTime + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.5);

      osc.connect(gain);
      gain.connect(masterGain);

      osc.start(currentTime);
      osc.stop(currentTime + 0.55);
    } catch (e) {
      audioLog.warn('Question tone failed', e);
    }
  }

  // Panel open/close sound
  playPanelOpen() {
    this.ensureRunning();
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;
      if (playEffect(masterGain, 'switchOn', 0.082, 1.09)) return;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(300, currentTime);
      osc.frequency.exponentialRampToValueAtTime(500, currentTime + 0.1);

      gain.gain.setValueAtTime(0.05, currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.12);

      osc.connect(gain);
      gain.connect(masterGain);

      osc.start(currentTime);
      osc.stop(currentTime + 0.15);
    } catch (e) {
      audioLog.warn('Panel open sound failed', e);
    }
  }

  playPanelClose() {
    this.ensureRunning();
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;
      if (playEffect(masterGain, 'click', 0.079, 0.81)) return;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(500, currentTime);
      osc.frequency.exponentialRampToValueAtTime(300, currentTime + 0.1);

      gain.gain.setValueAtTime(0.05, currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.12);

      osc.connect(gain);
      gain.connect(masterGain);

      osc.start(currentTime);
      osc.stop(currentTime + 0.15);
    } catch (e) {
      audioLog.warn('Panel close sound failed', e);
    }
  }

  // Resume audio context if suspended (needed for user interaction requirement)
  async resume() {
    // Mark as initialized - this allows getContext() to create the AudioContext
    const wasInitialized = this._initialized;
    this._initialized = true;
    if (!wasInitialized) {
      this.notifyListeners();
    }

    const ctx = this.getContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx && ctx === this.audioContext && this.getEffectiveVolume() > 0)
      loadEffects(ctx, () => this.getEffectiveVolume() > 0);
  }

  // === SPATIAL AUDIO SUPPORT ===

  private rightX = 1;
  private rightZ = 0;
  private nextCall = 0;
  private lastStorm = -1;

  // Camera turns and passing vehicles still matter while standing in one spot.
  updateListener(rightX: number, rightZ: number, spell: number, thunderSide: number) {
    if (!Number.isFinite(rightX + rightZ)) return;
    this.rightX = rightX;
    this.rightZ = rightZ;
    const ctx = this.audioContext;
    if (!ctx || ctx.state !== 'running' || !this.masterGain || !this.getEffectiveVolume()) return;
    const water = this.outdoorNodes.water?.stereo;
    if (water) {
      const { east, south } = this.waterBearing;
      water.pan.setTargetAtTime(0.76 * (rightX * east + rightZ * south), ctx.currentTime, 0.1);
    }
    if (spell >= 0 && spell !== this.lastStorm && this.currentWeather === 'storm') {
      this.lastStorm = spell;
      this.playThunder(thunderSide);
    }
    if (ctx.currentTime < this.nextCall || !this.outdoorNodes.birds) return;
    this.nextCall = ctx.currentTime + 8 + Math.random() * 12;
    const { ducks = 0, pigs = 0, cows = 0 } = this.lastOutdoorTargets;
    const duck = ducks > pigs;
    const { x, z } = this.cameraPosition;
    const west = SITE_LAYOUT.exteriorFeatures.ponds[0].position;
    const pond =
      proximity(x, z, west[0], west[2], 45) >
      proximity(x, z, VILLAGE_POND_POSITION[0], VILLAGE_POND_POSITION[2], 55)
        ? west
        : VILLAGE_POND_POSITION;
    const target = duck ? pond : SITE_LAYOUT.landmarks.farm.position;
    const call = duck ? 'duck' : Math.random() > 0.5 ? 'cow' : 'pig';
    const level = call === 'duck' ? ducks : call === 'pig' ? pigs : cows;
    if (level > 0.00004)
      playEffect(
        this.masterGain,
        call,
        level * 65,
        0.86 + Math.random() * 0.23,
        this.panTo(target[0], target[2])
      );
  }

  private panTo(x: number, z: number) {
    const dx = x - this.cameraPosition.x;
    const dz = z - this.cameraPosition.z;
    return (0.86 * (dx * this.rightX + dz * this.rightZ)) / Math.hypot(dx, dz, 2);
  }

  private vehicleOutput(output: GainNode, id: string): AudioNode {
    const position = this.soundPositions.get(id);
    if (!position || !output.context) return output;
    const gain = output.context.createGain();
    gain.gain.value = this.calculateVehicleEngineVolume(id, 1, 14);
    const stereo = output.context.createStereoPanner?.();
    if (stereo) {
      stereo.pan.value = this.panTo(position.x, position.z);
      gain.connect(stereo);
      stereo.connect(output);
    } else gain.connect(output);
    return gain;
  }

  // Update camera position for spatial audio calculations
  updateCameraPosition(x: number, y: number, z: number, refreshAmbient = true) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    const refresh =
      refreshAmbient ||
      this.cameraAcousticRegion(this.cameraPosition.x, this.cameraPosition.z) !==
        this.cameraAcousticRegion(x, z);
    // Mutated in place: this runs on every tracked camera move.
    this.cameraPosition.x = x;
    this.cameraPosition.y = y;
    this.cameraPosition.z = z;
    if (!refresh) return;
    // Update ambient factory sounds based on distance from factory
    this.updateAmbientSpatialVolumes();
    this.adjustAmbientForTimeOfDay();
  }

  /** No allocation: detect the discontinuities that must bypass the 10 Hz bed mix.
   * Working if crossing a wall or dock boundary changes the bed on that frame.
   */
  private cameraAcousticRegion(x: number, z: number): number {
    const { minX, maxX, minZ, maxZ } = this.FACTORY_BOUNDS;
    const { dockHalfWidth, dockTransitionDepth } = this.ACOUSTICS;
    const inside = x > minX && x < maxX && z > minZ && z < maxZ;
    const dock =
      Math.abs(x) < dockHalfWidth &&
      ((z > maxZ - 8 && z < maxZ + dockTransitionDepth) ||
        (z < minZ + 8 && z > minZ - dockTransitionDepth));
    return Number(inside) + Number(dock) * 2;
  }

  /**
   * Calculate signed distance to factory boundary and detect dock proximity
   * Returns: { signedDistance, isInside, nearDock }
   * - signedDistance: negative = inside (distance to nearest wall), positive = outside
   * - nearDock: true if near an open dock bay (sound escapes more easily)
   */
  private getFactoryBoundaryInfo(
    x: number,
    z: number
  ): {
    signedDistance: number;
    isInside: boolean;
    nearDock: boolean;
  } {
    const { minX, maxX, minZ, maxZ } = this.FACTORY_BOUNDS;
    const { dockHalfWidth, dockTransitionDepth } = this.ACOUSTICS;

    // Calculate distance to each wall (positive = inside that boundary)
    const dxMin = x - minX; // Distance from left wall
    const dxMax = maxX - x; // Distance from right wall
    const dzMin = z - minZ; // Distance from back wall
    const dzMax = maxZ - z; // Distance from front wall

    const isInside = dxMin > 0 && dxMax > 0 && dzMin > 0 && dzMax > 0;

    // Check if near a dock opening (front z=50, back z=-50)
    const nearFrontDock =
      Math.abs(x) < dockHalfWidth && z > maxZ - 8 && z < maxZ + dockTransitionDepth;
    const nearBackDock =
      Math.abs(x) < dockHalfWidth && z < minZ + 8 && z > minZ - dockTransitionDepth;
    const nearDock = nearFrontDock || nearBackDock;

    if (isInside) {
      // Inside: return negative distance to nearest wall
      const distToNearestWall = Math.min(dxMin, dxMax, dzMin, dzMax);
      return { signedDistance: -distToNearestWall, isInside: true, nearDock };
    } else {
      // Outside: calculate Euclidean distance to factory boundary
      const outsideX = Math.max(0, -dxMin, -dxMax);
      const outsideZ = Math.max(0, -dzMin, -dzMax);
      const distance = Math.sqrt(outsideX * outsideX + outsideZ * outsideZ);
      return { signedDistance: distance, isInside: false, nearDock };
    }
  }

  /**
   * Calculate realistic wall attenuation factor based on acoustic physics
   * Models: wall transmission, dock openings, distance decay, near-wall leakage
   */
  private calculateWallAttenuation(x: number, z: number): number {
    const { signedDistance, isInside, nearDock } = this.getFactoryBoundaryInfo(x, z);
    const {
      wallTransmission,
      dockTransmission,
      exteriorDecayRate,
      wallProximityZone,
      nearWallMinimum,
    } = this.ACOUSTICS;

    if (isInside) {
      // Inside factory: full volume with slight reduction near walls (sound escaping)
      const distToWall = -signedDistance;
      if (distToWall < wallProximityZone) {
        // Smooth interpolation from nearWallMinimum at wall to 1.0 at zone edge
        const t = distToWall / wallProximityZone;
        // Use smooth step for natural transition
        const smoothT = t * t * (3 - 2 * t);
        return nearWallMinimum + (1 - nearWallMinimum) * smoothT;
      }
      return 1.0;
    } else {
      // Outside factory: sound must pass through walls/openings then decay with distance
      // Base transmission depends on proximity to dock openings
      const baseTransmission = nearDock ? dockTransmission : wallTransmission;

      // Exponential decay with distance from wall (models inverse-square spreading)
      const distanceDecay = Math.exp(-exteriorDecayRate * signedDistance);

      return baseTransmission * distanceDecay;
    }
  }

  // Update ambient factory sound volumes based on position and acoustics
  private updateAmbientSpatialVolumes(rampTime = 0.4) {
    if (!this.audioContext || this.audioContext.state === 'closed') return;

    const { x, y, z } = this.cameraPosition;

    // Calculate distance from factory center (for interior spatial variation)
    const dx = x - this.FACTORY_CENTER.x;
    const dy = y - this.FACTORY_CENTER.y;
    const dz = z - this.FACTORY_CENTER.z;
    const distanceFromCenter = Math.sqrt(dx * dx + dy * dy + dz * dz);

    // Interior spatial variation (louder near center, quieter at edges)
    // Uses gentle falloff - sounds are distributed throughout factory
    const interiorFalloff = Math.max(
      0.3,
      1 - distanceFromCenter / this.FACTORY_AMBIENT_MAX_DISTANCE
    );

    // Wall/boundary attenuation (major effect when outside)
    const wallAttenuation = this.calculateWallAttenuation(x, z);

    // Combined factor
    const combinedFactor = interiorFalloff * wallAttenuation;
    // Production beds follow the line; ventilation does not.
    const productionFactor = this.plantMoving ? combinedFactor : 0;

    const currentTime = this.audioContext.currentTime;

    // Apply to each ambient sound layer
    if (this.ambientNodes.machineryHum?.gain) {
      const targetVolume = this.AMBIENT_BASE_VOLUMES.machineryHum * productionFactor * this.hallHum;
      this.ambientNodes.machineryHum.gain.gain.setTargetAtTime(targetVolume, currentTime, rampTime);
    }

    if (this.ambientNodes.conveyorNoise?.gain) {
      const targetVolume = this.AMBIENT_BASE_VOLUMES.conveyorNoise * productionFactor;
      this.ambientNodes.conveyorNoise.gain.gain.setTargetAtTime(
        targetVolume,
        currentTime,
        rampTime
      );
    }

    if (this.ambientNodes.ventilation?.gain) {
      const targetVolume = this.AMBIENT_BASE_VOLUMES.ventilation * combinedFactor;
      this.ambientNodes.ventilation.gain.gain.setTargetAtTime(targetVolume, currentTime, rampTime);
    }

    if (this.ambientNodes.grainFlow?.gain) {
      const targetVolume = this.AMBIENT_BASE_VOLUMES.grainFlow * productionFactor;
      this.ambientNodes.grainFlow.gain.gain.setTargetAtTime(targetVolume, currentTime, rampTime);
    }
  }

  // Register a sound source position
  registerSoundPosition(id: string, x: number, y: number, z: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    this.soundPositions.set(id, { x, y, z });
  }

  /**
   * Calculate volume for a point source based on distance and wall occlusion
   * Uses realistic acoustic physics for both distance falloff and wall attenuation
   */
  private calculateSpatialVolume(
    sourceId: string,
    baseVolume: number,
    maxDistance: number = 50
  ): number {
    const sourcePos = this.soundPositions.get(sourceId);
    if (!sourcePos) return baseVolume;

    const dx = sourcePos.x - this.cameraPosition.x;
    const dy = sourcePos.y - this.cameraPosition.y;
    const dz = sourcePos.z - this.cameraPosition.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

    // Distance-based falloff (inverse square approximation)
    const distanceFactor = Math.max(0, 1 - distance / maxDistance);
    const distanceAttenuation = distanceFactor * distanceFactor;

    // Check if sound crosses factory boundary (source inside, camera outside)
    const cameraInfo = this.getFactoryBoundaryInfo(this.cameraPosition.x, this.cameraPosition.z);
    const sourceInfo = this.getFactoryBoundaryInfo(sourcePos.x, sourcePos.z);

    let wallFactor = 1.0;
    if (!cameraInfo.isInside && sourceInfo.isInside) {
      // Sound must pass through wall - use camera's wall attenuation
      wallFactor = this.calculateWallAttenuation(this.cameraPosition.x, this.cameraPosition.z);
    }

    return baseVolume * distanceAttenuation * wallFactor;
  }

  /**
   * Engine level for a moving vehicle: inverse-distance rolloff (Web Audio's
   * 'inverse' model, rolloff 1) plus the same wall occlusion as other sources.
   * The linear-to-zero falloff used for conveyors reaches silence at its max
   * distance, and the default overview camera sits ~150 m from the plant, so a
   * 40 m linear falloff would erase every engine there. Inverse rolloff keeps a
   * distant fleet faintly present (1/15 at 150 m for forklifts, before walls)
   * while a nearby one dominates. Indoor engines heard from outside still take
   * the full wall occlusion, as the factory hum does. Before any position is
   * registered it is silent: engines start from an effect, before the frame
   * loop places them, and the first placement ramps them in.
   */
  private calculateVehicleEngineVolume(
    sourceId: string,
    baseVolume: number,
    refDistance: number
  ): number {
    const sourcePos = this.soundPositions.get(sourceId);
    if (!sourcePos) return 0;

    const dx = sourcePos.x - this.cameraPosition.x;
    const dy = sourcePos.y - this.cameraPosition.y;
    const dz = sourcePos.z - this.cameraPosition.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const distanceAttenuation = refDistance / (refDistance + Math.max(0, distance - refDistance));

    let wallFactor = 1.0;
    const cameraInfo = this.getFactoryBoundaryInfo(this.cameraPosition.x, this.cameraPosition.z);
    if (!cameraInfo.isInside && this.getFactoryBoundaryInfo(sourcePos.x, sourcePos.z).isInside) {
      wallFactor = this.calculateWallAttenuation(this.cameraPosition.x, this.cameraPosition.z);
    }

    return baseVolume * distanceAttenuation * wallFactor;
  }

  // Update machine sound volume based on camera distance
  updateMachineSpatialVolume(machineId: string) {
    const node = this.machineNodes.get(machineId);
    if (node && this.audioContext && this.audioContext.state !== 'closed') {
      const spatialGain = this.calculateSpatialVolume(machineId, 0.04, 35);
      node.gain.gain.setTargetAtTime(spatialGain, this.audioContext.currentTime, 0.2);
    }
  }

  // === TIME-OF-DAY AUDIO ===

  private currentTimeOfDay: 'day' | 'night' = 'day';
  private isDuskCricketTime: boolean = false;
  private currentWeather: AmbientWeather = 'clear';

  // Update ambient sounds based on game time (0-24)
  updateTimeOfDay(gameTime: number) {
    if (!Number.isFinite(gameTime)) return;
    const isNight = gameTime < 6 || gameTime > 20;
    const newTimeOfDay = isNight ? 'night' : 'day';

    // Late dusk window for cricket chirps (19:30 to 21:00 only)
    const isDusk = gameTime >= 19.5 && gameTime <= 21;

    if (newTimeOfDay !== this.currentTimeOfDay) {
      this.currentTimeOfDay = newTimeOfDay;
      this.adjustAmbientForTimeOfDay();
    }

    // Crickets only during late dusk window
    if (isDusk !== this.isDuskCricketTime) {
      this.isDuskCricketTime = isDusk;
      if (isDusk) {
        this.startNightAmbient();
      } else {
        this.stopNightAmbient();
      }
    }
  }

  updateWeather(weather: AmbientWeather): void {
    if (weather === this.currentWeather) return;
    this.currentWeather = weather;
    // Rain bed for rain and storm; thunder itself is gated to storms.
    if (weather === 'rain' || weather === 'storm') {
      this.startRain();
    } else {
      this.stopRain();
    }
    this.adjustAmbientForTimeOfDay();
  }

  private adjustAmbientForTimeOfDay() {
    if (!this.audioContext || this.audioContext.state === 'closed') return;
    const currentTime = this.audioContext.currentTime;
    const water = waterAt(this.cameraPosition);
    this.waterBearing = water;
    const mix = calculateOutdoorAmbientMix(
      this.cameraPosition,
      this.currentTimeOfDay,
      this.currentWeather,
      water
    );
    (Object.keys(mix) as Array<keyof OutdoorAmbientMix>).forEach((key) => {
      const target = mix[key];
      if (Math.abs((this.lastOutdoorTargets[key] ?? -1) - target) < 0.00001) return;
      this.lastOutdoorTargets[key] = target;
      if (key in this.outdoorNodes)
        this.outdoorNodes[key as keyof typeof this.outdoorNodes]?.gain.gain.setTargetAtTime(
          target,
          currentTime,
          0.8
        );
    });

    const rain = this.weatherNodes.rain;
    if (rain) {
      const rainTarget = this.getRainTarget();
      if (Math.abs(this.lastRainTarget - rainTarget) >= 0.00001) {
        this.lastRainTarget = rainTarget;
        rain.gain.gain.setTargetAtTime(rainTarget, currentTime, 0.8);
      }
    }
  }

  private nightAmbientInterval: NodeJS.Timeout | number | null = null;

  private startNightAmbient() {
    if (this.nightAmbientInterval) return;

    const playCrickets = () => {
      // The whole 19:30-21:00 window, not just its night-time second half.
      if (!this.isDuskCricketTime || this.getEffectiveVolume() === 0) return;
      // Crickets fall silent in rain, like the rest of the wildlife.
      if (this.currentWeather === 'rain' || this.currentWeather === 'storm') return;
      // Skip playback when tab hidden
      if (!this._isTabVisible) return;
      // Same interior occlusion as the outdoor ambient mix.
      this.playCricketChirp(this.isCameraInsideFactory() ? 0.12 : 1);
    };

    // Cricket chirps every 15-30 seconds (sparse, occasional ambiance)
    this.nightAmbientInterval = setInterval(playCrickets, 15000 + Math.random() * 15000);
  }

  private stopNightAmbient() {
    if (this.nightAmbientInterval) {
      clearInterval(this.nightAmbientInterval);
      this.nightAmbientInterval = null;
    }
  }

  private playCricketChirp(level = 1) {
    if (this.getEffectiveVolume() === 0) return;
    const peak = 0.008 * level;

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;

      // Cricket chirp is a rapid series of high-frequency pulses
      const chirpCount = 3 + Math.floor(Math.random() * 3);
      const baseFreq = 4000 + Math.random() * 1000;

      for (let i = 0; i < chirpCount; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startTime = currentTime + i * 0.08;

        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq, startTime);

        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(peak, startTime + 0.01);
        gain.gain.exponentialRampToValueAtTime(peak / 8, startTime + 0.05);

        osc.connect(gain);
        gain.connect(masterGain);

        osc.start(startTime);
        osc.stop(startTime + 0.06);
      }
    } catch (e) {
      audioLog.warn('Cricket chirp playback failed', e);
    }
  }

  // === CONVEYOR SPATIAL AUDIO ===

  private conveyorNodes: Map<string, { source: AudioBufferSourceNode; gain: GainNode }> = new Map();

  // Persistent loop: no mute guard, since masterGain silences it and unmuting
  // must bring it back without the caller asking again.
  startConveyorSound(conveyorId: string, x: number, y: number, z: number) {
    if (this.conveyorNodes.has(conveyorId)) return;

    try {
      const ctx = this.getContext();
      const machineBus = this.getMachineBus();
      if (!ctx || !machineBus) return;

      // Continuous belt/roller sound
      const buffer = this.createNoiseBuffer(3, 'pink');
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      source.buffer = buffer;
      source.loop = true;

      // Mid-frequency mechanical sound
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(350, ctx.currentTime);
      filter.Q.setValueAtTime(2, ctx.currentTime);

      // Silent until its position is known, then ramped to the spatial level:
      // a dozen belts restarting together out of earshot must not hiss.
      gain.gain.setValueAtTime(0, ctx.currentTime);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(machineBus);

      this.startLoopAtRandomOffset(source);

      textureLoop(source, gain, 'belt', 1.08);
      this.conveyorNodes.set(conveyorId, { source, gain });
      this.registerSoundPosition(conveyorId, x, y, z);
      this.updateConveyorSpatialVolume(conveyorId);
    } catch (e) {
      audioLog.warn('Conveyor sound start failed', { conveyorId }, e);
    }
  }

  updateConveyorSpatialVolume(conveyorId: string) {
    const node = this.conveyorNodes.get(conveyorId);
    if (node && this.audioContext && this.audioContext.state !== 'closed') {
      const spatialGain = this.calculateSpatialVolume(conveyorId, 0.015, 30);
      node.gain.gain.setTargetAtTime(spatialGain, this.audioContext.currentTime, 0.2);
    }
  }

  stopConveyorSound(conveyorId: string) {
    const node = this.conveyorNodes.get(conveyorId);
    if (node) {
      try {
        node.source.stop();
      } catch (e) {
        audioLog.warn('Failed to stop conveyor sound', { conveyorId }, e);
      }
      this.safeDisconnect(node.source);
      this.safeDisconnect(node.gain);
      this.conveyorNodes.delete(conveyorId);
    }
  }

  // === TRUCK ARRIVAL/DEPARTURE SOUNDS ===

  // Each physical bay owns its visit, including any delayed release after the horn.
  // A truck can be drawn rolling into the tunnel after the scheduler releases it.
  createDockAudio(id: string) {
    let moving = false;
    let reversing = false;
    const stop = () => {
      this.stopBackupBeeper(id);
      this.stopTruckEngine(id);
      this.soundPositions.delete(id);
      moving = reversing = false;
    };
    const motion = (drive: boolean, reverse: boolean) => {
      if (moving !== drive) this.updateTruckEngine(id, drive);
      if (reversing !== reverse) {
        if (reverse) this.startBackupBeeper(id);
        else this.stopBackupBeeper(id);
      }
      moving = drive;
      reversing = reverse;
    };
    const arrive = (brake: () => void) => {
      if (!this.truckEngines.has(id) || !this.getEffectiveVolume()) return;
      this.playArrivalHorn(id);
      this.scheduleDockSound(id, 700, brake);
    };
    return {
      stop,
      idle: () => motion(false, false),
      update: (
        present: boolean,
        x: number,
        z: number,
        drive: boolean,
        reverse: boolean,
        refresh: boolean
      ) => {
        const started = this.truckEngines.has(id);
        if (!present) {
          if (started || reversing) stop();
          return;
        }
        if (!started || refresh || reverse !== reversing || moving !== drive) {
          if (!started) {
            this.startTruckEngine(id, drive);
            moving = drive;
          }
          this.registerSoundPosition(id, x, 1.5, z);
          this.updateTruckSpatialVolume(id);
        }
        motion(drive, reverse);
      },
      playTruckArrival() {
        arrive(() => this.playAirBrake());
      },
      playAirBrake: () => this.playAirBrake(id),
      playTruckDeparture: () => this.playTruckDeparture(id),
      playTruckHorn: () => this.playTruckHorn(id),
      playJakeBrake: () => this.playJakeBrake(id, 1.5),
      playDoorOpen: () => this.playDoorOpen(id),
      playDoorClose: () => this.playDoorClose(id),
      playDockLevelerSound: () => this.playDockLevelerSound(id),
    };
  }

  private scheduleDockSound(id: string | undefined, delayMs: number, play: () => void) {
    const visit = id && this.truckEngines.get(id);
    this.scheduleTimeout(() => {
      if (!id || this.truckEngines.get(id) === visit) play();
    }, delayMs);
  }

  private dockOutput(id?: string) {
    if (id && !this.soundPositions.has(id)) return null;
    const master = this.getMasterGain();
    return id && master ? this.vehicleOutput(master, id) : master;
  }

  private playArrivalHorn(truckId: string) {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.dockOutput(truckId);
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;

      // Deep truck horn (two-tone)
      const hornFreqs = [180, 220];
      hornFreqs.forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, currentTime);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(600, currentTime);
        filter.Q.setValueAtTime(2, currentTime);

        gain.gain.setValueAtTime(0, currentTime);
        gain.gain.linearRampToValueAtTime(0.06, currentTime + 0.05);
        gain.gain.setValueAtTime(0.06, currentTime + 0.4);
        gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.6);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain);

        osc.start(currentTime);
        osc.stop(currentTime + 0.65);
      });
    } catch (e) {
      audioLog.warn('Truck arrival sound failed', e);
    }
  }

  // Truck departure sound (engine rev + release)
  playTruckDeparture(truckId?: string) {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.dockOutput(truckId);
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;

      // Engine rev up
      const rev = effectBuffer(ctx, 'diesel');
      const buffer = rev ?? this.createNoiseBuffer(2, 'brown');
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      source.buffer = buffer;
      if (rev) {
        source.playbackRate.setValueAtTime(0.93, currentTime);
        source.playbackRate.linearRampToValueAtTime(1.48, currentTime + 0.86);
        source.playbackRate.linearRampToValueAtTime(1.16, currentTime + 1.5);
      }

      filter.type = 'lowpass';
      // Frequency ramps up as engine revs
      filter.frequency.setValueAtTime(80, currentTime);
      filter.frequency.linearRampToValueAtTime(rev ? 1300 : 200, currentTime + 0.8);
      filter.frequency.linearRampToValueAtTime(150, currentTime + 1.5);
      filter.Q.setValueAtTime(rev ? 0.75 : 4, currentTime);

      gain.gain.setValueAtTime(0.02, currentTime);
      gain.gain.linearRampToValueAtTime(0.06, currentTime + 0.8);
      gain.gain.linearRampToValueAtTime(0.03, currentTime + 1.5);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 2);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      source.start(currentTime);
      source.stop(currentTime + 2.1);
    } catch (e) {
      audioLog.warn('Truck departure sound failed', e);
    }
  }

  // Standalone truck horn blast (for departures or warnings)
  playTruckHorn(truckId: string, isLong: boolean = false) {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;

      const duration = isLong ? 1.2 : 0.5;

      // Two-tone air horn (classic semi-truck sound)
      const hornFreqs = [180, 220]; // Low and high tones
      hornFreqs.forEach((freq) => {
        const osc = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        // Main tone
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, currentTime);

        // Slight detuning for richness
        osc2.type = 'sawtooth';
        osc2.frequency.setValueAtTime(freq * 1.003, currentTime);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(800, currentTime);
        filter.Q.setValueAtTime(2, currentTime);

        // Envelope
        gain.gain.setValueAtTime(0, currentTime);
        gain.gain.linearRampToValueAtTime(0.08, currentTime + 0.03);
        gain.gain.setValueAtTime(0.08, currentTime + duration - 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, currentTime + duration);

        osc.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(this.vehicleOutput(masterGain, truckId));

        osc.start(currentTime);
        osc.stop(currentTime + duration + 0.1);
        osc2.start(currentTime);
        osc2.stop(currentTime + duration + 0.1);
      });

      audioLog.info('Truck horn played', { truckId, isLong });
    } catch (e) {
      audioLog.warn('Truck horn sound failed', { truckId }, e);
    }
  }

  // Jake brake (engine compression braking) - loud rattling exhaust sound
  playJakeBrake(truckId: string, duration: number = 2) {
    if (this.getEffectiveVolume() === 0) return;

    const safeDuration = Number.isFinite(duration) ? Math.max(0.5, duration) : 2;
    let source: AudioBufferSourceNode | null = null;
    let gain: GainNode | null = null;
    let filter: BiquadFilterNode | null = null;
    let lfo: OscillatorNode | null = null;
    let lfoGain: GainNode | null = null;
    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;

      // Create the distinctive jake brake rumble
      const buffer = this.createNoiseBuffer(safeDuration + 0.5, 'brown');
      if (!buffer) return;
      source = ctx.createBufferSource();
      gain = ctx.createGain();
      filter = ctx.createBiquadFilter();
      lfo = ctx.createOscillator();
      lfoGain = ctx.createGain();

      source.buffer = buffer;

      // Low frequency with heavy modulation for the staccato effect
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(120, currentTime);
      filter.Q.setValueAtTime(8, currentTime);

      // LFO creates the rapid "brapping" sound
      lfo.type = 'square';
      lfo.frequency.setValueAtTime(25, currentTime); // Rapid pulsing

      lfoGain.gain.setValueAtTime(0.03, currentTime);

      // Volume envelope
      gain.gain.setValueAtTime(0, currentTime);
      gain.gain.linearRampToValueAtTime(0.1, currentTime + 0.1);
      gain.gain.setValueAtTime(0.1, currentTime + safeDuration - 0.3);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + safeDuration);

      source.connect(filter);
      filter.connect(gain);
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      gain.connect(this.vehicleOutput(masterGain, truckId));

      source.start(currentTime);
      source.stop(currentTime + safeDuration + 0.1);
      lfo.start(currentTime);
      lfo.stop(currentTime + safeDuration + 0.1);

      audioLog.info('Jake brake played', { truckId, duration: safeDuration });
    } catch (e) {
      this.safeStop(source);
      this.safeStop(lfo);
      this.safeDisconnect(source);
      this.safeDisconnect(filter);
      this.safeDisconnect(lfo);
      this.safeDisconnect(lfoGain);
      this.safeDisconnect(gain);
      audioLog.warn('Jake brake sound failed', { truckId }, e);
    }
  }

  // === FORKLIFT ENGINE SOUNDS ===

  // Reference distance for the inverse rolloff (full level inside it).
  private readonly FORKLIFT_ENGINE_REF_DISTANCE = 10;

  // Persistent loop: no mute guard, since masterGain silences it and callers
  // ask only once. Unmuting then brings it back.
  startForkliftEngine(forkliftId: string) {
    if (this.forkliftEngines.has(forkliftId)) return;

    let source: AudioBufferSourceNode | null = null;
    let gain: GainNode | null = null;
    let filter: BiquadFilterNode | null = null;
    let lfo: OscillatorNode | null = null;
    let trem: GainNode | null = null;
    let lfoDepth: GainNode | null = null;
    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;

      // Deep rumbling diesel engine sound
      const buffer = this.createNoiseBuffer(4, 'brown');
      if (!buffer) return;
      source = ctx.createBufferSource();
      gain = ctx.createGain();
      filter = ctx.createBiquadFilter();
      lfo = ctx.createOscillator();

      source.buffer = buffer;
      source.loop = true;

      // Low frequency engine rumble
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(100, ctx.currentTime);
      filter.Q.setValueAtTime(4, ctx.currentTime);

      // LFO for engine idle rhythm (irregular idle): a 0.008 swing, expressed
      // relative to the base level so distance scales the rhythm too.
      const baseGain = 0.02;
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(8 + Math.random() * 2, ctx.currentTime);
      ({ trem, lfoDepth } = this.createTremolo(ctx, lfo, 0.008 / baseGain));

      gain.gain.setValueAtTime(
        this.calculateVehicleEngineVolume(forkliftId, baseGain, this.FORKLIFT_ENGINE_REF_DISTANCE),
        ctx.currentTime
      );

      source.connect(filter);
      filter.connect(trem);
      trem.connect(gain);
      const stereo = ctx.createStereoPanner?.();
      gain.connect(stereo ?? masterGain);
      stereo?.connect(masterGain);

      source.start();
      lfo.start();

      const rev = textureLoop(source, gain, 'diesel', 1.07);
      this.forkliftEngines.set(forkliftId, { source, gain, lfo, lfoDepth, baseGain, rev, stereo });
    } catch (e) {
      this.safeStop(source);
      this.safeStop(lfo);
      this.safeDisconnect(source);
      this.safeDisconnect(filter);
      this.safeDisconnect(lfo);
      this.safeDisconnect(lfoDepth);
      this.safeDisconnect(trem);
      this.safeDisconnect(gain);
      audioLog.warn('Forklift engine start failed', { forkliftId }, e);
    }
  }

  updateForkliftEngine(forkliftId: string, isMoving: boolean, isStopped: boolean) {
    const engine = this.forkliftEngines.get(forkliftId);
    if (engine && this.audioContext && this.audioContext.state !== 'closed') {
      const now = this.audioContext.currentTime;
      // Adjust volume based on movement state and spatial position
      let targetGain = isMoving ? 0.035 : 0.02;
      if (isStopped) targetGain = 0.025; // Slightly louder when stopped (safety horn was honked)
      engine.baseGain = targetGain;
      engine.rev?.(isMoving && !isStopped ? 1.46 : 1.08);
      engine.lfoDepth.gain.setTargetAtTime(Math.min(1, 0.008 / targetGain), now, 0.3);

      // Apply spatial attenuation
      this.updateForkliftSpatialVolume(forkliftId);

      // Adjust LFO frequency based on movement
      const targetFreq = isMoving ? 12 : 8;
      engine.lfo.frequency.setTargetAtTime(targetFreq, now, 0.5);
    }
  }

  // Re-apply distance and wall attenuation after registerSoundPosition(forkliftId).
  updateForkliftSpatialVolume(forkliftId: string) {
    const engine = this.forkliftEngines.get(forkliftId);
    if (engine && this.audioContext && this.audioContext.state !== 'closed') {
      const spatialGain = this.calculateVehicleEngineVolume(
        forkliftId,
        engine.baseGain,
        this.FORKLIFT_ENGINE_REF_DISTANCE
      );
      const pos = this.soundPositions.get(forkliftId);
      if (pos)
        engine.stereo?.pan.setTargetAtTime(
          this.panTo(pos.x, pos.z),
          this.audioContext.currentTime,
          0.08
        );
      engine.gain.gain.setTargetAtTime(spatialGain, this.audioContext.currentTime, 0.3);
    }
  }

  stopForkliftEngine(forkliftId: string) {
    const engine = this.forkliftEngines.get(forkliftId);
    if (engine) {
      try {
        engine.source.stop();
      } catch (e) {
        audioLog.warn('Failed to stop forklift engine', { forkliftId }, e);
      }
      this.safeStop(engine.lfo);
      this.safeDisconnect(engine.source);
      this.safeDisconnect(engine.lfo);
      this.safeDisconnect(engine.lfoDepth);
      this.safeDisconnect(engine.gain);
      this.safeDisconnect(engine.stereo);
      this.forkliftEngines.delete(forkliftId);
    }
  }

  // === OUTDOOR AMBIENT SOUNDS ===

  startOutdoorAmbient() {
    if (this.outdoorNodes.birds) return; // Already running

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;

      // Bird sounds - gentle background birdsong (less rhythmic, more natural)
      {
        const buffer = this.createNoiseBuffer(6, 'white');
        if (!buffer) return;
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        const lfo = ctx.createOscillator();

        source.buffer = buffer;
        source.loop = true;

        // Wider bandpass for softer, less piercing bird ambience
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(2800, ctx.currentTime);
        filter.Q.setValueAtTime(3, ctx.currentTime); // Lower Q = less harsh

        // Very slow modulation for gentle warbling, not rhythmic chirping
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(0.3 + Math.random() * 0.2, ctx.currentTime); // 0.3-0.5Hz
        // Full-depth warble, scaled by the mix target
        const { trem } = this.createTremolo(ctx, lfo, 1);

        gain.gain.setValueAtTime(0, ctx.currentTime);

        source.connect(filter);
        filter.connect(trem);
        trem.connect(gain);
        gain.connect(masterGain);

        this.startLoopAtRandomOffset(source);
        lfo.start();

        textureLoop(source, gain, 'hedge', 3.3);
        this.outdoorNodes.birds = { source, gain, lfo };
      }

      // Wind - gentle whooshing
      {
        const buffer = this.createNoiseBuffer(8, 'pink');
        if (!buffer) return;
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        const lfo = ctx.createOscillator();

        source.buffer = buffer;
        source.loop = true;

        // Low-mid frequency for wind
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(400, ctx.currentTime);
        filter.Q.setValueAtTime(0.5, ctx.currentTime);

        // Slow modulation for gusting
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(0.15, ctx.currentTime);
        // Gusting around the mix target
        const { trem } = this.createTremolo(ctx, lfo, 0.008 / 0.012);

        gain.gain.setValueAtTime(0, ctx.currentTime);

        source.connect(filter);
        filter.connect(trem);
        trem.connect(gain);
        gain.connect(masterGain);

        this.startLoopAtRandomOffset(source);
        lfo.start();

        textureLoop(source, gain, 'wind', 2.6);
        this.outdoorNodes.wind = { source, gain, lfo };
      }

      // Distant traffic - very low rumble
      {
        const buffer = this.createNoiseBuffer(5, 'brown');
        if (!buffer) return;
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        source.buffer = buffer;
        source.loop = true;

        // Very low frequency for distant traffic rumble
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(80, ctx.currentTime);
        filter.Q.setValueAtTime(2, ctx.currentTime);

        gain.gain.setValueAtTime(0, ctx.currentTime);

        source.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain);

        this.startLoopAtRandomOffset(source);

        this.outdoorNodes.traffic = { source, gain };
      }

      // Water/stream - gentle babbling brook
      {
        const buffer = this.createNoiseBuffer(6, 'white');
        if (!buffer) return;
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        const lfo = ctx.createOscillator();

        source.buffer = buffer;
        source.loop = true;

        // Lowpass for softer water sound (less harsh high frequencies)
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1200, ctx.currentTime);
        filter.Q.setValueAtTime(0.5, ctx.currentTime);

        // Very slow, subtle modulation - avoids rhythmic "maraca" effect
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(0.15 + Math.random() * 0.1, ctx.currentTime); // Much slower
        // Gentle ripple around the mix target
        const { trem } = this.createTremolo(ctx, lfo, 0.001 / 0.004);

        gain.gain.setValueAtTime(0, ctx.currentTime);

        source.connect(filter);
        filter.connect(trem);
        trem.connect(gain);
        const stereo = ctx.createStereoPanner?.();
        gain.connect(stereo ?? masterGain);
        stereo?.connect(masterGain);

        this.startLoopAtRandomOffset(source);
        lfo.start();

        textureLoop(source, gain, 'river', 3.6);
        this.outdoorNodes.water = { source, gain, lfo, stereo };
      }

      // Individual calls are spaced on the audio clock in updateListener.
      this.lastOutdoorTargets = {};
      // Apply camera, time and weather weighting after every layer exists.
      this.adjustAmbientForTimeOfDay();

      // Weather set before the first gesture had no context to start rain in.
      if (this.currentWeather === 'rain' || this.currentWeather === 'storm') this.startRain();
    } catch (e) {
      audioLog.warn('Outdoor ambient sound start failed', e);
    }
  }

  stopOutdoorAmbient() {
    Object.values(this.outdoorNodes).forEach((node) => {
      if (node) {
        try {
          node.source.stop();
        } catch (e) {
          audioLog.warn('Failed to stop outdoor ambient', e);
        }
        this.safeStop(node.lfo);
        this.safeDisconnect(node.source);
        this.safeDisconnect(node.lfo);
        this.safeDisconnect(node.gain);
        this.safeDisconnect(node.stereo);
      }
    });
    this.outdoorNodes = {};
    this.lastOutdoorTargets = {};
    this.nextCall = 0;
    this.lastStorm = -1;
  }

  // === TOWN HALL CLOCK CHIME ===

  private readonly TOWN_HALL_CLOCK_POS = {
    x: TOWN_HALL_CLOCK_POSITION[0],
    y: TOWN_HALL_CLOCK_POSITION[1],
    z: TOWN_HALL_CLOCK_POSITION[2],
  };
  private readonly CLOCK_CHIME_MAX_DISTANCE = 60; // Units before sound is inaudible
  private lastClockChimeHour = -1;

  /**
   * Play a soft, gentle clock bong for the town hall clock.
   * Distance-attenuated so it doesn't travel far.
   * @param hour - The game hour (0-23)
   * @param chimeCount - Number of bongs (1-12, automatically wraps for 24h clock)
   */
  playClockChime(hour: number, chimeCount?: number): void {
    if (this.getEffectiveVolume() === 0 || !Number.isFinite(hour)) return;

    // Prevent duplicate chimes for same hour
    const roundedHour = Math.floor(hour);
    if (roundedHour === this.lastClockChimeHour) return;
    this.lastClockChimeHour = roundedHour;

    // Calculate distance-based volume attenuation
    const dx = this.cameraPosition.x - this.TOWN_HALL_CLOCK_POS.x;
    const dy = this.cameraPosition.y - this.TOWN_HALL_CLOCK_POS.y;
    const dz = this.cameraPosition.z - this.TOWN_HALL_CLOCK_POS.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

    // If too far away, don't play at all
    if (distance > this.CLOCK_CHIME_MAX_DISTANCE) return;

    // Squared falloff for natural distance attenuation
    const attenuation = Math.pow(1 - distance / this.CLOCK_CHIME_MAX_DISTANCE, 2);
    const baseVolume = 0.15; // Soft, gentle volume
    const effectiveVolume = baseVolume * attenuation;

    if (effectiveVolume < 0.005) return; // Below audible threshold

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;

      // Single dignified bong per hour (not the full hour count)
      const bongs =
        chimeCount !== undefined
          ? Number.isFinite(chimeCount)
            ? Math.max(0, Math.min(12, Math.floor(chimeCount)))
            : 0
          : 1;

      // Play each bong with slight delay between them (if multiple)
      for (let i = 0; i < bongs; i++) {
        const startTime = currentTime + i * 1.8; // 1.8 seconds between bongs

        // Deep, resonant church bell tone
        // Main fundamental (low, rich)
        const osc1 = ctx.createOscillator();
        const gain1 = ctx.createGain();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(174.6, startTime); // F3 - deep bell fundamental

        // Slight pitch bend down for realistic bell decay
        osc1.frequency.exponentialRampToValueAtTime(172, startTime + 2.5);

        gain1.gain.setValueAtTime(0, startTime);
        gain1.gain.linearRampToValueAtTime(effectiveVolume * 0.6, startTime + 0.02);
        gain1.gain.exponentialRampToValueAtTime(0.001, startTime + 2.5);

        osc1.connect(gain1);
        gain1.connect(masterGain);
        osc1.start(startTime);
        osc1.stop(startTime + 2.6);

        // First overtone (octave + fifth = ~3x fundamental)
        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(523, startTime); // C5

        gain2.gain.setValueAtTime(0, startTime);
        gain2.gain.linearRampToValueAtTime(effectiveVolume * 0.25, startTime + 0.01);
        gain2.gain.exponentialRampToValueAtTime(0.001, startTime + 1.5);

        osc2.connect(gain2);
        gain2.connect(masterGain);
        osc2.start(startTime);
        osc2.stop(startTime + 1.6);

        // Strike "thud" - gives initial attack character
        const noiseBuffer = this.createNoiseBuffer(0.1, 'brown');
        if (noiseBuffer) {
          const noiseSource = ctx.createBufferSource();
          const noiseGain = ctx.createGain();
          const filter = ctx.createBiquadFilter();

          noiseSource.buffer = noiseBuffer;
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(300, startTime);

          noiseGain.gain.setValueAtTime(0, startTime);
          noiseGain.gain.linearRampToValueAtTime(effectiveVolume * 0.2, startTime + 0.005);
          noiseGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.15);

          noiseSource.connect(filter);
          filter.connect(noiseGain);
          noiseGain.connect(masterGain);

          noiseSource.start(startTime);
          noiseSource.stop(startTime + 0.2);
        }
      }
    } catch (e) {
      audioLog.warn('Clock chime playback failed', e);
    }
  }

  // === SPEED ZONE SOUNDS ===

  // === EMERGENCY STOP SOUNDS ===

  private emergencyStopAlarmNode: {
    source: OscillatorNode;
    gain: GainNode;
    lfo: OscillatorNode;
  } | null = null;

  // One-shot emergency stop sound (for button press)
  playEmergencyStop() {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;
      playEffect(masterGain, 'button', 0.26, 0.86);

      // Loud descending siren burst
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1200, currentTime);
      osc.frequency.exponentialRampToValueAtTime(400, currentTime + 0.5);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2000, currentTime);

      gain.gain.setValueAtTime(0.15, currentTime);
      gain.gain.setValueAtTime(0.15, currentTime + 0.4);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.6);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      osc.start(currentTime);
      osc.stop(currentTime + 0.65);
    } catch (e) {
      audioLog.warn('Emergency stop sound failed', e);
    }
  }

  // Start continuous emergency stop alarm (different from fire drill)
  // Fire drill: sawtooth 800Hz, 2Hz square LFO = alternating two-tone siren
  // Emergency stop: square 400Hz, 4Hz square LFO = rapid pulsing klaxon
  // No mute guard: the klaxon must sound if the user unmutes during the stop.
  startEmergencyStopAlarm() {
    if (this.emergencyStopAlarmNode) return;

    let osc: OscillatorNode | null = null;
    let gain: GainNode | null = null;
    let lfo: OscillatorNode | null = null;
    let lfoGain: GainNode | null = null;
    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;

      osc = ctx.createOscillator();
      gain = ctx.createGain();
      lfo = ctx.createOscillator();
      lfoGain = ctx.createGain();

      // Harsh klaxon - square wave at lower pitch
      osc.type = 'square';
      osc.frequency.setValueAtTime(400, ctx.currentTime);

      // Faster pulsing (4Hz vs fire drill's 2Hz)
      lfo.type = 'square';
      lfo.frequency.setValueAtTime(4, ctx.currentTime);
      lfoGain.gain.setValueAtTime(100, ctx.currentTime); // Frequency deviation

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.1, ctx.currentTime);

      osc.connect(gain);
      gain.connect(masterGain);

      osc.start();
      lfo.start();

      this.emergencyStopAlarmNode = { source: osc, gain, lfo };
      this.syncMusicDuck();
    } catch (e) {
      this.safeStop(osc);
      this.safeStop(lfo);
      this.safeDisconnect(osc);
      this.safeDisconnect(lfo);
      this.safeDisconnect(lfoGain);
      this.safeDisconnect(gain);
      audioLog.warn('Emergency stop alarm start failed', e);
    }
  }

  stopEmergencyStopAlarm() {
    if (this.emergencyStopAlarmNode) {
      try {
        this.emergencyStopAlarmNode.source.stop();
      } catch (e) {
        audioLog.warn('Failed to stop emergency stop alarm', e);
      }
      this.safeStop(this.emergencyStopAlarmNode.lfo);
      this.safeDisconnect(this.emergencyStopAlarmNode.source);
      this.safeDisconnect(this.emergencyStopAlarmNode.lfo);
      this.safeDisconnect(this.emergencyStopAlarmNode.gain);
      this.emergencyStopAlarmNode = null;
      this.syncMusicDuck();
    }
  }

  // === FORKLIFT-TO-FORKLIFT ACKNOWLEDGMENT ===

  // === PA SYSTEM ANNOUNCEMENTS ===

  private paSystemActive: boolean = false;
  private paSystemInterval: NodeJS.Timeout | number | null = null;

  startPASystem() {
    if (this.paSystemActive) return;
    this.paSystemActive = true;

    const playRandomAnnouncement = () => {
      if (!this.paSystemActive) return;

      // Skip playback while muted, hidden or with the PA set to Off, but keep
      // scheduling so a later unmute, visibility or mode change resumes the
      // bells. They are routine PA traffic, so Off quiets them too, and so does
      // a drill, stop, crisis or standing critical alert (the PA's safety
      // hold): a "cycle complete" bell over a sounding alarm says the plant is
      // running. A paused plant (plantPaused) is not cycling either, nor is a
      // line standing at 0% (plantMoving, as the clanks and the hum read it).
      const pa = useAnnouncementsStore.getState();
      if (
        this._isTabVisible &&
        this.plantMoving &&
        this.getEffectiveVolume() > 0 &&
        pa.mode !== 'off' &&
        !isPASafetyHeld(pa.context) &&
        !pa.context.plantPaused
      ) {
        // Cycle bells and signal tones between lines; spoken lines are the PA
        // voice's (src/audio/paVoice.ts), driven by the caption queue.
        const announcementType = Math.random();
        if (announcementType < 0.5) {
          this.playCycleBell();
        } else {
          this.playPATone();
        }
      }

      // Schedule next announcement (60-180 seconds)
      const nextDelay = 60000 + Math.random() * 120000;
      this.paSystemInterval = setTimeout(playRandomAnnouncement, nextDelay);
    };

    this.paSystemInterval = setTimeout(playRandomAnnouncement, 30000 + Math.random() * 60000);
  }

  stopPASystem() {
    this.paSystemActive = false;
    if (this.paSystemInterval) {
      clearTimeout(this.paSystemInterval);
      this.paSystemInterval = null;
    }
  }

  playCycleBell() {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const paReverb = this.getPAReverbChain();
      if (!ctx || !paReverb) return;
      const currentTime = ctx.currentTime;
      playEffect(paReverb.inputGain, 'bell', 0.08, 0.79);

      for (let ring = 0; ring < 3; ring++) {
        const startTime = currentTime + ring * 0.8;
        const frequencies = [800, 1200, 1600, 2000];

        frequencies.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();

          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, startTime);

          const volume = 0.035 / (i + 1);
          gain.gain.setValueAtTime(0, startTime);
          gain.gain.linearRampToValueAtTime(volume, startTime + 0.005);
          gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.7);

          osc.connect(gain);
          // Route through PA reverb chain for tannoy echo effect
          gain.connect(paReverb.inputGain);

          osc.start(startTime);
          osc.stop(startTime + 0.75);
        });
      }
    } catch (e) {
      audioLog.warn('Cycle bell playback failed', e);
    }
  }

  private playPATone() {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const paReverb = this.getPAReverbChain();
      if (!ctx || !paReverb) return;
      const currentTime = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, currentTime);
      osc.frequency.setValueAtTime(660, currentTime + 0.3);

      gain.gain.setValueAtTime(0, currentTime);
      gain.gain.linearRampToValueAtTime(0.04, currentTime + 0.02);
      gain.gain.setValueAtTime(0.04, currentTime + 0.5);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.8);

      osc.connect(gain);
      // Route through PA reverb chain for tannoy echo effect
      gain.connect(paReverb.inputGain);

      osc.start(currentTime);
      osc.stop(currentTime + 0.85);
    } catch (e) {
      audioLog.warn('PA tone playback failed', e);
    }
  }

  private paVoiceSource: AudioBufferSourceNode | null = null;
  private paVoiceStopCleanup: (() => void) | null = null;
  private paVoiceBus: GainNode | null = null;

  /**
   * Speech for the PA (src/audio/paVoice.ts): band-limited like the tannoy and
   * sent lightly into its echo, under masterGain so mute and volume apply.
   * One line at a time: a new line stops the one before. Returns null when
   * nothing can sound (muted, or no context before the first gesture).
   */
  playPAVoice(
    samples: Float32Array,
    sampleRate: number
  ): { seconds: number; ended: Promise<void>; stop: () => void } | null {
    if (
      this.getEffectiveVolume() === 0 ||
      samples.length === 0 ||
      !Number.isFinite(sampleRate) ||
      sampleRate <= 0
    ) {
      return null;
    }
    const ctx = this.getContext();
    const masterGain = this.getMasterGain();
    const paReverb = this.getPAReverbChain();
    if (!ctx || ctx.state === 'closed' || !masterGain || !paReverb) return null;
    this.ensureRunning();
    this.stopPAVoice();

    let source: AudioBufferSourceNode | null = null;
    try {
      if (!this.paVoiceBus) {
        const highpass = ctx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = 280;
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = 3800;
        const presence = ctx.createBiquadFilter();
        presence.type = 'peaking';
        presence.frequency.value = 2400;
        presence.gain.value = 3;
        const bus = ctx.createGain();
        bus.gain.value = 0.8;
        const send = ctx.createGain();
        send.gain.value = 0.2;
        bus.connect(highpass);
        highpass.connect(lowpass);
        lowpass.connect(presence);
        presence.connect(masterGain);
        presence.connect(send);
        send.connect(paReverb.inputGain);
        this.paVoiceBus = bus;
      }

      const buffer = ctx.createBuffer(1, samples.length, sampleRate);
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.paVoiceBus);
      let resolveEnded!: () => void;
      const ended = new Promise<void>((resolve) => {
        resolveEnded = resolve;
      });
      const activeSource = source;
      const finish = () => {
        if (this.paVoiceSource === activeSource) {
          this.paVoiceSource = null;
          this.paVoiceStopCleanup = null;
        }
        this.safeDisconnect(activeSource);
        this.syncMusicDuck();
        resolveEnded();
      };
      source.onended = finish;
      this.paVoiceStopCleanup = finish;
      source.start();
      this.paVoiceSource = source;
      this.syncMusicDuck();
      return {
        seconds: buffer.duration,
        ended,
        stop: () => {
          if (this.paVoiceSource === activeSource) this.stopPAVoice();
        },
      };
    } catch (e) {
      this.safeDisconnect(source);
      if (this.paVoiceSource === source) {
        this.paVoiceSource = null;
        this.paVoiceStopCleanup = null;
      }
      audioLog.warn('PA voice playback failed', e);
      return null;
    }
  }

  stopPAVoice(): void {
    const source = this.paVoiceSource;
    const cleanup = this.paVoiceStopCleanup;
    this.paVoiceSource = null;
    this.paVoiceStopCleanup = null;
    if (!source) return;
    try {
      source.stop();
    } catch {
      // Already stopped: clean up below.
    }
    cleanup?.();
  }

  // === INDUSTRIAL AMBIENT SOUNDS ===

  // Compressor cycling state
  private compressorActive: boolean = false;
  private compressorInterval: NodeJS.Timeout | number | null = null;
  private compressorOnTimeout: NodeJS.Timeout | number | null = null;
  private compressorStopTimeout: NodeJS.Timeout | number | null = null;
  private compressorNodes: CompressorAudioNodes | null = null;

  // Start industrial compressor cycling (kicks on/off periodically)
  startCompressorCycling() {
    if (this.compressorActive) return;
    this.compressorActive = true;

    const cycleCompressor = () => {
      this.compressorInterval = null;
      if (!this.compressorActive) return;

      // Random on duration (8-20 seconds)
      const onDuration = 8000 + Math.random() * 12000;
      // Random off duration (15-45 seconds)
      const offDuration = 15000 + Math.random() * 30000;

      // Muting, hiding a tab or a standing line (plant air, like the clanks
      // and the hum) skips this audible cycle. Keep the scheduler alive so a
      // later unmute, visibility change or restart can recover naturally.
      if (this.getEffectiveVolume() > 0 && this._isTabVisible && this.plantMoving) {
        this.startCompressorSound();

        this.compressorOnTimeout = setTimeout(() => {
          this.compressorOnTimeout = null;
          this.stopCompressorSound();
          if (this.compressorActive) {
            this.compressorInterval = setTimeout(cycleCompressor, offDuration);
          }
        }, onDuration);
      } else {
        this.compressorInterval = setTimeout(cycleCompressor, offDuration);
      }
    };

    // Start first cycle after a random delay
    this.compressorInterval = setTimeout(cycleCompressor, 5000 + Math.random() * 10000);
  }

  stopCompressorCycling() {
    this.compressorActive = false;
    if (this.compressorInterval !== null) {
      clearTimeout(this.compressorInterval);
      this.compressorInterval = null;
    }
    if (this.compressorOnTimeout !== null) {
      clearTimeout(this.compressorOnTimeout);
      this.compressorOnTimeout = null;
    }
    if (this.compressorStopTimeout !== null) {
      clearTimeout(this.compressorStopTimeout);
      this.compressorStopTimeout = null;
      if (this.compressorNodes) this.disposeCompressorNodes(this.compressorNodes);
    }
    this.stopCompressorSound();
  }

  private startCompressorSound() {
    if (this.compressorNodes || this.getEffectiveVolume() === 0) return;

    let nodes: CompressorAudioNodes | null = null;
    try {
      const ctx = this.getContext();
      const machineBus = this.getMachineBus();
      if (!ctx || !machineBus) return;
      const currentTime = ctx.currentTime;

      // Air compressor has a rhythmic pumping sound with motor hum
      const buffer = this.createNoiseBuffer(4, 'brown');
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const lowpass = ctx.createBiquadFilter();
      const bandpass = ctx.createBiquadFilter();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      nodes = { source, gain, lowpass, bandpass, lfo, lfoGain };

      // Record the complete graph before configuring or starting it. Any Web
      // Audio operation below may throw after an indefinite source has begun.
      this.compressorNodes = nodes;

      source.buffer = buffer;
      source.loop = true;

      // Low frequency motor rumble
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(200, currentTime);
      lowpass.Q.setValueAtTime(2, currentTime);

      // Add some mid-frequency pump character
      bandpass.type = 'bandpass';
      bandpass.frequency.setValueAtTime(120, currentTime);
      bandpass.Q.setValueAtTime(4, currentTime);

      // LFO for rhythmic pumping effect (compressor strokes)
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(3.5, currentTime); // About 210 pumps/min
      lfoGain.gain.setValueAtTime(0.015, currentTime);

      // Fade in when compressor starts
      gain.gain.setValueAtTime(0, currentTime);
      gain.gain.linearRampToValueAtTime(0.035, currentTime + 0.5);

      source.connect(lowpass);
      lowpass.connect(bandpass);
      bandpass.connect(gain);
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      gain.connect(machineBus);

      source.start();
      lfo.start();

      // Play startup clunk
      this.playCompressorStartup();
    } catch (e) {
      if (nodes) this.disposeCompressorNodes(nodes);
      audioLog.warn('Compressor startup sound failed', e);
    }
  }

  private disposeCompressorNodes(nodes: CompressorAudioNodes) {
    for (const scheduledNode of [nodes.source, nodes.lfo]) {
      try {
        scheduledNode.stop();
      } catch (e) {
        audioLog.warn('Failed to stop compressor node', e);
      }
    }

    for (const node of [
      nodes.source,
      nodes.lowpass,
      nodes.bandpass,
      nodes.gain,
      nodes.lfo,
      nodes.lfoGain,
    ]) {
      try {
        node.disconnect();
      } catch (e) {
        audioLog.warn('Failed to disconnect compressor node', e);
      }
    }

    if (this.compressorNodes === nodes) {
      this.compressorNodes = null;
    }
  }

  private stopCompressorSound() {
    const nodes = this.compressorNodes;
    if (nodes && this.compressorStopTimeout === null) {
      try {
        const ctx = this.getContext();
        if (ctx) {
          // Fade out before stopping
          nodes.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
          this.compressorStopTimeout = setTimeout(() => {
            this.compressorStopTimeout = null;
            this.disposeCompressorNodes(nodes);
          }, 500);
        } else {
          this.disposeCompressorNodes(nodes);
        }
      } catch (e) {
        audioLog.warn('Compressor fade-out failed', e);
        this.disposeCompressorNodes(nodes);
      }
    }
  }

  // Compressor startup clunk sound
  private playCompressorStartup() {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const machineBus = this.getMachineBus();
      if (!ctx || !machineBus) return;
      const currentTime = ctx.currentTime;

      // Heavy mechanical clunk
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(60, currentTime);
      osc.frequency.exponentialRampToValueAtTime(25, currentTime + 0.15);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(100, currentTime);

      gain.gain.setValueAtTime(0.12, currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.25);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(machineBus);

      osc.start(currentTime);
      osc.stop(currentTime + 0.3);
    } catch (e) {
      audioLog.warn('Compressor startup sound failed', e);
    }
  }

  // === RANDOM METAL CLANKS ===

  private metalClankActive: boolean = false;
  private metalClankInterval: NodeJS.Timeout | number | null = null;

  // Start random metal clanks from factory floor
  startMetalClanks() {
    if (this.metalClankActive) return;
    this.metalClankActive = true;

    const playRandomClank = () => {
      if (!this.metalClankActive) return;

      // Skip playback while muted, hidden or while the line stands (floor
      // activity, like the hum), but keep scheduling so the clanks resume.
      if (this._isTabVisible && this.plantMoving && this.getEffectiveVolume() > 0) {
        const clankType = Math.random();
        if (clankType < 0.3) {
          this.playMetalClankHeavy();
        } else if (clankType < 0.6) {
          this.playMetalClankLight();
        } else if (clankType < 0.85) {
          this.playMetalPing();
        } else {
          this.playChainRattle();
        }
      }

      // Schedule next clank (10-40 seconds)
      const nextDelay = 10000 + Math.random() * 30000;
      this.metalClankInterval = setTimeout(playRandomClank, nextDelay);
    };

    // Start with a delay
    this.metalClankInterval = setTimeout(playRandomClank, 8000 + Math.random() * 12000);
  }

  stopMetalClanks() {
    this.metalClankActive = false;
    if (this.metalClankInterval) {
      clearTimeout(this.metalClankInterval);
      this.metalClankInterval = null;
    }
  }

  // Heavy metal clank (tool dropping, impact)
  private playMetalClankHeavy() {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const machineBus = this.getMachineBus();
      if (!ctx || !machineBus) return;
      const currentTime = ctx.currentTime;
      if (playEffect(machineBus, 'plate', 0.045, 0.73 + Math.random() * 0.6, Math.random() - 0.5))
        return;

      // Multiple frequencies for rich metallic sound
      const frequencies = [80, 180, 340, 680];
      frequencies.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, currentTime);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.7, currentTime + 0.1);

        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(freq, currentTime);
        filter.Q.setValueAtTime(8, currentTime);

        const vol = 0.04 / (i + 1);
        gain.gain.setValueAtTime(vol, currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.15 + i * 0.05);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(machineBus);

        osc.start(currentTime);
        osc.stop(currentTime + 0.25);
      });

      // Add noise burst for impact
      const buffer = this.createNoiseBuffer(0.1, 'white');
      if (!buffer) return;
      const noiseSource = ctx.createBufferSource();
      const noiseGain = ctx.createGain();
      const noiseFilter = ctx.createBiquadFilter();

      noiseSource.buffer = buffer;
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(2000, currentTime);
      noiseFilter.Q.setValueAtTime(1, currentTime);

      noiseGain.gain.setValueAtTime(0.03, currentTime);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.05);

      noiseSource.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(machineBus);

      noiseSource.start(currentTime);
      noiseSource.stop(currentTime + 0.1);
    } catch (e) {
      audioLog.warn('Heavy metal clank playback failed', e);
    }
  }

  // Light metal clank (wrench, small tool)
  private playMetalClankLight() {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const machineBus = this.getMachineBus();
      if (!ctx || !machineBus) return;
      const currentTime = ctx.currentTime;

      const frequencies = [400, 800, 1600, 2400];
      frequencies.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq + Math.random() * 50, currentTime);

        const vol = 0.025 / (i + 1);
        gain.gain.setValueAtTime(vol, currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.08 + i * 0.02);

        osc.connect(gain);
        gain.connect(machineBus);

        osc.start(currentTime);
        osc.stop(currentTime + 0.15);
      });
    } catch (e) {
      audioLog.warn('Light metal clank playback failed', e);
    }
  }

  // Metal ping (pipe, railing)
  private playMetalPing() {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const machineBus = this.getMachineBus();
      if (!ctx || !machineBus) return;
      const currentTime = ctx.currentTime;

      const baseFreq = 1000 + Math.random() * 500;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, currentTime);

      gain.gain.setValueAtTime(0.04, currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.4);

      osc.connect(gain);
      gain.connect(machineBus);

      osc.start(currentTime);
      osc.stop(currentTime + 0.45);
    } catch (e) {
      audioLog.warn('Metal ping playback failed', e);
    }
  }

  // Chain rattle
  private playChainRattle() {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const machineBus = this.getMachineBus();
      if (!ctx || !machineBus) return;
      const currentTime = ctx.currentTime;
      if (
        playEffect(machineBus, 'shutter', 0.043, 1.14 + Math.random() * 0.35, Math.random() - 0.5)
      )
        return;

      // Series of quick metallic clicks
      const clickCount = 5 + Math.floor(Math.random() * 5);
      for (let i = 0; i < clickCount; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startTime = currentTime + i * 0.04 + Math.random() * 0.02;

        osc.type = 'sine';
        osc.frequency.setValueAtTime(1200 + Math.random() * 600, startTime);

        gain.gain.setValueAtTime(0.015, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.03);

        osc.connect(gain);
        gain.connect(machineBus);

        osc.start(startTime);
        osc.stop(startTime + 0.04);
      }
    } catch (e) {
      audioLog.warn('Chain rattle playback failed', e);
    }
  }

  // === HYDRAULIC SOUNDS ===

  // Sources of each forklift's lift or place sound, so one can be cut when the
  // operation ends early, the clock is held or an e-stop freezes the cycle.
  private hydraulicNodes: Map<string, Array<{ source: AudioBufferSourceNode; gain: GainNode }>> =
    new Map();

  private trackHydraulic(forkliftId: string, source: AudioBufferSourceNode, gain: GainNode) {
    const entry = { source, gain };
    const nodes = this.hydraulicNodes.get(forkliftId) ?? [];
    nodes.push(entry);
    this.hydraulicNodes.set(forkliftId, nodes);
    source.onended = () => {
      const current = this.hydraulicNodes.get(forkliftId);
      if (!current) return;
      const remaining = current.filter((node) => node !== entry);
      if (remaining.length > 0) this.hydraulicNodes.set(forkliftId, remaining);
      else this.hydraulicNodes.delete(forkliftId);
    };
  }

  /** Fade out and stop a forklift's hydraulic sound; a no-op if none plays. */
  stopHydraulic(forkliftId: string) {
    const nodes = this.hydraulicNodes.get(forkliftId);
    if (!nodes) return;
    this.hydraulicNodes.delete(forkliftId);
    const ctx = this.audioContext;
    const canSchedule = ctx && ctx.state !== 'closed';
    const now = canSchedule ? ctx.currentTime : 0;
    for (const { source, gain } of nodes) {
      if (canSchedule) {
        try {
          gain.gain.cancelScheduledValues?.(now);
          gain.gain.setTargetAtTime(0, now, 0.015);
          source.stop(now + 0.08);
        } catch (e) {
          audioLog.warn('Failed to stop hydraulic sound', { forkliftId }, e);
        }
      } else {
        this.safeStop(source);
        this.safeDisconnect(source);
        this.safeDisconnect(gain);
      }
    }
  }

  playPalletContact(id: string, pickup: boolean) {
    const bus = this.walkOutput;
    const pos = this.soundPositions.get(id);
    if (!bus || !pos) return;
    const level = this.calculateSpatialVolume(id, pickup ? 0.16 : 0.22, 42);
    if (level > 0)
      playEffect(
        bus,
        pickup ? 'pick' : 'drop',
        level,
        0.94 + Math.random() * 0.1,
        this.panTo(pos.x, pos.z)
      );
  }

  // Hydraulic lift sound for forklift operations
  playHydraulicLift(forkliftId: string, duration: number = 1.5) {
    this.stopHydraulic(forkliftId);
    if (this.getEffectiveVolume() === 0) return;

    const safeDuration = Number.isFinite(duration) ? Math.max(0.4, duration) : 1.5;
    try {
      const ctx = this.getContext();
      const masterGain = this.getMachineBus();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;

      // Hydraulic pump motor whine
      const pump = effectBuffer(ctx, 'lift');
      const buffer = pump ?? this.createNoiseBuffer(safeDuration + 0.5, 'pink');
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const lowpass = ctx.createBiquadFilter();
      const highpass = ctx.createBiquadFilter();

      source.buffer = buffer;

      if (pump) {
        source.loop = true;
        source.playbackRate.setValueAtTime(0.72, currentTime);
        source.playbackRate.linearRampToValueAtTime(1.18, currentTime + 0.22);
        source.playbackRate.linearRampToValueAtTime(0.88, currentTime + safeDuration);
      }

      // Filter to create hydraulic character
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(400, currentTime);
      lowpass.frequency.linearRampToValueAtTime(
        pump ? 2000 : 600,
        currentTime + safeDuration * 0.3
      );
      lowpass.frequency.linearRampToValueAtTime(350, currentTime + safeDuration);

      highpass.type = 'highpass';
      highpass.frequency.setValueAtTime(80, currentTime);

      // Envelope
      gain.gain.setValueAtTime(0, currentTime);
      gain.gain.linearRampToValueAtTime(pump ? 0.095 : 0.025, currentTime + 0.1);
      gain.gain.setValueAtTime(pump ? 0.095 : 0.025, currentTime + safeDuration - 0.2);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + safeDuration);

      source.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(gain);
      gain.connect(this.vehicleOutput(masterGain, forkliftId));

      source.start(currentTime);
      source.stop(currentTime + safeDuration + 0.2);
      this.trackHydraulic(forkliftId, source, gain);

      // Add hydraulic fluid whoosh
      this.playHydraulicFluid(forkliftId, safeDuration);
    } catch (e) {
      audioLog.warn('Hydraulic lift sound failed', e);
    }
  }

  // Hydraulic lower sound (slower, different character)
  playHydraulicLower(forkliftId: string, duration: number = 2) {
    this.stopHydraulic(forkliftId);
    if (this.getEffectiveVolume() === 0) return;

    const safeDuration = Number.isFinite(duration) ? Math.max(0.25, duration) : 2;
    try {
      const ctx = this.getContext();
      const masterGain = this.getMachineBus();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;

      // Slower release sound with hiss
      const buffer = this.createNoiseBuffer(safeDuration + 0.5, 'white');
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      source.buffer = buffer;

      // Higher frequency hiss for release
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(800, currentTime);
      filter.frequency.exponentialRampToValueAtTime(300, currentTime + safeDuration);
      filter.Q.setValueAtTime(2, currentTime);

      gain.gain.setValueAtTime(0, currentTime);
      gain.gain.linearRampToValueAtTime(0.02, currentTime + 0.1);
      gain.gain.setValueAtTime(0.02, currentTime + safeDuration * 0.8);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + safeDuration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.vehicleOutput(masterGain, forkliftId));

      source.start(currentTime);
      source.stop(currentTime + safeDuration + 0.2);
      this.trackHydraulic(forkliftId, source, gain);
    } catch (e) {
      audioLog.warn('Hydraulic lower sound failed', { forkliftId }, e);
    }
  }

  // Hydraulic fluid movement sound
  private playHydraulicFluid(forkliftId: string, duration: number) {
    if (this.getEffectiveVolume() === 0) return;

    const safeDuration = Number.isFinite(duration) ? Math.max(0.25, duration) : 1.5;
    try {
      const ctx = this.getContext();
      const masterGain = this.getMachineBus();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;

      const buffer = this.createNoiseBuffer(safeDuration, 'brown');
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      source.buffer = buffer;

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(150, currentTime);
      filter.Q.setValueAtTime(3, currentTime);

      gain.gain.setValueAtTime(0.015, currentTime);
      gain.gain.setValueAtTime(0.015, currentTime + safeDuration * 0.7);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + safeDuration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.vehicleOutput(masterGain, forkliftId));

      source.start(currentTime);
      source.stop(currentTime + safeDuration + 0.1);
      this.trackHydraulic(forkliftId, source, gain);
    } catch (e) {
      audioLog.warn('Hydraulic fluid sound failed', e);
    }
  }

  // === WEATHER SOUNDS ===

  private weatherNodes: { rain?: { source: AudioBufferSourceNode; gain: GainNode } } = {};
  private isRaining: boolean = false;
  private lastRainTarget = -1;

  // Rain on the roof reaches the factory floor muffled.
  private getRainTarget(): number {
    return (
      (this.currentWeather === 'storm' ? 0.043 : 0.027) * (this.isCameraInsideFactory() ? 0.36 : 1)
    );
  }

  // Persistent loop: no mute guard, so unmuting mid-storm brings the rain back.
  startRain() {
    if (this.weatherNodes.rain) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;

      const buffer = this.createNoiseBuffer(4, 'white');
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const highpass = ctx.createBiquadFilter();
      const lowpass = ctx.createBiquadFilter();

      source.buffer = buffer;
      source.loop = true;

      highpass.type = 'highpass';
      highpass.frequency.setValueAtTime(2000, ctx.currentTime);

      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(8000, ctx.currentTime);

      // Fade in towards the camera-dependent level; adjustAmbientForTimeOfDay
      // retargets the same param as the camera crosses the factory walls.
      this.lastRainTarget = this.getRainTarget();
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.setTargetAtTime(this.lastRainTarget, ctx.currentTime, 0.8);

      source.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(gain);
      gain.connect(masterGain);

      this.startLoopAtRandomOffset(source);
      textureLoop(source, gain, 'rain', 2.6);
      this.weatherNodes.rain = { source, gain };
      this.isRaining = true;
    } catch (e) {
      audioLog.warn('Rain sound start failed', e);
    }
  }

  stopRain(immediate = false) {
    this.isRaining = false;
    // Detach synchronously so a quick return to rain starts a fresh bed
    // instead of finding this one mid-fade, and the delayed stop below can
    // only ever reach the node it faded.
    const rain = this.weatherNodes.rain;
    this.weatherNodes.rain = undefined;
    this.lastRainTarget = -1;
    if (rain) {
      try {
        const ctx = this.audioContext;
        if (!immediate && ctx && ctx.state !== 'closed') {
          rain.gain.gain.setTargetAtTime(0, ctx.currentTime, 1);
          this.scheduleTimeout(() => {
            try {
              rain.source.stop();
            } catch (e) {
              audioLog.warn('Failed to stop rain sound', e);
            }
            this.safeDisconnect(rain.source);
            this.safeDisconnect(rain.gain);
          }, 3000);
        } else {
          this.safeStop(rain.source);
          this.safeDisconnect(rain.source);
          this.safeDisconnect(rain.gain);
        }
      } catch (e) {
        audioLog.warn('Rain fade-out failed', e);
        this.safeStop(rain.source);
        this.safeDisconnect(rain.source);
        this.safeDisconnect(rain.gain);
      }
    }
  }

  private playThunder(side: number) {
    // Rain alone is steady; thunder belongs to storms.
    if (this.getEffectiveVolume() === 0 || !this.isRaining || this.currentWeather !== 'storm') {
      return;
    }

    try {
      const ctx = this.getContext();
      const masterGain = this.getMasterGain();
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;

      if (
        playEffect(
          masterGain,
          'thunder',
          this.isCameraInsideFactory() ? 0.087 : 0.19,
          0.84 + Math.random() * 0.3,
          side
        )
      )
        return;
      const duration = 2 + Math.random() * 3;
      const buffer = this.createNoiseBuffer(duration + 1, 'brown');
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      source.buffer = buffer;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(150, currentTime);

      gain.gain.setValueAtTime(0, currentTime);
      gain.gain.linearRampToValueAtTime(0.08, currentTime + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.02, currentTime + 0.5);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      source.start(currentTime);
      source.stop(currentTime + duration + 0.5);
    } catch (e) {
      audioLog.warn('Thunder sound playback failed', e);
    }
  }

  // === PNEUMATIC/SPOUTING SOUNDS ===

  private spoutingNodes: Map<string, { source: AudioBufferSourceNode; gain: GainNode }> = new Map();

  // Persistent loop: no mute guard, for the same reason as startConveyorSound.
  startSpoutingSound(spoutId: string, x: number, y: number, z: number) {
    if (this.spoutingNodes.has(spoutId)) return;

    try {
      const ctx = this.getContext();
      const machineBus = this.getMachineBus();
      if (!ctx || !machineBus) return;

      const buffer = this.createNoiseBuffer(3, 'white');
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      source.buffer = buffer;
      source.loop = true;

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1500, ctx.currentTime);
      filter.Q.setValueAtTime(1, ctx.currentTime);

      // Silent until its position is known; see startConveyorSound.
      gain.gain.setValueAtTime(0, ctx.currentTime);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(machineBus);

      this.startLoopAtRandomOffset(source);
      textureLoop(source, gain, 'wheat', 1.4);
      this.spoutingNodes.set(spoutId, { source, gain });
      this.registerSoundPosition(spoutId, x, y, z);
      this.updateSpoutingSpatialVolume(spoutId);
    } catch (e) {
      audioLog.warn('Spouting sound start failed', { spoutId }, e);
    }
  }

  updateSpoutingSpatialVolume(spoutId: string) {
    const node = this.spoutingNodes.get(spoutId);
    if (node && this.audioContext && this.audioContext.state !== 'closed') {
      const spatialGain = this.calculateSpatialVolume(spoutId, 0.02, 25);
      node.gain.gain.setTargetAtTime(spatialGain, this.audioContext.currentTime, 0.2);
    }
  }

  stopSpoutingSound(spoutId: string) {
    const node = this.spoutingNodes.get(spoutId);
    if (node) {
      try {
        node.source.stop();
      } catch (e) {
        audioLog.warn('Failed to stop spouting sound', { spoutId }, e);
      }
      this.safeDisconnect(node.source);
      this.safeDisconnect(node.gain);
      this.spoutingNodes.delete(spoutId);
    }
  }

  // === POWER FLICKER SOUNDS ===

  // === WATER DRIP SOUNDS ===

  // Follow the handle, the swinging brass bell and the latch reaching the jamb.
  playShopDoor(x: number, y: number, z: number, before: number, open: number, bell: boolean) {
    if (!this.masterGain || !this.getEffectiveVolume()) return;
    const opening = open > before;
    const latch = opening ? before < 0.04 && open >= 0.04 : before > 0.025 && open <= 0.025;
    const first = opening ? before < 0.2 && open >= 0.2 : before > 0.8 && open <= 0.8;
    const second = opening ? before < 0.67 && open >= 0.67 : before > 0.33 && open <= 0.33;
    if (!latch && !(bell && (first || second))) return;
    const eye = this.cameraPosition;
    const distance = Math.hypot(x - eye.x, y + 1.4 - eye.y, z - eye.z);
    if (distance >= 21) return;
    const level = (1 - distance / 21) ** 2;
    const pan = this.panTo(x, z);
    if (latch) {
      const cue = !opening ? 'doorCatch' : Math.random() < 0.5 ? 'handleA' : 'handleB';
      playEffect(this.masterGain, cue, 0.19 * level, 0.97 + Math.random() * 0.07, pan);
    }
    if (bell && first)
      playEffect(this.masterGain, 'bell', 0.061 * level, 1.38, pan, latch ? 0.09 : 0);
    if (bell && second)
      playEffect(this.masterGain, 'bell', 0.037 * level, 1.34, pan, first ? 0.26 : 0);
  }

  // === LOADING BAY DOOR SOUNDS ===

  playDoorOpen(truckId?: string) {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.dockOutput(truckId);
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;
      playEffect(masterGain, 'shutter', 0.13, 0.95);

      const duration = 2.5;
      const buffer = this.createNoiseBuffer(duration + 0.5, 'brown');
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      source.buffer = buffer;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(200, currentTime);
      filter.frequency.linearRampToValueAtTime(400, currentTime + duration);
      filter.Q.setValueAtTime(2, currentTime);

      gain.gain.setValueAtTime(0, currentTime);
      gain.gain.linearRampToValueAtTime(0.04, currentTime + 0.1);
      gain.gain.setValueAtTime(0.04, currentTime + duration - 0.3);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      source.start(currentTime);
      source.stop(currentTime + duration + 0.2);

      this.scheduleDockSound(truckId, (duration - 0.2) * 1000, () => this.playDoorClunk(truckId));
    } catch (e) {
      audioLog.warn('Door open sound failed', e);
    }
  }

  playDoorClose(truckId?: string) {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.dockOutput(truckId);
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;
      playEffect(masterGain, 'shutter', 0.135, 0.77, 0, 0.94);

      const duration = 2.5;
      const buffer = this.createNoiseBuffer(duration + 0.5, 'brown');
      if (!buffer) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      source.buffer = buffer;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(400, currentTime);
      filter.frequency.linearRampToValueAtTime(150, currentTime + duration);
      filter.Q.setValueAtTime(2, currentTime);

      gain.gain.setValueAtTime(0, currentTime);
      gain.gain.linearRampToValueAtTime(0.04, currentTime + 0.1);
      gain.gain.setValueAtTime(0.04, currentTime + duration - 0.3);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      source.start(currentTime);
      source.stop(currentTime + duration + 0.2);

      this.scheduleDockSound(truckId, (duration - 0.1) * 1000, () => this.playDoorClunk(truckId));
    } catch (e) {
      audioLog.warn('Door close sound failed', e);
    }
  }

  private playDoorClunk(truckId?: string) {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.dockOutput(truckId);
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;
      if (playEffect(masterGain, 'button', 0.13, 0.82)) return;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(60, currentTime);
      osc.frequency.exponentialRampToValueAtTime(30, currentTime + 0.2);

      gain.gain.setValueAtTime(0.08, currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 0.3);

      osc.connect(gain);
      gain.connect(masterGain);

      osc.start(currentTime);
      osc.stop(currentTime + 0.35);
    } catch (e) {
      audioLog.warn('Door clunk sound failed', e);
    }
  }

  // === DOCK OPERATIONS SOUNDS ===

  // Dock leveler hydraulic whine
  playDockLevelerSound(truckId?: string) {
    if (this.getEffectiveVolume() === 0) return;

    try {
      const ctx = this.getContext();
      const masterGain = this.dockOutput(truckId);
      if (!ctx || !masterGain) return;
      const currentTime = ctx.currentTime;
      playEffect(masterGain, 'plate', 0.16, 0.92, 0, 1.62);

      // Hydraulic motor sound - rising whine
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(80, currentTime);
      osc.frequency.linearRampToValueAtTime(150, currentTime + 1.5);
      osc.frequency.linearRampToValueAtTime(80, currentTime + 2);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(400, currentTime);

      gain.gain.setValueAtTime(0, currentTime);
      gain.gain.linearRampToValueAtTime(0.04, currentTime + 0.1);
      gain.gain.setValueAtTime(0.04, currentTime + 1.8);
      gain.gain.exponentialRampToValueAtTime(0.001, currentTime + 2);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      osc.start(currentTime);
      osc.stop(currentTime + 2.1);
    } catch (e) {
      audioLog.warn('Dock leveler sound failed', e);
    }
  }

  getDiagnostics(): {
    activeNodes: number;
    contextState: AudioContextState | 'not-created';
  } {
    const objectNodeCount =
      Object.values(this.ambientNodes).filter(Boolean).length +
      Object.values(this.outdoorNodes).filter(Boolean).length;
    const mappedNodeCount =
      this.machineNodes.size +
      this.forkliftEngines.size +
      this.truckEngines.size +
      this.backupBeepers.size +
      this.conveyorNodes.size +
      this.spoutingNodes.size +
      this.hydraulicNodes.size;
    return {
      activeNodes: objectNodeCount + mappedNodeCount,
      contextState: this.audioContext?.state ?? 'not-created',
    };
  }

  // Stop all sounds
  stopAll() {
    this._initialized = false;
    this.soundPositions.clear();
    for (const timer of this.pendingTimeouts) {
      clearTimeout(timer);
    }
    this.pendingTimeouts.clear();
    this.stopMusic();
    this.stopAmbientSounds();
    this.stopOutdoorAmbient();
    this.stopNightAmbient();
    this.stopPASystem();
    this.stopPAVoice();
    this.stopRain(true);
    this.stopEmergencyStopAlarm();
    this.stopCompressorCycling();
    this.stopMetalClanks();
    this.machineNodes.forEach((_node, id) => {
      this.stopMachineSound(id);
    });
    this.forkliftEngines.forEach((_engine, id) => {
      this.stopForkliftEngine(id);
    });
    this.forkliftEngines.clear();
    [...this.hydraulicNodes.keys()].forEach((id) => this.stopHydraulic(id));
    this.truckEngines.forEach((_engine, id) => {
      this.stopTruckEngine(id);
    });
    this.backupBeepers.forEach((_beeper, id) => {
      this.stopBackupBeeper(id);
    });
    this.conveyorNodes.forEach((_node, id) => {
      this.stopConveyorSound(id);
    });
    this.spoutingNodes.forEach((_node, id) => {
      this.stopSpoutingSound(id);
    });
    this.musicListenersAbort?.abort();
    this.musicListenersAbort = null;
    if (this.musicProgressTimer) {
      clearInterval(this.musicProgressTimer);
      this.musicProgressTimer = null;
    }
    if (this.musicStallTimer) {
      clearInterval(this.musicStallTimer);
      this.musicStallTimer = null;
    }
    this.stopMusicDuckTimer();
    this.musicDuck = 1;
    this.musicDuckReleasedAt = null;
    this.musicAudio = null;
    if (this.audioContext) {
      const ctx = this.audioContext;
      this.resetClosedContext();
      if (ctx.state !== 'closed' && typeof ctx.close === 'function') {
        void Promise.resolve(ctx.close()).catch(() => undefined);
      }
    }
  }
}

export const audioManager = new AudioManager();
