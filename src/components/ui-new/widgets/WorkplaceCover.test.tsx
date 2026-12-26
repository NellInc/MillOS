import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setLocale } from '../../../i18n';
import { createWorkplace, transitionWorkplace } from '../../../simulation/bilateralWorkplace';
import { useMaterialFlowStore as flow } from '../../../stores/materialFlowStore';
import { useQCLabStore as lab } from '../../../stores/qcLabStore';
import { WorkplaceCover } from './WorkplaceCover';

afterEach(() => {
  cleanup();
  flow.setState(flow.getInitialState(), true);
  lab.setState(lab.getInitialState(), true);
  setLocale('en');
});

it('distinguishes release qualification and carries the actual cover and recovery into handover', () => {
  const state = transitionWorkplace(createWorkplace(), {
    type: 'startCampaign',
    args: ['team', 17],
  }).state;
  state.campaign!.draw = {
    pressures: ['repeat-cover', 'disclosure', 'blind-override'],
    decliner: 'coordinator',
    mondayMinute: 12,
  };
  state.phase = 'active';
  state.planId = 'cover';
  state.coverRemainingMinutes = 10;
  state.activeCoverMemberId = 'packing';
  state.members[0].coverConsent = true;
  const maintenance = state.members.find((m) => m.id === 'maintenance')!;
  maintenance.coverConsent = true;
  flow.setState({
    productionBatches: [
      {
        id: 'batch-42',
        packerId: 'packer-0',
        materialType: 'flour',
        producedKg: 75,
        availableKg: 75,
        disposition: 'released',
        dispositionReason: null,
        simulationTime: 1,
        sourceContributions: [],
        qcTestIds: [],
        dispatchManifestIds: [],
        sealed: true,
        qualityScore: 96,
        awaitingTest: true,
      },
    ],
  });
  const { rerender } = render(<WorkplaceCover state={state} />);
  expect(screen.getByText('batch-42 is waiting for Quality.')).toBeVisible();
  state.activeCoverMemberId = 'maintenance';
  rerender(<WorkplaceCover state={state} />);
  expect(screen.getByText('batch-42 is next for testing.')).toBeVisible();
  expect(screen.getByText(/Machine service waits/)).toBeVisible();
  act(() =>
    lab.setState((s) => ({ qcLab: { ...s.qcLab, bench: { batchId: 'batch-42', progress: 0.3 } } }))
  );
  state.phase = 'review';
  state.minute = 90;
  state.activeCoverMemberId = null;
  maintenance.extraMinutes = 10;
  maintenance.recoveryMinutes = 10;
  state.promisesKept = 1;
  state.refusalsRespected = 1;
  const next = transitionWorkplace(state, { type: 'nextCampaignShift', args: [] });
  expect(next.changed).toBe(true);
  rerender(<WorkplaceCover state={next.state} />);
  expect(screen.getByText(/Maintenance covered the bench for 10.0 min/)).toBeVisible();
  expect(screen.getByText(/batch-42 was on the bench/)).toBeVisible();
  expect(screen.getByText(/request for cover was declined/)).toBeVisible();
  act(() => setLocale('pt-BR'));
  expect(screen.getByText(/bancada por 10,0 min/)).toBeVisible();
  expect(screen.getByText(/pausa de recuperação/)).toBeVisible();
});
