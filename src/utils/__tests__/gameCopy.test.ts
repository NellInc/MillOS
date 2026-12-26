import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  GAME_COPY_FORMAT,
  GameCopyError,
  gameRecordKeys,
  keepPreviousSave,
  noGame,
  PREVIOUS_SAVE_ROOM_BYTES,
  readGameCopy,
  storedGame,
  swapGame,
  textChecksum,
  unreadRecords,
  writeGameCopy,
  type BrowserStorage,
} from '../gameCopy';
import {
  capturePhysicalSession,
  decodePhysicalSession,
  encodePhysicalSession,
} from '../physicalSession';
import { CURRENT_RELEASE_VERSION } from '../../config/releaseVersions';
import {
  LOADING_UNDO_KEY,
  PHYSICAL_SESSION_KEY,
  PREVIOUS_SAVE_KEY,
  replaceGame,
  SET_ASIDE_KEY,
  setAsideKeyFor,
  setAsideKeys,
  setPreviousAside,
  SHIFT_COMPANION_KEYS,
  shiftWritesBlocked,
  takeGameAway,
  undoUnfinishedLoad,
} from '../../stores/storage';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useKnowledgeStore } from '../../stores/knowledgeStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useProductionStore } from '../../stores/productionStore';
import { DEFAULT_CHARTER } from '../../chronicle/charter';
import {
  registerReplayParticipant,
  REQUIRED_REPLAY_PARTICIPANTS,
} from '../../simulation/workplaceReplayRuntime';

/** A browser's storage with a size limit and faults, over a plain map. */
function fakeStorage(initial: Record<string, string> = {}, limitChars = Infinity) {
  const held = new Map(Object.entries(initial));
  let writes = 0;
  const faults = { failWrite: -1, forGood: false };
  const step = () => {
    writes++;
    if (writes === faults.failWrite || (faults.forGood && writes >= faults.failWrite))
      throw new Error(`write ${writes} failed`);
  };
  const used = () => [...held].reduce((sum, [key, value]) => sum + key.length + value.length, 0);
  const storage: BrowserStorage = {
    get length() {
      return held.size;
    },
    key: (index) => [...held.keys()][index] ?? null,
    getItem: (key) => held.get(key) ?? null,
    setItem: (key, value) => {
      step();
      const grown = used() - (held.has(key) ? key.length + held.get(key)!.length : 0);
      if (grown + key.length + value.length > limitChars)
        throw new DOMException('Full', 'QuotaExceededError');
      held.set(key, value);
    },
    removeItem: (key) => {
      step();
      held.delete(key);
    },
  };
  return { storage, faults, held, writes: () => writes, all: () => Object.fromEntries(held) };
}

const copyText = () => writeGameCopy(encodePhysicalSession(capturePhysicalSession()));
const read = (text: string) => readGameCopy(text, decodePhysicalSession);
const refusal = (text: string): GameCopyError => {
  try {
    read(text);
  } catch (error) {
    if (error instanceof GameCopyError) return error;
    throw error;
  }
  throw new Error('The copy was accepted');
};
type File = Record<string, unknown> & {
  records: Record<
    string,
    { state: Record<string, never>; version: number } & Record<string, never>
  >;
};
/** Rewrite a copy and give it a checksum that fits, as a careful editor would. */
const rewritten = (text: string, change: (file: File) => void): string => {
  const { checksum: _old, ...file } = JSON.parse(text) as File & { checksum: string };
  change(file as File);
  const body = JSON.stringify(file);
  return `${body.slice(0, -1)},"checksum":"${textChecksum(body)}"}`;
};

let removeOwners: (() => void)[] = [];
beforeEach(() => {
  localStorage.clear();
  useMaterialFlowStore.getState().resetMaterialFlow();
  useOperationsCampaignStore.getState().resetCampaign();
  useGameSimulationStore.getState().resetGameState();
  useProductionStore.setState(useProductionStore.getInitialState(), true);
  useChronicleStore.setState(useChronicleStore.getInitialState(), true);
  useOperationsCampaignStore.getState().initializeCampaign();
  useMaterialFlowStore.getState().tickMaterialFlow(20, 1);
  removeOwners = REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
    registerReplayParticipant(id, { capture: () => ({ value: 17 }), restore: () => {} })
  );
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  removeOwners.forEach((remove) => remove());
  vi.restoreAllMocks();
});

describe('a copy of the game', () => {
  it('names its format, version and build, and reads back as every record', () => {
    useChronicleStore.getState().sign(DEFAULT_CHARTER, 21);
    const text = copyText();
    const file = JSON.parse(text) as Record<string, unknown>;
    expect(file).toMatchObject({ format: GAME_COPY_FORMAT, formatVersion: 1 });
    expect(file.version).toBe(CURRENT_RELEASE_VERSION);
    expect(typeof file.build).toBe('string');
    const copy = read(text);
    expect([...copy.records.keys()]).toEqual(gameRecordKeys());
    expect([...copy.records.keys()][0]).toBe(PHYSICAL_SESSION_KEY);
    expect(copy.chronicleShift).toBe(useChronicleStore.getState().chronicle.shift);
    const plant = decodePhysicalSession(copy.records.get(PHYSICAL_SESSION_KEY)!);
    expect(plant.material.machineBuffers).toEqual(useMaterialFlowStore.getState().machineBuffers);
    expect(plant.operations.orders).toEqual(useOperationsCampaignStore.getState().orders);
    const chronicle = JSON.parse(copy.records.get('millos-chronicle')!) as {
      state: { chronicle: unknown };
    };
    expect(chronicle.state.chronicle).toEqual(
      JSON.parse(JSON.stringify(useChronicleStore.getState().chronicle))
    );
  });

  it('counts no Chronicle shift before a charter is signed', () => {
    expect(read(copyText()).chronicleShift).toBeNull();
  });

  // Reading a chronicle unlocks its history notes: checking a file must not
  // unlock another game's notes in this one.
  it('changes nothing in the game now running while it is checked', () => {
    useChronicleStore.getState().sign(DEFAULT_CHARTER, 21);
    const withNotes = rewritten(copyText(), (file) => {
      (
        file.records['millos-chronicle'].state as unknown as {
          chronicle: { unlockedNotes: string[] };
        }
      ).chronicle.unlockedNotes = ['history-domesday-mills'];
    });
    useKnowledgeStore.setState({ unlockedEntries: new Set() });
    const stores = [
      useMaterialFlowStore,
      useOperationsCampaignStore,
      useChronicleStore,
      useKnowledgeStore,
      useGameSimulationStore,
      useProductionStore,
    ];
    const before = stores.map((store) => store.getState());
    const saved = { ...localStorage };
    const copy = read(withNotes);
    expect(copy.records.get('millos-chronicle')).toContain('history-domesday-mills');
    stores.forEach((store, i) => expect(store.getState()).toBe(before[i]));
    expect({ ...localStorage }).toEqual(saved);
  });
});

describe('a copy that is refused', () => {
  it('is one with a stock figure altered, whether or not its checksum was made to fit', () => {
    const text = copyText();
    const figure = /"initialInventoryKg":(\d+(?:\.\d+)?)/.exec(text)!;
    const altered = text.replace(figure[0], `"initialInventoryKg":${Number(figure[1]) + 5000}`);
    expect(altered).not.toBe(text);
    expect(refusal(altered).reason).toBe('damaged');
    // Every check on a reload runs here too: the mass no longer balances.
    expect(refusal(rewritten(altered, () => {})).reason).toBe('damaged');
  });

  it('is one that was cut off, at any point', () => {
    const text = copyText();
    for (const share of [0.01, 0.5, 0.999])
      expect(refusal(text.slice(0, Math.floor(text.length * share))).reason).toBe('damaged');
  });

  it('is a file that is no copy of a game', () => {
    for (const text of ['', 'hello', '[]', 'null', '{"name":"package"}'])
      expect(refusal(text).reason).toBe('notACopy');
  });

  it('is one this version cannot read, named by the version that wrote it', () => {
    const newer = rewritten(copyText(), (file) => {
      file.version = '9.9';
      (file.records[PHYSICAL_SESSION_KEY] as { version: number }).version = 99;
    });
    expect(refusal(newer)).toMatchObject({ reason: 'otherVersion', version: '9.9' });
    const newerFormat = rewritten(copyText(), (file) => {
      file.version = '9.9';
      file.formatVersion = 2;
    });
    expect(refusal(newerFormat)).toMatchObject({ reason: 'otherVersion', version: '9.9' });
    // A record of a later store version would be dropped without a word on a reload.
    const newerStore = rewritten(copyText(), (file) => {
      file.version = '9.9';
      file.records['millos-chronicle'].version = 50;
    });
    expect(refusal(newerStore).reason).toBe('otherVersion');
  });

  it('is one from an earlier version only when its records cannot be read', () => {
    const older = rewritten(copyText(), (file) => {
      file.version = '0.41';
      file.build = 'old';
    });
    expect(() => read(older)).not.toThrow();
  });

  it('is one with a record missing, blanked or of another name', () => {
    for (const change of [
      (file: File) => void delete file.records['millos-chronicle'],
      (file: File) => void delete file.records[PHYSICAL_SESSION_KEY],
      (file: File) => void ((file.records['millos-chronicle'].state as object) = {}),
      (file: File) => void ((file.records['millos-autonomous-operations'].state as object) = {}),
      (file: File) =>
        void ((file.records as Record<string, unknown>)['millos-ai-config'] = {
          state: {},
          version: 1,
        }),
    ])
      expect(refusal(rewritten(copyText(), change)).reason).toBe('damaged');
  });
});

/**
 * What a copy leaves out, and why: provider keys and settings, the money spent
 * on them, and everything about the device or the person's own preferences.
 */
const LEFT_OUT = [
  'millos-ai-config',
  'millos-byok-spend-v1',
  'millos-graphics',
  'millos-graphics-session-tier',
  'millos-adaptive-resolution',
  'millos-gpu-resources',
  'millos-gpu-settings',
  'millos-look',
  'millos-audio',
  'millos-music-live-lyrics',
  'millos-pa',
  'millos-locale',
  'millos-motion-preference',
  'millos-step-rhythm',
  // Whether this browser's player has been shown in once: theirs, not the game's.
  'millos-welcomed',
  'millos-ui',
  'millos-play-rhythm',
  // Playtest record and chart traces: neither is part of the game's state.
  'millos-chronicle-funnel',
  'millos-scada-trends',
  // The saves themselves.
  SET_ASIDE_KEY,
  PREVIOUS_SAVE_KEY,
  LOADING_UNDO_KEY,
];

describe('what a copy holds', () => {
  it('holds none of the records left out, whatever the browser keeps in them', () => {
    for (const key of LEFT_OUT) localStorage.setItem(key, `{"state":{"x":"MARK-${key}"}}`);
    localStorage.setItem('sk-elsewhere', 'MARK-elsewhere');
    const text = copyText();
    expect(text).not.toContain('MARK-');
    const { records } = JSON.parse(text) as File;
    expect(Object.keys(records).filter((key) => !gameRecordKeys().includes(key))).toEqual([]);
    for (const key of LEFT_OUT) expect(gameRecordKeys()).not.toContain(key);
    expect(text).not.toMatch(/api[-_]?key|userAgent|"locale"|sk-ant|Bearer/i);
  });

  // Working if a new saved record fails here until it is put in the copy or
  // named above as left out.
  it('knows every record the game saves', () => {
    const src = join(__dirname, '..', '..');
    const found = new Set<string>();
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__' && entry.name !== '0.10 Archive') walk(path);
          continue;
        }
        if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) continue;
        const text = readFileSync(path, 'utf8');
        if (/persist\(/.test(text))
          for (const [, key] of text.matchAll(/\bname: '(millos-[a-z0-9-]+)'/g)) found.add(key);
        if (/localStorage|safeJSONStorage/.test(text))
          for (const [, key] of text.matchAll(/[A-Z_]*KEY(?:: string)? = '(millos-[a-z0-9-]+)'/g))
            found.add(key);
      }
    };
    walk(src);
    expect(found.size).toBeGreaterThan(20);
    const known = new Set([...gameRecordKeys(), ...LEFT_OUT]);
    expect([...found].filter((key) => !known.has(key))).toEqual([]);
  });
});

// Another tab that has lost the save must stop writing all of a game's records,
// and a swap that stopped part way is undone from the same list, last write first.
it('lists every record of a game but the plant once, in the order they are written', () => {
  expect([PHYSICAL_SESSION_KEY, ...SHIFT_COMPANION_KEYS]).toEqual(gameRecordKeys());
});

describe('the game as the browser holds it', () => {
  const GAME = {
    // A save cut short, and one spaced by hand: neither is plain JSON of ours.
    [PHYSICAL_SESSION_KEY]: '{"version":2,"mater',
    'millos-safety': '{ "state": {}, "version": 2 }',
    'millos-chronicle': '{"state":{"b":1,"a":[2]},"version":1}',
  };

  it('goes back letter for letter, with the records it never wrote gone again', () => {
    const { storage } = fakeStorage({ ...GAME, 'millos-audio': 'loud' });
    const text = storedGame(storage);
    // No time in it, so the same game set aside twice is one text.
    expect(storedGame(storage)).toBe(text);
    const other = fakeStorage({
      'millos-chronicle': 'of another game',
      'millos-scada-setpoints': 'of another game',
      'millos-audio': 'quiet',
      [SET_ASIDE_KEY]: text,
      [LOADING_UNDO_KEY]: JSON.stringify({ aside: SET_ASIDE_KEY, made: true }),
    });
    expect(undoUnfinishedLoad(other.storage)).toBe(true);
    expect(other.all()).toEqual({ ...GAME, 'millos-audio': 'quiet' });
  });

  it('is read as any copy is, gaps and all, and refused when a record in it is spoiled', () => {
    const copy = read(copyText());
    const { storage } = fakeStorage(
      Object.fromEntries(
        [...copy.records].filter(
          (entry): entry is [string, string] => entry[1] !== null && entry[0] !== 'millos-safety'
        )
      )
    );
    const { records, ...where } = read(storedGame(storage));
    expect([...records]).toEqual([...new Map([...copy.records, ['millos-safety', null]])]);
    expect(where).toEqual({
      day: copy.day,
      hour: copy.hour,
      chronicleShift: copy.chronicleShift,
      whole: true,
    });
    // Spaced by hand: kept as its text, and read all the same.
    storage.setItem('millos-chronicle', ` ${storage.getItem('millos-chronicle')!}`);
    expect(read(storedGame(storage)).records).toEqual(records);
    storage.setItem('millos-chronicle', storage.getItem('millos-chronicle')!.slice(0, -9));
    expect(refusal(storedGame(storage)).reason).toBe('damaged');
  });
});

describe('the records that open blank in this build', () => {
  const held = () => {
    const { records } = JSON.parse(copyText()) as File;
    const texts = Object.entries(records).map(([key, value]) => [key, JSON.stringify(value)]);
    return Object.fromEntries([
      ...texts,
      ['millos-kept-chronicles', '{"state":{"kept":[]},"version":1}'],
    ]) as Record<string, string>;
  };
  const newer = (text: string) => JSON.stringify({ ...JSON.parse(text), version: 99 });

  it('are none in a game it saved, nor in a browser with no game', () => {
    expect(unreadRecords(fakeStorage(held()).storage)).toEqual([]);
    expect(unreadRecords(fakeStorage().storage)).toEqual([]);
  });

  it('are those cut short, blanked or written by a later version, but for the small ones', () => {
    const small = ['millos-workplace-demo-preference', 'millos-autonomous-narration'];
    const watched = gameRecordKeys().filter(
      (key) => key !== PHYSICAL_SESSION_KEY && key in held() && !small.includes(key)
    );
    expect(watched).toContain('millos-chronicle');
    expect(watched).toContain('millos-kept-chronicles');
    expect(watched).toHaveLength(7);
    for (const key of watched)
      for (const spoil of [(text: string) => text.slice(0, -9), newer, () => '{"version":1}']) {
        const spoiled = { ...held(), [key]: spoil(held()[key]) };
        expect(unreadRecords(fakeStorage(spoiled).storage), key).toEqual([key]);
      }
    const others = Object.fromEntries(small.map((key) => [key, 'not a record']));
    expect(unreadRecords(fakeStorage({ ...held(), ...others }).storage)).toEqual([]);
  });

  it('are none in the saves of the builds published before', () => {
    const { state } = (JSON.parse(copyText()) as File).records['millos-safety'];
    const early = {
      ...held(),
      // The archived v0.20 on this site keeps its safety record under the same key.
      'millos-safety': JSON.stringify({ state, version: 0 }),
      'millos-autonomous-operations': JSON.stringify({
        ...JSON.parse(held()['millos-autonomous-operations']),
        version: 2,
      }),
      'millos-autonomous-simulation': JSON.stringify({
        ...JSON.parse(held()['millos-autonomous-simulation']),
        version: 1,
      }),
    };
    expect(unreadRecords(fakeStorage(early).storage)).toEqual([]);
  });
});

describe('the keys of saves that are set aside', () => {
  it('give each save its own, and the same save its own again', () => {
    const { storage } = fakeStorage({ 'millos-audio': 'x' });
    expect(setAsideKeys(storage)).toEqual([]);
    for (const save of ['one', 'two', 'three', 'two'])
      storage.setItem(setAsideKeyFor(storage, save), save);
    const keys = setAsideKeys(storage);
    expect(keys).toEqual([SET_ASIDE_KEY, `${SET_ASIDE_KEY}-2`, `${SET_ASIDE_KEY}-3`]);
    expect(keys.map((key) => storage.getItem(key))).toEqual(['one', 'two', 'three']);
    storage.removeItem(SET_ASIDE_KEY);
    expect(setAsideKeyFor(storage, 'four')).toBe(SET_ASIDE_KEY);
    for (const other of ['-1', '-02', '-x', '-2.5', '2'])
      storage.setItem(SET_ASIDE_KEY + other, 'x');
    expect(setAsideKeys(storage)).toEqual(keys.slice(1));
  });
});

describe('putting a game in the place of another', () => {
  const OLD = {
    [PHYSICAL_SESSION_KEY]: '{"plant":"old"}',
    'millos-chronicle': '{"state":{"game":"old"},"version":1}',
    'millos-safety': '{"state":{"game":"old"},"version":2}',
  };
  const REST = { 'millos-audio': 'kept' };
  const BEFORE = { ...OLD, ...REST };
  const RECORDS = {
    [PHYSICAL_SESSION_KEY]: '{"plant":"new"}',
    'millos-chronicle': '{"state":{"game":"new"},"version":1}',
    'millos-scada-setpoints': '{"state":{"points":{}},"version":1}',
  };
  const NEW = new Map<string, string | null>([...noGame(), ...Object.entries(RECORDS)]);
  const AFTER = { ...RECORDS, ...REST };
  const old = storedGame(fakeStorage(OLD).storage);
  const KEPT = { ...AFTER, [SET_ASIDE_KEY]: old };
  const replace = (storage: BrowserStorage, keep: boolean) =>
    replaceGame(storage, storedGame(storage), NEW, keep);

  it('writes every record, removes those it has none of, and leaves the rest alone', () => {
    const { storage, all } = fakeStorage(BEFORE);
    replace(storage, false);
    expect(all()).toEqual(AFTER);
  });

  it('keeps the old game whole when asked, once however often it is replaced', () => {
    const { storage, all } = fakeStorage(BEFORE);
    replace(storage, true);
    expect(all()).toEqual(KEPT);
    for (const [key, value] of Object.entries(OLD)) storage.setItem(key, value);
    storage.removeItem('millos-scada-setpoints');
    // Not one this swap set aside, so it stays without being asked to.
    replace(storage, false);
    expect(all()).toEqual(KEPT);
  });

  it.each([false, true])(
    'leaves the old game as it was at any write that fails, or for the next load to put back (keep: %s)',
    (keep) => {
      const clean = fakeStorage(BEFORE);
      replace(clean.storage, keep);
      expect(clean.writes()).toBeGreaterThan(6);
      for (let failWrite = 1; failWrite <= clean.writes(); failWrite++)
        for (const forGood of [false, true]) {
          const { storage, faults, all } = fakeStorage(BEFORE);
          Object.assign(faults, { failWrite, forGood });
          const at = `write ${failWrite}, ${forGood ? 'and every one after' : 'once'}`;
          // The last one of a swap that keeps nothing only clears the old game away.
          if (!keep && failWrite === clean.writes()) {
            replace(storage, keep);
            expect(all(), at).toEqual(KEPT);
            continue;
          }
          expect(() => replace(storage, keep), at).toThrow(`write ${failWrite} failed`);
          if (forGood) {
            // As when the page goes: the marker waits for the next load.
            if (failWrite > 1) expect(undoUnfinishedLoad(storage), at).toBe(false);
            faults.forGood = false;
            faults.failWrite = -1;
          }
          expect(undoUnfinishedLoad(storage), at).toBe(true);
          expect(all(), at).toEqual(BEFORE);
        }
    }
  );

  it('is undone when another tab writes to the game meanwhile', () => {
    const { storage, all } = fakeStorage(BEFORE);
    const setItem = storage.setItem.bind(storage);
    storage.setItem = (key, value) => {
      setItem(key, value);
      if (key === 'millos-scada-setpoints') setItem('millos-chronicle', 'of the other tab');
    };
    expect(() => replace(storage, true)).toThrow('Record changed while loading');
    expect(all()).toEqual(BEFORE);
  });

  // The other tab's save clears the marker, since every record is its own again
  // (physicalSession.ts), before this swap finds out that it was not alone.
  it('is undone even when the other tab has cleared the marker', () => {
    const { storage, all } = fakeStorage(BEFORE);
    const setItem = storage.setItem.bind(storage);
    storage.setItem = (key, value) => {
      setItem(key, value);
      if (key !== 'millos-scada-setpoints') return;
      setItem('millos-chronicle', 'of the other tab');
      storage.removeItem(LOADING_UNDO_KEY);
    };
    expect(() => replace(storage, true)).toThrow('Record changed while loading');
    expect(all()).toEqual(BEFORE);
  });

  it.each([
    '{',
    '7',
    'null',
    '[["other-site","x"],[1,2],"y"]',
    '{"aside":"millos-audio","made":true}',
    `{"aside":"${SET_ASIDE_KEY}","made":true}`,
    `{"aside":"${SET_ASIDE_KEY}-2","made":true}`,
  ])('touches no record for a marker that names no game: %s', (marker) => {
    const held = { ...BEFORE, [`${SET_ASIDE_KEY}-2`]: 'no game' };
    const { storage, all } = fakeStorage({ ...held, [LOADING_UNDO_KEY]: marker });
    expect(undoUnfinishedLoad(storage)).toBe(true);
    expect(all()).toEqual(held);
  });

  // Last in this file: a swap that goes through stops this page's saves for good.
  it('stops this page from writing only once the other game is in place', () => {
    const { storage, faults, all } = fakeStorage(BEFORE);
    faults.failWrite = 3;
    expect(swapGame(storage, NEW, { keep: true, good: true })).toBe('no');
    expect(all()).toEqual(BEFORE);
    expect(shiftWritesBlocked()).toBe(false);
    expect(swapGame(storage, NEW, { keep: true, good: true })).toBe('done');
    expect(all()).toEqual(KEPT);
    expect(shiftWritesBlocked()).toBe(true);
    // Neither game is whole until the page loads again, so it must.
    const failing = fakeStorage(BEFORE);
    Object.assign(failing.faults, { failWrite: 4, forGood: true });
    expect(swapGame(failing.storage, NEW, { keep: true, good: true })).toBe('reload');
  });

  it('gives up a previous save for room only when the old game can be gone back to', () => {
    const swap = (previous: string, room: number, good: boolean) => {
      const start = { ...BEFORE, [PREVIOUS_SAVE_KEY]: previous };
      const used = Object.entries(start).reduce(
        (n, [key, value]) => n + key.length + value.length,
        0
      );
      const { storage, all } = fakeStorage(start, used + room);
      return [swapGame(storage, NEW, { keep: true, good }), all(), start] as const;
    };
    // Room for the marker and the new records, and not for the old game beside them.
    const room = 200;
    expect(old.length).toBeGreaterThan(room);
    const [given, after] = swap('P'.repeat(old.length + 100), room, true);
    expect([given, after]).toEqual(['done', KEPT]);
    for (const [previous, good] of [
      // A game that fails: its previous save may be the only way back there is.
      ['P'.repeat(old.length + 100), false],
      // Not room enough even so.
      ['P'.repeat(20), true],
    ] as const) {
      const [answer, all, start] = swap(previous, room, good);
      expect([answer, all]).toEqual(['no', start]);
    }
  });
});

describe('the previous good save', () => {
  it('is kept while the whole browser store stays inside its room, and dropped when it would not', () => {
    const { storage, all } = fakeStorage({ 'millos-chronicle': 'c' });
    expect(keepPreviousSave(storage, 'copy one')).toBe(true);
    expect(keepPreviousSave(storage, 'copy two')).toBe(true);
    expect(all()[PREVIOUS_SAVE_KEY]).toBe('copy two');
    expect(keepPreviousSave(storage, 'x'.repeat(PREVIOUS_SAVE_ROOM_BYTES / 2))).toBe(false);
    expect(all()).toEqual({ 'millos-chronicle': 'c' });
  });

  // Working if a page that dies between any two of its writes still has the save.
  it('is somewhere at every moment while it is set aside, room for both allowing', () => {
    for (const room of [Infinity, 60]) {
      const { storage, all } = fakeStorage({ [PREVIOUS_SAVE_KEY]: 'the last good save' }, room);
      const held: boolean[] = [];
      const watched = {
        getItem: storage.getItem,
        setItem: (key: string, value: string) => {
          storage.setItem(key, value);
          held.push(Object.values(all()).includes('the last good save'));
        },
        removeItem: (key: string) => {
          storage.removeItem(key);
          held.push(Object.values(all()).includes('the last good save'));
        },
      };
      setPreviousAside(watched);
      expect(all()).toEqual({ [SET_ASIDE_KEY]: 'the last good save' });
      expect(held).toEqual(room === Infinity ? [true, true] : [false, true]);
    }
  });

  it('goes aside as its game is taken away, all of that game or none of it at any write', () => {
    const start = {
      [PHYSICAL_SESSION_KEY]: '{"plant":"a long record"}',
      'millos-chronicle': '{"state":{},"version":1}',
      'millos-safety': '{"state":{},"version":2}',
      [PREVIOUS_SAVE_KEY]: 'the last good save',
      'millos-audio': 'kept',
    };
    const gone = { [SET_ASIDE_KEY]: 'the last good save', 'millos-audio': 'kept' };
    const used = Object.entries(start).reduce(
      (n, [key, value]) => n + key.length + value.length,
      0
    );
    const clean = fakeStorage(start, used);
    takeGameAway(clean.storage);
    expect(clean.all()).toEqual(gone);
    for (let failWrite = 1; failWrite <= clean.writes(); failWrite++) {
      // As when the page goes: this write and every one after it is lost.
      const { storage, faults, all } = fakeStorage(start, used);
      Object.assign(faults, { failWrite, forGood: true });
      expect(() => takeGameAway(storage), `write ${failWrite}`).toThrow();
      faults.forGood = false;
      faults.failWrite = -1;
      expect(undoUnfinishedLoad(storage)).toBe(true);
      expect(all(), `write ${failWrite}`).toEqual(failWrite === 1 ? start : gone);
    }
  });

  it('is dropped, not left stale, when the browser refuses it', () => {
    const { storage, faults, all } = fakeStorage({ [PREVIOUS_SAVE_KEY]: 'older' });
    faults.failWrite = 1;
    expect(keepPreviousSave(storage, 'copy')).toBe(false);
    expect(all()).toEqual({});
  });
});
