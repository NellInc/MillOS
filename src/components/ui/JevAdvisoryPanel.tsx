import { useEffect, useRef, useState } from 'react';
import { createStore, useStore, type StoreApi } from 'zustand';
import {
  keyedText,
  registerAlertCatalog,
  sanitizeKeyedLine,
  type KeyedLine,
} from '../../i18n/alertCopy';
import { Shield } from 'lucide-react';
import {
  advisoryProviders,
  isAdvisoryKeyValid,
  JEV_MAX_TEXT_LENGTH,
  JEV_RESULT_TTL_MS,
  requestJevAdvice,
  type AdvisoryProvider,
  type JevAdvice,
} from '../../utils/jevClient';
import { formatFixed, translate, useLocale, useT } from '../../i18n';
import { jevQueueLabel } from '../../utils/jevClient.messages';
import { useAIConfigStore } from '../../stores/aiConfigStore';
import { DEFAULT_WEBGPU_MODEL_LABEL } from '../../utils/webgpuClient';
import { handleRovingKeyDown } from '../../utils/rovingFocus';
import { jevAdvisoryPanelMessages } from './JevAdvisoryPanel.messages';

const JEV_PANEL_CATALOG = 'jevAdvisoryPanel';
registerAlertCatalog(JEV_PANEL_CATALOG, jevAdvisoryPanelMessages);

export function JevAdvisoryPanel({
  latestAlert,
  draft,
}: {
  latestAlert?: string;
  draft?: StoreApi<string>;
}) {
  const t = useT(jevAdvisoryPanelMessages);
  const locale = useLocale();
  const localReady = useAIConfigStore((state) => state.webgpuModelReady);
  const providers = advisoryProviders(localReady);
  const [chosen, setProvider] = useState<AdvisoryProvider>('gemini');
  // The on-device option leaves when its model unloads; fall back to Gemini Decision 2.
  const provider = providers.includes(chosen) ? chosen : 'gemini';
  const local = provider === 'local';
  // Per-provider copy: Jev keeps the original keys; others add a suffix.
  const suffix =
    provider === 'gemini'
      ? 'Gemini'
      : provider === 'openai'
        ? 'OpenAI'
        : provider === 'haiku'
          ? 'Anthropic'
          : provider === 'local'
            ? 'Local'
            : '';
  const copy = (base: 'title' | 'apiKeyLabel' | 'consent' | 'send') =>
    t(`${base}${suffix}` as Parameters<typeof t>[0]);
  // Nothing leaves the device for the on-device model: no key, no consent.
  const ready = (consented: boolean, key: string) =>
    local || (consented && isAdvisoryKeyValid(provider, key));
  const [apiKey, setApiKey] = useState('');
  // The typed incident can outlive the form, in the draft its owner hands over; a form
  // on its own starts empty. Keys, consent and requests always go with the form.
  const [ownDraft] = useState(() => createStore<string>(() => ''));
  const incident = draft ?? ownDraft;
  const text = useStore(incident);
  const setText = incident.setState;
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<JevAdvice | null>(null);
  // The failure's text and, when the client filed one, its key: a kept alert
  // reads in the language active now.
  const [error, setError] = useState<{ text: string; copy?: KeyedLine } | null>(null);
  const request = useRef<AbortController | null>(null);
  const sendButton = useRef<HTMLButtonElement | null>(null);
  // Forget key leaves with the key; the emptied field takes focus in its place.
  const keyField = useRef<HTMLInputElement | null>(null);
  const cancelButton = useRef<HTMLButtonElement | null>(null);
  // Send disables itself while a request runs and Cancel leaves when it ends,
  // so focus moves between them: to Cancel once the request starts, back to
  // Send once it is cancelled or answered.
  const [refocus, setRefocus] = useState<'send' | 'cancel' | null>(null);
  useEffect(() => {
    if (refocus === 'cancel' && pending) {
      setRefocus(null);
      cancelButton.current?.focus();
    } else if (refocus === 'send' && !pending) {
      setRefocus(null);
      sendButton.current?.focus();
    }
  }, [refocus, pending]);

  function cancel() {
    request.current?.abort();
    request.current = null;
    setPending(false);
    setResult(null);
    setError(null);
  }
  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
    },
    []
  );
  useEffect(() => {
    if (!result) return;
    const receivedAt = Number.isFinite(result.receivedAt) ? result.receivedAt : Date.now();
    const timer = setTimeout(
      () => setResult(null),
      Math.max(0, receivedAt + JEV_RESULT_TTL_MS - Date.now())
    );
    return () => clearTimeout(timer);
  }, [result]);

  async function send() {
    if (request.current || !ready(consent, apiKey) || !text.trim()) return;
    const controller = new AbortController();
    request.current = controller;
    if (document.activeElement === sendButton.current) setRefocus('cancel');
    setPending(true);
    setResult(null);
    setError(null);
    try {
      const advice = await requestJevAdvice({
        text,
        apiKey,
        consent,
        signal: controller.signal,
        provider,
      });
      if (request.current === controller) setResult(advice);
    } catch (failure) {
      if (request.current === controller)
        setError(
          failure instanceof Error
            ? {
                text: failure.message,
                copy: sanitizeKeyedLine((failure as { copy?: unknown }).copy),
              }
            : {
                text: translate(jevAdvisoryPanelMessages, 'noAdvisory'),
                copy: { catalog: JEV_PANEL_CATALOG, key: 'noAdvisory' },
              }
        );
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (document.activeElement === cancelButton.current) setRefocus('send');
        setPending(false);
      }
    }
  }
  const fieldClass =
    'millos-well w-full rounded-xl p-2.5 text-sm text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400';
  const buttonClass =
    'millos-card millos-card-interactive min-h-11 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <section aria-label={t('regionLabel')} className="space-y-4 text-xs text-slate-300">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-cyan-300">
        <Shield className="h-4 w-4" aria-hidden="true" />
        {copy('title')}
      </h3>
      {providers.length > 1 && (
        <div
          role="radiogroup"
          aria-label={t('providerLabel')}
          onKeyDown={(event) => handleRovingKeyDown(event, 'radio')}
          className={`grid gap-2 ${providers.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}
        >
          {providers.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={provider === option}
              tabIndex={provider === option ? 0 : -1}
              className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                provider === option
                  ? 'border-cyan-300/45 bg-cyan-400/18 text-cyan-100'
                  : 'millos-well text-slate-300 hover:border-cyan-200/30 hover:text-white'
              }`}
              onClick={() => {
                if (option === provider) return;
                // A key belongs to one provider: switching forgets it and the consent.
                cancel();
                setProvider(option);
                setApiKey('');
                setConsent(false);
              }}
            >
              {option === 'gemini'
                ? t('providerGemini')
                : option === 'openai'
                  ? t('providerOpenAI')
                  : option === 'haiku'
                    ? t('providerAnthropic')
                    : option === 'local'
                      ? t('providerLocal', { model: DEFAULT_WEBGPU_MODEL_LABEL })
                      : t('providerJev')}
            </button>
          ))}
        </div>
      )}
      {!local && (
        <div className="space-y-2">
          <label htmlFor="jev-api-key" className="block font-medium">
            {copy('apiKeyLabel')}
          </label>
          <input
            ref={keyField}
            id="jev-api-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            maxLength={260}
            value={apiKey}
            className={fieldClass}
            aria-describedby="jev-key-help"
            onChange={(event) => {
              cancel();
              setApiKey(event.target.value);
              setConsent(false);
            }}
          />
          <p id="jev-key-help" className="text-slate-300">
            {t('apiKeyHelp')}
          </p>
          {apiKey && (
            <button
              type="button"
              className={buttonClass}
              onClick={() => {
                cancel();
                setApiKey('');
                setConsent(false);
                keyField.current?.focus();
              }}
            >
              {t('forgetKey')}
            </button>
          )}
        </div>
      )}
      <div className="space-y-2">
        <label htmlFor="jev-incident" className="block font-medium">
          {t('incidentLabel')}
        </label>
        <textarea
          id="jev-incident"
          rows={5}
          maxLength={JEV_MAX_TEXT_LENGTH}
          value={text}
          className={fieldClass}
          onChange={(event) => {
            cancel();
            setText(event.target.value);
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-slate-300 tabular-nums">
            {t('characterCount', {
              count: formatFixed(text.length, 0),
              max: formatFixed(JEV_MAX_TEXT_LENGTH, 0),
            })}
          </span>
          {latestAlert && (
            <button
              type="button"
              className={buttonClass}
              onClick={() => {
                cancel();
                setText(latestAlert.slice(0, JEV_MAX_TEXT_LENGTH));
                setConsent(false);
              }}
            >
              {t('reviewLatestAlert')}
            </button>
          )}
        </div>
      </div>
      {!local && (
        <label className="flex items-start gap-2 leading-relaxed">
          <input
            type="checkbox"
            checked={consent}
            className="mt-0.5 h-6 w-6 shrink-0 rounded accent-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            onChange={(event) => {
              cancel();
              setConsent(event.target.checked);
            }}
          />
          <span>{copy('consent')}</span>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          ref={sendButton}
          type="button"
          className={`${buttonClass} border-cyan-500/50 bg-cyan-500/10 text-cyan-300`}
          disabled={pending || !ready(consent, apiKey) || !text.trim()}
          aria-busy={pending || undefined}
          onClick={() => void send()}
        >
          {pending ? t('requesting') : copy('send')}
        </button>
        {pending && (
          <button
            ref={cancelButton}
            type="button"
            className={buttonClass}
            onClick={() => {
              cancel();
              setRefocus('send');
            }}
          >
            {t('cancelRequest')}
          </button>
        )}
      </div>
      {!local && <p className="text-slate-300">{t('sendNote')}</p>}
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200"
        >
          {keyedText(error.copy, error.text)}
        </p>
      )}
      <div role="status" aria-live="polite">
        {result && (
          <div className="space-y-2 rounded-lg border border-cyan-500/30 bg-slate-800/70 p-3">
            <p className="text-slate-300">{t('resultHeading')}</p>
            <p className="text-sm font-semibold text-slate-100">
              {jevQueueLabel(result.queue, locale)}
            </p>
            <p>{t('resultCaveat')}</p>
            <p className="text-slate-300">{t('resultExpiry')}</p>
          </div>
        )}
      </div>
    </section>
  );
}
