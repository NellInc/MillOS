import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MiniMap } from '../../game/MiniMap';
import { CostEstimationOverlay } from '../../ui/CostEstimationOverlay';
import { SafetyMetricsDisplay } from '../../ui/SafetyMetricsDisplay';
import { OverviewPanel } from '../panels/OverviewPanel';
import { useUIStore } from '../../../stores/uiStore';
import { useProductionStore } from '../../../stores/productionStore';
import { useAIConfigStore } from '../../../stores/aiConfigStore';
import { useSafetyStore } from '../../../stores/safetyStore';
import { MachineType, type MachineData } from '../../../types';
import { setLocale } from '../../../i18n';

vi.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
  motion: {
    div: ({
      children,
      drag: _drag,
      dragMomentum: _dm,
      dragElastic: _de,
      dragConstraints: _dc,
      initial: _init,
      animate: _anim,
      transition: _tr,
      ...rest
    }: React.HTMLAttributes<HTMLDivElement> & Record<string, unknown>) => (
      <div {...rest}>{children}</div>
    ),
  },
}));

const makeMachine = (
  id: string,
  name: string,
  type: MachineType,
  position: [number, number, number],
  status: MachineData['status']
): MachineData => ({
  id,
  name,
  type,
  position,
  size: [4, 4, 4],
  rotation: 0,
  status,
  metrics: {
    rpm: 1400,
    temperature: 48,
    vibration: 1.8,
    load: 72,
    wear: status === 'critical' ? 88 : status === 'warning' ? 62 : 14,
    efficiency: 92,
  },
  lastMaintenance: '2026-01-01',
  nextMaintenance: '2026-02-01',
});

describe('Gameplay polish pass 11', () => {
  const originalMachines = useProductionStore.getState().machines;
  const originalAI = useAIConfigStore.getState();
  const originalSafetyStop = useSafetyStore.getState().forkliftEmergencyStop;

  beforeEach(() => {
    setLocale('en');
    useProductionStore.setState({
      machines: [
        makeMachine('silo-0', 'Silo Alpha', MachineType.SILO, [65, 0, 59], 'running'),
        makeMachine('rm-101', 'R.M. 101', MachineType.ROLLER_MILL, [-24, 0, 30], 'warning'),
        makeMachine('packer-0', 'Packer 1', MachineType.PACKER, [-8, 0, -12], 'critical'),
      ],
    });
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useUIStore.getState().setShowMiniMap(false);
    useProductionStore.setState({ machines: originalMachines });
    useAIConfigStore.setState({
      showCostOverlay: originalAI.showCostOverlay,
      spendCapUsd: originalAI.spendCapUsd,
      costTracking: originalAI.costTracking,
    });
    useSafetyStore.setState({ forkliftEmergencyStop: originalSafetyStop });
  });

  it('plots clickable live machine beacons and alert jump badge on MiniMap', () => {
    const focused: string[] = [];
    const onFocus = (event: Event) => {
      const detail = (event as CustomEvent<{ machineId?: string } | string>).detail;
      focused.push(typeof detail === 'string' ? detail : (detail?.machineId ?? ''));
    };
    window.addEventListener('millos:focus-machine', onFocus);
    try {
      act(() => useUIStore.getState().setShowMiniMap(true));
      render(<MiniMap />);

      expect(screen.getByText('Silos')).toBeInTheDocument();
      expect(screen.getByText('Machines')).toBeInTheDocument();
      const dots = screen.getAllByTestId('mini-map-machine');
      expect(dots).toHaveLength(3);

      fireEvent.click(screen.getByRole('button', { name: /Focus R\.M\. 101 \(warning\)/i }));
      expect(focused).toEqual(['rm-101']);

      // Alert pill prioritizes critical machine first
      const alertPill = screen.getByTestId('mini-map-alert-pill');
      expect(alertPill).toHaveTextContent('2 alerts');
      fireEvent.click(alertPill);
      expect(focused).toEqual(['rm-101', 'packer-0']);

      act(() => setLocale('pt-BR'));
      expect(screen.getByText('Máquinas')).toBeInTheDocument();
      expect(screen.getByTestId('mini-map-alert-pill')).toHaveTextContent('2 alertas');
    } finally {
      window.removeEventListener('millos:focus-machine', onFocus);
    }
  });

  it('adds close button, spend cap progress bar, and AI settings portal to CostEstimationOverlay', () => {
    const workspaces: string[] = [];
    const onWorkspace = (event: Event) => {
      workspaces.push((event as CustomEvent<string>).detail);
    };
    window.addEventListener('millos:open-operations-workspace', onWorkspace);
    try {
      useAIConfigStore.setState({
        showCostOverlay: true,
        spendCapUsd: 2.0,
        costTracking: {
          ...originalAI.costTracking,
          sessionCost: 1.6,
          reservedCost: 0,
          uncertainCost: 0,
        },
      });
      render(<CostEstimationOverlay />);

      const capBar = screen.getByTestId('cost-cap-progress');
      expect(capBar).toHaveTextContent('80% of cap');

      fireEvent.click(screen.getByTestId('cost-open-ai'));
      expect(workspaces).toEqual(['ai']);

      fireEvent.click(screen.getByRole('button', { name: 'Close API usage overlay' }));
      expect(useAIConfigStore.getState().showCostOverlay).toBe(false);
    } finally {
      window.removeEventListener('millos:open-operations-workspace', onWorkspace);
    }
  });

  it('links Safety Overview to Safety workspace and makes Dock cards focus receiving/shipping anchors', () => {
    const workspaces: string[] = [];
    const onWorkspace = (event: Event) => {
      workspaces.push((event as CustomEvent<string>).detail);
    };
    window.addEventListener('millos:open-operations-workspace', onWorkspace);
    const focusSpy = vi.fn();
    try {
      render(<OverviewPanel onFocusMachine={focusSpy} />);

      fireEvent.click(screen.getByTestId('overview-open-safety'));
      expect(workspaces).toEqual(['safety']);

      fireEvent.click(screen.getByRole('button', { name: /Focus Receiving \(Silo Alpha\)/i }));
      fireEvent.click(screen.getByRole('button', { name: /Focus Shipping \(Packer 1\)/i }));
      expect(focusSpy).toHaveBeenNthCalledWith(1, 'silo-0');
      expect(focusSpy).toHaveBeenNthCalledWith(2, 'packer-0');
    } finally {
      window.removeEventListener('millos:open-operations-workspace', onWorkspace);
    }
  });

  it('displays live fleet interlock status on SafetyMetricsDisplay in both languages', () => {
    useSafetyStore.setState({ forkliftEmergencyStop: false });
    render(<SafetyMetricsDisplay />);
    expect(screen.getByTestId('safety-interlock-pill')).toHaveTextContent('Fleet clear');

    act(() => useSafetyStore.setState({ forkliftEmergencyStop: true }));
    expect(screen.getByTestId('safety-interlock-pill')).toHaveTextContent('E-stop active');

    act(() => setLocale('pt-BR'));
    expect(screen.getByTestId('safety-interlock-pill')).toHaveTextContent('Emergência ativa');

    act(() => useSafetyStore.setState({ forkliftEmergencyStop: false }));
    expect(screen.getByTestId('safety-interlock-pill')).toHaveTextContent('Frota liberada');
  });
});
