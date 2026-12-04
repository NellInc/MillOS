/**
 * Panel Preloader Utility
 *
 * Preloads lazy-loaded panel components during browser idle time
 * to eliminate jank when switching between panels.
 */

// Panel import functions - these match the lazy() definitions in ContextSidebar
const panelImports = {
  // High priority - commonly used panels, preload first
  ai: () => import('../../AICommandCenter'),
  scada: () => import('../../SCADAPanel'),
};

export type PanelKey = keyof typeof panelImports;
export type PanelPreloaders = Partial<Record<PanelKey, () => Promise<unknown>>>;

// Track which panels have been preloaded, are loading, or have an idle preload queued
const preloadedPanels = new Set<PanelKey>();
const inFlightPanels = new Set<PanelKey>();
const scheduledPanels = new Set<PanelKey>();

/**
 * Preload a specific panel
 */
export const preloadPanel = async (
  panel: PanelKey,
  loader?: () => Promise<unknown>
): Promise<void> => {
  if (preloadedPanels.has(panel) || inFlightPanels.has(panel)) return;
  scheduledPanels.delete(panel);
  inFlightPanels.add(panel);

  try {
    await (loader ? loader() : panelImports[panel]());
    preloadedPanels.add(panel);
  } catch {
    // Silently ignore preload failures - they'll load on demand
    console.debug(`Panel preload skipped: ${panel}`);
  } finally {
    inFlightPanels.delete(panel);
  }
};

const scheduleIdlePreload = (panel: PanelKey, loader?: () => Promise<unknown>): void => {
  if (preloadedPanels.has(panel) || inFlightPanels.has(panel) || scheduledPanels.has(panel)) return;
  scheduledPanels.add(panel);

  const run = () => {
    scheduledPanels.delete(panel);
    void preloadPanel(panel, loader);
  };

  if (typeof requestIdleCallback !== 'undefined') {
    requestIdleCallback(run, { timeout: 1500 });
  } else {
    setTimeout(run, 300);
  }
};

/**
 * Preload all panels during idle time
 * Uses requestIdleCallback to avoid blocking the main thread
 */
export const preloadAllPanels = (): void => {
  const panels = Object.keys(panelImports) as PanelKey[];
  let currentIndex = 0;

  const preloadNext = (deadline: IdleDeadline) => {
    // Load panels while we have idle time (at least 10ms)
    while (currentIndex < panels.length && deadline.timeRemaining() > 10) {
      const panel = panels[currentIndex];
      void preloadPanel(panel);
      currentIndex++;
    }

    // Schedule more work if we haven't finished
    if (currentIndex < panels.length) {
      requestIdleCallback(preloadNext, { timeout: 2000 });
    }
  };

  // Start preloading during idle time
  if (typeof requestIdleCallback !== 'undefined') {
    // Wait a bit for initial render to complete
    setTimeout(() => {
      requestIdleCallback(preloadNext, { timeout: 3000 });
    }, 1500);
  } else {
    // Fallback for browsers without requestIdleCallback
    setTimeout(() => {
      panels.forEach((panel) => {
        setTimeout(() => {
          void preloadPanel(panel);
        }, 100);
      });
    }, 2000);
  }
};

/**
 * Preload panels related to a specific mode
 */
export const preloadPanelsForMode = (mode: string, preloaders?: PanelPreloaders): void => {
  switch (mode) {
    case 'ai':
      void preloadPanel('ai', preloaders?.ai);
      break;
    case 'scada':
      void preloadPanel('scada', preloaders?.scada);
      break;
    case 'overview':
    case 'production':
    case 'safety':
    case 'settings':
    case 'management':
    case 'chronicle':
      // Warm AICommandCenter (small chunk) during idle time while another sidebar
      // panel is open so switching to AI Partner resolves synchronously; keep
      // SCADAPanel on-demand to avoid unnecessary network overhead.
      scheduleIdlePreload('ai', preloaders?.ai);
      break;
    default:
      break;
  }
};
