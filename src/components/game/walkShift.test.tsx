import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PerspectiveCamera } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { CONTROL_ROOM, walkGallery } from '../../constants/galleryLayout';
import { MEADOW_HOME_START } from '../../constants/meadowWay';
import { useRoomConsole } from '../../hooks/useWalkLesson';
import { sampleCommunityBus } from '../../simulation/communityLife';
import { landing, type Stop } from '../../simulation/route42';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import {
  carryPassenger,
  leaveRoute,
  requestRoute,
  route42,
  routeAvailable,
} from '../../stores/route42Ride';
import { useUIStore } from '../../stores/uiStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import {
  clockIn,
  shiftOrderLine,
  shiftProgress,
  spawnAtHome,
  shiftGate,
  useWalkShift,
  watchWalkShift,
} from '../../stores/walkShift';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { clearFirstPersonPose, writeFirstPersonPose } from '../../utils/firstPersonPose';
import { MiniMap } from './MiniMap';
import { GALLERY_ROUTE, walkDirection } from './walkDirections';

afterEach(() => {
  cleanup();
  leaveRoute();
  routeAvailable(false);
  clearFirstPersonPose();
  useRoomConsole.setState({ floorSample: undefined, shiftEvidence: undefined });
  useUIStore.setState({ fpsMode: false, showMiniMap: false });
  setLocale('en');
  vi.useRealTimers();
});

it.each([true, false])(
  'requires both lifts off the 42, a clock-in and one linked desk record (compact=%s)',
  (compact) => {
    vi.useFakeTimers();
    const camera = new PerspectiveCamera();
    const stage = () => useWalkShift.getState().stage;
    const step = (x: number, z: number) =>
      act(() => {
        writeFirstPersonPose(x, z, 0);
        vi.advanceTimersByTime(200);
      });
    routeAvailable(true);
    const travel = (stop: Stop) =>
      act(() => {
        const start = landing(stop);
        camera.position.set(start.x, SEATED_EYE - 0.02, start.z);
        carryPassenger(camera, SEATED_EYE);
        expect(requestRoute()).toBe(true);
        const bus = sampleCommunityBus(8.7);
        for (let i = 0; i < 3500; i++) {
          route42.step(bus, 0.05, false);
          const released = route42.released;
          carryPassenger(camera, SEATED_EYE);
          if (released) return;
        }
        throw Error('No arrival');
      });
    step(0, 0);
    useUIStore.setState({ fpsMode: true, showMiniMap: true });
    render(<MiniMap compact={compact} />);
    if (compact) fireEvent.click(screen.getByRole('button', { name: 'Start shift at Meadow' }));
    else fireEvent.keyDown(window, { code: 'KeyJ' });
    expect(stage()).toBe('outbound');
    act(() => {
      expect(spawnAtHome(camera, SEATED_EYE, 64)).toBe(true);
    });
    expect([camera.position.x, camera.position.z]).toEqual(MEADOW_HOME_START);
    expect(spawnAtHome(camera, SEATED_EYE, 64)).toBe(false);
    step(...MEADOW_HOME_START);
    expect(screen.getByRole('status')).toHaveTextContent('42 to the mill');
    travel('meadow');
    expect(stage()).toBe('clockIn');
    fireEvent.keyDown(window, { code: 'KeyJ' });
    expect(stage()).toBe('clockIn');
    step(...shiftGate);
    if (compact) fireEvent.click(screen.getByRole('button', { name: 'Clock in' }));
    else fireEvent.keyDown(window, { code: 'KeyJ' });
    expect(stage()).toBe('sampleMill');
    const e = {
      tagId: 'RM101.FT001.PV',
      timestamp: 1500,
      session: useMaterialFlowStore.getState().sessionId,
    };
    const publish = (kind: 'sample' | 'investigate' | 'handover', timestamp = 1500) =>
      act(() => {
        useRoomConsole.setState({
          floorSample: { ...e, unit: 't/h', value: 1.4 },
          shiftEvidence: { ...e, kind, timestamp },
        });
      });
    publish('sample');
    publish('handover');
    publish('investigate', 800);
    expect(stage()).toBe('investigate');
    act(() => useRoomConsole.setState({ floorSample: undefined, shiftEvidence: undefined }));
    expect(stage()).toBe('sampleMill');
    publish('sample');
    publish('investigate');
    expect(stage()).toBe('handover');
    publish('handover');
    expect(stage()).toBe('returnBus');
    step(...MEADOW_HOME_START);
    expect(stage()).toBe('returnBus');
    travel('mill');
    expect(stage()).toBe('walkHome');
    step(...MEADOW_HOME_START);
    expect(stage()).toBe('shiftDone');
    act(() => setLocale('pt-BR'));
    expect(screen.getByRole('status')).toHaveTextContent('Turno concluído');
    act(() => useUIStore.getState().setFpsMode(false));
    expect(stage()).toBeNull();
  }
);

it('guides through the actual control room doorway both ways', () => {
  const [x, z] = GALLERY_ROUTE[0];
  const p = { x, z };
  for (const goal of ['gallery', 'millStop'] as const) {
    for (let i = 0; i < 400; i++) {
      const d = walkDirection([p.x, p.z], 0, goal, true, true, 128, true)!;
      if (d.metres < 0.3) break;
      walkGallery(p, 0.18 * Math.sin(d.turn), -0.18 * Math.cos(d.turn));
    }
    const [X, Z] = goal === 'gallery' ? [CONTROL_ROOM.x, CONTROL_ROOM.z + 1.5] : [x, z];
    expect(Math.hypot(p.x - X, p.z - Z)).toBeLessThan(0.3);
  }
});

it('follows the clock-in order through a product switch and freezes the receipt at handover', () => {
  const initial = useOperationsCampaignStore.getState();
  const release = watchWalkShift();
  const [first, second] = initial.orders;
  const order = { ...first, shippedKg: 300, requiredKg: 6000, dueAtMinute: 90 };
  try {
    useOperationsCampaignStore.setState({
      orders: [order, second],
      activeOrderId: order.id,
      elapsedMinutes: 30,
    });
    writeFirstPersonPose(...shiftGate, 0);
    useWalkShift.setState({ stage: 'clockIn' });
    clockIn();
    const brief = useWalkShift.getState().brief!;
    expect(shiftOrderLine(brief)).toContain('5,700 kg outstanding · due in 60 min');
    expect(shiftProgress(brief, [second])).toBeUndefined();
    expect(shiftProgress(brief, [{ ...order, shippedKg: 100 }])).toBeUndefined();
    const e = {
      tagId: 'RM101.TT001.PV',
      timestamp: 100,
      session: useMaterialFlowStore.getState().sessionId,
    };
    const floorSample = { ...e, unit: 'C', value: 40 };
    useRoomConsole.setState({ floorSample, shiftEvidence: { ...e, kind: 'sample' } });
    useRoomConsole.setState({ floorSample: undefined, shiftEvidence: undefined });
    expect(useWalkShift.getState().brief).toBe(brief);
    useOperationsCampaignStore.setState({
      orders: [second, { ...order, shippedKg: 3300 }],
      activeOrderId: second.id,
    });
    for (const kind of ['sample', 'investigate', 'handover'] as const)
      useRoomConsole.setState({ floorSample, shiftEvidence: { ...e, kind } });
    expect(useWalkShift.getState().stage).toBe('returnBus');
    useOperationsCampaignStore.setState({ orders: [second] });
    const { receipt } = useWalkShift.getState();
    expect(receipt).toMatchObject({ shipped: 3000, remaining: 2700 });
    expect(shiftOrderLine(brief, receipt)).toContain(
      '3,000 kg shipped on watch · 2,700 kg outstanding'
    );
    setLocale('pt-BR');
    expect(shiftOrderLine(brief, receipt)).toContain(
      '3.000 kg expedidos no turno · faltam 2.700 kg'
    );
  } finally {
    release();
    useOperationsCampaignStore.setState(initial, true);
  }
});
