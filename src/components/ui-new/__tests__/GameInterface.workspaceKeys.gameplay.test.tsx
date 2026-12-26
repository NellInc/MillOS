import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useKeyboardShortcuts, usePanelWorkspace } from '../../../hooks/useKeyboardShortcuts';
import { setLocale } from '../../../i18n';
import { useUIStore } from '../../../stores/uiStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useMobileControlStore } from '../../../stores/mobileControlStore';
import { useSafetyStore } from '../../../stores/safetyStore';
import { MobileControlsOverlay } from '../../mobile/MobileControlsOverlay';
import { mobilePanelMessages } from '../../mobile/MobilePanel.messages';
import { GameInterface } from '../GameInterface';

const width = window.innerWidth;
const resize = (value: number) =>
  Object.defineProperty(window, 'innerWidth', { configurable: true, value });
const press = (key: string, isComposing = false) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key, isComposing });
const shell = () => screen.getByTestId('game-interface');
const sheet = () => {
  const mobile = useMobileControlStore.getState();
  return mobile.mobilePanelVisible ? mobile.mobilePanelContent : null;
};

function Host({ compact }: { compact: boolean }) {
  const panel = usePanelWorkspace();
  const controls = {
    productionSpeed: 0.8,
    setProductionSpeed: vi.fn(),
    showZones: false,
    setShowZones: vi.fn(),
    selectedMachine: null,
  };
  useKeyboardShortcuts({
    ...controls,
    ...panel,
    setSelectedMachine: vi.fn(),
    selectedForklift: null,
    setSelectedForklift: vi.fn(),
    autoRotate: false,
    setAutoRotate: vi.fn(),
    setQualityNotification: vi.fn(),
  });
  return (
    <>
      <GameInterface
        {...controls}
        onCloseSelection={vi.fn()}
        showAIPanel={panel.showAIPanel}
        showSCADAPanel={panel.showSCADAPanel}
        onAIPanelChange={panel.setShowAIPanel}
        onSCADAPanelChange={panel.setShowSCADAPanel}
      />
      {compact && <MobileControlsOverlay showTouchControls={false} />}
    </>
  );
}

beforeEach(() => {
  useUIStore.setState({ alerts: [], hasSeenIntro: true, journeyVisible: false, fpsMode: false });
  useMobileControlStore.setState({ mobilePanelVisible: false, mobilePanelContent: null });
});
afterEach(() => {
  cleanup();
  resize(width);
  setLocale('en');
});

for (const locale of ['en', 'pt-BR'] as const) {
  for (const compact of [false, true]) {
    it(`alternates workspaces and closes the visible one (${locale}, compact=${compact})`, async () => {
      setLocale(locale);
      resize(compact ? 600 : 1280);
      render(<Host compact={compact} />);
      const dock = document.querySelector<HTMLElement>('[data-dock-mode="overview"]')!;
      dock.focus();
      for (const key of ['i', 'o', 'i', 'i', 'o', 'i', 'o', 'o']) {
        const mode = key === 'i' ? 'ai' : 'scada';
        const current = compact ? sheet() : shell().dataset.activeMode;
        press(key);
        const closing = current === mode;
        if (compact) {
          expect(sheet()).toBe(closing ? null : mode);
          if (closing)
            await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 5000 });
        } else {
          expect(shell()).toHaveAttribute('data-active-mode', closing ? 'overview' : mode);
          expect(shell()).toHaveAttribute('data-sidebar-visible', String(!closing));
        }
      }
      await waitFor(() => expect(dock).toHaveFocus());
    });
  }
  it(`protects the advisory draft, IME and nested settings (${locale})`, async () => {
    setLocale(locale);
    resize(600);
    render(<Host compact />);
    const copy = mobilePanelMessages[locale];
    press('i');
    const advisory = () => fireEvent.click(screen.getByRole('tab', { name: copy.tabAdvisory }));
    advisory();
    const field = document.querySelector<HTMLTextAreaElement>('#jev-incident')!;
    field.focus();
    fireEvent.change(field, { target: { value: 'R.M. 101' } });
    press('Escape');
    press('o');
    expect(sheet()).toBe('ai');
    const close = screen.getByRole('button', { name: copy.closePanel });
    close.focus();
    press('Escape', true);
    press('o', true);
    expect(sheet()).toBe('ai');
    fireEvent.click(screen.getByRole('button', { name: copy.aiSettings }));
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(2));
    screen.getAllByRole('dialog')[1].querySelector('button')!.focus();
    const speed = useGameSimulationStore.getState().gameSpeed;
    const stopped = useSafetyStore.getState().forkliftEmergencyStop;
    for (const key of ['p', 'x', 'o', 'Escape']) press(key);
    expect(useGameSimulationStore.getState().gameSpeed).toBe(speed);
    expect(useSafetyStore.getState().forkliftEmergencyStop).toBe(stopped);
    expect(sheet()).toBe('ai');
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
    close.focus();
    press('o');
    expect(sheet()).toBe('scada');
    press('i');
    advisory();
    expect(document.querySelector('#jev-incident')).toHaveValue('R.M. 101');
  });
}
