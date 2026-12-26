/**
 * The page scripts/validate-interface-layout.mjs measures: the game's own
 * interface, stores and shortcuts, without the 3D world. Only that script
 * bundles this file, and nothing here ships.
 *
 * `window.layoutCheck` hands it the stores, so it can set each state directly.
 */
import { createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EVENT_DECK } from '../../src/chronicle/eventDeck';
import { DeferredOperationalUI } from '../../src/components/DeferredOperationalUI';
import { BAKERY } from '../../src/constants/meadowWay';
import { useInterfaceScale } from '../../src/hooks/useInterfaceScale';
import { useKeyboardShortcuts } from '../../src/hooks/useKeyboardShortcuts';
import { useMobileDetection } from '../../src/hooks/useMobileDetection';
import { useWorkplaceAutoplay } from '../../src/simulation/workplaceAutoplay';
import { useAIConfigStore } from '../../src/stores/aiConfigStore';
import { useAnnouncementsStore } from '../../src/stores/announcementsStore';
import { useChronicleStore } from '../../src/stores/chronicleStore';
import { useGameSimulationStore } from '../../src/stores/gameSimulationStore';
import { servingZ } from '../../src/stores/meadowLoaf';
import { useMobileControlStore } from '../../src/stores/mobileControlStore';
import { useOperationsCampaignStore } from '../../src/stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../../src/stores/partnerProposalStore';
import { useProductionStore } from '../../src/stores/productionStore';
import { useSafetyStore } from '../../src/stores/safetyStore';
import { useUIStore } from '../../src/stores/uiStore';
import { useWorkplaceStore } from '../../src/stores/workplaceStore';
import { stepPartnerProposals } from '../../src/systems/partnerProposalRuntime';
import { mockMachines } from '../../src/test/fixtures/mockMachines';
import { clearFirstPersonPose, writeFirstPersonPose } from '../../src/utils/firstPersonPose';

const nothing = () => {};
const layoutCheck = {
  ai: useAIConfigStore,
  announcements: useAnnouncementsStore,
  autoplay: useWorkplaceAutoplay,
  campaign: useOperationsCampaignStore,
  chronicle: useChronicleStore,
  unsigned: useChronicleStore.getState().chronicle,
  // The event with the most to read is the tallest card.
  longestEvent: EVENT_DECK.reduce((longest, event) =>
    JSON.stringify(event).length > JSON.stringify(longest).length ? event : longest
  ).id,
  mobile: useMobileControlStore,
  proposals: usePartnerProposalStore,
  safety: useSafetyStore,
  simulation: useGameSimulationStore,
  ui: useUIStore,
  workplace: useWorkplaceStore,
  stepPartnerProposals,
  /** Where the walker stands: nowhere, in the hall, or at the bakery's counter. */
  walkTo: (place) => {
    if (place === 'hall') writeFirstPersonPose(-20, 10, 0);
    else if (place === 'bakery') writeFirstPersonPose(BAKERY.counter + 0.7, servingZ, 0);
    else clearFirstPersonPose();
  },
};
window.layoutCheck = layoutCheck;
// The scene fills this list in the game, and without it no Inspector opens.
useProductionStore.getState().setMachines(mockMachines);

function InterfaceAlone() {
  useInterfaceScale();
  const screen = useMobileDetection();
  const fpsMode = useUIStore((state) => state.fpsMode);
  const [machine, setMachine] = useState(null);
  const [forklift, setForklift] = useState(null);
  const [aiPanel, setAIPanel] = useState(false);
  const [scadaPanel, setSCADAPanel] = useState(false);
  const [speed, setSpeed] = useState(0.8);
  const [zones, setZones] = useState(false);
  const [notice, setNotice] = useState(null);

  const selectMachine = (id) =>
    setMachine(useProductionStore.getState().machines.find((each) => each.id === id) ?? null);
  layoutCheck.selectMachine = selectMachine;
  layoutCheck.selectForklift = setForklift;

  useKeyboardShortcuts({
    showAIPanel: aiPanel,
    setShowAIPanel: setAIPanel,
    showSCADAPanel: scadaPanel,
    setShowSCADAPanel: setSCADAPanel,
    selectedMachine: machine,
    setSelectedMachine: setMachine,
    selectedForklift: forklift,
    setSelectedForklift: setForklift,
    productionSpeed: speed,
    setProductionSpeed: setSpeed,
    showZones: zones,
    setShowZones: setZones,
    autoRotate: false,
    setAutoRotate: nothing,
    setQualityNotification: setNotice,
  });

  return createElement(DeferredOperationalUI, {
    productionSpeed: speed,
    setProductionSpeed: setSpeed,
    showZones: zones,
    setShowZones: setZones,
    selectedMachine: machine,
    selectedForklift: forklift,
    onCloseSelection: () => {
      setMachine(null);
      setForklift(null);
    },
    onClearForklift: () => setForklift(null),
    showAIPanel: aiPanel,
    showSCADAPanel: scadaPanel,
    onAIPanelChange: setAIPanel,
    onSCADAPanelChange: setSCADAPanel,
    onFocusMachine: selectMachine,
    isMobile: screen.isMobile,
    touchControls: screen.isMobile,
    isCompactLayout: screen.isCompactLayout,
    isLandscape: screen.isLandscape,
    fpsMode,
    showFpsInstructions: false,
    onDismissFpsInstructions: nothing,
    qualityNotification: notice,
    enableAudioReactive: false,
  });
}

createRoot(document.getElementById('root')).render(createElement(InterfaceAlone));
