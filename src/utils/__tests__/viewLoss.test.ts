import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MeshBasicMaterial } from 'three';

const page = vi.hoisted(() => ({ opened: true, benchmark: false }));
vi.mock('../startupReadiness', async (original) => ({
  ...(await original<typeof import('../startupReadiness')>()),
  getStartupSnapshot: () => ({ opened: page.opened, ready: false }),
}));
vi.mock('../../runtime/runtimeMode', async (original) => ({
  ...(await original<typeof import('../../runtime/runtimeMode')>()),
  isBenchmarkRuntime: () => page.benchmark,
}));

import { VIEW_RELOADS, VIEW_RELOAD_WINDOW_MS, VIEW_RETURN_MS, watchView } from '../viewLoss';
import { gpuResourceManager } from '../GPUResourceManager';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { usePageTrouble } from '../../stores/pageTroubleStore';
import { useSavedShiftStore } from '../../stores/savedShiftStore';
import { selectClockHolder, useGameSimulationStore } from '../../stores/gameSimulationStore';

const holder = () => selectClockHolder(useGameSimulationStore.getState());
const trouble = () => usePageTrouble.getState().trouble;
const lose = (canvas: HTMLCanvasElement) => {
  const event = new Event('webglcontextlost', { cancelable: true });
  canvas.dispatchEvent(event);
  return event;
};
const giveBack = (canvas: HTMLCanvasElement) =>
  canvas.dispatchEvent(new Event('webglcontextrestored'));

describe('a 3D view the browser drops', () => {
  let canvas: HTMLCanvasElement;
  let reload: ReturnType<typeof vi.fn<() => void>>;
  let stop: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    useGraphicsStore.getState().setGraphicsQuality('medium');
    page.opened = true;
    page.benchmark = false;
    usePageTrouble.setState({ trouble: null });
    useGameSimulationStore.getState().setGameSpeed(60);
    canvas = document.body.appendChild(document.createElement('canvas'));
    reload = vi.fn<() => void>();
    stop = watchView(canvas, reload);
  });
  afterEach(() => {
    stop();
    useSavedShiftStore.setState({ saveNow: null });
    canvas.remove();
    gpuResourceManager.disposeAll();
    vi.useRealTimers();
  });

  it('stops the clock at once and shows the card when the view has not come back in time', () => {
    // Prevented, or the browser never offers the view back.
    expect(lose(canvas).defaultPrevented).toBe(true);
    expect(holder()).toBe('viewLost');
    vi.advanceTimersByTime(VIEW_RETURN_MS - 1);
    expect(trouble()).toBeNull();
    vi.advanceTimersByTime(1);
    expect(trouble()).toBe('viewLost');
    expect(reload).not.toHaveBeenCalled();
  });

  it('returned in time: lets the clock go and reloads, with no card', () => {
    lose(canvas);
    vi.advanceTimersByTime(1000);
    giveBack(canvas);
    expect(reload).toHaveBeenCalledOnce();
    expect(holder()).toBeNull();
    expect(useGameSimulationStore.getState().gameSpeed).toBe(60);
    vi.advanceTimersByTime(VIEW_RETURN_MS);
    expect(trouble()).toBeNull();
  });

  it('returned late: takes the card down, lets the clock go and reloads', () => {
    lose(canvas);
    vi.advanceTimersByTime(VIEW_RETURN_MS * 10);
    expect(trouble()).toBe('viewLost');
    giveBack(canvas);
    expect(trouble()).toBeNull();
    expect(holder()).toBeNull();
    expect(reload).toHaveBeenCalledOnce();
  });

  // The shared materials registered on High stay registered after a change to
  // Medium, and a reload used to wait for that list to be empty.
  it('reloads after a switch from High to Medium, with High’s materials still tracked', () => {
    gpuResourceManager.register('material', new MeshBasicMaterial(), 'shared-machine-body', {
      priority: 'critical',
    });
    expect(gpuResourceManager.getMemoryUsage().total.count).toBeGreaterThan(0);
    lose(canvas);
    giveBack(canvas);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('ignores a canvas React Three Fiber has taken off the page', () => {
    canvas.remove();
    lose(canvas);
    expect(holder()).toBeNull();
    vi.advanceTimersByTime(VIEW_RETURN_MS);
    expect(trouble()).toBeNull();
    giveBack(canvas);
    expect(reload).not.toHaveBeenCalled();
  });

  it('lets go when the lost canvas is removed or replaced before the card is due', () => {
    lose(canvas);
    canvas.remove();
    vi.advanceTimersByTime(VIEW_RETURN_MS);
    expect(trouble()).toBeNull();
    expect(holder()).toBeNull();

    document.body.append(canvas);
    lose(canvas);
    vi.advanceTimersByTime(VIEW_RETURN_MS);
    stop();
    expect(trouble()).toBeNull();
    expect(holder()).toBeNull();
    lose(canvas);
    expect(holder()).toBeNull();
  });

  it('keeps the player’s own pause under the hold', () => {
    useGameSimulationStore.getState().holdClock('shortcut');
    lose(canvas);
    giveBack(canvas);
    expect(holder()).toBe('shortcut');
  });

  // Each reload is a new page, but one tab: the count has to outlive the page.
  const dropAndReturn = () => {
    lose(canvas);
    giveBack(canvas);
  };

  it('asks instead of reloading once the view has gone again and again, and holds the clock', () => {
    for (let i = 0; i < VIEW_RELOADS; i += 1) dropAndReturn();
    expect(reload).toHaveBeenCalledTimes(VIEW_RELOADS);
    expect(trouble()).toBeNull();
    dropAndReturn();
    expect(reload).toHaveBeenCalledTimes(VIEW_RELOADS);
    expect(trouble()).toBe('viewUnsteady');
    expect(holder()).toBe('viewLost');
    // Going again while the card is up changes nothing.
    dropAndReturn();
    vi.advanceTimersByTime(VIEW_RETURN_MS);
    expect(reload).toHaveBeenCalledTimes(VIEW_RELOADS);
    expect(trouble()).toBe('viewUnsteady');
  });

  it('asks behind the loading cover too, where every start loses the view', () => {
    page.opened = false;
    for (let i = 0; i <= VIEW_RELOADS; i += 1) dropAndReturn();
    expect(reload).toHaveBeenCalledTimes(VIEW_RELOADS);
    expect(trouble()).toBe('viewUnsteady');
  });

  it('offers no lighter setting where there is none', () => {
    useGraphicsStore.getState().setGraphicsQuality('low');
    for (let i = 0; i <= VIEW_RELOADS; i += 1) dropAndReturn();
    expect(trouble()).toBe('viewLost');
  });

  it('counts only reloads close together', () => {
    for (let i = 0; i < VIEW_RELOADS + 2; i += 1) {
      dropAndReturn();
      vi.advanceTimersByTime(VIEW_RELOAD_WINDOW_MS);
    }
    expect(reload).toHaveBeenCalledTimes(VIEW_RELOADS + 2);
    expect(trouble()).toBeNull();
  });

  it('asks when the tab can keep no count', () => {
    const keep = Storage.prototype.setItem;
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key,
      value
    ) {
      if (key === 'millos-view-reloads') throw new Error('storage blocked');
      keep.call(this, key, value);
    });
    dropAndReturn();
    blocked.mockRestore();
    expect(reload).not.toHaveBeenCalled();
    expect(trouble()).toBe('viewLost');
  });

  it('saves before it reloads, and never reloads a mill away that cannot be saved', () => {
    const saveNow = vi.fn(() => true);
    useSavedShiftStore.setState({ saveNow });
    reload.mockImplementation(() => expect(saveNow).toHaveBeenCalled());
    dropAndReturn();
    expect(reload).toHaveBeenCalledOnce();

    saveNow.mockReturnValue(false);
    dropAndReturn();
    expect(reload).toHaveBeenCalledOnce();
    expect(holder()).toBe('viewLost');
    expect(usePageTrouble.getState()).toMatchObject({ trouble: 'viewLost', unsaved: true });
    // The page did not count a reload it never made.
    saveNow.mockReturnValue(true);
    dropAndReturn();
    expect(reload).toHaveBeenCalledTimes(VIEW_RELOADS);
  });

  it('says at the card whether a reload would lose anything', () => {
    useSavedShiftStore.setState({ saveNow: () => false });
    lose(canvas);
    vi.advanceTimersByTime(VIEW_RETURN_MS);
    expect(usePageTrouble.getState()).toMatchObject({ trouble: 'viewLost', unsaved: true });
    useSavedShiftStore.setState({ saveNow: () => true });
    giveBack(canvas);
    lose(canvas);
    vi.advanceTimersByTime(VIEW_RETURN_MS);
    expect(usePageTrouble.getState()).toMatchObject({ trouble: 'viewLost', unsaved: false });
  });

  it('leaves a loss behind the loading cover to the cover, and shows nothing in a benchmark', () => {
    page.opened = false;
    lose(canvas);
    page.opened = true;
    page.benchmark = true;
    lose(canvas);
    vi.advanceTimersByTime(VIEW_RETURN_MS);
    expect(holder()).toBeNull();
    expect(trouble()).toBeNull();
    // A run's figures would mix two page loads: it says so and is thrown away.
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    giveBack(canvas);
    expect(reload).not.toHaveBeenCalled();
    expect(error.mock.calls.flat().join(' ')).toContain('[viewLoss]');
    error.mockRestore();
  });
});
