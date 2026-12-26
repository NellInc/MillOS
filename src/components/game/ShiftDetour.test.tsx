import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PerspectiveCamera } from 'three';
import { afterEach, expect, it } from 'vitest';
import { useRoomConsole } from '../../hooks/useWalkLesson';
import { takeCargo, placeCargo } from '../../simulation/forkliftCargoStations';
import { forkliftCargoStation, resetForkliftCargoStations } from '../../stores/forkliftCargoStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { followPallet, observePallet, usePalletJob } from '../../stores/palletJob';
import { useUIStore } from '../../stores/uiStore';
import { endWalkShift, spawnAtHome, useWalkShift } from '../../stores/walkShift';
import { clearFirstPersonPose, writeFirstPersonPose } from '../../utils/firstPersonPose';
import { MiniMap } from './MiniMap';
import { WalkShiftAction } from './WalkShiftAction';

afterEach(() => {
  cleanup();
  endWalkShift();
  clearFirstPersonPose();
  useRoomConsole.setState({ floorSample: undefined, shiftEvidence: undefined });
  useUIStore.setState({ fpsMode: false, showMiniMap: false });
  usePalletJob.setState({ job: undefined });
  resetForkliftCargoStations();
});

it.each([true, false])(
  'resumes the exact sample after a map detour and a desk visit (compact=%s)',
  (compact) => {
    useUIStore.setState({ fpsMode: false });
    render(
      <>
        <WalkShiftAction />
        <MiniMap compact={compact} />
      </>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Walk a shift' }));
    const camera = new PerspectiveCamera();
    expect(spawnAtHome(camera, 1.6, 64)).toBe(false);
    writeFirstPersonPose(0, 0, 0);
    const e = {
      tagId: 'RM101.FT001.PV',
      timestamp: 1000,
      session: useMaterialFlowStore.getState().sessionId,
    };
    act(() => {
      expect(spawnAtHome(camera, 1.6, 64)).toBe(true);
      useWalkShift.setState({ stage: 'sampleMill' });
      useRoomConsole.setState({
        floorSample: { ...e, value: 3, unit: 't/h' },
        shiftEvidence: { ...e, kind: 'sample' },
      });
      useUIStore.getState().setShowMiniMap(true);
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Destination' }), {
      target: { value: 'farm' },
    });
    expect(useWalkShift.getState().parked?.stage).toBe('investigate');
    fireEvent.keyDown(window, { code: 'KeyJ' });
    expect(useWalkShift.getState().sample).toMatchObject(e);
    act(() => useUIStore.getState().setFpsMode(false));
    fireEvent.click(screen.getByRole('button', { name: 'Resume shift walk' }));
    expect(useWalkShift.getState()).toMatchObject({
      stage: 'investigate',
      sample: e,
      spawn: false,
    });
    act(() => {
      useUIStore.getState().setFpsMode(false);
      useRoomConsole.setState({ floorSample: undefined, shiftEvidence: undefined });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Resume shift walk' }));
    expect(useWalkShift.getState()).toMatchObject({
      stage: 'sampleMill',
      sample: undefined,
      archived: { ...e, value: 3 },
    });
  }
);

it('observes exactly one pickup and its own drop, including a put-back', () => {
  const pickup = forkliftCargoStation('forklift-1', 'pickup')!;
  const drop = forkliftCargoStation('forklift-1', 'dropoff')!;
  const other = forkliftCargoStation('forklift-2', 'dropoff')!;
  for (const entry of [pickup, drop, other]) entry.pose = { x: 0, y: 0, z: 0, heading: 0 };
  for (const end of [pickup, drop]) {
    placeCargo(pickup.station);
    followPallet({ prediction: 'forklift-2' });
    takeCargo(pickup.station);
    observePallet(pickup, true);
    placeCargo(other.station);
    observePallet(other, false);
    expect(usePalletJob.getState().job).toMatchObject({
      forklift: 'forklift-1',
      phase: 'carrying',
    });
    placeCargo(end.station);
    observePallet(end, false);
    takeCargo(pickup.station);
    observePallet(pickup, true);
    expect(usePalletJob.getState().job?.phase).toBe(end === pickup ? 'returned' : 'delivered');
  }
});
