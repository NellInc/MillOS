import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShiftOeeSection } from '../panels/OverviewPanel';
import { MobilePanel } from '../../mobile/MobilePanel';
import { PlansTab } from '../../chronicle/PlansTab';
import { StatusHUD } from '../hud/StatusHUD';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useProductionStore } from '../../../stores/productionStore';
import { createInitialState } from '../../../chronicle/engine';
import { MachineType, type MachineData } from '../../../types';
import { setLocale } from '../../../i18n';

vi.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

const makeMachine = (
  id: string,
  name: string,
  type: MachineType,
  status: MachineData['status'] = 'running',
  wear = 10
): MachineData => ({
  id,
  name,
  type,
  position: [0, 0, 0],
  size: [1, 1, 1],
  rotation: 0,
  status,
  metrics: { rpm: 100, temperature: 45, vibration: 1, load: 75, wear, efficiency: 95 },
  lastMaintenance: '2026-09-01',
  nextMaintenance: '2026-10-01',
});

describe('Pass 5 live OEE, mobile parity, Chronicle science links, and HUD tariff chip', () => {
  let savedMachines: MachineData[];
  let savedGameTime: number;

  beforeEach(() => {
    setLocale('en');
    savedMachines = useProductionStore.getState().machines;
    savedGameTime = useGameSimulationStore.getState().gameTime;
    useOperationsCampaignStore.getState().resetCampaign();
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useProductionStore.setState({ machines: savedMachines });
    useGameSimulationStore.setState({ gameTime: savedGameTime });
  });

  it('renders live Shift OEE (Availability, Performance, Quality) once packing begins', () => {
    const { rerender } = render(<ShiftOeeSection />);
    expect(screen.queryByTestId('live-shift-oee')).toBeNull();

    act(() => {
      useOperationsCampaignStore.setState((state) => ({
        shiftMetrics: {
          ...state.shiftMetrics,
          oee: {
            unitMinutes: 100,
            downUnitMinutes: 10, // 90% availability
            packedKg: 800,
            ratedKg: 1000, // 80% performance
            conformingKg: 760, // 95% quality -> 0.9 * 0.8 * 0.95 = 68.4% OEE
          },
        },
      }));
    });
    rerender(<ShiftOeeSection />);
    const oeeCard = screen.getByTestId('live-shift-oee');
    expect(oeeCard).toHaveTextContent('Shift OEE');
    expect(oeeCard).toHaveTextContent('68.4%');
    expect(oeeCard).toHaveTextContent('90%');
    expect(oeeCard).toHaveTextContent('80%');
    expect(oeeCard).toHaveTextContent('95%');
  });

  it('brings Process Flow bottleneck focus and Power Tariff to MobilePanel Overview', () => {
    useProductionStore.setState({
      machines: [
        makeMachine('silo-0', 'Silo Alpha', MachineType.SILO, 'running', 5),
        makeMachine('rm-101', 'R.M. 101', MachineType.ROLLER_MILL, 'warning', 72),
      ],
    });
    useGameSimulationStore.setState({ gameTime: 14 });

    const onClose = vi.fn();
    const focused: string[] = [];
    const listener = (event: Event) =>
      focused.push((event as CustomEvent<{ machineId: string }>).detail.machineId);
    window.addEventListener('millos:focus-machine', listener);

    try {
      render(<MobilePanel isVisible content="overview" onClose={onClose} />);
      expect(screen.getByTestId('mill-flow-schematic')).toBeInTheDocument();
      expect(screen.getByTestId('energy-tariff-section')).toBeInTheDocument();

      const bottleneck = screen.getByTestId('mill-flow-bottleneck');
      fireEvent.click(within(bottleneck).getByRole('button', { name: 'Focus R.M. 101' }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(focused).toEqual(['rm-101']);
    } finally {
      window.removeEventListener('millos:focus-machine', listener);
    }
  });

  it('links Chronicle capital improvements directly to their sourced Datalinks milling guides', () => {
    const chronicle = createInitialState();
    const opened: string[] = [];
    const listener = (event: Event) =>
      opened.push((event as CustomEvent<{ entryId: string }>).detail.entryId);
    window.addEventListener('millos:open-datalinks', listener);

    try {
      render(<PlansTab state={chronicle} />);
      fireEvent.click(
        screen.getByRole('button', { name: 'Read milling guide for Grain moisture meters' })
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Read milling guide for Aspiration upgrade' })
      );
      expect(opened).toEqual(['milling-cleaning-tempering', 'milling-dust-explosions']);
    } finally {
      window.removeEventListener('millos:open-datalinks', listener);
    }
  });

  it('displays live Peak and Off-peak power tariff chip in StatusHUD', () => {
    useGameSimulationStore.setState({ gameTime: 15, currentShift: 'afternoon' });
    render(<StatusHUD />);
    const chip = screen.getByTestId('hud-tariff-chip');
    expect(chip).toHaveTextContent('Peak');
    expect(chip).toHaveAttribute('aria-label', 'Peak power tariff: £0.15 per kWh');

    act(() => {
      useGameSimulationStore.setState({ gameTime: 22.5, currentShift: 'night' });
    });
    expect(screen.getByTestId('hud-tariff-chip')).toHaveTextContent('Off-peak');
    expect(screen.getByTestId('hud-tariff-chip')).toHaveAttribute(
      'aria-label',
      'Off-peak power tariff: £0.08 per kWh'
    );
  });
});
