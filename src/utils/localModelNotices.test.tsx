import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { useAIConfigStore } from '../stores/aiConfigStore';
import { useUIStore } from '../stores/uiStore';
import { StatusHUD } from '../components/ui-new/hud/StatusHUD';
import { MILLOS_NAV_EVENTS } from './millosNavigation';
import { useAISettingsRequest } from '../components/aiSettingsRoute';
import { alertText } from '../i18n/alertCopy';
import { setLocale } from '../i18n';
import { opensAISettings, watchLocalModelNotices } from './localModelNotices';

const runtime = vi.hoisted(() => ({ benchmark: false }));
vi.mock('../runtime/runtimeMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../runtime/runtimeMode')>()),
  isBenchmarkRuntime: () => runtime.benchmark,
}));

// LS4: the model began to handle incidents and nothing said so. Working if the
// bell says it once, in the language in use, with a way to the switch, and a
// benchmark or a player who has it switched off hears nothing.
const config = useAIConfigStore;
const notices = () => useUIStore.getState().alerts.filter((alert) => opensAISettings(alert.id));

describe('the on-device model in the bell', () => {
  let stop: () => void;
  beforeEach(() => {
    runtime.benchmark = false;
    setLocale('en');
    useUIStore.setState({ alerts: [] });
    config.setState({
      lightsOut: true,
      webgpuModelReady: false,
      onDeviceNoticeSeen: false,
      webgpuDownloadOffered: null,
    });
    stop = watchLocalModelNotices();
  });
  afterEach(() => {
    stop();
    cleanup();
    setLocale('en');
    useUIStore.setState({ alerts: [] });
    config.setState({
      webgpuModelReady: false,
      onDeviceNoticeSeen: false,
      webgpuDownloadOffered: null,
      lightsOut: true,
    });
  });

  it('says once that it handles incidents', () => {
    config.setState({ webgpuModelReady: true });
    expect(notices()).toHaveLength(1);
    expect(alertText(notices()[0]).title).toBe('The on-device AI now handles incidents');
    // Read in the language in use when it is opened.
    setLocale('pt-BR');
    expect(alertText(notices()[0]).title).toBe('A IA no dispositivo agora cuida das ocorrências');

    useUIStore.setState({ alerts: [] });
    config.setState({ webgpuModelReady: false });
    config.setState({ webgpuModelReady: true });
    expect(notices()).toHaveLength(0);
    // Remembered over a reload.
    expect(config.persist.getOptions().partialize!(config.getState())).toMatchObject({
      onDeviceNoticeSeen: true,
    });
  });

  it('says nothing with incident handling off, or in a benchmark', () => {
    config.setState({ lightsOut: false, webgpuModelReady: true });
    config.setState({ webgpuModelReady: false, lightsOut: true });
    runtime.benchmark = true;
    config.setState({ webgpuModelReady: true, webgpuDownloadOffered: 2.4 });
    expect(notices()).toHaveLength(0);
    expect(config.getState().onDeviceNoticeSeen).toBe(false);
  });

  it('offers a changed model with its size', () => {
    config.setState({ webgpuDownloadOffered: 2.4 });
    expect(alertText(notices()[0]).message).toBe('It is a 2.4 GB download.');
    setLocale('pt-BR');
    expect(alertText(notices()[0]).message).toBe('São 2,4 GB para baixar.');
  });

  it('opens the AI settings from its row, even before the panel is there', () => {
    config.setState({ webgpuModelReady: true });
    const workspace = vi.fn();
    window.addEventListener(MILLOS_NAV_EVENTS.openWorkspace, workspace);
    render(<StatusHUD />);
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Settings for the on-device AI' }));
    window.removeEventListener(MILLOS_NAV_EVENTS.openWorkspace, workspace);
    expect(workspace).toHaveBeenCalledTimes(1);

    // The workspace mounts after the press and still opens the dialog, once.
    const open = vi.fn();
    const Panel = () => {
      useAISettingsRequest(open);
      return null;
    };
    render(<Panel />);
    expect(open).toHaveBeenCalledTimes(1);
    cleanup();
    render(<Panel />);
    expect(open).toHaveBeenCalledTimes(1);
  });
});
