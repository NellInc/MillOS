import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Every test here opens the game as a browser does: fresh modules, the real
// localStorage under every store, and the scene's owners registering after the
// save has been read. Vitest otherwise keeps the stores in memory.
const startup = vi.hoisted(() => ({ ready: false, listeners: new Set<() => void>() }));
vi.mock('../startupReadiness', async (original) => ({
  ...(await original<typeof import('../startupReadiness')>()),
  getStartupSnapshot: () => ({ ready: startup.ready, opened: startup.ready }),
  subscribeStartup: (callback: () => void) => {
    startup.listeners.add(callback);
    return () => startup.listeners.delete(callback);
  },
}));

const PLANT = 'millos-physical-session';
const SET_ASIDE = 'millos-physical-session-set-aside';
const PREVIOUS = 'millos-previous-save';

/** Close a page the browser's way: the last save, then nothing more. */
let closePage: (() => void) | undefined;

type ClockStore = (typeof import('../../stores/gameSimulationStore'))['useGameSimulationStore'];

/** `asItOpens` runs on the page's own stores, before the save is read. */
async function openPage(
  asItOpens?: (clock: ClockStore, mill: { getState: () => unknown }[]) => void
) {
  closePage?.();
  startup.ready = false;
  vi.resetModules();
  const storage = await import('../../stores/storage');
  const { useMaterialFlowStore } = await import('../../stores/materialFlowStore');
  const { useQCLabStore } = await import('../../stores/qcLabStore');
  const { useOperationsCampaignStore } = await import('../../stores/operationsCampaignStore');
  const { useGameSimulationStore } = await import('../../stores/gameSimulationStore');
  const { useProductionStore } = await import('../../stores/productionStore');
  const { useChronicleStore } = await import('../../stores/chronicleStore');
  const { useUIStore } = await import('../../stores/uiStore');
  const { useSavedShiftStore } = await import('../../stores/savedShiftStore');
  const { fundOf } = await import('../../chronicle/engine');
  const { unifiedGameTick } = await import('../../systems/UnifiedGameTick');
  const replay = await import('../../simulation/workplaceReplayRuntime');
  const session = await import('../physicalSession');
  const savedGame = await import('../savedGame');
  const { storedGame } = await import('../gameCopy');
  asItOpens?.(useGameSimulationStore, [useMaterialFlowStore, useProductionStore, useQCLabStore]);
  const dispose = session.installPhysicalSession();
  const owners = replay.REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
    replay.registerReplayParticipant(id, { capture: () => ({ value: 17 }), restore: () => {} })
  );
  startup.ready = true;
  startup.listeners.forEach((listener) => listener());
  closePage = () => {
    closePage = undefined;
    window.dispatchEvent(new Event('pagehide'));
    dispose();
    owners.forEach((remove) => remove());
  };
  const holders = () => useGameSimulationStore.getState().clockHolds.map((h) => h.holder);
  /** What a player would call "my game", as plain values. */
  const game = () => {
    const { chronicle } = useChronicleStore.getState();
    const campaign = useOperationsCampaignStore.getState();
    const flow = useMaterialFlowStore.getState();
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return {
      chronicle: { status: chronicle.status, shift: chronicle.shift, fund: fundOf(chronicle) },
      orders: campaign.orders,
      revenue: campaign.economics.revenue,
      reports: campaign.reports.map((report) => report.id),
      stock: [...flow.machineBuffers].map(([id, buffer]) => [
        id,
        buffer.inputBuffer.map((lot) => [lot.type, lot.amount]),
        buffer.outputBuffer.map((lot) => [lot.type, lot.amount]),
      ]),
      shippedKg: flow.shippedKg,
      clock: [gameDay, gameTime],
    };
  };
  let ticks = 0;
  const play = (until: () => boolean) => {
    const from = ticks;
    while (!until()) {
      if (ticks - from > 20_000) throw new Error('The mill never got there');
      unifiedGameTick({
        deltaSeconds: 0.5,
        gameSpeed: useGameSimulationStore.getState().gameSpeed,
        gameTime: useGameSimulationStore.getState().gameTime,
        elapsedTime: ticks * 0.5,
        tickCount: ++ticks,
      });
    }
  };
  return {
    ...{ storage, session, savedGame, play, game, holders },
    chronicle: useChronicleStore,
    campaign: useOperationsCampaignStore,
    clock: useGameSimulationStore,
    production: useProductionStore,
    flow: useMaterialFlowStore,
    alerts: () => useUIStore.getState().alerts,
    alert: (id: string) => useUIStore.getState().alerts.find((a) => a.id === id),
    refused: () => useSavedShiftStore.getState().refused,
    savedShift: useSavedShiftStore,
    /** The whole game in the browser now, as it is set aside. */
    stored: () => storedGame(localStorage),
  };
}
type Page = Awaited<ReturnType<typeof openPage>>;

const elapsed = (page: Page) => page.campaign.getState().elapsedMinutes;
const saveNow = (page: Page) => page.savedShift.getState().saveNow!();
const playOn = (page: Page, minutes: number) => {
  page.clock.getState().setGameSpeed(120);
  const from = elapsed(page);
  page.play(() => elapsed(page) > from + minutes);
};
const closeShift = async (page: Page) => {
  page.clock.getState().setGameSpeed(120);
  const last = page.campaign.getState().reports.at(-1)?.id;
  page.play(() => page.campaign.getState().reports.at(-1)?.id !== last);
  // The save follows in the same microtask.
  await Promise.resolve();
};
/** Reload with the saved plant damaged, so the new page refuses it. */
const reloadUnreadable = async (): Promise<Page> => {
  closePage?.();
  localStorage.setItem(PLANT, corrupt(localStorage.getItem(PLANT)!));
  return openPage();
};
/** Every save that is set aside, by its key's number. */
const asides = () =>
  Object.fromEntries(
    Object.keys(localStorage)
      .filter((key) => key.startsWith(SET_ASIDE))
      .map((key) => [key.slice(SET_ASIDE.length + 1) || '1', localStorage.getItem(key)])
  );

const fixture = (...path: string[]) => readFileSync(join(__dirname, ...path), 'utf8');
/** A real game saved by the deployed build, mid-charter, played on to Chronicle shift 5. */
async function atShiftFive(): Promise<Page> {
  localStorage.setItem(
    PLANT,
    JSON.stringify({
      ...(JSON.parse(
        fixture('fixtures', 'physical-saves', '2026-11-09-bb193231-mid-charter.json')
      ) as object),
      participants: (
        await import('../../simulation/workplaceReplayRuntime')
      ).REQUIRED_REPLAY_PARTICIPANTS.map((id) => ({ id, value: { value: 17 } })),
    })
  );
  localStorage.setItem(
    'millos-chronicle',
    fixture(
      ...['..', '..', 'stores', '__tests__', 'fixtures', 'chronicle-saves'],
      '2026-11-09-bb193231-mid-charter.json'
    )
  );
  const page = await openPage();
  expect(page.holders()).toEqual([]);
  expect(page.chronicle.getState().chronicle.shift).toBe(4);
  page.chronicle.setState((s) => ({ chronicle: { ...s.chronicle, delegation: 2 } }));
  page.campaign.getState().acceptNextProgramme();
  page.clock.getState().setGameSpeed(120);
  page.play(() => page.chronicle.getState().chronicle.shift === 5);
  // A few minutes on, so the open shift holds work of its own.
  const { elapsedMinutes } = page.campaign.getState();
  page.play(() => page.campaign.getState().elapsedMinutes > elapsedMinutes + 5);
  await Promise.resolve();
  expect(page.campaign.getState().orders.some((order) => order.status !== 'fulfilled')).toBe(true);
  return page;
}
/** Break one field of a saved plant, as a build that cannot read it finds it. */
const corrupt = (raw: string): string => {
  const plant = JSON.parse(raw) as { material: { initialInventoryKg: unknown } };
  plant.material.initialInventoryKg = 'gone';
  return JSON.stringify(plant);
};

beforeEach(() => {
  vi.stubEnv('VITEST', '');
  vi.stubEnv('NODE_ENV', 'production');
  vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('offline')));
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
});
afterEach(() => {
  closePage?.();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('reopens a retried charter shift with exactly the same credit as an uninterrupted close', async () => {
  const start = await openPage();
  const { DEFAULT_CHARTER } = await import('../../chronicle/charter');
  start.chronicle.getState().sign(DEFAULT_CHARTER, 21);
  playOn(start, 2);
  start.clock.setState({ gameTime: 13.999 });
  closePage?.();
  const image = Object.entries(localStorage);
  expect(localStorage.getItem(PLANT)).toBeTruthy();

  const finish = async (fail: boolean) => {
    closePage?.();
    localStorage.clear();
    for (const [key, value] of image) localStorage.setItem(key, value);
    const page = await openPage();
    const { centralTick, TICK_PRIORITY } = await import('../../systems/CentralTickSystem');
    const { watchPlantFaults } = await import('../../systems/plantFaultWatch');
    const { unifiedGameTick } = await import('../../systems/UnifiedGameTick');
    const { useWorkplaceStore } = await import('../../stores/workplaceStore');
    const stop = watchPlantFaults();
    centralTick.register('unified-game-tick', unifiedGameTick, TICK_PRIORITY.CRITICAL);
    page.clock.getState().setGameSpeed(30);
    const step = (time: number) => centralTick.tick(time, page.clock.getState().gameTime, 30);
    try {
      step(0); // rebase after physical restore
      if (fail) {
        const work = vi.spyOn(useWorkplaceStore.getState(), 'tick').mockImplementationOnce(() => {
          throw new Error('rejected after Chronicle close');
        });
        step(0.5);
        work.mockRestore();
        expect(page.storage.shiftWritesBlocked()).toBe(true);
        expect(page.campaign.getState().reports).toHaveLength(0);
        expect(saveNow(page)).toBe(false);
      }
      step(fail ? 1 : 0.5);
      await Promise.resolve();
      expect(page.campaign.getState().reports).toHaveLength(1);
      expect(saveNow(page)).toBe(true);
    } finally {
      stop();
    }
    const next = await openPage();
    expect(next.refused()).toBeNull();
    return {
      game: next.game(),
      economics: next.campaign.getState().economics,
      manifests: next.campaign.getState().processedManifestIds,
      time: next.flow.getState().simulationTime,
      elapsed: elapsed(next),
    };
  };
  const uninterrupted = await finish(false);
  expect(await finish(true)).toEqual(uninterrupted);
}, 120_000);

describe('a saved plant this build cannot read', { timeout: 120_000 }, () => {
  it('is set aside on one press: the Chronicle, the orders and the money stay, and saving starts again', async () => {
    const played = await atShiftFive();
    const before = played.game();
    closePage?.();
    const unreadable = corrupt(localStorage.getItem(PLANT)!);
    localStorage.setItem(PLANT, unreadable);
    localStorage.removeItem(PREVIOUS);

    const refusing = await openPage();
    expect(refusing.holders()).toEqual(['restoreFailed']);
    expect(refusing.game().chronicle).toEqual(before.chronicle);
    expect(refusing.alert('physical-save-unavailable')?.message).toContain('Chronicle are safe');
    // Nothing is touched before the press.
    vi.advanceTimersByTime(15_000);
    expect(localStorage.getItem(PLANT)).toBe(unreadable);
    expect(localStorage.getItem(SET_ASIDE)).toBeNull();
    expect(refusing.refused()?.previous).toBeNull();

    const refused = refusing.stored();
    refusing.refused()!.setAside!();
    expect(refusing.holders()).toEqual([]);
    expect(refusing.refused()).toBeNull();
    expect(refusing.alert('physical-save-unavailable')).toBeUndefined();
    expect(refusing.alert('physical-save-set-aside')).toBeDefined();
    expect(refusing.storage.shiftWritesBlocked()).toBe(false);
    vi.advanceTimersByTime(10_000);
    // The whole game goes with it: the Chronicle and the orders play on from here.
    expect(localStorage.getItem(SET_ASIDE)).toBe(refused);
    expect(JSON.parse(refused)).toMatchObject({
      records: {
        [PLANT]: JSON.parse(unreadable) as object,
        'millos-chronicle': { state: { chronicle: { shift: before.chronicle.shift } } },
      },
    });
    const written = localStorage.getItem(PLANT)!;
    expect(written).not.toBe(unreadable);
    expect(() => refusing.session.decodePhysicalSession(written)).not.toThrow();
    expect(refusing.game()).toMatchObject({
      chronicle: before.chronicle,
      orders: before.orders,
      revenue: before.revenue,
    });
    // The Chronicle's own saves are not held back either.
    refusing.play(() => refusing.campaign.getState().elapsedMinutes > 0);
    const now = refusing.game();

    const next = await openPage();
    expect(next.holders()).toEqual([]);
    expect(next.game()).toEqual(now);
    expect(next.game().chronicle.shift).toBe(5);
    // This build still cannot read the save set aside, so it is not offered.
    expect(next.savedGame.readableSetAsides()).toEqual([]);
    expect(localStorage.getItem(SET_ASIDE)).toBe(refused);
  });

  it('comes back from Settings once a build can read it, in trade for the running mill', async () => {
    const played = await atShiftFive();
    const before = played.game();
    closePage?.();
    const good = played.stored();
    const refusing = await reloadUnreadable();
    refusing.refused()!.setAside!();
    // The later version that reads it again.
    localStorage.setItem(SET_ASIDE, good);

    const later = await openPage();
    const running = later.game();
    const [day, hour] = before.clock;
    // The last good save went aside beside it, as a whole game.
    const [save, beside] = later.savedGame.readableSetAsides();
    expect(save).toEqual({ key: SET_ASIDE, clock: { day, hour }, text: good });
    expect(beside.key).toBe(`${SET_ASIDE}-2`);
    expect(later.savedGame.saveThisMill()).toBe(true);
    const meanwhile = later.stored();
    expect(later.savedGame.bringBackSetAside(save)).toBe(true);
    expect(later.storage.shiftWritesBlocked()).toBe(true);

    const back = await openPage();
    expect(back.holders()).toEqual([]);
    expect(back.game()).toEqual(before);
    // The mill that ran meanwhile took its place, and can be brought back too.
    expect(back.savedGame.readableSetAsides()).toEqual([
      beside,
      {
        key: `${SET_ASIDE}-3`,
        clock: { day: running.clock[0], hour: running.clock[1] },
        text: meanwhile,
      },
    ]);
  });

  // Tab 1 brings a listed game back, and another game takes the key it leaves free.
  it('is the game that was listed, wherever it stands now, and no other', async () => {
    const page = await openPage();
    playOn(page, 30);
    expect(saveNow(page)).toBe(true);
    const listed = page.stored();
    playOn(page, 30);
    expect(saveNow(page)).toBe(true);
    const other = page.stored();
    playOn(page, 30);
    localStorage.setItem(SET_ASIDE, listed);
    const [save] = page.savedGame.readableSetAsides();
    localStorage.setItem(SET_ASIDE, other);
    const held = { ...localStorage };
    expect(page.savedGame.bringBackSetAside(save)).toBe(false);
    expect({ ...localStorage }).toEqual(held);
    expect(page.storage.shiftWritesBlocked()).toBe(false);
    localStorage.setItem(`${SET_ASIDE}-2`, listed);
    expect(page.savedGame.bringBackSetAside(save)).toBe(true);
    expect(page.stored()).toBe(listed);
    expect(asides()).toEqual({ 1: other, 3: expect.anything() });
  });

  it('stays set aside when this build leaves a small record of it out', async () => {
    const small = 'millos-workplace-demo-preference';
    localStorage.setItem(small, '{"state":{},"version":9}');
    const page = await openPage();
    playOn(page, 30);
    expect(saveNow(page)).toBe(true);
    expect(page.savedGame.wayBack()!.startAgain()).toBe(true);
    const aside = asides()[1];
    const later = await openPage();
    const [save] = later.savedGame.readableSetAsides();
    expect(later.savedGame.bringBackSetAside(save)).toBe(true);
    expect(localStorage.getItem(small)).toBeNull();
    // The build that wrote the record finds it there.
    expect(asides()[1]).toBe(aside);
    expect(aside).toContain(small);
  });

  it('keeps a place of its own, with the last good save beside it, however many follow', async () => {
    const page = await openPage();
    await closeShift(page);
    const kept = localStorage.getItem(PREVIOUS)!;
    const first = await reloadUnreadable();
    const one = first.stored();
    expect(first.refused()?.previous).not.toBeNull();
    first.refused()!.setAside!();
    expect(asides()).toEqual({ 1: one, 2: kept });
    expect(localStorage.getItem(PREVIOUS)).toBeNull();
    // The next shift to close writes a previous save of the new mill.
    await closeShift(first);
    expect(localStorage.getItem(PREVIOUS)).not.toBeNull();
    // One no build here can read goes aside as well: a later one may.
    localStorage.setItem(PREVIOUS, 'of a later build');
    const second = await reloadUnreadable();
    const two = second.stored();
    expect(second.refused()?.previous).toBeNull();
    second.refused()!.setAside!();
    expect(asides()).toEqual({ 1: one, 2: kept, 3: two, 4: 'of a later build' });
    expect(localStorage.getItem(PREVIOUS)).toBeNull();
    // The last good save is the only one this build reads.
    const on = second.clock.getState();
    const [only, ...none] = second.savedGame.readableSetAsides();
    expect(only).toMatchObject({ key: `${SET_ASIDE}-2`, text: kept });
    expect(none).toEqual([]);
    expect(second.savedGame.bringBackSetAside(only)).toBe(true);
    const old = second.savedGame.readCopy(kept);
    for (const [key, value] of old.records) expect(localStorage.getItem(key), key).toBe(value);
    expect(asides()).toEqual({ 1: one, 3: two, 4: 'of a later build', 5: expect.anything() });
    expect(second.savedGame.readCopy(asides()[5]!)).toMatchObject({
      day: on.gameDay,
      hour: on.gameTime,
    });
  });

  it('is kept, and so is the mill on screen, when another save comes back or a copy is loaded', async () => {
    const page = await openPage();
    playOn(page, 30);
    const copy = page.savedGame.copyThisGame()!;
    vi.advanceTimersByTime(5_000);
    const older = page.stored();
    const olderPlant = localStorage.getItem(PLANT);
    playOn(page, 30);
    localStorage.setItem(SET_ASIDE, older);
    let refusing = await reloadUnreadable();
    // "Play on without saving this mill".
    refusing.clock.getState().releaseNoticeHold('restoreFailed');
    playOn(refusing, 90);
    const { gameDay, gameTime } = refusing.clock.getState();
    let refused = refusing.stored();
    expect(refusing.savedGame.bringBackSetAside({ text: older })).toBe(true);
    expect(localStorage.getItem(PLANT)).toBe(olderPlant);
    expect(asides()).toEqual({ 2: refused, 3: expect.anything() });
    expect(refusing.savedGame.readCopy(asides()[3]!)).toMatchObject({
      day: gameDay,
      hour: gameTime,
    });

    localStorage.removeItem(`${SET_ASIDE}-2`);
    localStorage.removeItem(`${SET_ASIDE}-3`);
    refusing = await reloadUnreadable();
    refused = refusing.stored();
    expect(refusing.savedGame.loadCopy(refusing.savedGame.readCopy(copy))).toBe(true);
    expect(asides()).toEqual({ 1: refused });
  });

  // A tab whose save another took may not write, so what gives way is the other's.
  it('is another tab\u2019s game, kept whole, when a stale tab loads a copy', async () => {
    const page = await openPage();
    playOn(page, 30);
    const copy = page.savedGame.readCopy(page.savedGame.copyThisGame()!);
    expect(page.savedShift.getState().saveNow!()).toBe(true);
    const later = JSON.parse(localStorage.getItem(PLANT)!) as { game: { gameTime: number } };
    later.game.gameTime += 0.01;
    localStorage.setItem(PLANT, JSON.stringify(later));
    const theirs = page.stored();
    expect(page.savedGame.loadCopy(copy)).toBe(true);
    expect(asides()).toEqual({ 1: theirs });
    expect(localStorage.getItem(PLANT)).toBe(copy.records.get(PLANT));
  });

  it('leaves the mill the page opened with when it fails part way', async () => {
    const played = await openPage();
    playOn(played, 60);
    let stores: { getState: () => unknown }[] = [];
    let before: unknown[] = [];
    const opened = await openPage((clock, mill) => {
      stores = mill;
      before = mill.map((store) => store.getState());
      // The clock is held last, once every store has been written.
      const { holdClock } = clock.getState();
      clock.setState({
        holdClock: (holder) => {
          if (holder === 'restore') throw new Error('planted');
          holdClock(holder);
        },
      });
    });
    expect(opened.holders()).toEqual(['restoreFailed']);
    expect(stores).toHaveLength(3);
    stores.forEach((store, i) => expect(store.getState()).toBe(before[i]));
  });

  it('stays where it is when there is no room to set it aside, and says so', async () => {
    await atShiftFive();
    closePage?.();
    const unreadable = corrupt(localStorage.getItem(PLANT)!);
    localStorage.setItem(PLANT, unreadable);
    const page = await openPage();
    const write = localStorage.setItem.bind(localStorage);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === SET_ASIDE) throw new DOMException('Full', 'QuotaExceededError');
      write(key, value);
    });
    full.mockClear();
    const refused = page.stored();
    page.refused()!.setAside!();
    expect(full).toHaveBeenCalledWith(SET_ASIDE, refused);
    expect(localStorage.getItem(PLANT)).toBe(unreadable);
    expect(page.holders()).toEqual(['restoreFailed']);
    expect(page.refused()).not.toBeNull();
    expect(localStorage.getItem(PREVIOUS)).not.toBeNull();
    expect(page.alert('physical-save-aside-failed')?.title).toBe('Nothing was changed');
    // D-170: a browser with no room offers the game as a file instead.
    expect(page.refused()?.noRoom).toBe(true);
  });

  it('is left alone when another tab has replaced it meanwhile', async () => {
    await atShiftFive();
    closePage?.();
    const good = localStorage.getItem(PLANT)!;
    localStorage.setItem(PLANT, corrupt(good));
    const page = await openPage();
    const press = page.refused()!.setAside!;
    localStorage.setItem(PLANT, good);
    press();
    vi.advanceTimersByTime(10_000);
    expect(localStorage.getItem(PLANT)).toBe(good);
    expect(localStorage.getItem(SET_ASIDE)).toBeNull();
    expect(page.refused()).toBeNull();
    expect(page.alert('physical-save-other-tab')).toBeDefined();
  });
});

describe('the records of one game', { timeout: 120_000 }, () => {
  /** The minute each record in the browser stands at; the two must never part. */
  const minutes = () => {
    const at = <T>(key: string): T => JSON.parse(localStorage.getItem(key)!);
    const plant = at<{ operations: { elapsedMinutes: number } }>(PLANT);
    const campaign = at<{ state: { elapsedMinutes: number } }>('millos-autonomous-operations');
    return [plant.operations.elapsedMinutes, campaign.state.elapsedMinutes];
  };

  it('go into the browser together: a page that dies between two saves leaves one moment', async () => {
    const page = await atShiftFive();
    expect(saveNow(page)).toBe(true);
    const saved = page.stored();
    const [plant, campaign] = minutes();
    expect(campaign).toBe(plant);
    playOn(page, 60);
    // As it stands for the page that comes after a crash here.
    expect(page.stored()).toBe(saved);
    expect(saveNow(page)).toBe(true);
    expect(minutes()).toEqual([elapsed(page), elapsed(page)]);
    expect(elapsed(page)).toBeGreaterThan(plant + 60);
  });

  it('cold-opens one complete game after every individual autosave write', async () => {
    const page = await atShiftFive();
    expect(saveNow(page)).toBe(true);
    const before = page.stored();
    const oldMinute = elapsed(page);
    const oldDelegation = page.chronicle.getState().chronicle.delegation;
    playOn(page, 5);
    page.chronicle.setState(({ chronicle }) => ({ chronicle: { ...chronicle, delegation: 0 } }));
    const laboratory = fixture(
      '..',
      '..',
      'simulation',
      '__tests__',
      'fixtures',
      'workplace-saves',
      '2026-11-09-bb193231-live-demo-minute-70.json'
    );
    void page.storage.safeJSONStorage.setItem(
      'millos-workplace-laboratory',
      JSON.parse(laboratory)
    );
    const images: Record<string, string>[] = [];
    const capture = () =>
      images.push(
        Object.fromEntries(
          Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)!])
        )
      );
    const write = localStorage.setItem.bind(localStorage);
    const remove = localStorage.removeItem.bind(localStorage);
    const writes = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      write(key, value);
      capture();
    });
    const removes = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((key) => {
      remove(key);
      capture();
    });
    expect(saveNow(page)).toBe(true);
    writes.mockRestore();
    removes.mockRestore();
    const after = page.stored();
    const newMinute = elapsed(page);
    expect(newMinute).toBeGreaterThan(oldMinute);
    expect(oldDelegation).not.toBe(0);
    expect(images.length).toBeGreaterThan(2);
    for (const [i, image] of images.entries()) {
      closePage?.();
      localStorage.clear();
      for (const [name, text] of Object.entries(image)) write(name, text);
      const next = await openPage();
      const current = next.stored();
      const committed = current === after;
      expect(committed || current === before, 'mixed game after write ' + (i + 1)).toBe(true);
      expect(next.refused()).toBeNull();
      expect(elapsed(next)).toBe(committed ? newMinute : oldMinute);
      expect(next.chronicle.getState().chronicle.delegation).toBe(committed ? 0 : oldDelegation);
      const { useWorkplaceStore } = await import('../../stores/workplaceStore');
      expect(useWorkplaceStore.getState().workplace.members[0].earnedPay).toBeCloseTo(
        committed ? 21 : 0
      );
      expect(localStorage.getItem('millos-loading-undo')).toBeNull();
      if (i === images.length - 1) expect(committed).toBe(true);
    }
  });

  it('recovers a previous-version Workplace before migration even if recovery itself stops', async () => {
    const key = 'millos-workplace-laboratory';
    const old = JSON.stringify({
      ...JSON.parse(
        fixture(
          '..',
          '..',
          'simulation',
          '__tests__',
          'fixtures',
          'workplace-saves',
          '2026-11-09-bb193231-live-demo-minute-70.json'
        )
      ),
      version: 1,
    });
    // First save on this build died after writing a companion, before the first plant.
    const marker = JSON.stringify({ autosave: null, before: [[key, old]] });
    localStorage.setItem('millos-loading-undo', marker);
    localStorage.setItem(key, '{"state":{},"version":2}');
    const write = localStorage.setItem.bind(localStorage);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((name, text) => {
      if (name === key) throw new DOMException('Full', 'QuotaExceededError');
      write(name, text);
    });
    const blocked = await openPage();
    expect(saveNow(blocked)).toBe(false);
    expect(localStorage.getItem('millos-loading-undo')).toBe(marker);
    full.mockRestore();
    const next = await openPage();
    expect(next.refused()).toBeNull();
    const { useWorkplaceStore } = await import('../../stores/workplaceStore');
    expect(useWorkplaceStore.getState().workplace.members[0].earnedPay).toBeCloseTo(21);
    expect(saveNow(next)).toBe(true);
    expect(JSON.parse(localStorage.getItem(key)!).version).toBe(2);
    expect(localStorage.getItem('millos-loading-undo')).toBeNull();
  });

  it('refuses a paused ownership marker beyond the exact size limit before replacing anything', async () => {
    const page = await atShiftFive();
    page.clock.getState().setGameSpeed(0);
    const { registerReplayParticipant } = await import('../../simulation/workplaceReplayRuntime');
    let padding = '';
    const unregister = registerReplayParticipant('trucks', {
      capture: () => ({ padding }),
      restore: () => {},
    });
    const limit = page.session.MAX_SAVE_BYTES / 2;
    expect(saveNow(page)).toBe(true);
    padding = 'x'.repeat(limit - localStorage.getItem(PLANT)!.length);
    expect(saveNow(page)).toBe(true);
    const plant = localStorage.getItem(PLANT)!;
    expect(plant.length).toBe(limit);
    const before = page.stored();
    page.chronicle.setState(({ chronicle }) => ({ chronicle: { ...chronicle, delegation: 0 } }));
    expect(saveNow(page)).toBe(false);
    expect(page.stored() === before).toBe(true);
    unregister();
    const next = await openPage();
    expect(next.refused()).toBeNull();
    expect(next.chronicle.getState().chronicle.delegation).not.toBe(0);
  });

  it('all stay as they were when the browser refuses any one of them', async () => {
    const page = await atShiftFive();
    expect(saveNow(page)).toBe(true);
    const saved = page.stored();
    const previous = localStorage.getItem(PREVIOUS);
    const write = localStorage.setItem.bind(localStorage);
    for (const refused of [PLANT, 'millos-autonomous-operations', 'millos-chronicle']) {
      const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
        // Going back to what it held is no more than the browser had room for.
        if (key === refused && !saved.includes(value))
          throw new DOMException('Full', 'QuotaExceededError');
        write(key, value);
      });
      page.chronicle.setState(({ chronicle }) => {
        const { ledger } = chronicle;
        const fund = { ...ledger.fund, reinvestment: ledger.fund.reinvestment + 1 };
        return { chronicle: { ...chronicle, ledger: { ...ledger, fund } } };
      });
      playOn(page, 10);
      expect(saveNow(page), refused).toBe(false);
      expect(page.stored(), refused).toBe(saved);
      expect(localStorage.getItem(PREVIOUS), refused).toBe(previous);
      full.mockRestore();
    }
    expect(saveNow(page)).toBe(true);
    expect(minutes()).toEqual([elapsed(page), elapsed(page)]);
  });

  it('are never written over by a page the Back button brings back', async () => {
    const old = await atShiftFive();
    expect(saveNow(old)).toBe(true);
    const leave = closePage!;
    closePage = undefined;
    const newer = await openPage();
    await closeShift(newer);
    expect(newer.game().chronicle.shift).toBe(6);
    const saved = newer.stored();
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    // Every page listens on the one window here; only the old one was away.
    const back = (persisted: boolean) =>
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
    back(false);
    expect(reload).not.toHaveBeenCalled();
    old.chronicle.getState().seeNotes();
    playOn(old, 5);
    back(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(saveNow(old)).toBe(false);
    expect(newer.stored()).toBe(saved);
    expect(saveNow(newer)).toBe(true);
    leave();
    vi.unstubAllGlobals();
  });

  it.each([
    ['cut short', (text: string) => text.slice(0, -40)],
    ['of a later version', (text: string) => JSON.stringify({ ...JSON.parse(text), version: 9 })],
  ])(
    'hold a Chronicle %s, which stops the clock and is kept, not played over',
    async (_, spoil) => {
      const played = await atShiftFive();
      const { clock } = played.game();
      closePage?.();
      const spoiled = spoil(localStorage.getItem('millos-chronicle')!);
      localStorage.setItem('millos-chronicle', spoiled);
      const previous = localStorage.getItem(PREVIOUS);
      const page = await openPage();
      // The plant is back as it was; only the Chronicle opened blank.
      expect(page.game().clock).toEqual(clock);
      expect(page.game().chronicle.status).toBe('unsigned');
      expect(page.holders()).toContain('restoreFailed');
      expect(page.refused()).toMatchObject({ recordUnread: true });
      expect(page.refused()!.previous).not.toBeNull();
      expect(page.alert('physical-save-unavailable')?.message).toContain('could not be read');
      const kept = page.stored();
      // Played on unsaved: neither copy of the old Chronicle is touched.
      page.clock.getState().releaseNoticeHold('restoreFailed');
      await closeShift(page);
      vi.advanceTimersByTime(10_000);
      expect(page.stored()).toBe(kept);
      expect(localStorage.getItem('millos-chronicle')).toBe(spoiled);
      expect(localStorage.getItem(PREVIOUS)).toBe(previous);
      // Set aside whole, and this mill is saved from here on.
      page.refused()!.setAside!();
      expect(asides()).toEqual({ 1: kept, 2: previous });
      const next = await openPage();
      expect(next.holders()).toEqual([]);
      expect(next.game().chronicle.status).toBe('unsigned');
    }
  );

  it('that cannot be read go aside with a plant that cannot be, and stop no page after it', async () => {
    await atShiftFive();
    closePage?.();
    localStorage.setItem(PLANT, corrupt(localStorage.getItem(PLANT)!));
    localStorage.setItem(
      'millos-chronicle',
      localStorage.getItem('millos-chronicle')!.slice(0, -40)
    );
    const page = await openPage();
    expect(page.refused()).toMatchObject({ recordUnread: true });
    // Not the plant's own message, which calls the Chronicle safe.
    expect(page.alert('physical-save-unavailable')?.message).toContain('Part of the saved game');
    const kept = page.stored();
    page.refused()!.setAside!();
    expect(asides()[1]).toBe(kept);
    const next = await openPage();
    expect(next.holders()).toEqual([]);
    expect(next.game().clock).toEqual(page.game().clock);
  });

  it('gone from under an open page are said to be, and nothing is written in their place', async () => {
    const page = await openPage();
    await closeShift(page);
    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null, storageArea: localStorage }));
    expect(page.alert('physical-save-gone')).toMatchObject({ type: 'warning' });
    expect(page.alert('physical-save-other-tab')).toBeUndefined();
    playOn(page, 30);
    expect(saveNow(page)).toBe(false);
    expect(localStorage.getItem(PLANT)).toBeNull();
    // The one way to keep this mill.
    expect(page.savedGame.copyThisGame()).not.toBeNull();
  });

  it('stay on a page the Back button brings back when the browser holds none any more', async () => {
    const page = await openPage();
    await closeShift(page);
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    localStorage.clear();
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    expect(page.alert('physical-save-gone')).toBeDefined();
    expect(reload).not.toHaveBeenCalled();
    expect(page.savedGame.copyThisGame()).not.toBeNull();
    vi.unstubAllGlobals();
  });

  // The builds published up to December 2026 write their Chronicle at every change.
  it('are put right when a tab of an older build has written one beside this mill', async () => {
    const page = await atShiftFive();
    expect(saveNow(page)).toBe(true);
    const chronicle = () =>
      JSON.parse(localStorage.getItem('millos-chronicle')!) as {
        state: { chronicle: { ledger: { fund: { reinvestment: number } } } };
      };
    const theirs = chronicle();
    const { reinvestment } = theirs.state.chronicle.ledger.fund;
    expect(reinvestment).toBeTypeOf('number');
    theirs.state.chronicle.ledger.fund.reinvestment += 500;
    localStorage.setItem('millos-chronicle', JSON.stringify(theirs));
    playOn(page, 10);
    expect(saveNow(page)).toBe(true);
    expect(chronicle().state.chronicle.ledger.fund.reinvestment).toBe(reinvestment);
    expect(page.chronicle.getState().chronicle.ledger.fund.reinvestment).toBe(reinvestment);
  });

  // The plant's text says whose game the browser holds, and here both have the same.
  it('stand as the tab that is played left them when two hold one paused mill', async () => {
    await atShiftFive();
    const idle = await openPage();
    idle.clock.getState().setGameSpeed(0);
    expect(saveNow(idle)).toBe(true);
    closePage = undefined;
    const page = await openPage();
    page.clock.getState().setGameSpeed(0);
    expect(saveNow(page)).toBe(true);
    expect(saveNow(idle)).toBe(true);
    const paused = localStorage.getItem(PLANT)!;
    page.chronicle.setState((s) => ({ chronicle: { ...s.chronicle, delegation: 0 } }));
    const chosen = () =>
      (
        JSON.parse(localStorage.getItem('millos-chronicle')!) as {
          state: { chronicle: { delegation: number } };
        }
      ).state.chronicle.delegation;
    expect(saveNow(page)).toBe(true);
    expect(chosen()).toBe(0);
    expect(saveNow(idle)).toBe(false);
    expect(idle.alert('physical-save-other-tab')).toBeDefined();
    expect(chosen()).toBe(0);
    // Only a space more, and no other while there is nothing new to save.
    for (let i = 0; i < 2; i++) {
      expect(localStorage.getItem(PLANT)).toBe(`${paused} `);
      expect(saveNow(page)).toBe(true);
    }
    const next = await openPage();
    expect(next.refused()).toBeNull();
    expect(next.chronicle.getState().chronicle.delegation).toBe(0);
    expect(next.game().clock).toEqual(idle.game().clock);
  });

  it('are not wound back by the marker of a tab that died before it wrote one', async () => {
    const page = await atShiftFive();
    expect(saveNow(page)).toBe(true);
    const then = page.stored();
    localStorage.setItem(SET_ASIDE, then);
    localStorage.setItem('millos-loading-undo', JSON.stringify({ aside: SET_ASIDE, made: true }));
    playOn(page, 60);
    expect(saveNow(page)).toBe(true);
    const { clock, orders } = page.game();
    const next = await openPage();
    expect(next.game()).toMatchObject({ clock, orders });
    expect(asides()).toEqual({ 1: then });
  });
});

describe('the previous good save', { timeout: 120_000 }, () => {
  it('is taken as a shift closes, offered beside a refused save, and brings the whole game back', async () => {
    const played = await atShiftFive();
    const kept = localStorage.getItem(PREVIOUS);
    expect(kept).not.toBeNull();
    const taken = played.savedGame.readCopy(kept!);
    expect(taken.chronicleShift).toBe(5);
    played.play(() => played.chronicle.getState().chronicle.deliveries > 0);
    closePage?.();
    const unreadable = corrupt(localStorage.getItem(PLANT)!);
    localStorage.setItem(PLANT, unreadable);

    const refusing = await openPage();
    const previous = refusing.refused()?.previous;
    expect(previous?.clock).toEqual({ day: taken.day, hour: taken.hour });
    const refused = refusing.stored();
    previous!.load();
    expect(refusing.storage.shiftWritesBlocked()).toBe(true);
    // The page keeps ticking until it has gone; nothing it does is saved.
    vi.advanceTimersByTime(10_000);
    expect(localStorage.getItem(SET_ASIDE)).toBe(refused);

    const back = await openPage();
    expect(back.holders()).toEqual([]);
    expect(back.game().clock).toEqual([taken.day, taken.hour]);
    expect(back.game().chronicle).toMatchObject({ status: 'active', shift: 5 });
  });

  it('gives its room to the live save in a full browser', async () => {
    const page = await atShiftFive();
    expect(localStorage.getItem(PREVIOUS)).not.toBeNull();
    const write = localStorage.setItem.bind(localStorage);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (localStorage.getItem(PREVIOUS) !== null)
        throw new DOMException('Full', 'QuotaExceededError');
      write(key, value);
    });
    const before = localStorage.getItem(PLANT);
    page.play(() => page.campaign.getState().elapsedMinutes % 7 > 5);
    vi.advanceTimersByTime(5_000);
    expect(localStorage.getItem(PREVIOUS)).toBeNull();
    expect(localStorage.getItem(PLANT)).not.toBe(before);
    expect(page.alert('physical-autosave-skipped')).toBeUndefined();
  });

  it('keeps its place when its room does not help, and the page knows it is not saved', async () => {
    const page = await openPage();
    const saveNow = () => page.savedShift.getState().saveNow!();
    await closeShift(page);
    const kept = localStorage.getItem(PREVIOUS);
    expect(kept).not.toBeNull();
    expect(saveNow()).toBe(true);
    const write = localStorage.setItem.bind(localStorage);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === PLANT) throw new DOMException('Full', 'QuotaExceededError');
      write(key, value);
    });
    playOn(page, 10);
    expect(saveNow()).toBe(false);
    expect(localStorage.getItem(PREVIOUS)).toBe(kept);
    full.mockRestore();
    expect(saveNow()).toBe(true);
    // Another tab has the save now.
    localStorage.setItem(PLANT, corrupt(localStorage.getItem(PLANT)!));
    expect(saveNow()).toBe(false);
  });

  it('is never replaced by a save that cannot be read back, and the bell says so', async () => {
    const page = await openPage();
    await closeShift(page);
    const readable = localStorage.getItem(PREVIOUS)!;
    // The ledger drifts past what the reader allows: a fault in the game itself.
    const drift = (kg: number) => page.flow.setState((s) => ({ wasteKg: s.wasteKg + kg }));
    drift(0.02);
    await closeShift(page);
    expect(localStorage.getItem(PREVIOUS)).toBe(readable);
    expect(page.alert('physical-save-unread')?.message).toContain('cannot be read back');
    drift(-0.02);
    await closeShift(page);
    expect(localStorage.getItem(PREVIOUS)).not.toBe(readable);
    expect(page.alert('physical-save-unread')).toBeUndefined();
  });

  // The last good save can hold the same fault, so both ways out are always there.
  it('is the way back from a page that keeps failing, twice, and a new game leaves it all behind', async () => {
    let page = await openPage();
    await closeShift(page);
    const previous = localStorage.getItem(PREVIOUS)!;
    const { day, hour } = page.savedGame.readCopy(previous);
    playOn(page, 60);
    expect(page.savedShift.getState().saveNow!()).toBe(true);
    const failing = page.stored();
    for (let press = 0; press < 2; press++) {
      const way = page.savedGame.wayBack()!;
      expect(way.previous?.clock).toEqual({ day, hour });
      expect(way.previous!.take()).toBe(true);
      expect(asides()[1]).toBe(failing);
      expect(localStorage.getItem(PREVIOUS)).toBe(previous);
      page = await openPage();
      expect(page.game().clock).toEqual([day, hour]);
    }
    expect(page.savedGame.wayBack()!.startAgain()).toBe(true);
    // Not one record of the old game is left for the new one to read.
    const { gameRecordKeys } = await import('../gameCopy');
    for (const key of gameRecordKeys()) expect(localStorage.getItem(key), key).toBeNull();
    const held = Object.values(asides());
    expect(held).toContain(failing);
    expect(held).toContain(previous);
    expect(localStorage.getItem(PREVIOUS)).toBeNull();
    page = await openPage();
    expect(page.holders()).toEqual([]);
    expect(page.flow.getState().shippedKg).toBe(0);
    expect(page.game().reports).toEqual([]);
    expect(Object.values(asides())).toEqual(held);
  });

  it('stays, with the failing game, in a full browser, which offers that game as a file', async () => {
    const page = await atShiftFive();
    expect(page.savedShift.getState().saveNow!()).toBe(true);
    const failing = page.stored();
    const previous = localStorage.getItem(PREVIOUS);
    const held = { ...localStorage };
    const write = localStorage.setItem.bind(localStorage);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === SET_ASIDE && localStorage.getItem(PREVIOUS) !== null)
        throw new DOMException('Full', 'QuotaExceededError');
      write(key, value);
    });
    const way = page.savedGame.wayBack()!;
    expect(way.previous!.take()).toBe(false);
    expect(way.startAgain()).toBe(false);
    expect({ ...localStorage }).toEqual(held);
    expect(page.storage.shiftWritesBlocked()).toBe(false);
    expect(way.copy()).toBe(failing);
    // The page goes after the first few records of the old game are out.
    let removals = 0;
    const remove = localStorage.removeItem.bind(localStorage);
    const dying = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((key) => {
      if (++removals > 3) throw new Error('The page is gone');
      remove(key);
    });
    expect(() => way.startWithout()).toThrow('The page is gone');
    dying.mockRestore();
    full.mockRestore();
    await openPage();
    expect(asides()).toEqual({ 1: previous });
    const fresh = await openPage();
    expect(fresh.game().chronicle.status).toBe('unsigned');
    // The file loads as any copy does.
    expect(fresh.savedGame.loadCopy(fresh.savedGame.readCopy(failing))).toBe(true);
    expect((await openPage()).game().chronicle.shift).toBe(5);
  });

  it('is left for the mill on screen, not the last one stored, when its saves fail', async () => {
    const page = await atShiftFive();
    expect(page.savedShift.getState().saveNow!()).toBe(true);
    const write = localStorage.setItem.bind(localStorage);
    let full = true;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      // Going back to what it held is no more than the browser had room for.
      if (key !== PREVIOUS && (full || (key === PLANT && value.length > 100)))
        throw new DOMException('Full', 'QuotaExceededError');
      write(key, value);
    });
    playOn(page, 60);
    const { clock } = page.game();
    const standsAt = (text: string | null) => {
      const { day, hour } = page.savedGame.readCopy(text!);
      return [day, hour];
    };
    const way = page.savedGame.wayBack(true)!;
    expect(way.losing()).toBe(false);
    const held = { ...localStorage };
    expect(held[PREVIOUS]).toBeDefined();
    expect(way.startAgain()).toBe(false);
    expect(way.previous!.take()).toBe(false);
    expect({ ...localStorage }).toEqual(held);
    expect(standsAt(way.copy())).toEqual(clock);
    // A failed page's mill is not to be trusted; there the stored one goes.
    expect(standsAt(page.savedGame.wayBack()!.copy())).not.toEqual(clock);
    // Room for a second game, though this one's own record is still refused.
    full = false;
    expect(way.startAgain()).toBe(true);
    expect(standsAt(asides()[1])).toEqual(clock);
    expect(asides()[2]).toBe(held[PREVIOUS]);
    expect(Object.keys(asides())).toHaveLength(2);
    vi.restoreAllMocks();
    const fresh = await openPage();
    expect(fresh.savedGame.bringBackSetAside({ text: asides()[1]! })).toBe(true);
    expect((await openPage()).game().clock).toEqual(clock);
  });

  // The press takes the other tab's game with it, so that one needs a file as well.
  it('is put in a file, and then the game another tab has saved since, before either goes', async () => {
    const one = await atShiftFive();
    expect(saveNow(one)).toBe(true);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    playOn(one, 60);
    const way = one.savedGame.wayBack(true)!;
    const later = JSON.parse(localStorage.getItem(PLANT)!) as { game: { gameTime: number } };
    later.game.gameTime += 0.01;
    vi.mocked(Storage.prototype.setItem).mockRestore();
    localStorage.setItem(PLANT, JSON.stringify(later));
    const theirs = one.stored();
    const { day, hour } = one.savedGame.readCopy(way.copy());
    expect([day, hour]).toEqual(one.game().clock);
    expect(way.startWithout()).toBe(false);
    expect(one.stored()).toBe(theirs);
    expect(way.copy()).toBe(theirs);
    expect(way.startWithout()).toBe(true);
    expect(localStorage.getItem(PLANT)).toBeNull();
  });

  it('is said to lose what came after it when the mill on screen cannot be copied', async () => {
    const page = await openPage();
    await closeShift(page);
    const way = page.savedGame.wayBack(true)!;
    expect(way.losing()).toBe(false);
    const stored = page.stored();
    playOn(page, 30);
    // The ledger drifts past what the reader allows, and the browser is full.
    page.flow.setState((s) => ({ wasteKg: s.wasteKg + 0.02 }));
    const write = localStorage.setItem.bind(localStorage);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === PLANT && value.length > 100) throw new DOMException('Full', 'QuotaExceededError');
      write(key, value);
    });
    expect(way.losing()).toBe(true);
    expect(way.startAgain()).toBe(true);
    expect(asides()[1]).toBe(stored);
  });

  it('is not left behind when another tab has played on since the file was made', async () => {
    const one = await atShiftFive();
    expect(one.savedShift.getState().saveNow!()).toBe(true);
    const way = one.savedGame.wayBack()!;
    const file = way.copy();
    closePage = undefined;
    const two = await openPage();
    playOn(two, 60);
    expect(two.savedShift.getState().saveNow!()).toBe(true);
    const newer = two.stored();
    expect(newer).not.toBe(file);
    expect(way.startWithout()).toBe(false);
    expect(two.stored()).toBe(newer);
    expect(one.storage.shiftWritesBlocked()).toBe(true);
    // With the file made again it is in one, and the browser can let it go.
    expect(way.copy()).toBe(newer);
    expect(way.startWithout()).toBe(true);
    expect(localStorage.getItem(PLANT)).toBeNull();
  });

  it('asks for no other file, and sets nothing aside, once another tab has taken it away', async () => {
    const page = await openPage();
    playOn(page, 30);
    expect(saveNow(page)).toBe(true);
    const way = page.savedGame.wayBack()!;
    way.copy();
    localStorage.clear();
    expect(way.startAgain()).toBe(true);
    expect({ ...localStorage }).toEqual({});
    expect(way.startWithout()).toBe(true);
    expect({ ...localStorage }).toEqual({});
  });

  it('is no way back where no game is kept', async () => {
    const page = await openPage();
    localStorage.clear();
    expect(page.savedGame.wayBack()).toBeNull();
  });
});

describe('a copy saved to a file', { timeout: 120_000 }, () => {
  it('is a JSON file named by its time', async () => {
    const { savedGame } = await openPage();
    const create = vi.fn((_blob: Blob) => 'blob:game');
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    savedGame.downloadCopy('the game');
    expect(click).toHaveBeenCalledTimes(1);
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toMatch(
      /^millos-game-[\dT-]+\.json$/
    );
    expect(create.mock.calls[0][0].type).toBe('application/json');
  });

  it('brings the game back in an empty browser: shift, fund, open orders and stock', async () => {
    const played = await atShiftFive();
    const before = played.game();
    const text = played.savedGame.copyThisGame();
    expect(text).not.toBeNull();
    closePage?.();
    localStorage.clear();

    const empty = await openPage();
    expect(empty.game().chronicle.status).toBe('unsigned');
    expect(empty.savedGame.loadCopy(empty.savedGame.readCopy(text!))).toBe(true);
    const loaded = await openPage();
    expect(loaded.holders()).toEqual([]);
    expect(loaded.alerts().filter((a) => a.id.startsWith('physical-'))).toEqual([]);
    expect(loaded.game()).toEqual(before);
    expect(loaded.game().chronicle.shift).toBe(5);
    expect(loaded.game().orders.some((order) => order.status !== 'fulfilled')).toBe(true);
    // And the game goes on from there.
    const { elapsedMinutes } = loaded.campaign.getState();
    loaded.play(() => loaded.campaign.getState().elapsedMinutes > elapsedMinutes + 10);
    vi.advanceTimersByTime(5_000);
    expect(loaded.alert('physical-autosave-skipped')).toBeUndefined();
  });

  it('is made, and the previous save kept, beside small records a later build wrote', async () => {
    const small = [
      'millos-workplace-demo-preference',
      'millos-autonomous-narration',
      'millos-scada-setpoints',
      'millos-scada-dispositions',
    ];
    for (const key of small) localStorage.setItem(key, '{"state":{},"version":9}');
    const page = await openPage();
    expect(page.refused()).toBeNull();
    await closeShift(page);
    expect(localStorage.getItem(PREVIOUS)).not.toBeNull();
    expect(page.alert('physical-save-unread')).toBeUndefined();
    const { records } = page.savedGame.readCopy(page.savedGame.copyThisGame()!);
    for (const key of small) expect(records.get(key), key).toBeNull();
    // The later build that wrote them can still read them in the game set aside.
    expect(page.savedGame.wayBack()!.startAgain()).toBe(true);
    expect(page.savedGame.readableSetAsides()).toHaveLength(2);
    for (const key of small) expect(asides()[1]).toContain(key);
  });

  it('is refused with one stock figure altered, and the game now running is untouched', async () => {
    const page = await atShiftFive();
    const text = page.savedGame.copyThisGame()!;
    const amount = /"amount":(\d+\.\d+)/.exec(text)!;
    const altered = text.replace(amount[0], `"amount":${Number(amount[1]) + 1000}`);
    const game = page.game();
    const held = { ...localStorage };
    expect(() => page.savedGame.readCopy(altered)).toThrow('Game copy refused: damaged');
    expect(page.game()).toEqual(game);
    expect({ ...localStorage }).toEqual(held);
    expect(page.storage.shiftWritesBlocked()).toBe(false);
  });

  // This mill's own save is the first, then the marker, the old game aside, and the copy.
  it.each([2, 3, 4, 5])(
    'leaves the old game whole when storage throws at write %i of loading one',
    async (nth) => {
      const page = await atShiftFive();
      const text = page.savedGame.copyThisGame()!;
      page.play(() => page.campaign.getState().elapsedMinutes % 9 > 7);
      const copy = page.savedGame.readCopy(text);
      // With one, the load gives its room up and tries again.
      localStorage.removeItem(PREVIOUS);
      expect(page.savedShift.getState().saveNow!()).toBe(true);
      const held = { ...localStorage };
      const write = localStorage.setItem.bind(localStorage);
      let writes = 0;
      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
        if (++writes === nth) throw new DOMException('Full', 'QuotaExceededError');
        write(key, value);
      });
      expect(page.savedGame.loadCopy(copy)).toBe(false);
      expect(writes).toBeGreaterThanOrEqual(nth);
      spy.mockRestore();
      expect({ ...localStorage }).toEqual(held);
      // Play and saving go on.
      expect(page.storage.shiftWritesBlocked()).toBe(false);
      const game = page.game();
      const next = await openPage();
      expect(next.game()).toEqual(game);
    }
  );

  it('leaves the old game whole in a browser with no room for a second one beside it', async () => {
    const page = await atShiftFive();
    const copy = page.savedGame.readCopy(page.savedGame.copyThisGame()!);
    expect(page.savedShift.getState().saveNow!()).toBe(true);
    const held = { ...localStorage };
    expect(held[PREVIOUS]).toBeDefined();
    const write = localStorage.setItem.bind(localStorage);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === SET_ASIDE) throw new DOMException('Full', 'QuotaExceededError');
      write(key, value);
    });
    expect(page.savedGame.loadCopy(copy)).toBe(false);
    expect({ ...localStorage }).toEqual(held);
    expect(page.storage.shiftWritesBlocked()).toBe(false);
  });

  // A page that dies half way through leaves the old game aside, and a marker.
  it('is undone at the next load when the page went half way through', async () => {
    const page = await atShiftFive();
    const game = page.game();
    closePage?.();
    localStorage.setItem(SET_ASIDE, page.stored());
    localStorage.setItem('millos-loading-undo', JSON.stringify({ aside: SET_ASIDE, made: true }));
    localStorage.setItem(PLANT, 'half a copy');
    localStorage.setItem('millos-chronicle', '{"state":{},"version":1}');
    const next = await openPage();
    expect(next.holders()).toEqual([]);
    expect(next.game()).toEqual(game);
    expect(localStorage.getItem('millos-loading-undo')).toBeNull();
    expect(asides()).toEqual({});
  });

  it('cannot be taken while the save on this browser is refused', async () => {
    await atShiftFive();
    closePage?.();
    localStorage.setItem(PLANT, corrupt(localStorage.getItem(PLANT)!));
    const page = await openPage();
    expect(page.savedGame.copyThisGame()).toBeNull();
  });
});

describe('the shift reviews', { timeout: 120_000 }, () => {
  it('are all twelve still there after a reload, and in a copy loaded elsewhere', async () => {
    const page = await atShiftFive();
    const last = page.campaign.getState().reports.at(-1)!;
    // Twelve closed shifts, the newest being the real one.
    page.campaign.setState({
      reports: Array.from({ length: 12 }, (_, i) =>
        i === 11 ? last : { ...last, id: `period-report-${String(i).padStart(4, '0')}` }
      ),
    });
    const ids = page.game().reports;
    expect(ids).toHaveLength(12);
    await Promise.resolve();
    const next = await openPage();
    expect(next.game().reports).toEqual(ids);
    const text = next.savedGame.copyThisGame()!;
    closePage?.();
    localStorage.clear();
    const empty = await openPage();
    expect(empty.savedGame.loadCopy(empty.savedGame.readCopy(text))).toBe(true);
    expect((await openPage()).game().reports).toEqual(ids);
  });

  it('take only the reviews before the save, and only from the same plant', async () => {
    const { session, campaign } = await atShiftFive();
    const report = campaign.getState().reports.at(-1)!;
    const closed = Array.from({ length: 13 }, (_, n) => ({
      ...report,
      id: `period-report-${String(n).padStart(4, '0')}`,
      endedAtMinute: 240 + n * 480,
    }));
    const [a, b, c] = closed as [typeof report, typeof report, typeof report];
    const kept = (reports: (typeof report)[], lastMaterialSessionId = 'this mill') => ({
      reports,
      lastMaterialSessionId,
    });
    const restored = (saved: (typeof report)[], held: ReturnType<typeof kept>) =>
      session.withOlderReports(kept(saved), held);
    expect(restored([b, c], kept([a, b]))).toEqual([a, b, c]);
    // The plant's own record tells the time: a review it has not reached stays out.
    expect(restored([b], kept([a, b, c]))).toEqual([a, b]);
    expect(restored([], kept([a, b]))).toEqual([]);
    expect(restored([b, c], kept([]))).toEqual([b, c]);
    expect(restored([b, c], kept([a, { ...b, endedAtMinute: 7 }]))).toEqual([b, c]);
    // Every game counts its reports from one and closes its shifts at the same hours.
    expect(restored([b, c], kept([a, b], 'another mill'))).toEqual([b, c]);
    // The campaign's record a shift behind the plant's: still no more than it keeps.
    expect(restored(closed.slice(7), kept(closed.slice(0, 12)))).toEqual(closed.slice(1));
  });
});
