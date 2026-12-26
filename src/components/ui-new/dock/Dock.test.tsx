import { render, screen, fireEvent } from '@testing-library/react';
import { Dock } from './Dock';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { useUIStore } from '../../../stores/uiStore';
import { LINE_RESTART_ALERT_ID } from '../../../stores/gameSimulationStore';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { useKnowledgeStore } from '../../../stores/knowledgeStore';
import { useChronicleStore } from '../../../stores/chronicleStore';
import { createInitialState, signCharter } from '../../../chronicle/engine';
import { DEFAULT_CHARTER } from '../../../chronicle/charter';
import { setLocale, translate } from '../../../i18n';
import { registerSceneCapture } from '../../../utils/sceneCapture';
import { usePictureNotice } from '../../../utils/takePicture';
import { cueMillShot, useMillTour } from '../../millTourPath';
import { settingsPanelMessages } from '../panels/SettingsPanel.messages';

const layout = vi.hoisted(() => ({ compact: false, openPanel: vi.fn() }));
vi.mock('../../../hooks/useMobileDetection', () => ({
  useMobileDetection: () => ({ isMobile: layout.compact, isCompactLayout: layout.compact }),
}));
vi.mock('../../../stores/mobileControlStore', () => ({
  useMobileControlStore: (
    selector: (state: { openMobilePanel: typeof layout.openPanel }) => unknown
  ) => selector({ openMobilePanel: layout.openPanel }),
}));

// Mock Lucide icons to avoid rendering issues in tests
vi.mock('lucide-react', () => ({
  Camera: () => <span data-testid="icon-camera" />,
  Clapperboard: () => <span data-testid="icon-tour" />,
  ChartColumn: () => <span data-testid="icon-production" />,
  Factory: () => <span data-testid="icon-factory" />,
  Home: () => <span data-testid="icon-home" />,
  Brain: () => <span data-testid="icon-brain" />,
  Activity: () => <span data-testid="icon-activity" />,
  Shield: () => <span data-testid="icon-shield" />,
  Settings: () => <span data-testid="icon-settings" />,
  Eye: () => <span data-testid="icon-eye" />,
  Radio: () => <span data-testid="icon-radio" />,
  Heart: () => <span data-testid="icon-heart" />,
  Maximize: () => <span data-testid="icon-maximize" />,
  Minimize: () => <span data-testid="icon-minimize" />,
  Database: () => <span data-testid="icon-database" />,
  MoreHorizontal: () => <span data-testid="icon-more" />,
  ScrollText: () => <span data-testid="icon-chronicle" />,
  Trophy: () => <span data-testid="icon-trophy" />,
  Route: () => <span data-testid="icon-route" />,
}));

describe('Dock Component', () => {
  beforeEach(() => {
    layout.compact = false;
    layout.openPanel.mockClear();
  });

  it('pairs every desktop mode with a visible label inside its unchanged accessible name', () => {
    render(<Dock activeMode="overview" onModeChange={() => {}} />);
    expect(screen.getByRole('navigation')).toHaveAttribute('data-dock-layout', 'wide');
    for (const [label, name, mode] of [
      ['Overview', 'Mill Overview', 'overview'],
      ['AI Partner', 'AI Partner', 'ai'],
      ['Autonomy', 'Autonomy', 'management'],
      ['Chronicle', 'Mill Chronicle', 'chronicle'],
      ['Safety', 'Safety & Emergency', 'safety'],
      ['Settings', 'Settings', 'settings'],
    ]) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveTextContent(label);
      expect(button).toHaveAttribute('data-dock-mode', mode);
      expect(button).toHaveAttribute('title', name);
      expect(button.querySelector('[data-dock-label]')).toHaveTextContent(label);
    }
  });

  it('routes compact navigation to real mobile panels and retains Autonomy in More', () => {
    layout.compact = true;
    const onModeChange = vi.fn();
    render(<Dock activeMode="overview" onModeChange={onModeChange} />);
    expect(screen.getByRole('navigation')).toHaveAttribute('data-dock-layout', 'compact');
    fireEvent.click(screen.getByRole('button', { name: 'Mill Overview' }));
    expect(layout.openPanel).toHaveBeenCalledWith('overview');
    expect(onModeChange).not.toHaveBeenCalled();
    expect(screen.queryByText('Overview')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More workspaces and view controls' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Autonomy' }));
    expect(layout.openPanel).toHaveBeenCalledWith('management');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
  it('renders the main navigation items', () => {
    render(<Dock activeMode="overview" onModeChange={() => {}} />);

    expect(screen.getByLabelText('Mill Overview')).toBeInTheDocument();
    // One entry for the one panel: Production opened Overview (report 09 F7).
    expect(screen.queryByLabelText('Production')).not.toBeInTheDocument();
    // The partner has the slot SCADA had, so the dock is no wider (FH4).
    expect(screen.getByLabelText('AI Partner')).toBeInTheDocument();
    expect(screen.queryByLabelText('Simulated SCADA')).not.toBeInTheDocument();
    expect(document.querySelectorAll('nav > [data-dock-mode]')).toHaveLength(6);
    expect(screen.queryByLabelText('Workforce')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Autonomy')).toBeInTheDocument();
    expect(screen.getByLabelText('Safety & Emergency')).toBeInTheDocument();
    expect(screen.getByLabelText('Settings')).toBeInTheDocument();
  });

  it('highlights the active mode', () => {
    const { rerender } = render(<Dock activeMode="overview" onModeChange={() => {}} />);

    // Check overview is active (implementation dependent, e.g., class or aria-current)
    const overviewBtn = screen.getByLabelText('Mill Overview');
    expect(overviewBtn).toHaveAttribute('aria-pressed', 'true');

    rerender(<Dock activeMode="safety" onModeChange={() => {}} />);
    expect(screen.getByLabelText('Safety & Emergency')).toHaveAttribute('aria-pressed', 'true');
    expect(overviewBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('calls onModeChange when an item is clicked', () => {
    const handleModeChange = vi.fn();
    render(<Dock activeMode="overview" onModeChange={handleModeChange} />);

    fireEvent.click(screen.getByLabelText('Mill Overview'));
    expect(handleModeChange).toHaveBeenCalledWith(
      'overview',
      screen.getByLabelText('Mill Overview')
    );
  });

  it('keeps SCADA in More with its key and a stable return target', () => {
    const change = vi.fn();
    render(<Dock activeMode="scada" onModeChange={change} />);
    const more = screen.getByRole('button', { name: 'More workspaces and view controls' });
    // Its button is behind the menu, so the menu's own trigger is lit.
    expect(more.className).toContain('text-cyan-300');
    fireEvent.click(more);
    const scada = screen.getByRole('menuitem', { name: 'Simulated SCADA O' });
    expect(scada).toHaveAttribute('aria-current', 'page');
    fireEvent.click(scada);
    expect(change).toHaveBeenCalledWith('scada', more);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens the partner from its own button and never lists it in More as well', () => {
    const change = vi.fn();
    render(<Dock activeMode="ai" onModeChange={change} />);
    const partner = screen.getByRole('button', { name: 'AI Partner' });
    expect(partner).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(partner);
    expect(change).toHaveBeenCalledWith('ai', partner);
    const more = screen.getByRole('button', { name: 'More workspaces and view controls' });
    expect(more.className).not.toContain('text-cyan-300');
    fireEvent.click(more);
    expect(screen.queryByRole('menuitem', { name: /AI Partner/ })).not.toBeInTheDocument();
  });

  it('swaps the same two on the walking dock, as icons', () => {
    useUIStore.setState({ fpsMode: true });
    try {
      render(<Dock activeMode="overview" onModeChange={vi.fn()} sidebarVisible={false} />);
      expect(screen.getByRole('navigation')).toHaveClass('w-[21rem]');
      expect(screen.getByRole('button', { name: 'AI Partner' })).toHaveClass('min-w-[44px]');
      expect(screen.queryByRole('button', { name: 'Simulated SCADA' })).not.toBeInTheDocument();
      expect(document.querySelectorAll('nav > [data-dock-mode]')).toHaveLength(6);
    } finally {
      useUIStore.setState({ fpsMode: false });
    }
  });

  it('groups secondary workspaces and view controls behind one menu', () => {
    const handleModeChange = vi.fn();
    const handleDatalinksOpen = vi.fn();
    render(
      <Dock
        activeMode="overview"
        onModeChange={handleModeChange}
        onDatalinksOpen={handleDatalinksOpen}
      />
    );

    fireEvent.click(screen.getByLabelText('More workspaces and view controls'));
    fireEvent.click(screen.getByRole('menuitem', { name: /Datalinks/ }));
    expect(handleDatalinksOpen).toHaveBeenCalledOnce();
    expect(handleModeChange).not.toHaveBeenCalled();
  });

  // Seen on a landscape phone (844 x 390): the seven-item menu was taller than
  // the room above the dock and its first item ran off the top of the screen.
  it('caps the More menu to the screen and scrolls it', () => {
    layout.compact = true;
    render(<Dock activeMode="overview" onModeChange={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('More workspaces and view controls'));
    const menu = screen.getByRole('menu');
    expect(menu).toHaveClass('max-h-[calc(100dvh-6rem)]');
    expect(menu).toHaveClass('overflow-y-auto');
  });

  // At 150% interface text a menu hung from the last button ran off the left
  // edge of a phone held upright, with the start of every name.
  it('centres the More menu on a compact dock, no wider than the screen', () => {
    layout.compact = true;
    render(<Dock activeMode="overview" onModeChange={vi.fn()} />);
    const dock = screen.getByRole('navigation');
    fireEvent.click(screen.getByLabelText('More workspaces and view controls'));
    const menu = screen.getByRole('menu');
    expect(menu).toHaveClass('left-1/2', '-translate-x-1/2', 'max-w-[calc(100vw-1rem)]');
    // Its half is counted from the dock, so nothing between them is positioned.
    expect(menu.parentElement!.parentElement).toBe(dock);
    expect(menu.parentElement).not.toHaveClass('relative');
  });

  // A Chronicle decision is z-50 and drawn after the dock, so on a phone it
  // lay over the upper half of the open menu.
  it('stands above a waiting Chronicle decision while the menu is open', () => {
    layout.compact = true;
    render(<Dock activeMode="overview" onModeChange={vi.fn()} />);
    const dock = screen.getByRole('navigation');
    const more = screen.getByLabelText('More workspaces and view controls');
    expect(dock).toHaveClass('z-50');
    fireEvent.click(more);
    expect(dock).toHaveClass('z-[51]');
    expect(dock).not.toHaveClass('z-50');
    fireEvent.click(more);
    expect(dock).toHaveClass('z-50');
  });

  it('closes the More menu on Escape without the key reaching other Escape handlers', () => {
    const outerEscape = vi.fn();
    document.addEventListener('keydown', outerEscape);
    try {
      render(<Dock activeMode="overview" onModeChange={() => {}} />);
      fireEvent.click(screen.getByLabelText('More workspaces and view controls'));
      expect(screen.getByRole('menu')).toBeInTheDocument();
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(outerEscape).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', outerEscape);
    }
  });

  // The phone's Overview sheet has no achievements list (report 09 F3).
  it('opens the achievements list from More on a phone, and only there', () => {
    useUIStore.setState({ showAchievements: false });
    layout.compact = true;
    const { unmount } = render(<Dock activeMode="overview" onModeChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'More workspaces and view controls' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Achievements' }));
    expect(useUIStore.getState().showAchievements).toBe(true);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    unmount();

    useUIStore.setState({ showAchievements: false });
    layout.compact = false;
    render(<Dock activeMode="overview" onModeChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'More workspaces and view controls' }));
    expect(screen.queryByRole('menuitem', { name: 'Achievements' })).not.toBeInTheDocument();
  });

  it('has accessible labels for screen readers', () => {
    render(<Dock activeMode="overview" onModeChange={() => {}} />);
    expect(screen.getByRole('navigation')).toBeInTheDocument();
  });

  // Plan 7.8: the layout planner is an engineering tool behind More.
  it('opens the logistics planner from the More menu', () => {
    const open = vi.fn();
    window.addEventListener('millos:open-layout-planner', open);
    render(<Dock activeMode="overview" onModeChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'More workspaces and view controls' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Logistics planning' }));
    expect(open).toHaveBeenCalledOnce();
    window.removeEventListener('millos:open-layout-planner', open);
  });

  describe('the tour and the picture in More', () => {
    const openMore = () => {
      const more = screen.getByRole('button', { name: /^More workspaces|^Mais espaços/ });
      fireEvent.click(more);
      return more;
    };
    afterEach(() => {
      setLocale('en');
      cueMillShot(-1, false);
      registerSceneCapture(null);
      usePictureNotice.setState({ notice: null });
      useUIStore.setState({ fpsMode: false });
    });

    it.each(['en', 'pt-BR'] as const)(
      'starts the tour in one press, in the words Settings uses (%s)',
      (locale) => {
        setLocale(locale);
        layout.compact = locale === 'pt-BR';
        render(<Dock activeMode="overview" onModeChange={() => {}} />);
        const more = openMore();
        fireEvent.click(
          screen.getByRole('menuitem', {
            name: translate(settingsPanelMessages, 'startMillTour'),
          })
        );
        expect(useMillTour.getState().shot).toBe(0);
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(more).toHaveFocus();
      }
    );

    it('says on foot that the tour cannot start, still in the arrow keys’ round', () => {
      useUIStore.setState({ fpsMode: true });
      render(<Dock activeMode="overview" onModeChange={() => {}} />);
      openMore();
      const tour = screen.getByRole('menuitem', { name: 'Leave first person to start the tour' });
      expect(tour).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(tour);
      expect(useMillTour.getState().shot).toBe(-1);
      screen.getByRole('menuitem', { name: 'Logistics planning' }).focus();
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
      expect(tour).toHaveFocus();
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
      expect(screen.getByRole('menuitem', { name: 'Save picture 9' })).toHaveFocus();
    });

    it('takes a picture in one press, on foot too, and hands the focus back', async () => {
      const saved: string[] = [];
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement
      ) {
        saved.push(this.download);
      });
      registerSceneCapture(() => 'data:image/png;base64,AAAA');
      useUIStore.setState({ fpsMode: true });
      render(<Dock activeMode="overview" onModeChange={() => {}} />);
      const more = openMore();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Save picture 9' }));
      await vi.waitFor(() => expect(usePictureNotice.getState().notice).toEqual({ saved: true }));
      expect(saved).toEqual([expect.stringMatching(/^millos-.*\.png$/)]);
      expect(useUIStore.getState().fpsMode).toBe(true);
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(more).toHaveFocus();
      click.mockRestore();
    });
  });

  describe('live attention badges', () => {
    afterEach(() => {
      useUIStore.setState({ alerts: [] });
      usePartnerProposalStore.setState({ proposals: [] });
      useKnowledgeStore.setState({ newEntries: new Set() });
      useChronicleStore.setState({ chronicle: createInitialState() });
    });

    // Two questions for the player, and a booked intake the partner already has.
    const askQuestions = () => {
      const question = {
        id: 'prop-dock-1',
        kind: 'commitment',
        status: 'open',
        createdAtMinute: 0,
        windowMinutes: 15,
        defaultOptionId: 'accept',
        reason: {
          kind: 'commitment',
          programmeNumber: 2,
          tonnes: 18,
          orders: 3,
          earlyBonus: 120,
        },
        options: [{ id: 'accept', price: {} }],
      };
      usePartnerProposalStore.setState({
        proposals: [
          question,
          { ...question, id: 'prop-dock-2' },
          { ...question, id: 'prop-dock-3', bookedIntake: true },
          { ...question, id: 'prop-dock-4', status: 'settled' },
        ] as never,
      });
    };

    it('counts the open questions on Overview on a phone, whose sheet leads with them', () => {
      layout.compact = true;
      askQuestions();
      render(<Dock activeMode="overview" onModeChange={() => {}} />);
      const overview = screen.getByRole('button', { name: 'Mill Overview' });
      expect(overview.querySelector('[data-dock-badge="overview"]')).toHaveTextContent('2');
      expect(overview).toHaveAttribute('aria-description', '2 questions for you');
      const more = screen.getByRole('button', { name: 'More workspaces and view controls' });
      expect(more.querySelector('[data-dock-badge="more"]')).toBeNull();
      // The slots are as they were: SCADA keeps its own on a phone.
      expect(screen.getByRole('button', { name: 'Simulated SCADA' })).toBeInTheDocument();
      expect(document.querySelectorAll('nav > [data-dock-mode]')).toHaveLength(4);
    });

    it('badges Chronicle, Safety, More, AI Partner and Datalinks without changing accessible names', () => {
      const signed = signCharter(createInitialState(), DEFAULT_CHARTER, 5, {
        reportId: null,
        qcTestIds: [],
        challengeIds: [],
        orders: [],
      }).state;
      useChronicleStore.setState({
        chronicle: { ...signed, upkeepShortfall: 30 },
      });
      useUIStore.setState({
        alerts: [
          {
            id: LINE_RESTART_ALERT_ID,
            type: 'warning',
            title: 'Line restart awaiting authorization',
            message: 'Authorize restart in Safety.',
            timestamp: new Date(),
            acknowledged: false,
          },
        ],
      });
      askQuestions();
      useKnowledgeStore.setState({ newEntries: new Set(['history-windmills']) });

      render(<Dock activeMode="overview" onModeChange={() => {}} onDatalinksOpen={() => {}} />);

      const chronicleBtn = screen.getByRole('button', { name: 'Mill Chronicle' });
      expect(chronicleBtn.querySelector('[data-dock-badge="chronicle"]')).toHaveTextContent('1');
      expect(chronicleBtn).toHaveAttribute('aria-description', '1 item awaiting attention');

      const safetyBtn = screen.getByRole('button', { name: 'Safety & Emergency' });
      expect(safetyBtn.querySelector('[data-dock-badge="safety"]')).toHaveTextContent('1');

      const moreBtn = screen.getByRole('button', { name: 'More workspaces and view controls' });
      // The partner's own button counts the questions with More closed, and
      // More counts only what is inside it.
      const partnerBtn = screen.getByRole('button', { name: 'AI Partner' });
      expect(partnerBtn.querySelector('[data-dock-badge="ai"]')).toHaveTextContent('2');
      expect(partnerBtn).toHaveAttribute('aria-description', '2 questions for you');
      expect(moreBtn.querySelector('[data-dock-badge="more"]')).toHaveTextContent('1');
      expect(
        screen.getByRole('button', { name: 'Mill Overview' }).querySelector('[data-dock-badge]')
      ).toBeNull();
      fireEvent.click(moreBtn);

      const datalinksItem = screen.getByRole('menuitem', { name: /Datalinks/ });
      expect(datalinksItem.querySelector('[data-dock-badge="datalinks"]')).toHaveTextContent('1');
    });
  });
});
