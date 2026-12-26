/**
 * AI Configuration Store for MillOS
 *
 * Manages AI mode settings, in-memory BYOK connection state, and usage tracking.
 *
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { safeJSONStorage } from './storage';
import {
  CLOUD_MODELS,
  cloudAIClient,
  DIRECT_BACKENDS,
  isLocalCompanionHost,
  openRouterTwin,
  type CloudBackend,
  type DirectBackend,
} from '../utils/cloudAIClient';
import { chatgptClient, type ChatGPTStatus } from '../utils/chatgptClient';
import { spendBudget, spendDigits } from '../utils/spendBudget';
import {
  webgpuClient,
  WebGPUClient,
  checkWebGPUAdapter,
  DEFAULT_WEBGPU_MODEL_ID,
  fastLaneByDefault,
  fastLaneDownloadGb,
  fastLaneModelId,
  WEBGPU_MODEL_PROFILES,
} from '../utils/webgpuClient';
import { downloadKey, isLocalModelDownloaded } from '../utils/localModelFiles';
import { logger } from '../utils/logger';
import { getStartupSnapshot, subscribeStartup } from '../utils/startupReadiness';
import { formatFixed, translate } from '../i18n';
import type { PlantClock } from '../utils/timeFormatting';
import { registerAlertCatalog, sanitizeKeyedLine, type KeyedLine } from '../i18n/alertCopy';
import { aiConfigStoreMessages } from './aiConfigStore.messages';
import type { StrategicPriority } from '../types';

// `gemini` is the persisted legacy ID for strategic-only mode, not a provider.
export type AIMode = 'heuristic' | 'gemini' | 'hybrid';

/** Which LLM backend powers the strategic layer (orthogonal to AIMode). */
export type LLMBackend = CloudBackend | 'webgpu' | 'chatgpt';

/** Lifecycle status of the local WebGPU neural core. */
export type WebGPUStatus =
  | 'idle'
  | 'checking'
  | 'unsupported'
  | 'loading'
  | 'compiling'
  | 'ready'
  | 'error';

// Standard direct-API rates for short text requests, checked 10 October 2026.
// Both selected models currently share this rate. Usage comes from provider
// responses, including reasoning tokens; provider invoices remain authoritative.
const STANDARD_COST_PER_1M = { input: 0.1, output: 0.5 };

const isDirectBackend = (value: unknown): value is DirectBackend =>
  (DIRECT_BACKENDS as readonly unknown[]).includes(value);
const isCloudBackend = (value: unknown): value is CloudBackend =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(CLOUD_MODELS, value);

/**
 * Per-1M-token standard pricing for the selected cloud model. This is an
 * estimate, not a provider invoice.
 */
export function getActiveCloudPricing(): { model: string; input: number; output: number } {
  const backend = useAIConfigStore.getState().llmBackend;
  if (backend === 'webgpu')
    return { model: translate(aiConfigStoreMessages, 'pricingOnDevice'), ...STANDARD_COST_PER_1M };
  if (backend === 'chatgpt')
    return {
      model: translate(aiConfigStoreMessages, 'pricingChatGPTPlan'),
      ...STANDARD_COST_PER_1M,
    };
  const cloud = isCloudBackend(backend) ? CLOUD_MODELS[backend] : undefined;
  if (!cloud) {
    return { model: String(backend), ...STANDARD_COST_PER_1M };
  }
  return {
    model: cloud.wire === 'openrouter' ? `OpenRouter ${cloud.label}` : cloud.id,
    input: cloud.inputPer1M,
    output: cloud.outputPer1M,
  };
}

/** The fast lane's own build, where it is a download beside the main model's. */
const laneBuild = (modelId: string): string | null =>
  fastLaneDownloadGb(modelId) > 0 ? fastLaneModelId(modelId) : null;

const sameSteps = (a: readonly string[] | undefined, b: readonly string[] | undefined) =>
  !!a && !!b && a.length === b.length && a.every((step, i) => step === b[i]);

interface CostTracking {
  sessionCost: number; // App-scoped provider-reported/estimated usage, including key tests
  reservedCost: number; // In-flight admission reservations
  uncertainCost: number; // Dispatched calls whose billing could not be confirmed
  totalInputTokens: number; // Provider-reported input tokens
  totalOutputTokens: number; // Provider-reported output tokens, including reasoning
  requestCount: number; // Number of API calls
  lastRequestCost: number; // Cost of most recent request
  sessionStartTime: number; // When this session started
}

interface StrategicState {
  priorities: StrategicPriority[]; // Structured strategic priorities
  legacyPriorities: string[]; // Legacy string priorities for backward compat
  lastDecisionTime: number | null; // Timestamp of last strategic decision
  isThinking: boolean; // Strategic layer actively reasoning
  actionPlan?: string[]; // 3-step action plan (immediate, short-term, prep)
  insight?: string; // Key observation from the strategic model
  tradeoff?: string; // Trade-off explanation
  focusMachine?: string; // Machine ID to prioritize
  asOf?: PlantClock; // The plant's clock when the model was asked
}

/** Why the last model request gave no plan, in its own words. */
export interface ModelFailure {
  message: string;
  /** Its key when it has one, so it rewords on a language switch. */
  copy: KeyedLine | null;
}

/** A client error's key (src/i18n/alertCopy); null for text a browser or server wrote. */
function keyedCopyOf(error: unknown): KeyedLine | null {
  return sanitizeKeyedLine((error as { copy?: unknown } | null)?.copy) ?? null;
}

/** Optional detail the strategic layer attaches to a set of priorities. */
export interface StrategicPlanDetails {
  actionPlan?: string[];
  insight?: string;
  tradeoff?: string;
  focusMachine?: string;
  asOf?: PlantClock;
}

interface AIConfigState {
  // Mode settings
  aiMode: AIMode;
  setAIMode: (mode: AIMode) => void;

  // API keys live only in cloudAIClient module memory. These flags drive UI.
  connectedProviders: Record<CloudBackend, boolean>;
  connectionEpoch: number;
  connectionError: string | null;
  /** connectionError's key when it has one: the settings word it in the language active now. */
  connectionErrorCopy: KeyedLine | null;
  chatgptStatus: ChatGPTStatus | null;
  chatgptError: string | null;
  /** chatgptError's key when it has one: the settings word it in the language active now. */
  chatgptErrorCopy: KeyedLine | null;
  refreshChatGPT: () => Promise<void>;
  setChatGPTError: (error: string | null, copy?: KeyedLine | null) => void;

  // One strategic backend at a time, with on-device WebGPU preserved.
  llmBackend: LLMBackend;
  setLLMBackend: (backend: LLMBackend) => void;

  // Local WebGPU neural core state
  webgpuStatus: WebGPUStatus;
  webgpuProgress: number; // 0..1 download/compile progress
  webgpuMessage: string; // display status line
  webgpuError: string | null;
  webgpuModelReady: boolean; // engine loaded & serving inference
  webgpuModelId: string;
  webgpuAdapterWarning: string | null; // advisory OOM/perf warning from adapter probe
  webgpuAdapterWarningCopy: KeyedLine | null; // its key, so it rewords on a language switch
  /** A second copy of the local model for routing (webgpuClient fast lane). Off is remembered where the device default is on. */
  webgpuFastLane: boolean;
  setWebGPUFastLane: (enabled: boolean) => Promise<void>;
  /**
   * The builds the player has agreed to download (localModelFiles downloadKey):
   * the Download button adds them, Cancel and Delete clear them, and only these
   * are loaded without being asked. Null is an on-device choice saved before
   * this was kept: the start-up load settles it by looking for the files.
   */
  webgpuDownloadAgreed: string[] | null;
  /** The model on offer is not the one agreed to: its size in GB, for one bell notice. */
  webgpuDownloadOffered: number | null;
  /** The player's press on Download: agree to what it fetches, and load it. */
  downloadWebGPUModel: () => Promise<boolean>;
  /** The bell has said once that the on-device model handles incidents. */
  onDeviceNoticeSeen: boolean;
  /** The on-device model routes and handles raised incidents itself. Off is remembered. */
  lightsOut: boolean;
  setLightsOut: (enabled: boolean) => void;
  /** Load the local model. `promote` (default true) mirrors cloud
   *  connect-time switch to Hybrid; the silent startup prewarm passes false so
   *  it never overrides a persisted aiMode. */
  loadWebGPUModel: (promote?: boolean) => Promise<boolean>;
  cancelWebGPUModelLoad: () => void;
  unloadWebGPUModel: () => Promise<void>;
  /** Resolves false when a downloaded copy could not be deleted. */
  deleteWebGPUCache: () => Promise<boolean>;

  /** True when the active LLM backend is ready to serve strategic decisions. */
  isLLMReady: () => boolean;

  // Strategic layer state
  strategic: StrategicState;
  /** Set when the last request failed or its answer could not be read; cleared by the next plan. */
  modelFailure: ModelFailure | null;
  setModelFailure: (failure: ModelFailure | null) => void;
  /** Record a strategic plan. Every detail field is replaced, so a new plan
   *  clears whatever the previous one said. */
  setStrategicPriorities: (priorities: string[], details?: StrategicPlanDetails) => void;
  setStrategicThinking: (thinking: boolean) => void;
  // Tactical layer state
  isTacticalThinking: boolean;
  setTacticalThinking: (thinking: boolean) => void;
  // Status shared between the background loop and the UI. No CPU or memory
  // reading: the rules layer has none (review 10, F3).
  systemStatus: {
    decisions: number;
    successRate: number;
  };
  updateSystemStatus: (status: Partial<AIConfigState['systemStatus']>) => void;
  // New structured priority management
  addStrategicPriority: (priority: Omit<StrategicPriority, 'id' | 'createdAt'>) => void;
  removeExpiredPriorities: () => void;
  getActiveWeight: (machineId: string) => number;

  // Cost tracking
  costTracking: CostTracking;
  spendCapUsd: number | null;
  setSpendCap: (value: number | null) => void;
  getFormattedCost: () => string;

  // Actions
  setCloudApiKey: (backend: CloudBackend, key: string) => Promise<boolean>;
  clearCloudApiKey: (backend: CloudBackend) => void;

  // AI Visualization toggles (all default OFF)
  showCascadeVisualization: boolean;
  showProductionTarget: boolean;
  showStrategicOverlay: boolean;
  showVCLDebug: boolean;
  showEnergyDashboard: boolean;
  showMultiObjective: boolean;
  showCostOverlay: boolean;
  setShowCascadeVisualization: (show: boolean) => void;
  setShowProductionTarget: (show: boolean) => void;
  setShowStrategicOverlay: (show: boolean) => void;
  setShowVCLDebug: (show: boolean) => void;
  setShowEnergyDashboard: (show: boolean) => void;
  setShowMultiObjective: (show: boolean) => void;
  setShowCostOverlay: (show: boolean) => void;
}

// Transient (non-reactive, non-persisted) flag coordinating an in-flight model
// load with a cancellation request. Module-scoped so it survives across the
// loadWebGPUModel/cancelWebGPUModelLoad closures without polluting store state.
let webgpuCancelRequested = false;
// Bumped by every load and every cancel, so a load whose adapter probe answers
// after a cancel (or after a newer load began) stops before downloading.
let webgpuLoadAttempt = 0;
let cloudKeyAttempt = 0;

export const useAIConfigStore = create<AIConfigState>()(
  persist(
    (set, get) => ({
      // Default to heuristic mode
      aiMode: 'heuristic',
      setAIMode: (mode) => {
        // Choosing a mode answers whatever the last request failed on.
        set({ aiMode: mode, modelFailure: null });
        logger.info(`[AIConfigStore] AI mode set to: ${mode}`);
      },

      // Connected means validated during this page session; no key is persisted.
      connectedProviders: {
        haiku: false,
        luna: false,
        sol: false,
        gemini: false,
        'openrouter-haiku': false,
        'openrouter-luna': false,
        'openrouter-sol': false,
        'openrouter-gemini': false,
      },
      connectionEpoch: 0,
      connectionError: null,
      connectionErrorCopy: null,
      chatgptStatus: null,
      chatgptError: null,
      chatgptErrorCopy: null,
      setChatGPTError: (error, copy = null) => set({ chatgptError: error, chatgptErrorCopy: copy }),
      refreshChatGPT: async () => {
        try {
          const status = await chatgptClient.status();
          set((state) => {
            const previous = state.chatgptStatus;
            const priorAccount = previous?.accounts.find((a) => a.id === previous.activeId);
            const nextAccount = status.accounts.find((a) => a.id === status.activeId);
            const changed =
              previous?.activeId !== status.activeId || priorAccount?.model !== nextAccount?.model;
            return {
              chatgptStatus: status,
              chatgptError: null,
              chatgptErrorCopy: null,
              connectionEpoch: changed ? state.connectionEpoch + 1 : state.connectionEpoch,
            };
          });
        } catch (error) {
          set({
            chatgptStatus: null,
            chatgptError:
              error instanceof Error
                ? error.message
                : translate(aiConfigStoreMessages, 'localCompanionUnavailable'),
            chatgptErrorCopy: keyedCopyOf(error),
          });
        }
      },

      llmBackend: isLocalCompanionHost() ? 'gemini' : 'openrouter-gemini',
      setLLMBackend: (backend: LLMBackend) => {
        // Direct provider keys stay on the local companion host; the public
        // site uses each model's OpenRouter twin.
        if (!isLocalCompanionHost() && isDirectBackend(backend)) backend = openRouterTwin(backend);
        cloudKeyAttempt += 1;
        cloudAIClient.cancelRequests();
        set((state) => ({
          llmBackend: backend,
          connectionEpoch: state.connectionEpoch + 1,
          connectionError: null,
          connectionErrorCopy: null,
          modelFailure: null,
        }));
        logger.info(`[AIConfigStore] LLM backend set to: ${backend}`);
        if (backend === 'chatgpt') void get().refreshChatGPT();
        // Choosing the on-device model only chooses it: the arrow keys move
        // through these tiles, and it is gigabytes. Its Download button fetches it.
        if (backend !== 'webgpu') {
          // Switched to a cloud backend — free the local model's GPU memory so
          // it stops competing with the 3D scene. Weights stay browser-cached,
          // so switching back re-loads from cache (no re-download).
          const s = get();
          if (
            s.webgpuStatus === 'checking' ||
            s.webgpuStatus === 'loading' ||
            s.webgpuStatus === 'compiling'
          ) {
            s.cancelWebGPUModelLoad();
          } else if (s.webgpuModelReady) {
            void s.unloadWebGPUModel();
          }
        }
      },

      // Local WebGPU neural core — starts idle; the engine is memory-only and
      // must be (re)loaded each session even though weights are browser-cached.
      webgpuStatus: 'idle',
      webgpuProgress: 0,
      webgpuMessage: '',
      webgpuError: null,
      webgpuModelReady: false,
      webgpuModelId: DEFAULT_WEBGPU_MODEL_ID,
      webgpuAdapterWarning: null,
      webgpuAdapterWarningCopy: null,
      webgpuFastLane: fastLaneByDefault(),
      setWebGPUFastLane: async (enabled) => {
        if (get().webgpuFastLane === enabled) return;
        const lane = laneBuild(get().webgpuModelId);
        set((state) => ({
          webgpuFastLane: enabled,
          // Its label states the size, so turning it on agrees to that build too.
          ...(enabled &&
          lane &&
          state.webgpuDownloadAgreed?.includes(downloadKey(state.webgpuModelId))
            ? {
                webgpuDownloadAgreed: [
                  ...new Set([...state.webgpuDownloadAgreed, downloadKey(lane)]),
                ],
              }
            : {}),
        }));
        // A loaded core picks it up straight away: the same weights, reloaded.
        if (get().webgpuModelReady) {
          set({ webgpuModelReady: false, webgpuStatus: 'idle' });
          await get().loadWebGPUModel(false);
        }
      },
      webgpuDownloadAgreed: [],
      webgpuDownloadOffered: null,
      downloadWebGPUModel: () => {
        const { webgpuModelId, webgpuFastLane } = get();
        const lane = webgpuFastLane ? laneBuild(webgpuModelId) : null;
        set({
          webgpuDownloadAgreed: [webgpuModelId, ...(lane ? [lane] : [])].map(downloadKey),
          webgpuDownloadOffered: null,
        });
        return get().loadWebGPUModel();
      },
      onDeviceNoticeSeen: false,
      lightsOut: true,
      setLightsOut: (enabled) => set({ lightsOut: enabled }),

      loadWebGPUModel: async (promote: boolean = true): Promise<boolean> => {
        // Idempotent: skip if already online or a load is already in flight, so
        // the startup prewarm and a manual click can't stack duplicate downloads.
        const current = get();
        if (current.webgpuModelReady) {
          return true;
        }
        if (
          current.webgpuStatus === 'checking' ||
          current.webgpuStatus === 'loading' ||
          current.webgpuStatus === 'compiling'
        ) {
          return false;
        }

        const attempt = ++webgpuLoadAttempt;
        set({
          webgpuStatus: 'checking',
          webgpuError: null,
          webgpuProgress: 0,
          webgpuMessage: translate(aiConfigStoreMessages, 'checkingWebGPU'),
        });

        const report = await checkWebGPUAdapter();
        // Cancelled during the probe: cancelWebGPUModelLoad already returned the UI to idle.
        if (attempt !== webgpuLoadAttempt) return false;
        if (!report.supported) {
          set({
            webgpuStatus: 'unsupported',
            webgpuModelReady: false,
            webgpuError: report.warning ?? translate(aiConfigStoreMessages, 'webgpuUnavailable'),
          });
          logger.warn('[AIConfigStore] WebGPU unsupported:', report.warning);
          return false;
        }

        webgpuCancelRequested = false;
        set({
          webgpuAdapterWarning: report.warning ?? null,
          webgpuAdapterWarningCopy: report.warningCopy ?? null,
          webgpuStatus: 'loading',
          webgpuProgress: 0,
          webgpuMessage: translate(aiConfigStoreMessages, 'initializingDownload'),
        });

        const ok = await webgpuClient.load(
          (p) => {
            if (webgpuCancelRequested) return; // stop reflecting progress once cancelled
            const lower = p.text.toLowerCase();
            const status: WebGPUStatus =
              lower.includes('compil') || lower.includes('shader') ? 'compiling' : 'loading';
            set({ webgpuStatus: status, webgpuProgress: p.progress, webgpuMessage: p.text });
          },
          get().webgpuModelId,
          get().webgpuFastLane
        );

        // Cancellation wins over the load result (which resolves false on cancel).
        if (webgpuCancelRequested) {
          webgpuCancelRequested = false;
          set({
            webgpuStatus: 'idle',
            webgpuModelReady: false,
            webgpuProgress: 0,
            webgpuMessage: '',
            webgpuError: null,
          });
          return false;
        }

        if (ok) {
          set((state) => ({
            webgpuStatus: 'ready',
            webgpuModelReady: true,
            webgpuProgress: 1,
            webgpuMessage: translate(aiConfigStoreMessages, 'localCoreOnline'),
            webgpuError: null,
            modelFailure: null,
            // Mirror the cloud auto-switch: a fresh local core lights up the
            // strategic layer via Hybrid mode (keeps fast heuristic tactical).
            // Promote from both heuristic and the legacy strategic-only mode, which runs the
            // strategic layer with the fast rules layer paused, which is an
            // explicit opt-in the player can re-select, not a sensible default
            // for a freshly loaded core. Only an already-'hybrid' mode is left
            // untouched. Skipped on the silent startup prewarm (promote=false)
            // to respect the persisted aiMode.
            aiMode: promote && state.aiMode !== 'hybrid' ? 'hybrid' : state.aiMode,
          }));
          logger.info('[AIConfigStore] WebGPU model ready');
          return true;
        }

        set({
          webgpuStatus: 'error',
          webgpuModelReady: false,
          webgpuError: translate(aiConfigStoreMessages, 'modelLoadFailed'),
        });
        return false;
      },

      cancelWebGPUModelLoad: (): void => {
        // Best-effort: web-llm cannot abort an in-flight fetch, so the current
        // request may still complete in the background, but the engine is freed
        // on completion and the UI returns to idle immediately.
        webgpuCancelRequested = true;
        webgpuLoadAttempt += 1;
        webgpuClient.cancelLoad();
        set({
          // Cancelled is no longer agreed: a reload does not start it again.
          webgpuDownloadAgreed: [],
          webgpuStatus: 'idle',
          webgpuProgress: 0,
          webgpuMessage: '',
          webgpuError: null,
        });
        logger.info('[AIConfigStore] WebGPU model load cancelled');
      },

      unloadWebGPUModel: async (): Promise<void> => {
        await webgpuClient.disconnect();
        set({
          webgpuModelReady: false,
          webgpuStatus: 'idle',
          webgpuProgress: 0,
          webgpuMessage: '',
          webgpuError: null,
        });
        logger.info('[AIConfigStore] WebGPU model unloaded');
      },

      deleteWebGPUCache: async (): Promise<boolean> => {
        await webgpuClient.disconnect();
        let deleted = true;
        // Every model MillOS has shipped, not only the current one: a browser
        // that downloaded Qwen3-4B before the switch to Qwen3.5-4B would
        // otherwise keep 2.3 GB this button could no longer reach.
        for (const modelId of new Set([
          get().webgpuModelId,
          ...Object.keys(WEBGPU_MODEL_PROFILES),
        ])) {
          try {
            await WebGPUClient.deleteModelCache(modelId);
          } catch (error) {
            deleted = false;
            logger.warn(`[AIConfigStore] Failed to delete WebGPU model cache ${modelId}:`, error);
          }
        }
        set({
          webgpuDownloadAgreed: [],
          onDeviceNoticeSeen: false,
          webgpuModelReady: false,
          webgpuStatus: 'idle',
          webgpuProgress: 0,
          webgpuMessage: '',
          webgpuError: null,
        });
        logger.info('[AIConfigStore] WebGPU model cache deleted');
        return deleted;
      },

      isLLMReady: (): boolean => {
        const state = get();
        return (
          (isCloudBackend(state.llmBackend) &&
            Object.prototype.hasOwnProperty.call(state.connectedProviders, state.llmBackend) &&
            state.connectedProviders[state.llmBackend]) ||
          (state.llmBackend === 'chatgpt' &&
            Boolean(
              state.chatgptStatus?.accounts.some(
                (account) =>
                  account.id === state.chatgptStatus?.activeId && account.signedIn && account.model
              )
            )) ||
          (state.llmBackend === 'webgpu' && state.webgpuModelReady)
        );
      },

      // Strategic layer state
      strategic: {
        priorities: [],
        legacyPriorities: [],
        lastDecisionTime: null,
        isThinking: false,
      },
      modelFailure: null,
      setModelFailure: (failure) => {
        if (get().modelFailure !== failure) set({ modelFailure: failure });
      },

      setStrategicPriorities: (priorities: string[], details?: StrategicPlanDetails) => {
        set((state) => ({
          modelFailure: null,
          strategic: {
            ...state.strategic,
            // Kept when a re-issued plan repeats them, as the action plan is
            // below, so the priority cards keep the player's dismissals.
            legacyPriorities: sameSteps(state.strategic.legacyPriorities, priorities)
              ? state.strategic.legacyPriorities
              : priorities,
            // Assigned explicitly (not spread) so a plan that omits a field
            // clears the previous plan's value instead of inheriting it. A
            // re-issued plan with the same steps keeps the previous array, so
            // the action-plan timeline (keyed by it) keeps its place instead of
            // restarting at step 1 on every strategic decision.
            actionPlan: sameSteps(state.strategic.actionPlan, details?.actionPlan)
              ? state.strategic.actionPlan
              : details?.actionPlan,
            insight: details?.insight,
            tradeoff: details?.tradeoff,
            focusMachine: details?.focusMachine,
            asOf: details?.asOf,
            lastDecisionTime: Date.now(),
          },
        }));
      },

      setStrategicThinking: (isThinking: boolean) => {
        set((state) => ({
          strategic: {
            ...state.strategic,
            isThinking,
          },
        }));
      },

      // Tactical state
      isTacticalThinking: false,
      setTacticalThinking: (isThinking: boolean) => set({ isTacticalThinking: isThinking }),

      // System status
      systemStatus: {
        decisions: 0,
        successRate: 0,
      },
      updateSystemStatus: (status) =>
        set((state) => ({
          systemStatus: {
            decisions:
              typeof status.decisions === 'number' && Number.isFinite(status.decisions)
                ? Math.max(0, status.decisions)
                : state.systemStatus.decisions,
            successRate:
              typeof status.successRate === 'number' && Number.isFinite(status.successRate)
                ? Math.min(100, Math.max(0, status.successRate))
                : state.systemStatus.successRate,
          },
        })),

      // Add a new structured strategic priority
      addStrategicPriority: (priority: Omit<StrategicPriority, 'id' | 'createdAt'>) => {
        const newPriority: StrategicPriority = {
          ...priority,
          id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          createdAt: Date.now(),
        };
        set((state) => ({
          strategic: {
            ...state.strategic,
            priorities: [...state.strategic.priorities, newPriority],
            lastDecisionTime: Date.now(),
          },
        }));
        logger.info(
          `[AIConfigStore] Added strategic priority: ${priority.priority} (weight: ${priority.weight})`
        );
      },

      // Remove expired priorities (called periodically by tactical layer)
      removeExpiredPriorities: () => {
        const now = Date.now();
        set((state) => {
          const activePriorities = state.strategic.priorities.filter((p) => p.expiresAt > now);
          if (activePriorities.length !== state.strategic.priorities.length) {
            logger.info(
              `[AIConfigStore] Removed ${state.strategic.priorities.length - activePriorities.length} expired priorities`
            );
          }
          return {
            strategic: {
              ...state.strategic,
              priorities: activePriorities,
            },
          };
        });
      },

      // Calculate total active weight for a machine (used by tactical scoring)
      getActiveWeight: (machineId: string): number => {
        const now = Date.now();
        const state = get();
        let totalWeight = 0;

        for (const p of state.strategic.priorities) {
          if (p.expiresAt <= now) continue; // Skip expired
          const weight = Number.isFinite(p.weight) && p.weight > 0 ? p.weight : 0;

          // Direct machine affinity match
          if (p.machineAffinities.includes(machineId)) {
            totalWeight += weight * 12; // 12/24/36/48/60 based on weight
          }

          // Fuzzy match for machine types (e.g., 'silo' matches 'silo-alpha')
          const machineType = machineId.split('-')[0].toLowerCase();
          if (p.machineAffinities.some((a) => a.toLowerCase().includes(machineType))) {
            totalWeight += weight * 6; // Lower bonus for type match
          }
        }

        return Math.min(Math.max(0, totalWeight), 100); // Cap at 0..100
      },

      // AI Visualization toggles. The production target now defaults CLOSED —
      // it starts collapsed to its small launcher pill (reopen via the pill or
      // the "T" shortcut). None of these are persisted (see partialize), so the
      // new default applies to existing players too without a persist-version bump.
      showCascadeVisualization: false,
      showProductionTarget: false,
      showStrategicOverlay: false,
      showVCLDebug: true,
      showEnergyDashboard: false,
      showMultiObjective: false,
      showCostOverlay: false,

      setShowCascadeVisualization: (show: boolean) => set({ showCascadeVisualization: show }),
      setShowProductionTarget: (show: boolean) => set({ showProductionTarget: show }),
      setShowStrategicOverlay: (show: boolean) => set({ showStrategicOverlay: show }),
      setShowVCLDebug: (show: boolean) => set({ showVCLDebug: show }),
      setShowEnergyDashboard: (show: boolean) => set({ showEnergyDashboard: show }),
      setShowMultiObjective: (show: boolean) => set({ showMultiObjective: show }),
      setShowCostOverlay: (show: boolean) => set({ showCostOverlay: show }),

      // Cost tracking - session state
      costTracking: {
        sessionCost: spendBudget.getSnapshot().spentUsd,
        reservedCost: spendBudget.getSnapshot().reservedUsd,
        uncertainCost: spendBudget.getSnapshot().uncertainUsd,
        totalInputTokens: spendBudget.getSnapshot().totalInputTokens,
        totalOutputTokens: spendBudget.getSnapshot().totalOutputTokens,
        requestCount: spendBudget.getSnapshot().requestCount,
        lastRequestCost: spendBudget.getSnapshot().lastRequestCost,
        sessionStartTime: spendBudget.getSnapshot().sessionStartTime,
      },
      spendCapUsd: spendBudget.getSnapshot().capUsd,
      setSpendCap: (value) => spendBudget.setCap(value),

      // Get formatted cost string
      getFormattedCost: () => {
        // An estimate of what this session may be billed: settled charges plus
        // calls in flight and dispatched calls whose billing is unknown (the
        // same pending sum the settings modal shows and the cap counts).
        const { sessionCost, reservedCost, uncertainCost } = get().costTracking;
        const amount =
          (Number.isFinite(sessionCost) ? sessionCost : 0) +
          (Number.isFinite(reservedCost) ? reservedCost : 0) +
          (Number.isFinite(uncertainCost) ? uncertainCost : 0);
        return translate(aiConfigStoreMessages, 'sessionCost', {
          amount: formatFixed(amount, spendDigits(amount)),
        });
      },

      setCloudApiKey: async (backend, key) => {
        const attempt = ++cloudKeyAttempt;
        set({ connectionError: null, connectionErrorCopy: null });
        try {
          await cloudAIClient.testKey(backend, key);
          if (attempt !== cloudKeyAttempt || get().llmBackend !== backend) return false;
          cloudAIClient.setKey(backend, key);
          set((state) => ({
            connectedProviders: { ...state.connectedProviders, [backend]: true },
            connectionEpoch: state.connectionEpoch + 1,
            aiMode: 'hybrid',
            connectionError: null,
            connectionErrorCopy: null,
            modelFailure: null,
          }));
          return true;
        } catch (error) {
          if (attempt === cloudKeyAttempt) {
            set({
              connectionError:
                error instanceof Error
                  ? error.message
                  : translate(aiConfigStoreMessages, 'connectionFailed'),
              // The client's errors carry their key; a browser's own text has none.
              connectionErrorCopy: keyedCopyOf(error),
            });
          }
          return false;
        }
      },
      clearCloudApiKey: (backend) => {
        cloudKeyAttempt += 1;
        cloudAIClient.clearKey(backend);
        set((state) => ({
          connectedProviders: { ...state.connectedProviders, [backend]: false },
          connectionEpoch: state.connectionEpoch + 1,
          aiMode: state.llmBackend === backend ? 'heuristic' : state.aiMode,
          connectionError: null,
          connectionErrorCopy: null,
          modelFailure: null,
        }));
      },
    }),
    {
      name: 'millos-ai-config',
      storage: safeJSONStorage,
      version: 2,
      migrate: (persistedState, version) => {
        // Version 0 stored the Google key in plaintext. Return a strict
        // whitelist so rehydration rewrites storage without that credential.
        const previous =
          persistedState && typeof persistedState === 'object'
            ? (persistedState as Record<string, unknown>)
            : {};
        const local = previous.llmBackend === 'webgpu';
        const saved = previous.llmBackend;
        const backend: LLMBackend = local
          ? 'webgpu'
          : version === 0
            ? isLocalCompanionHost()
              ? 'haiku'
              : 'openrouter-haiku'
            : saved === 'chatgpt' && isLocalCompanionHost()
              ? 'chatgpt'
              : isDirectBackend(saved)
                ? isLocalCompanionHost()
                  ? saved
                  : openRouterTwin(saved)
                : isCloudBackend(saved)
                  ? saved
                  : isLocalCompanionHost()
                    ? 'haiku'
                    : 'openrouter-haiku';
        return {
          llmBackend: backend,
          aiMode:
            local && (previous.aiMode === 'gemini' || previous.aiMode === 'hybrid')
              ? previous.aiMode
              : 'heuristic',
        };
      },
      partialize: (state) => ({
        // Preferences only. No API credential, validation state, or session cost.
        // A cloud strategic-only mode cannot resume after the memory-only key
        // disappears on reload. Save a safe tactical fallback instead. The
        // local model reloads from cache and the ChatGPT plan's sign-in lives
        // in the companion, so their mode is kept (until either is ready the
        // rules layer runs: isTacticalLayerActive).
        aiMode:
          state.llmBackend === 'webgpu' || state.llmBackend === 'chatgpt'
            ? state.aiMode
            : 'heuristic',
        // Persist the chosen backend; webgpuModelReady is intentionally NOT
        // persisted (the engine is memory-only and must be reloaded each session).
        llmBackend: state.llmBackend,
        // A lights-out switched off stays off: the persisted WebGPU backend
        // prewarms the model on a fresh page, and the on-device AI would take
        // the player's incidents again. On is the default, so nothing is saved.
        ...(state.lightsOut ? {} : { lightsOut: false }),
        // The fast lane is a second copy of the model in graphics memory. Off
        // where the device would turn it on is kept; on is never saved, so a
        // reload after a lost device falls back to this device's default.
        ...(fastLaneByDefault() && !state.webgpuFastLane ? { webgpuFastLane: false } : {}),
        // Kept beside another backend too, so a downloaded model is not asked
        // about again on the way back. Not saved while unsettled: absent means that.
        ...(state.webgpuDownloadAgreed &&
        (state.llmBackend === 'webgpu' || state.webgpuDownloadAgreed.length > 0)
          ? { webgpuDownloadAgreed: state.webgpuDownloadAgreed }
          : {}),
        ...(state.onDeviceNoticeSeen ? { onDeviceNoticeSeen: true } : {}),
      }),
      // Strict whitelist on rehydration: a corrupt or hand-edited same-version
      // storage record must never overwrite store actions, fake readiness, or
      // inject an unknown llmBackend that breaks CLOUD_MODELS lookups.
      merge: (persisted, current) => {
        const record =
          persisted !== null && typeof persisted === 'object' && !Array.isArray(persisted)
            ? (persisted as Record<string, unknown>)
            : {};
        const savedBackend = record.llmBackend;
        const llmBackend: LLMBackend =
          savedBackend === 'webgpu'
            ? 'webgpu'
            : savedBackend === 'chatgpt' && isLocalCompanionHost()
              ? 'chatgpt'
              : isDirectBackend(savedBackend)
                ? isLocalCompanionHost()
                  ? savedBackend
                  : openRouterTwin(savedBackend)
                : isCloudBackend(savedBackend)
                  ? savedBackend
                  : current.llmBackend;
        const savedMode = record.aiMode;
        const validMode =
          savedMode === 'heuristic' || savedMode === 'hybrid' || savedMode === 'gemini';
        const aiMode: AIMode =
          validMode && (llmBackend === 'webgpu' || llmBackend === 'chatgpt')
            ? savedMode
            : 'heuristic';
        return {
          ...current,
          llmBackend,
          aiMode,
          lightsOut: typeof record.lightsOut === 'boolean' ? record.lightsOut : current.lightsOut,
          webgpuFastLane:
            typeof record.webgpuFastLane === 'boolean'
              ? record.webgpuFastLane
              : current.webgpuFastLane,
          webgpuDownloadAgreed:
            Array.isArray(record.webgpuDownloadAgreed) &&
            record.webgpuDownloadAgreed.every((entry) => typeof entry === 'string')
              ? (record.webgpuDownloadAgreed as string[]).slice(0, 8)
              : llmBackend === 'webgpu'
                ? null
                : [],
          onDeviceNoticeSeen: record.onDeviceNoticeSeen === true,
        };
      },
    }
  )
);

// The AI panel words a kept failure in the language active now.
registerAlertCatalog('aiConfigStore', aiConfigStoreMessages);

// A lost WebGPU device leaves no model (see isEngineGoneError). Mark the core
// down so the strategic layer and the lights-out operator stand down, and
// reload it from the browser cache. At most once in ten minutes: a device that
// keeps losing memory is left for the player to reload.
const AUTO_RELOAD_GAP_MS = 10 * 60_000;
let lastAutoReload = -Infinity;
webgpuClient.onEngineLost(() => {
  const now = Date.now();
  const retry = now - lastAutoReload >= AUTO_RELOAD_GAP_MS;
  useAIConfigStore.setState({
    webgpuModelReady: false,
    webgpuStatus: retry ? 'idle' : 'error',
    webgpuProgress: 0,
    webgpuMessage: retry ? translate(aiConfigStoreMessages, 'modelLostReloading') : '',
    webgpuError: retry ? null : translate(aiConfigStoreMessages, 'modelLostAgain'),
    ...(retry
      ? {}
      : {
          modelFailure: {
            message: translate(aiConfigStoreMessages, 'modelLostAgain'),
            copy: { catalog: 'aiConfigStore', key: 'modelLostAgain' },
          },
        }),
  });
  if (!retry) return;
  lastAutoReload = now;
  void useAIConfigStore.getState().loadWebGPUModel(false);
});

spendBudget.subscribe(() => {
  const snapshot = spendBudget.getSnapshot();
  useAIConfigStore.setState({
    spendCapUsd: snapshot.capUsd,
    costTracking: {
      sessionCost: snapshot.spentUsd,
      reservedCost: snapshot.reservedUsd,
      uncertainCost: snapshot.uncertainUsd,
      totalInputTokens: snapshot.totalInputTokens,
      totalOutputTokens: snapshot.totalOutputTokens,
      requestCount: snapshot.requestCount,
      lastRequestCost: snapshot.lastRequestCost,
      sessionStartTime: snapshot.sessionStartTime,
    },
  });
});

/**
 * The start-up load of the on-device model: only what the player agreed to
 * download. A choice saved before that was kept is settled first, by whether
 * the files are here. Working if a save with no agreement fetches nothing.
 */
async function prewarmLocalModel(): Promise<void> {
  const store = useAIConfigStore;
  const { webgpuModelId } = store.getState();
  const lane = laneBuild(webgpuModelId);
  if (store.getState().webgpuDownloadAgreed === null) {
    const [main, routing] = await Promise.all([
      isLocalModelDownloaded(webgpuModelId),
      lane ? isLocalModelDownloaded(lane) : false,
    ]);
    // Answered meanwhile, by a press on Download or a switch to another model.
    const now = store.getState();
    if (now.webgpuDownloadAgreed !== null || now.llmBackend !== 'webgpu') return;
    store.setState({
      webgpuDownloadAgreed: main
        ? [webgpuModelId, ...(lane && routing ? [lane] : [])].map(downloadKey)
        : [],
    });
  }
  const { webgpuDownloadAgreed, webgpuFastLane } = store.getState();
  const agreed = webgpuDownloadAgreed ?? [];
  const mainAgreed = agreed.includes(downloadKey(webgpuModelId));
  const laneAgreed = lane !== null && agreed.includes(downloadKey(lane));
  const current = [webgpuModelId, ...(lane ? [lane] : [])].map(downloadKey);
  // Something was agreed to that is no longer on offer: say the new size once.
  if (agreed.some((entry) => !current.includes(entry))) {
    const laneGb = webgpuFastLane && !laneAgreed ? fastLaneDownloadGb(webgpuModelId) : 0;
    const mainGb = mainAgreed
      ? 0
      : (WEBGPU_MODEL_PROFILES[webgpuModelId as keyof typeof WEBGPU_MODEL_PROFILES]?.downloadGb ??
        0);
    store.setState({
      webgpuDownloadAgreed: agreed.filter((entry) => current.includes(entry)),
      webgpuDownloadOffered: mainGb + laneGb > 0 ? mainGb + laneGb : null,
    });
  }
  if (!mainAgreed) return;
  // The routing build is a download of its own, so it waits for its tick too.
  if (webgpuFastLane && lane && !laneAgreed) store.setState({ webgpuFastLane: false });
  // promote=false: a silent reload must not override the persisted aiMode.
  await store.getState().loadWebGPUModel(false);
}

// Initialize on module load (will run after rehydration)
if (typeof window !== 'undefined') {
  // Prewarm the local model if WebGPU was the persisted backend.
  // Wait until the 3D startup cover has lifted (ready or explicitly opened) so
  // WebGPU weight downloads and compute-shader compilation never contend with
  // 3D asset loading, WebGL shader prewarm, or the 45-frame settle window.
  const prewarm = () => {
    if (useAIConfigStore.getState().llmBackend === 'webgpu') void prewarmLocalModel();
    if (useAIConfigStore.getState().llmBackend === 'chatgpt') {
      void useAIConfigStore.getState().refreshChatGPT();
    }
  };
  let scheduled = false;
  const schedulePrewarm = () => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(prewarm, 2500);
  };
  const isStartupDone = () => {
    const snap = getStartupSnapshot();
    return snap.ready || snap.opened;
  };
  if (isStartupDone()) {
    schedulePrewarm();
  } else {
    const unsubscribe = subscribeStartup(() => {
      if (isStartupDone()) {
        unsubscribe();
        schedulePrewarm();
      }
    });
  }
}
