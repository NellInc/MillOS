/**
 * The two things the bell says about the on-device model, each once: that it
 * now handles incidents, when it first becomes ready, and that the model on
 * offer is a new download. Information only, so neither reaches the HUD's
 * notice line or the public address (D-054). Their rows open the AI settings,
 * where both are answered (StatusHUD).
 */
import { alertText, registerAlertCatalog } from '../i18n/alertCopy';
import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import { useAIConfigStore } from '../stores/aiConfigStore';
import { useUIStore } from '../stores/uiStore';
import { localModelNoticeMessages } from './localModelNotices.messages';

const CATALOG = 'localModel';
registerAlertCatalog(CATALOG, localModelNoticeMessages);

const HANDLES_ID = 'local-model-handles-incidents';
const OFFER_ID = 'local-model-offer';
export const opensAISettings = (alertId: string): boolean =>
  alertId === HANDLES_ID || alertId === OFFER_ID;

function file(id: string, key: 'handles' | 'offer', params?: Record<string, number>): void {
  const copy = {
    catalog: CATALOG,
    title: `${key}Title`,
    message: `${key}Message`,
    ...(params ? { params } : {}),
  };
  useUIStore.getState().addAlert({
    id,
    type: 'info',
    ...alertText({ title: '', message: '', copy }),
    timestamp: new Date(),
    acknowledged: false,
    copy,
  });
}

type Config = ReturnType<typeof useAIConfigStore.getState>;

function look(state: Config, previous?: Config): void {
  if (isBenchmarkRuntime()) return;
  // On the change to ready, so a page that starts with it ready says nothing twice.
  if (
    state.webgpuModelReady &&
    previous?.webgpuModelReady === false &&
    state.lightsOut &&
    !state.onDeviceNoticeSeen
  ) {
    useAIConfigStore.setState({ onDeviceNoticeSeen: true });
    file(HANDLES_ID, 'handles');
  }
  const { webgpuDownloadOffered: size } = state;
  if (size !== null && size !== previous?.webgpuDownloadOffered) file(OFFER_ID, 'offer', { size });
}

/** Returns the stop. */
export function watchLocalModelNotices(): () => void {
  look(useAIConfigStore.getState());
  return useAIConfigStore.subscribe(look);
}
