import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { CAMERA_PRESETS, useCameraStore } from '../../CameraController';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import { useUIStore } from '../../../stores/uiStore';
import { setLocale } from '../../../i18n';
import { GrainRoute, YieldTrial } from './GrainRoute';

afterEach(() => {
  cleanup();
  setLocale('en');
  useCameraStore.setState(useCameraStore.getInitialState(), true);
  useUIStore.setState(useUIStore.getInitialState(), true);
});

it('flies the process in order without awarding inspections or moving a walking player', () => {
  const before = useUIStore.getState();
  render(<GrainRoute />);
  const route = within(screen.getByRole('group', { name: 'Follow the grain' }));
  const buttons = route.getAllByRole('button');
  expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
    'Silos',
    'Milling',
    'Sifting',
    'Packing',
    'Shipping',
  ]);
  for (const b of buttons) {
    fireEvent.click(b);
    expect(b).toHaveAttribute('aria-pressed', 'true');
    const preset = CAMERA_PRESETS[useCameraStore.getState().activePreset!];
    expect(preset.name).toBe(b.getAttribute('aria-label'));
    expect(useCameraStore.getState().targetPosition?.toArray()).toEqual(preset.position);
  }
  expect(useUIStore.getState()).toBe(before);
  act(() => {
    useCameraStore.getState().cancelAnimation();
    useUIStore.setState({ fpsMode: true });
  });
  fireEvent.click(buttons[0]);
  expect(useCameraStore.getState().activePreset).toBeNull();
});

it('balances both test tonnes, distinguishes extraction from sifting and leaves plant stock untouched', () => {
  const before = useMaterialFlowStore.getState();
  render(<YieldTrial corn={false} />);
  fireEvent.click(screen.getByText('Where does a tonne go?'));
  const choose = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  choose('720 kg');
  const result = screen.getByRole('status');
  expect(result).toHaveTextContent('before sifting');
  choose('684 kg');
  expect(result).toHaveTextContent('Exactly');
  for (const kg of [684, 280, 36]) expect(within(result).getByText(kg + ' kg')).toBeVisible();
  choose('Try corn');
  expect(result).toBeEmptyDOMElement();
  choose('950 kg');
  expect(result).toHaveTextContent('whole tonne');
  choose('617.5 kg');
  act(() => setLocale('pt-BR'));
  expect(result).toHaveTextContent('Isso mesmo');
  for (const kg of ['617,5', '350', '32,5'])
    expect(within(result).getByText(kg + ' kg')).toBeVisible();
  expect(useMaterialFlowStore.getState()).toBe(before);
});
