/**
 * AI Settings Modal for MillOS
 *
 * Configure the strategic AI backend:
 * - Public: OpenRouter BYOK for the models in CLOUD_MODELS (cloudAIClient.ts),
 *   each tile with the most an hour of plans can cost.
 * - Localhost: the same four models direct (Anthropic, OpenAI, Google BYOK),
 *   plus ChatGPT companion sign-in.
 * - Local (WebGPU): on-device Qwen3.5-4B neural core via @mlc-ai/web-llm — no
 *   API key, no cost, no data leaving the device after the one-time weight
 *   download. Its tile only selects it; the Download button states the size and
 *   starts it. Mirrors the CABAL workspace WebGPU brain.
 */

import React, { useState, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useReducedMotion } from '../hooks/useReducedMotion';
import {
  X,
  Key,
  CheckCircle,
  AlertTriangle,
  Loader2,
  Zap,
  Brain,
  Trash2,
  Cpu,
  Cloud,
  Download,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAIConfigStore } from '../stores/aiConfigStore';
import { handleRovingKeyDown } from '../utils/rovingFocus';
import {
  cloudAIClient,
  CLOUD_MODELS,
  DIRECT_BACKENDS,
  isLocalCompanionHost,
  maxHourlyCostUsd,
  openRouterTwin,
  type CloudBackend,
  type CloudModel,
} from '../utils/cloudAIClient';
import { chatgptClient, type ChatGPTModel } from '../utils/chatgptClient';
import { spendDigits } from '../utils/spendBudget';
import {
  WebGPUClient,
  checkWebGPUSupport,
  DEFAULT_WEBGPU_MODEL_LABEL,
  DEFAULT_WEBGPU_MODEL_SIZE,
  fastLaneDownloadGb,
  fastLaneVramGb,
  fastLaneModelId,
} from '../utils/webgpuClient';
import { isLocalModelDownloaded } from '../utils/localModelFiles';
import { STRATEGIC_INTERVAL_SECONDS } from '../utils/strategicCadence';
import { keyedText } from '../i18n/alertCopy';
import { useFocusTrap } from '../hooks/useFocusTrap';
import {
  createTranslator,
  formatFixed,
  LOCALES,
  translate,
  useLocale,
  useT,
  type Locale,
} from '../i18n';
import { aiConfigStoreMessages } from '../stores/aiConfigStore.messages';
import { webgpuClientMessages } from '../utils/webgpuClient.messages';
import { aiSettingsModalMessages } from './AISettingsModal.messages';

/**
 * The local model's error is stored as text, worded in the language active
 * when it happened (aiConfigStore, webgpuClient). One of these catalogue
 * messages is shown in the language chosen now; text the browser or the
 * model library wrote is shown as written.
 */
const MODEL_ERROR_COPY = [
  ...(['webgpuUnavailable', 'modelLoadFailed', 'modelLostAgain'] as const).map(
    (key) => (locale: Locale) => createTranslator(aiConfigStoreMessages, locale)(key)
  ),
  ...(['noAdapter', 'probeFailed'] as const).map(
    (key) => (locale: Locale) => createTranslator(webgpuClientMessages, locale)(key)
  ),
];
function modelErrorText(stored: string, locale: Locale): string {
  const copy = MODEL_ERROR_COPY.find((word) => LOCALES.some((from) => word(from) === stored));
  return copy ? copy(locale) : stored;
}

/** The public site offers each direct model through OpenRouter. */
const OPEN_ROUTER_BACKENDS = DIRECT_BACKENDS.map((backend) => openRouterTwin(backend));

const KEY_CONSOLES: Record<CloudModel['wire'], string> = {
  anthropic: 'https://platform.claude.com/settings/keys',
  openai: 'https://platform.openai.com/api-keys',
  google: 'https://aistudio.google.com/apikey',
  openrouter: 'https://openrouter.ai/settings/keys',
};

// Visualization Toggles Component
const VisualizationToggles: React.FC = () => {
  const t = useT(aiSettingsModalMessages);
  const showCascadeVisualization = useAIConfigStore((s) => s.showCascadeVisualization);
  const showProductionTarget = useAIConfigStore((s) => s.showProductionTarget);
  const showStrategicOverlay = useAIConfigStore((s) => s.showStrategicOverlay);
  const showVCLDebug = useAIConfigStore((s) => s.showVCLDebug);
  const showEnergyDashboard = useAIConfigStore((s) => s.showEnergyDashboard);
  const showMultiObjective = useAIConfigStore((s) => s.showMultiObjective);
  const showCostOverlay = useAIConfigStore((s) => s.showCostOverlay);
  const setShowCascadeVisualization = useAIConfigStore((s) => s.setShowCascadeVisualization);
  const setShowProductionTarget = useAIConfigStore((s) => s.setShowProductionTarget);
  const setShowStrategicOverlay = useAIConfigStore((s) => s.setShowStrategicOverlay);
  const setShowVCLDebug = useAIConfigStore((s) => s.setShowVCLDebug);
  const setShowEnergyDashboard = useAIConfigStore((s) => s.setShowEnergyDashboard);
  const setShowMultiObjective = useAIConfigStore((s) => s.setShowMultiObjective);
  const setShowCostOverlay = useAIConfigStore((s) => s.setShowCostOverlay);

  // `key` is the actual keyboard shortcut wired in useKeyboardShortcuts.ts.
  // Toggles without a registered key handler omit `key` (button-only).
  const toggles: Array<{
    label: string;
    key?: string;
    enabled: boolean;
    setEnabled: (v: boolean) => void;
  }> = [
    {
      label: t('toggleCascade'),
      key: 'K',
      enabled: showCascadeVisualization,
      setEnabled: setShowCascadeVisualization,
    },
    {
      label: t('toggleStrategic'),
      key: 'J',
      enabled: showStrategicOverlay,
      setEnabled: setShowStrategicOverlay,
    },
    {
      label: t('toggleTarget'),
      key: 'T',
      enabled: showProductionTarget,
      setEnabled: setShowProductionTarget,
    },
    {
      label: t('toggleEnergy'),
      key: 'U',
      enabled: showEnergyDashboard,
      setEnabled: setShowEnergyDashboard,
    },
    {
      label: t('toggleMultiObjective'),
      key: 'Y',
      enabled: showMultiObjective,
      setEnabled: setShowMultiObjective,
    },
    {
      label: t('toggleCost'),
      key: '$',
      enabled: showCostOverlay,
      setEnabled: setShowCostOverlay,
    },
    // No keyboard handler registered: button-only toggle.
    { label: t('toggleVcl'), enabled: showVCLDebug, setEnabled: setShowVCLDebug },
  ];

  return (
    <div className="p-3 rounded-lg bg-slate-800/50 space-y-2">
      <h3 className="block text-sm font-medium text-slate-300 mb-2">{t('overlaysHeading')}</h3>
      <div className="grid grid-cols-2 gap-2">
        {toggles.map((toggle) => (
          <button
            type="button"
            key={toggle.label}
            onClick={() => toggle.setEnabled(!toggle.enabled)}
            aria-pressed={toggle.enabled}
            className={`min-h-11 p-2 rounded-lg border text-left transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              toggle.enabled
                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                : 'bg-slate-700/50 border-slate-600 text-slate-200 hover:border-slate-500'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">{toggle.label}</span>
              {toggle.key && (
                <kbd className="px-1.5 py-0.5 text-[0.6875rem] bg-slate-600 rounded">
                  {toggle.key}
                </kbd>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};

/**
 * Local WebGPU neural core panel — download/compile progress, ready/error
 * state, and model-cache management. Mirrors the CABAL ModelLoader UX, but
 * non-blocking (MillOS's local AI is optional, not a hard app gate).
 */
const WebGPUModelPanel: React.FC = () => {
  const t = useT(aiSettingsModalMessages);
  const locale = useLocale();
  const webgpuStatus = useAIConfigStore((s) => s.webgpuStatus);
  const webgpuProgress = useAIConfigStore((s) => s.webgpuProgress);
  const webgpuMessage = useAIConfigStore((s) => s.webgpuMessage);
  const webgpuError = useAIConfigStore((s) => s.webgpuError);
  const webgpuModelReady = useAIConfigStore((s) => s.webgpuModelReady);
  const webgpuAdapterWarning = useAIConfigStore((s) => s.webgpuAdapterWarning);
  const webgpuAdapterWarningCopy = useAIConfigStore((s) => s.webgpuAdapterWarningCopy);
  const webgpuModelId = useAIConfigStore((s) => s.webgpuModelId);
  const downloadWebGPUModel = useAIConfigStore((s) => s.downloadWebGPUModel);
  const cancelWebGPUModelLoad = useAIConfigStore((s) => s.cancelWebGPUModelLoad);
  const unloadWebGPUModel = useAIConfigStore((s) => s.unloadWebGPUModel);
  const deleteWebGPUCache = useAIConfigStore((s) => s.deleteWebGPUCache);
  const lightsOut = useAIConfigStore((s) => s.lightsOut);
  const setLightsOut = useAIConfigStore((s) => s.setLightsOut);
  const fastLane = useAIConfigStore((s) => s.webgpuFastLane);
  const setFastLane = useAIConfigStore((s) => s.setWebGPUFastLane);

  const supported = checkWebGPUSupport();
  const [cacheInfo, setCacheInfo] = useState<{
    cached: boolean;
    anyCached: boolean;
    /** The main model is here, whatever else the next load needs. */
    mainCached: boolean;
    size: string | null;
  }>({ cached: false, anyCached: false, mainCached: false, size: null });
  // A routing-lane build is a download of its own; a same-build lane adds nothing.
  const laneDownloadGb = fastLaneDownloadGb(webgpuModelId);
  const [busy, setBusy] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  // Cancel download removes itself; the load button takes its place, so focus
  // goes there instead of falling to <body>, outside the dialog's focus trap.
  const loadButtonRef = useRef<HTMLButtonElement | null>(null);
  const [refocusLoad, setRefocusLoad] = useState(false);
  const mountedRef = useRef(true);
  const cacheReqSeqRef = useRef(0);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshCache = useCallback(async () => {
    const seq = ++cacheReqSeqRef.current;
    try {
      const lane = fastLaneDownloadGb(webgpuModelId) > 0 ? fastLaneModelId(webgpuModelId) : null;
      const [mainCached, laneCached, storage] = await Promise.all([
        isLocalModelDownloaded(webgpuModelId),
        lane ? isLocalModelDownloaded(lane) : Promise.resolve(false),
        WebGPUClient.getCacheStorageSize(),
      ]);
      if (!mountedRef.current || seq !== cacheReqSeqRef.current) return;
      // Downloaded means everything the next load needs is here.
      const cached = mainCached && (!lane || !fastLane || laneCached);
      setCacheInfo({
        cached,
        anyCached: mainCached || laneCached,
        mainCached,
        size: storage?.formatted ?? null,
      });
    } catch {
      if (!mountedRef.current || seq !== cacheReqSeqRef.current) return;
      setCacheInfo({ cached: false, anyCached: false, mainCached: false, size: null });
    }
  }, [webgpuModelId, fastLane]);

  useEffect(() => {
    refreshCache();
  }, [refreshCache, webgpuModelReady]);

  const isLoadingState =
    webgpuStatus === 'checking' || webgpuStatus === 'loading' || webgpuStatus === 'compiling';
  const percent = Number.isFinite(webgpuProgress)
    ? Math.min(100, Math.max(0, Math.round(webgpuProgress * 100)))
    : 0;

  useEffect(() => {
    if (!refocusLoad || isLoadingState) return;
    setRefocusLoad(false);
    loadButtonRef.current?.focus();
  }, [refocusLoad, isLoadingState]);

  // Load, Unload and Delete each remove the button pressed (Load gives way to
  // Cancel download, and that to Unload when the model is ready). While focus
  // was last placed by one of them, a drop to <body> (or to a rescue landing
  // around the panel) moves to the panel's first usable button instead, inside
  // the dialog's focus trap. Focus the player moves elsewhere ends it.
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [keepActionFocus, setKeepActionFocus] = useState(false);
  useEffect(() => {
    const panel = panelRef.current;
    if (!keepActionFocus || !panel) return;
    const active = document.activeElement;
    const droppedFocus = !active || !active.isConnected || active.contains(panel);
    if (!droppedFocus) {
      if (!panel.contains(active)) setKeepActionFocus(false);
      return;
    }
    panel.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
  }, [keepActionFocus, isLoadingState, webgpuModelReady, cacheInfo.cached, busy]);

  const handleLoad = useCallback(async () => {
    await downloadWebGPUModel();
    if (mountedRef.current) {
      await refreshCache();
    }
  }, [downloadWebGPUModel, refreshCache]);

  const handleUnload = useCallback(async () => {
    setBusy(true);
    try {
      await unloadWebGPUModel();
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [unloadWebGPUModel]);

  const handleDeleteCache = useCallback(async () => {
    setBusy(true);
    setDeleteFailed(false);
    try {
      const deleted = await deleteWebGPUCache();
      if (!mountedRef.current) return;
      setDeleteFailed(!deleted);
      await refreshCache();
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [deleteWebGPUCache, refreshCache]);

  return (
    <div ref={panelRef} className="p-3 rounded-lg bg-slate-800/50 space-y-3">
      <div className="flex items-center gap-2">
        <Cpu className="w-4 h-4 text-emerald-400" aria-hidden="true" />
        <span className="text-sm font-medium text-slate-300">{t('localCoreTitle')}</span>
        {webgpuModelReady && (
          <span className="ml-auto flex items-center gap-1 text-xs text-green-400">
            <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
            {t('online')}
          </span>
        )}
      </div>

      {/* Model info */}
      <div className="flex justify-between text-[0.6875rem] text-slate-300 font-mono">
        <span>{t('modelInfo', { model: DEFAULT_WEBGPU_MODEL_LABEL })}</span>
        <span>{t('backendInfo')}</span>
      </div>

      {/* Unsupported */}
      {!supported && (
        <div role="alert" className="flex items-start gap-2 text-xs text-red-400">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <span>{t('webgpuUnavailable')}</span>
        </div>
      )}

      {/* Adapter advisory (OOM / perf risk) */}
      {supported && webgpuAdapterWarning && (
        <div className="flex items-start gap-2 text-[0.6875rem] text-amber-400 leading-relaxed">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <span>{keyedText(webgpuAdapterWarningCopy ?? undefined, webgpuAdapterWarning)}</span>
        </div>
      )}

      {/* Progress */}
      {isLoadingState && (
        <div>
          <div className="flex justify-between text-[0.6875rem] text-slate-300 font-mono mb-1">
            <span className="uppercase tracking-wider">
              {webgpuStatus === 'compiling' ? t('compilingShaders') : t('downloadingWeights')}
            </span>
            <span className="tabular-nums text-emerald-300">{formatFixed(percent, 0)}%</span>
          </div>
          <div className="w-full h-2 bg-slate-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all motion-reduce:transition-none duration-300 ease-out rounded-full"
              style={{ width: `${percent}%` }}
            />
          </div>
          {webgpuMessage && (
            <p className="text-[0.6875rem] text-slate-300 mt-1 truncate">{webgpuMessage}</p>
          )}
          <button
            type="button"
            onClick={() => {
              cancelWebGPUModelLoad();
              setRefocusLoad(true);
            }}
            className="mt-2 min-h-11 w-full py-1.5 px-3 bg-slate-700/50 border border-slate-600 rounded text-slate-300 text-xs font-medium hover:bg-slate-700 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {t('cancelDownload')}
          </button>
        </div>
      )}

      {/* Error */}
      {!isLoadingState && webgpuError && (
        <div role="alert" className="flex items-start gap-2 text-xs text-red-400">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <span>{modelErrorText(webgpuError, locale)}</span>
        </div>
      )}

      {/* Actions */}
      {supported && (
        <div className="space-y-2">
          {/* The one way a download starts: choosing the tile only chooses it. */}
          {!webgpuModelReady && !isLoadingState && (
            <button
              type="button"
              ref={loadButtonRef}
              onClick={() => {
                setKeepActionFocus(true);
                void handleLoad();
              }}
              disabled={busy}
              className="min-h-11 w-full flex items-center justify-center gap-2 py-2 px-4 bg-emerald-600/20 border border-emerald-600/50 rounded-lg text-emerald-400 text-sm font-medium hover:bg-emerald-600/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              {/* The download's size is its cost, so it sits on the button (D14). */}
              {webgpuError
                ? t('tryAgain')
                : cacheInfo.cached
                  ? t('loadModel')
                  : t('downloadAndLoad', {
                      size: formatFixed(
                        (cacheInfo.mainCached ? 0 : DEFAULT_WEBGPU_MODEL_SIZE.downloadGb) +
                          (fastLane ? laneDownloadGb : 0),
                        1
                      ),
                    })}
            </button>
          )}

          {webgpuModelReady && (
            <button
              type="button"
              onClick={() => {
                setKeepActionFocus(true);
                void handleUnload();
              }}
              disabled={busy}
              className="min-h-11 w-full py-2 px-4 bg-slate-700/50 border border-slate-600 rounded-lg text-slate-300 text-sm font-medium hover:bg-slate-700 disabled:opacity-50 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {t('unloadModel')}
            </button>
          )}

          <label className="flex min-h-11 items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={lightsOut}
              onChange={(event) => setLightsOut(event.target.checked)}
              className="h-6 w-6 shrink-0 rounded accent-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            />
            <span>{t('lightsOutLabel')}</span>
          </label>
          <label className="flex min-h-11 items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={fastLane}
              disabled={busy || isLoadingState}
              onChange={(event) => void setFastLane(event.target.checked)}
              className="h-6 w-6 shrink-0 rounded accent-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            />
            <span>
              {laneDownloadGb > 0
                ? t('fastLaneLabelDownload', {
                    download: formatFixed(laneDownloadGb, 1),
                    size: formatFixed(fastLaneVramGb(webgpuModelId), 1),
                  })
                : t('fastLaneLabel', { size: formatFixed(fastLaneVramGb(webgpuModelId), 1) })}
            </span>
          </label>

          {/* Easy delete — prominent and available whenever a model is cached,
              loaded or not (unloads first, then clears the browser cache). */}
          {cacheInfo.anyCached && (
            <button
              type="button"
              onClick={() => {
                setKeepActionFocus(true);
                void handleDeleteCache();
              }}
              disabled={busy || isLoadingState}
              data-testid="delete-webgpu-model"
              className="min-h-11 w-full flex items-center justify-center gap-2 py-2 px-4 bg-red-900/30 border border-red-700/40 rounded-lg text-red-400 text-sm font-medium hover:bg-red-900/50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              {busy ? t('deleting') : t('deleteModel')}
            </button>
          )}
          {deleteFailed && (
            <p role="alert" className="text-xs text-red-400">
              {t('deleteModelFailed')}
            </p>
          )}

          <p className="text-[0.6875rem] text-slate-300 font-mono">
            {cacheInfo.cached
              ? cacheInfo.size
                ? t('cachedWithSize', { size: cacheInfo.size })
                : t('cachedInBrowser')
              : t('notDownloaded')}
          </p>
        </div>
      )}
    </div>
  );
};

interface AISettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function ChatGPTPanel() {
  const t = useT(aiSettingsModalMessages);
  const status = useAIConfigStore((s) => s.chatgptStatus);
  const storedStatusError = useAIConfigStore((s) => s.chatgptError);
  const statusErrorCopy = useAIConfigStore((s) => s.chatgptErrorCopy);
  // Re-rendered by useT on a language switch, so a keyed error reads in the language active now.
  const statusError =
    storedStatusError && keyedText(statusErrorCopy ?? undefined, storedStatusError);
  const refresh = useAIConfigStore((s) => s.refreshChatGPT);
  const [models, setModels] = useState<ChatGPTModel[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [returningId, setReturningId] = useState('');
  const local = ['127.0.0.1', 'localhost'].includes(window.location.hostname);
  const active = status?.accounts.find((account) => account.id === status.activeId);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!active?.signedIn) {
      setModels([]);
      return;
    }
    let cancelled = false;
    void chatgptClient
      .models()
      .then((nextModels) => {
        if (!cancelled && mountedRef.current) setModels(nextModels);
      })
      .catch((cause) => {
        if (!cancelled && mountedRef.current) {
          setError(
            cause instanceof Error
              ? cause.message
              : translate(aiSettingsModalMessages, 'modelCatalogUnavailable')
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [active?.id, active?.signedIn]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await refresh();
    } catch (cause) {
      if (mountedRef.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : translate(aiSettingsModalMessages, 'chatgptOperationFailed')
        );
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  return (
    <div className="p-3 rounded-lg bg-slate-800/50 space-y-3">
      <p className="text-sm font-medium text-slate-200">{t('chatgptTitle')}</p>
      <p className="text-xs text-slate-300">
        {t('chatgptIntroBefore')}
        <code>npm run play:chatgpt</code>
        {t('chatgptIntroAfter')}
      </p>
      {local && active?.signedIn ? (
        <>
          <p className="text-xs text-green-400">
            {t('connectedAs', { account: active.email || t('chatgptAccountFallback') })}
          </p>
          {status && status.accounts.length > 1 && (
            <select
              aria-label={t('chatgptAccountLabel')}
              value={status.activeId || ''}
              disabled={busy}
              onChange={(event) => void run(() => chatgptClient.selectAccount(event.target.value))}
              className="min-h-11 w-full p-2 bg-slate-900 border border-slate-600 rounded text-white text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {status.accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.email || account.id}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label={t('planModelLabel')}
            value={active.model || ''}
            disabled={busy}
            onChange={(event) => void run(() => chatgptClient.selectModel(event.target.value))}
            className="min-h-11 w-full p-2 bg-slate-900 border border-slate-600 rounded text-white text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <option value="">{t('selectPlanModel')}</option>
            {models.map((model) => (
              <option key={model.slug} value={model.slug}>
                {model.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const confirmed = await chatgptClient.signOut();
                if (!confirmed) {
                  setError(translate(aiSettingsModalMessages, 'signOutUnconfirmed'));
                }
              })
            }
            className="min-h-11 rounded px-1 text-xs text-slate-300 underline disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {t('signOutLocally')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                window.location.assign(await chatgptClient.start());
              })
            }
            className="min-h-11 rounded px-1 text-xs text-slate-300 underline disabled:opacity-50 ml-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {t('addAccount')}
          </button>
        </>
      ) : local ? (
        <>
          {status && status.accounts.length > 0 && (
            <>
              <select
                aria-label={t('reconnectAccount')}
                value={returningId || status.accounts[0].id}
                disabled={busy}
                onChange={(event) => setReturningId(event.target.value)}
                className="min-h-11 w-full p-2 bg-slate-900 border border-slate-600 rounded text-white text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {status.accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.email || account.id}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    window.location.assign(
                      await chatgptClient.start(returningId || status.accounts[0].id)
                    );
                  })
                }
                className="min-h-11 w-full p-2 bg-cyan-600/20 border border-cyan-500/40 rounded text-cyan-300 text-sm disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {t('reconnectAccount')}
              </button>
            </>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                window.location.assign(await chatgptClient.start());
              })
            }
            className="min-h-11 rounded px-1 text-xs text-slate-300 underline disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {status?.accounts.length ? t('addAccount') : t('continueWithChatGPT')}
          </button>
        </>
      ) : null}
      {(error || (local && statusError)) && (
        <p role="alert" className="text-xs text-red-400">
          {error || statusError}
        </p>
      )}
    </div>
  );
}

export function AISettingsModal({ isOpen, onClose }: AISettingsModalProps) {
  const reducedMotion = useReducedMotion();
  const t = useT(aiSettingsModalMessages);
  // Selected, not the whole store: this modal is always mounted, and a bare
  // useAIConfigStore() would re-render it on every status and cost update.
  const {
    aiMode,
    setAIMode,
    connectedProviders,
    connectionError,
    connectionErrorCopy,
    setCloudApiKey,
    clearCloudApiKey,
    llmBackend,
    setLLMBackend,
    webgpuModelReady,
    chatgptStatus,
    refreshChatGPT,
    spendCapUsd,
    setSpendCap,
    costTracking,
  } = useAIConfigStore(
    useShallow((s) => ({
      aiMode: s.aiMode,
      setAIMode: s.setAIMode,
      connectedProviders: s.connectedProviders,
      connectionError: s.connectionError,
      connectionErrorCopy: s.connectionErrorCopy,
      setCloudApiKey: s.setCloudApiKey,
      clearCloudApiKey: s.clearCloudApiKey,
      llmBackend: s.llmBackend,
      setLLMBackend: s.setLLMBackend,
      webgpuModelReady: s.webgpuModelReady,
      chatgptStatus: s.chatgptStatus,
      refreshChatGPT: s.refreshChatGPT,
      spendCapUsd: s.spendCapUsd,
      setSpendCap: s.setSpendCap,
      costTracking: s.costTracking,
    }))
  );

  const [inputKey, setInputKey] = useState('');
  const [keyEntryOpen, setKeyEntryOpen] = useState(false);
  // Enter key gives way to the key field, and Disconnect key to Enter key: each
  // takes focus from the button it replaces, which would leave it on <body>.
  const keyInputRef = useRef<HTMLInputElement | null>(null);
  const keyEntryButtonRef = useRef<HTMLButtonElement | null>(null);
  const [refocusKey, setRefocusKey] = useState<'field' | 'entry' | null>(null);
  useEffect(() => {
    if (!refocusKey) return;
    const target = refocusKey === 'field' ? keyInputRef.current : keyEntryButtonRef.current;
    if (!target) return;
    setRefocusKey(null);
    target.focus();
  }, [refocusKey, keyEntryOpen]);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [showLLMConfirmation, setShowLLMConfirmation] = useState(false);
  // The confirmation's buttons remove the confirmation; focus returns to the
  // mode its choice leaves selected, not to <body> outside the focus trap.
  const hybridModeRef = useRef<HTMLButtonElement | null>(null);
  const modelOnlyModeRef = useRef<HTMLButtonElement | null>(null);
  const [refocusMode, setRefocusMode] = useState<'hybrid' | 'model' | null>(null);
  useEffect(() => {
    if (!refocusMode || showLLMConfirmation) return;
    setRefocusMode(null);
    (refocusMode === 'hybrid' ? hybridModeRef : modelOnlyModeRef).current?.focus();
  }, [refocusMode, showLLMConfirmation]);
  const [capInput, setCapInput] = useState(spendCapUsd?.toString() ?? '');
  const [capError, setCapError] = useState<string | null>(null);
  const [openRouterConsent, setOpenRouterConsent] = useState(false);
  useEffect(() => setCapInput(spendCapUsd?.toString() ?? ''), [spendCapUsd]);

  const modalRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const llmConfirmRafRef = useRef<number | null>(null);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
      if (llmConfirmRafRef.current !== null) {
        cancelAnimationFrame(llmConfirmRafRef.current);
        llmConfirmRafRef.current = null;
      }
    };
  }, []);
  const handleClose = useCallback(() => {
    requestSeqRef.current += 1;
    if (llmConfirmRafRef.current !== null) {
      cancelAnimationFrame(llmConfirmRafRef.current);
      llmConfirmRafRef.current = null;
    }
    setIsTesting(false);
    setInputKey('');
    setKeyEntryOpen(false);
    setOpenRouterConsent(false);
    setTestResult(null);
    setShowLLMConfirmation(false);
    onClose();
  }, [onClose]);
  useFocusTrap(modalRef as React.RefObject<HTMLElement>, isOpen, handleClose);

  // The ACTIVE backend's readiness unlocks the operating-mode controls.
  const isLocal = llmBackend === 'webgpu';
  const isChatGPT = llmBackend === 'chatgpt';
  const cloudBackend =
    !isLocal && !isChatGPT && Object.prototype.hasOwnProperty.call(CLOUD_MODELS, llmBackend)
      ? (llmBackend as CloudBackend)
      : null;
  const needsOpenRouterConsent = cloudBackend?.startsWith('openrouter-') ?? false;
  const modelLabel = cloudBackend
    ? CLOUD_MODELS[cloudBackend].label
    : isChatGPT
      ? 'ChatGPT'
      : t('localModelLabel');
  const chatgptAccount = chatgptStatus?.accounts.find(
    (account) => account.id === chatgptStatus.activeId
  );
  const llmReady = cloudBackend
    ? Boolean(
        connectedProviders &&
        Object.prototype.hasOwnProperty.call(connectedProviders, cloudBackend) &&
        connectedProviders[cloudBackend]
      )
    : isChatGPT
      ? Boolean(chatgptAccount?.signedIn && chatgptAccount.model)
      : webgpuModelReady;
  // What actually runs: a mode that needs a model reads as Heuristic until the
  // selected one is ready, as the engine and the Command Center badge treat it.
  const shownMode = llmReady ? aiMode : 'heuristic';
  useEffect(() => {
    if (isOpen && isChatGPT) void refreshChatGPT();
  }, [isOpen, isChatGPT, refreshChatGPT]);

  const selectBackend = (backend: CloudBackend | 'webgpu' | 'chatgpt') => {
    requestSeqRef.current += 1;
    setIsTesting(false);
    setInputKey('');
    setKeyEntryOpen(false);
    setOpenRouterConsent(false);
    setTestResult(null);
    setLLMBackend(backend);
  };

  const handleTestConnection = useCallback(async () => {
    if (!cloudBackend || !inputKey.trim() || (needsOpenRouterConsent && !openRouterConsent)) return;
    const seq = ++requestSeqRef.current;
    setIsTesting(true);
    setTestResult(null);
    try {
      await cloudAIClient.testKey(cloudBackend, inputKey.trim());
      if (
        mountedRef.current &&
        seq === requestSeqRef.current &&
        useAIConfigStore.getState().llmBackend === cloudBackend
      ) {
        setTestResult({
          success: true,
          message: cloudBackend.startsWith('openrouter-')
            ? translate(aiSettingsModalMessages, 'keyVerifiedOpenRouter')
            : translate(aiSettingsModalMessages, 'keyVerified'),
        });
      }
    } catch (error) {
      if (
        mountedRef.current &&
        seq === requestSeqRef.current &&
        useAIConfigStore.getState().llmBackend === cloudBackend
      ) {
        setTestResult({
          success: false,
          message:
            error instanceof Error
              ? error.message
              : translate(aiSettingsModalMessages, 'connectionFailed'),
        });
      }
    } finally {
      if (mountedRef.current && seq === requestSeqRef.current) {
        setIsTesting(false);
      }
    }
  }, [cloudBackend, inputKey, needsOpenRouterConsent, openRouterConsent]);

  const handleSave = useCallback(async () => {
    if (!cloudBackend || !inputKey.trim() || (needsOpenRouterConsent && !openRouterConsent)) return;
    const seq = ++requestSeqRef.current;
    setIsTesting(true);
    setTestResult(null);
    try {
      const success = await setCloudApiKey(cloudBackend, inputKey.trim());
      if (
        mountedRef.current &&
        seq === requestSeqRef.current &&
        useAIConfigStore.getState().llmBackend === cloudBackend
      ) {
        if (success) {
          setTestResult({
            success: true,
            message: translate(aiSettingsModalMessages, 'connectedForSession'),
          });
          setInputKey('');
          setKeyEntryOpen(false);
          setOpenRouterConsent(false);
        } else if (!useAIConfigStore.getState().connectionError) {
          // The store's connectionError is already shown under the model status;
          // a second copy here read the same reason twice.
          setTestResult({
            success: false,
            message: translate(aiSettingsModalMessages, 'connectionFailed'),
          });
        }
      }
    } finally {
      if (mountedRef.current && seq === requestSeqRef.current) {
        setIsTesting(false);
      }
    }
  }, [cloudBackend, inputKey, needsOpenRouterConsent, openRouterConsent, setCloudApiKey]);

  const handleClear = useCallback(() => {
    if (!cloudBackend) return;
    clearCloudApiKey(cloudBackend);
    setInputKey('');
    setKeyEntryOpen(false);
    setOpenRouterConsent(false);
    setTestResult(null);
    setRefocusKey('entry');
  }, [cloudBackend, clearCloudApiKey]);

  if (!isOpen) return null;

  const safeSessionCost = Number.isFinite(costTracking.sessionCost)
    ? Math.max(0, costTracking.sessionCost)
    : 0;
  const safePendingCost =
    (Number.isFinite(costTracking.reservedCost) ? Math.max(0, costTracking.reservedCost) : 0) +
    (Number.isFinite(costTracking.uncertainCost) ? Math.max(0, costTracking.uncertainCost) : 0);

  return (
    <AnimatePresence>
      <motion.div
        initial={reducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={reducedMotion ? undefined : { opacity: 0 }}
        transition={reducedMotion ? { duration: 0 } : undefined}
        className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 backdrop-blur-sm"
        onClick={handleClose}
      >
        <motion.div
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-settings-title"
          // Focusable, so a click on its text keeps focus (and Escape) in the dialog.
          tabIndex={-1}
          initial={reducedMotion ? false : { scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={reducedMotion ? undefined : { scale: 0.9, opacity: 0 }}
          transition={reducedMotion ? { duration: 0 } : undefined}
          className="relative w-full max-w-md max-h-[85vh] mx-4 my-4 bg-slate-900 rounded-xl border border-slate-700 shadow-2xl overflow-hidden flex flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-slate-700">
            <div className="flex items-center gap-2">
              <Brain className="w-5 h-5 text-cyan-400" aria-hidden="true" />
              <h2 id="ai-settings-title" className="text-lg font-semibold text-white">
                {t('title')}
              </h2>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label={t('closeSettings')}
              className="min-h-11 min-w-11 flex items-center justify-center rounded-lg hover:bg-slate-800 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <X className="w-5 h-5 text-slate-300" aria-hidden="true" />
            </button>
          </div>

          {/* Content */}
          <div className="p-4 space-y-4 flex-1 overflow-y-auto overscroll-contain">
            {/* Backend Selector */}
            <div className="p-3 rounded-lg bg-slate-800/50 space-y-2">
              <h3 className="block text-sm font-medium text-slate-300">{t('backendLabel')}</h3>
              <div
                className="grid grid-cols-2 gap-2"
                role="radiogroup"
                aria-label={t('backendLabel')}
                onKeyDown={(event) => handleRovingKeyDown(event, 'radio')}
              >
                {(isLocalCompanionHost() ? DIRECT_BACKENDS : OPEN_ROUTER_BACKENDS).map(
                  (backend, index) => {
                    const backendList = isLocalCompanionHost()
                      ? DIRECT_BACKENDS
                      : OPEN_ROUTER_BACKENDS;
                    const anyListedSelected =
                      backendList.includes(llmBackend as never) ||
                      llmBackend === 'webgpu' ||
                      (isLocalCompanionHost() && llmBackend === 'chatgpt');
                    return (
                      <button
                        type="button"
                        key={backend}
                        role="radio"
                        aria-checked={llmBackend === backend}
                        tabIndex={
                          llmBackend === backend || (!anyListedSelected && index === 0) ? 0 : -1
                        }
                        onClick={() => selectBackend(backend)}
                        className={`min-h-11 p-2 rounded-lg border text-center transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                          llmBackend === backend
                            ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400'
                            : 'bg-slate-700/50 border-slate-600 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <Cloud className="w-4 h-4 mx-auto mb-1" aria-hidden="true" />
                        <div className="text-xs font-medium">{CLOUD_MODELS[backend].label}</div>
                        <div className="text-[0.6875rem] opacity-80">
                          {CLOUD_MODELS[backend].provider} •{' '}
                          {CLOUD_MODELS[backend].recommended ? t('recommended') : 'BYOK'}
                        </div>
                        <div className="text-[0.6875rem] tabular-nums">
                          {t('hourlyCeiling', {
                            amount: formatFixed(maxHourlyCostUsd(backend), 2),
                          })}
                        </div>
                      </button>
                    );
                  }
                )}
                <button
                  type="button"
                  role="radio"
                  aria-checked={llmBackend === 'chatgpt'}
                  tabIndex={llmBackend === 'chatgpt' && isLocalCompanionHost() ? 0 : -1}
                  disabled={!isLocalCompanionHost()}
                  onClick={() => selectBackend('chatgpt')}
                  className={`min-h-11 p-2 rounded-lg border text-center transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    llmBackend === 'chatgpt'
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400'
                      : 'bg-slate-700/50 border-slate-600 text-slate-300 hover:border-slate-500 disabled:opacity-50'
                  }`}
                >
                  <Cloud className="w-4 h-4 mx-auto mb-1" aria-hidden="true" />
                  <div className="text-xs font-medium">{t('chatgptPlan')}</div>
                  <div className="text-[0.6875rem] opacity-80">{t('localCompanion')}</div>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={llmBackend === 'webgpu'}
                  tabIndex={llmBackend === 'webgpu' ? 0 : -1}
                  onClick={() => selectBackend('webgpu')}
                  className={`min-h-11 p-2 rounded-lg border text-center transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    llmBackend === 'webgpu'
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
                      : 'bg-slate-700/50 border-slate-600 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Cpu className="w-4 h-4 mx-auto mb-1" aria-hidden="true" />
                  <div className="text-xs font-medium">{t('localWebGPU')}</div>
                  <div className="text-[0.6875rem] opacity-80">{t('onDeviceFree')}</div>
                </button>
              </div>
            </div>

            {/* Browser-session BYOK admission limit. No key or cap is stored on a server. */}
            <form
              className="p-3 rounded-lg bg-slate-800/50 space-y-2"
              autoComplete="off"
              onSubmit={(event) => {
                event.preventDefault();
                try {
                  setSpendCap(capInput.trim() ? Number(capInput) : null);
                  setCapError(null);
                } catch (error) {
                  setCapError(
                    error instanceof Error
                      ? error.message
                      : translate(aiSettingsModalMessages, 'invalidCostCap')
                  );
                }
              }}
            >
              <label htmlFor="ai-cost-cap" className="block text-sm font-medium text-slate-300">
                {t('costCapLabel')}
              </label>
              <div className="flex gap-2">
                <input
                  id="ai-cost-cap"
                  type="number"
                  min="0.01"
                  max="1000"
                  step="0.01"
                  placeholder={t('costCapPlaceholder')}
                  value={capInput}
                  onChange={(event) => setCapInput(event.target.value)}
                  className="min-h-11 min-w-0 flex-1 px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                />
                <button
                  type="submit"
                  className="min-h-11 px-3 py-2 rounded-lg bg-cyan-600/20 border border-cyan-500/40 text-cyan-300 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  {t('apply')}
                </button>
              </div>
              <p className="text-xs tabular-nums text-slate-300">
                {t('costUsage', {
                  used: formatFixed(safeSessionCost, spendDigits(safeSessionCost)),
                  pending: formatFixed(safePendingCost, spendDigits(safePendingCost)),
                })}
                {spendCapUsd === null || !Number.isFinite(spendCapUsd)
                  ? t('noCap')
                  : t('capSet', { cap: formatFixed(spendCapUsd, 2) })}
              </p>
              <p className="text-[0.6875rem] text-slate-300">{t('costNote')}</p>
              {capError && (
                <p role="alert" className="text-xs text-red-400">
                  {capError}
                </p>
              )}
            </form>

            {/* Current Status */}
            <div className="p-3 rounded-lg bg-slate-800/50">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-300">{t('currentMode')}</span>
                <div className="flex items-center gap-2">
                  {shownMode === 'gemini' && (
                    <>
                      <Zap className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                      <span className="text-sm font-medium text-cyan-400">
                        {isLocal ? t('localOnly') : t('modelOnly', { model: modelLabel })}
                      </span>
                    </>
                  )}
                  {shownMode === 'hybrid' && (
                    <>
                      <Zap className="w-4 h-4 text-teal-400" aria-hidden="true" />
                      <span className="text-sm font-medium text-teal-400">{t('hybridMode')}</span>
                    </>
                  )}
                  {shownMode === 'heuristic' && (
                    <>
                      <Brain className="w-4 h-4 text-amber-400" aria-hidden="true" />
                      <span className="text-sm font-medium text-amber-400">{t('heuristic')}</span>
                    </>
                  )}
                </div>
              </div>

              {cloudBackend && llmReady && (
                <div className="mt-2 flex items-center gap-2 text-sm text-green-400">
                  <CheckCircle className="w-4 h-4" aria-hidden="true" />
                  <span>{t('connectedStatus', { model: modelLabel })}</span>
                </div>
              )}

              {isLocal && webgpuModelReady && (
                <div className="mt-2 flex items-center gap-2 text-sm text-green-400">
                  <CheckCircle className="w-4 h-4" aria-hidden="true" />
                  <span>{t('localCoreOnline', { model: DEFAULT_WEBGPU_MODEL_LABEL })}</span>
                </div>
              )}

              {cloudBackend && connectionError && (
                <div role="alert" className="mt-2 flex items-center gap-2 text-sm text-red-400">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  <span>{keyedText(connectionErrorCopy ?? undefined, connectionError)}</span>
                </div>
              )}
            </div>

            {/* Cloud BYOK key flow */}
            {cloudBackend && (
              <div className="space-y-2">
                <label htmlFor="cloud-api-key" className="block text-sm font-medium text-slate-300">
                  {t('apiKeyLabel', { provider: CLOUD_MODELS[cloudBackend].provider })}
                </label>
                {/* Keep the password field unmounted until requested: autocomplete=off did not stop browser autofill. */}
                {keyEntryOpen ? (
                  <div className="relative">
                    <Key
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      ref={keyInputRef}
                      id="cloud-api-key"
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={512}
                      value={inputKey}
                      onChange={(e) => setInputKey(e.target.value)}
                      placeholder={
                        llmReady
                          ? t('placeholderUpdate')
                          : t('placeholderEnter', {
                              provider: CLOUD_MODELS[cloudBackend].provider,
                            })
                      }
                      className="min-h-11 w-full pl-10 pr-4 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400"
                    />
                  </div>
                ) : (
                  <button
                    ref={keyEntryButtonRef}
                    type="button"
                    onClick={() => {
                      setKeyEntryOpen(true);
                      setRefocusKey('field');
                    }}
                    className="min-h-11 w-full px-3 py-2 rounded-lg border border-slate-600 bg-slate-800 text-left text-sm text-cyan-300 hover:border-cyan-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {llmReady
                      ? t('replaceKey', { provider: CLOUD_MODELS[cloudBackend].provider })
                      : t('enterKey', { provider: CLOUD_MODELS[cloudBackend].provider })}
                  </button>
                )}
                <p className="text-xs text-slate-300">
                  {t('getKeyFrom')}{' '}
                  <a
                    href={KEY_CONSOLES[CLOUD_MODELS[cloudBackend].wire]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-6 items-center rounded text-cyan-400 underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {t('providerConsole', { provider: CLOUD_MODELS[cloudBackend].provider })}
                  </a>
                </p>
                {cloudBackend.startsWith('openrouter-') && (
                  <>
                    <p className="text-xs text-slate-300">{t('openRouterKeyAdvice')}</p>
                    <label className="flex min-h-11 items-start gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={openRouterConsent}
                        onChange={(event) => setOpenRouterConsent(event.target.checked)}
                        className="mt-0.5 h-6 w-6 shrink-0 rounded accent-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                      />
                      <span>{t('openRouterConsent')}</span>
                    </label>
                  </>
                )}
                <p className="text-[0.6875rem] text-slate-300 leading-relaxed">
                  {t('keyMemoryNote', { provider: CLOUD_MODELS[cloudBackend].provider })}{' '}
                  {cloudBackend.startsWith('openrouter-')
                    ? t('keyCheckFree')
                    : t('keyTestsBillable')}
                </p>
              </div>
            )}

            {/* Local WebGPU model flow */}
            {isLocal && <WebGPUModelPanel />}
            {isChatGPT && <ChatGPTPanel />}

            {/* BYOK connection result */}
            {cloudBackend && testResult && (
              <motion.div
                role="alert"
                initial={reducedMotion ? false : { opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reducedMotion ? { duration: 0 } : undefined}
                className={`p-3 rounded-lg flex items-center gap-2 ${
                  testResult.success
                    ? 'bg-green-500/20 border border-green-500/30'
                    : 'bg-red-500/20 border border-red-500/30'
                }`}
              >
                {testResult.success ? (
                  <CheckCircle className="w-4 h-4 text-green-400" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-red-400" aria-hidden="true" />
                )}
                <span
                  className={`text-sm ${testResult.success ? 'text-green-400' : 'text-red-400'}`}
                >
                  {testResult.message}
                </span>
              </motion.div>
            )}

            {/* Mode Selector (shown once a backend is ready) */}
            {llmReady && (
              <div className="p-3 rounded-lg bg-slate-800/50 space-y-3">
                <h3 className="block text-sm font-medium text-slate-300">{t('operatingMode')}</h3>
                <div
                  className="grid grid-cols-3 gap-2"
                  role="radiogroup"
                  aria-label={t('operatingMode')}
                  onKeyDown={(event) => handleRovingKeyDown(event, 'radio')}
                >
                  <button
                    type="button"
                    onClick={() => setAIMode('heuristic')}
                    role="radio"
                    aria-checked={aiMode === 'heuristic'}
                    tabIndex={aiMode === 'heuristic' ? 0 : -1}
                    className={`min-h-11 p-2 rounded-lg border text-center transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                      aiMode === 'heuristic'
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-400'
                        : 'bg-slate-700/50 border-slate-600 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <Brain className="w-4 h-4 mx-auto mb-1" aria-hidden="true" />
                    <div className="text-xs font-medium">{t('heuristic')}</div>
                  </button>
                  <button
                    type="button"
                    ref={hybridModeRef}
                    onClick={() => setAIMode('hybrid')}
                    role="radio"
                    aria-checked={aiMode === 'hybrid'}
                    tabIndex={aiMode === 'hybrid' ? 0 : -1}
                    className={`min-h-11 p-2 rounded-lg border text-center transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                      aiMode === 'hybrid'
                        ? 'bg-teal-500/20 border-teal-500/50 text-teal-300'
                        : 'bg-slate-700/50 border-slate-600 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <Zap className="w-4 h-4 mx-auto mb-1" aria-hidden="true" />
                    <div className="text-xs font-medium">{t('hybrid')}</div>
                  </button>
                  <button
                    type="button"
                    ref={modelOnlyModeRef}
                    onClick={() => {
                      if (aiMode !== 'gemini') {
                        setShowLLMConfirmation(true);
                      }
                    }}
                    role="radio"
                    aria-checked={aiMode === 'gemini'}
                    tabIndex={aiMode === 'gemini' ? 0 : -1}
                    className={`min-h-11 p-2 rounded-lg border text-center transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                      aiMode === 'gemini'
                        ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400'
                        : 'bg-slate-700/50 border-slate-600 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <Zap className="w-4 h-4 mx-auto mb-1" aria-hidden="true" />
                    {/* One label per mode, no caption under it (D14). */}
                    <div className="text-xs font-medium">
                      {isLocal ? t('localOnly') : t('modelOnly', { model: modelLabel })}
                    </div>
                  </button>
                </div>
              </div>
            )}

            {/* LLM-only mode confirmation */}
            {showLLMConfirmation && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={reducedMotion ? { duration: 0 } : undefined}
                className="p-4 rounded-lg bg-cyan-900/30 border border-cyan-500/40 space-y-3"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-teal-500/20">
                    <Zap className="w-5 h-5 text-teal-400" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white mb-1">{t('considerHybrid')}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      <strong className="text-teal-300">{t('hybridMode')}</strong>
                      {t('hybridExplanation', {
                        seconds: formatFixed(STRATEGIC_INTERVAL_SECONDS, 0),
                      })}
                    </p>
                    <p className="text-xs text-slate-300 mt-2">
                      <strong className="text-cyan-400">
                        {isLocal ? t('localOnly') : t('modelOnly', { model: modelLabel })}
                      </strong>{' '}
                      {t('llmOnlyExplanation')}
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAIMode('hybrid');
                      setShowLLMConfirmation(false);
                      setRefocusMode('hybrid');
                    }}
                    className="min-h-11 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-600 rounded-lg transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {t('useHybrid')}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      // Close first, then set mode to avoid React state batching issues
                      setShowLLMConfirmation(false);
                      setRefocusMode('model');
                      // Use requestAnimationFrame to ensure state update happens after render
                      if (llmConfirmRafRef.current !== null) {
                        cancelAnimationFrame(llmConfirmRafRef.current);
                      }
                      llmConfirmRafRef.current = requestAnimationFrame(() => {
                        llmConfirmRafRef.current = null;
                        if (mountedRef.current) setAIMode('gemini');
                      });
                    }}
                    className="min-h-11 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {isLocal ? t('useLocalOnly') : t('useModelOnly', { model: modelLabel })}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowLLMConfirmation(false);
                      setRefocusMode('model');
                    }}
                    className="min-h-11 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {t('cancel')}
                  </button>
                </div>
              </motion.div>
            )}

            {/* AI Visualization Toggles */}
            <VisualizationToggles />
          </div>

          {/* Cloud BYOK actions */}
          {cloudBackend && (
            <div className="flex items-center justify-between p-4 border-t border-slate-700 bg-slate-800/50">
              {llmReady ? (
                <button
                  type="button"
                  onClick={handleClear}
                  className="min-h-11 flex items-center gap-2 px-3 py-2 text-sm text-red-300 hover:bg-red-500/20 rounded-lg transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  {t('disconnectKey')}
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={
                    !inputKey.trim() || isTesting || (needsOpenRouterConsent && !openRouterConsent)
                  }
                  aria-busy={isTesting || undefined}
                  className="min-h-11 px-4 py-2 text-sm font-medium text-slate-200 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  {isTesting ? (
                    <>
                      <Loader2
                        className="w-4 h-4 animate-spin motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      <span className="sr-only">{t('testConnection')}</span>
                    </>
                  ) : (
                    t('testConnection')
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={
                    !inputKey.trim() || isTesting || (needsOpenRouterConsent && !openRouterConsent)
                  }
                  aria-busy={isTesting || undefined}
                  className="min-h-11 px-4 py-2 text-sm font-medium text-white bg-cyan-700 hover:bg-cyan-600 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  {isTesting ? (
                    <>
                      <Loader2
                        className="w-4 h-4 animate-spin motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      <span className="sr-only">{t('connectForSession')}</span>
                    </>
                  ) : (
                    t('connectForSession')
                  )}
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
