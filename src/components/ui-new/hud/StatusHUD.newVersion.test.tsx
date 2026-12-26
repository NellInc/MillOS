import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StatusHUD } from './StatusHUD';
import { setLocale } from '../../../i18n';
import { useUIStore } from '../../../stores/uiStore';
import { fileNewVersionNotice, startNewVersionWatch } from '../../../utils/newVersionNotice';

describe('a new version in the bell', () => {
  let stop: () => void;
  beforeEach(() => {
    setLocale('en');
    useUIStore.setState({ alerts: [] });
    stop = startNewVersionWatch();
    fileNewVersionNotice();
  });
  afterEach(() => {
    stop();
    cleanup();
    setLocale('en');
    useUIStore.setState({ alerts: [] });
  });

  it('carries its own Reload, named in the language in use, with no tooltip', () => {
    render(<StatusHUD />);
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
    expect(screen.getByText('A new version is ready')).toBeInTheDocument();
    const reload = screen.getByRole('button', { name: 'Reload to play the new version' });
    expect(reload).not.toHaveAttribute('title');
    cleanup();
    setLocale('pt-BR');
    render(<StatusHUD />);
    fireEvent.click(screen.getByRole('button', { name: /Notificações/ }));
    expect(
      screen.getByRole('button', { name: 'Recarregar para jogar a nova versão' })
    ).toBeInTheDocument();
  });
});
