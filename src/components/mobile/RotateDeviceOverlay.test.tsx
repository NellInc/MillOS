import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RotateDeviceOverlay } from './RotateDeviceOverlay';
import { useUIStore } from '../../stores/uiStore';
import { setLocale, type Locale } from '../../i18n';

beforeEach(() => useUIStore.setState({ playUpright: false, fpsMode: false }));
afterEach(() => {
  cleanup();
  setLocale('en');
  useUIStore.setState({ playUpright: false, fpsMode: false });
});

it('holds keyboard focus in the orientation notice until it is released', () => {
  const view = render(<RotateDeviceOverlay visible />);
  const dialog = screen.getByRole('dialog', { name: 'Rotate to landscape' });
  // The cover's one control has the focus, and Tab goes nowhere else.
  const upright = screen.getByRole('button', { name: 'Continue upright' });
  expect(upright).toHaveFocus();
  fireEvent.keyDown(upright, { key: 'Tab' });
  expect(upright).toHaveFocus();
  fireEvent.keyDown(upright, { key: 'Tab', shiftKey: true });
  expect(upright).toHaveFocus();
  // Escape does not make a choice that this device would remember.
  fireEvent.keyDown(upright, { key: 'Escape' });
  expect(dialog).toBeInTheDocument();
  expect(useUIStore.getState().playUpright).toBe(false);
  view.rerender(<RotateDeviceOverlay visible={false} />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('restores the originating control when the viewport is rotated', () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  trigger.focus();
  const view = render(<RotateDeviceOverlay visible />);
  expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
  view.rerender(<RotateDeviceOverlay visible={false} />);
  expect(trigger).toHaveFocus();
  trigger.remove();
});

describe.each<[Locale, string, string, string, string]>([
  [
    'en',
    'Rotate to landscape',
    'Continue upright',
    'Turn your phone to walk',
    'Back to the overview',
  ],
  [
    'pt-BR',
    'Gire para o modo paisagem',
    'Continuar na vertical',
    'Vire o celular para caminhar',
    'Voltar à visão geral',
  ],
])('upright play in %s', (locale, title, passes, walkTitle, back) => {
  beforeEach(() => setLocale(locale));

  it('passes with one press, which this device then remembers', () => {
    render(<RotateDeviceOverlay visible />);
    expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: passes }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useUIStore.getState().playUpright).toBe(true);
    cleanup();
    render(<RotateDeviceOverlay visible />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('meets a player who asks to walk, with a way back to the overview', () => {
    useUIStore.setState({ playUpright: true });
    render(<RotateDeviceOverlay visible />);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => useUIStore.getState().setFpsMode(true));
    expect(screen.getByRole('dialog', { name: walkTitle })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: back }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useUIStore.getState().fpsMode).toBe(false);
  });
});

it('meets a walker who turns the phone upright, and Escape goes back too', () => {
  useUIStore.setState({ fpsMode: true });
  const view = render(<RotateDeviceOverlay visible={false} />);
  view.rerender(<RotateDeviceOverlay visible />);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Back to the overview' }), {
    key: 'Escape',
  });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(useUIStore.getState()).toMatchObject({ fpsMode: false, playUpright: true });
});

it('goes on into the walk when the phone is turned', () => {
  useUIStore.setState({ playUpright: true, fpsMode: true });
  const view = render(<RotateDeviceOverlay visible />);
  view.rerender(<RotateDeviceOverlay visible={false} />);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(useUIStore.getState().fpsMode).toBe(true);
});

it('lets nothing behind the cover take focus, and leaves announcements live', () => {
  const page = document.createElement('div');
  const already = document.createElement('div');
  already.setAttribute('inert', '');
  const announcer = document.createElement('div');
  announcer.setAttribute('role', 'status');
  document.body.append(page, already, announcer);
  const view = render(<RotateDeviceOverlay visible />);
  expect(page.hasAttribute('inert')).toBe(true);
  expect(announcer.hasAttribute('inert')).toBe(false);
  expect(screen.getByRole('dialog').closest('[inert]')).toBeNull();
  view.rerender(<RotateDeviceOverlay visible={false} />);
  expect(page.hasAttribute('inert')).toBe(false);
  expect(already.hasAttribute('inert')).toBe(true);
  [page, already, announcer].forEach((node) => node.remove());
});

it('leaves the loading cover, which lies over this one, its way out', () => {
  const page = document.createElement('div');
  page.innerHTML = '<div data-millos-loading-cover=""><button>Reload</button></div>';
  document.body.append(page);
  render(<RotateDeviceOverlay visible />);
  expect(page.hasAttribute('inert')).toBe(false);
  page.remove();
});

it('hands the keyboard to the dock when its button leaves with it', () => {
  const dock = document.createElement('button');
  dock.dataset.dockMode = 'overview';
  document.body.append(dock);
  render(<RotateDeviceOverlay visible />);
  fireEvent.click(screen.getByRole('button', { name: 'Continue upright' }));
  expect(dock).toHaveFocus();
  dock.remove();
});
