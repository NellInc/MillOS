import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { StatusHUD } from './StatusHUD';
import { useUIStore } from '../../../stores/uiStore';
import { setLocale } from '../../../i18n';

// A medal or a new era is announced once and kept in the bell, which opens the
// Chronicle (D-174). Its row had no way there.
// Working if the row's button sends the operations route to 'chronicle'.
beforeEach(() => setLocale('en'));
afterEach(() => {
  cleanup();
  useUIStore.setState({ alerts: [] });
});

it.each(['chronicle-era-1-regional', 'chronicle-medal-1-power'])('%s opens it', (id) => {
  useUIStore.setState({
    alerts: [
      {
        id,
        type: 'success',
        title: 'Kept result',
        message: 'Earned.',
        timestamp: new Date(),
        acknowledged: false,
      },
    ],
  });
  const routes: unknown[] = [];
  const listen = (event: Event) => routes.push((event as CustomEvent).detail);
  window.addEventListener('millos:open-operations-workspace', listen);
  try {
    render(<StatusHUD />);
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Open the Chronicle for Kept result' }));
    expect(routes).toEqual(['chronicle']);
  } finally {
    window.removeEventListener('millos:open-operations-workspace', listen);
  }
});
