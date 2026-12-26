import { Component, ErrorInfo, ReactNode, useEffect, useRef, useSyncExternalStore } from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import { isLoadFailure, LazyRecoveryContext } from '../utils/recoverableLazy';
import { addConnectivityListener } from '../utils/serviceWorkerRegistration';
import { useT } from '../i18n';
import { errorBoundaryMessages } from './ErrorBoundary.messages';

export interface ErrorBoundaryFallbackProps {
  error: Error | null;
  resetErrorBoundary: () => void;
}

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  fallbackRender?: (props: ErrorBoundaryFallbackProps) => ReactNode;
  resetKeys?: readonly unknown[];
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  /**
   * A second way on, on the default card: for a crash that meets the player
   * again after every reload. Handed in, because the save code it needs must
   * not come with every boundary (the loading cover and Mill School use them).
   */
  wayBack?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  recoveryGeneration: object;
}

// A function component so the default card can follow the interface language.
const DefaultErrorFallback = ({ error, wayBack }: { error: Error | null; wayBack?: ReactNode }) => {
  const t = useT(errorBoundaryMessages);
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-slate-950 p-4">
      <div
        role="alert"
        className="bg-slate-900 border border-red-500/50 rounded-xl p-8 max-w-md w-full text-center"
      >
        <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" aria-hidden="true" />
        <h2 className="text-xl font-bold text-white mb-2">{t('somethingWentWrong')}</h2>
        <p className="text-slate-300 break-words mb-4">{error?.message}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-11 flex items-center gap-2 px-4 py-2 bg-red-700 hover:bg-red-600 text-white rounded-lg mx-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          {t('reload')}
        </button>
        {!isLoadFailure(error) && wayBack && <div className="mt-3">{wayBack}</div>}
      </div>
    </div>
  );
};

// React discards a mount that suspends before committing and constructs the
// boundary again on retry. A per-instance first generation would hand each
// retry a new lazy payload that suspends again, forever. Working if a boundary
// first mounted inside a suspending tree reuses one payload, and only a real
// reset after an error mints a fresh one.
const INITIAL_RECOVERY_GENERATION = {};

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, recoveryGeneration: INITIAL_RECOVERY_GENERATION };
  }

  static getDerivedStateFromError(error: Error): Pick<State, 'hasError' | 'error'> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[ErrorBoundary]', error, errorInfo);
    this.props.onError?.(error, errorInfo);
  }

  componentDidUpdate(previousProps: Props) {
    if (
      this.state.hasError &&
      this.props.resetKeys &&
      previousProps.resetKeys &&
      (this.props.resetKeys.length !== previousProps.resetKeys.length ||
        this.props.resetKeys.some(
          (value, index) => !Object.is(value, previousProps.resetKeys?.[index])
        ))
    ) {
      this.resetErrorBoundary();
    }
  }

  resetErrorBoundary = () => {
    this.setState({ hasError: false, error: null, recoveryGeneration: {} });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallbackRender) {
        return this.props.fallbackRender({
          error: this.state.error,
          resetErrorBoundary: this.resetErrorBoundary,
        });
      }
      // An explicit `fallback={null}` means "render nothing": inside the R3F
      // Canvas the default DOM card is not a valid host element.
      if (this.props.fallback !== undefined) {
        return this.props.fallback;
      }
      return <DefaultErrorFallback error={this.state.error} wayBack={this.props.wayBack} />;
    }
    return (
      <LazyRecoveryContext.Provider value={this.state.recoveryGeneration}>
        {this.props.children}
      </LazyRecoveryContext.Provider>
    );
  }
}

const primaryAction =
  'inline-flex min-h-11 items-center gap-2 rounded-md bg-amber-500 px-3 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400';
const secondaryAction =
  'inline-flex min-h-11 items-center gap-2 rounded-md border border-amber-400/50 px-3 py-2 text-sm font-semibold hover:bg-amber-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400';

const readOnline = (): boolean => navigator.onLine !== false;

interface FeatureErrorCardProps {
  error: Error | null;
  featureName: string;
  className: string;
  onRetry: () => void;
  onDismiss?: () => void;
  wayBack?: ReactNode;
}

/**
 * A file that never arrived is usually one a new release has replaced, and some
 * browsers remember the failure and never ask again, so Retry alone was a dead
 * end: online, Reload leads. Offline a reload could cost the player the game
 * they have, so it is not offered, and nothing is said about a new version.
 * Working if a panel that a release has replaced shows Reload, and the same
 * failure offline shows only Retry and Close.
 */
const FeatureErrorCard = ({
  error,
  featureName,
  className,
  onRetry,
  onDismiss,
  wayBack,
}: FeatureErrorCardProps) => {
  const t = useT(errorBoundaryMessages);
  const online = useSyncExternalStore(addConnectivityListener, readOnline);
  const fileMissing = isLoadFailure(error);
  const offerReload = fileMissing && online;
  const detail = fileMissing
    ? t(online ? 'fileMissing' : 'fileMissingOffline')
    : error?.message || t('featureLoadFailed');
  return (
    <div
      role="alert"
      aria-label={t('featureUnavailableLabel', { featureName })}
      className={`${className} rounded-lg border border-amber-500/50 bg-amber-950/70 p-4 text-amber-50`}
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t('featureUnavailable', { featureName })}</p>
          <p className="mt-1 break-words text-xs text-amber-100/80">{detail}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {offerReload && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className={primaryAction}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {t('reload')}
              </button>
            )}
            <button
              type="button"
              onClick={onRetry}
              className={offerReload ? secondaryAction : primaryAction}
            >
              {!offerReload && <RotateCcw className="h-4 w-4" aria-hidden="true" />}
              {t('retryFeature')}
            </button>
            {onDismiss && (
              <button type="button" onClick={onDismiss} className={secondaryAction}>
                <X className="h-4 w-4" aria-hidden="true" />
                {t('closePanel')}
              </button>
            )}
            {!fileMissing && wayBack}
          </div>
        </div>
      </div>
    </div>
  );
};

const FOCUSABLE_IN_REGION =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface RecoverableFeatureBoundaryProps {
  children: ReactNode;
  featureName: string;
  fallbackClassName?: string;
  onDismiss?: () => void;
  resetKeys?: readonly unknown[];
  /** As on ErrorBoundary: for a feature the player cannot do without. */
  wayBack?: ReactNode;
}

export const RecoverableFeatureBoundary = ({
  children,
  featureName,
  fallbackClassName = 'm-3',
  onDismiss,
  resetKeys = [],
  wayBack,
}: RecoverableFeatureBoundaryProps) => {
  // Retry replaces the card and its button, so focus that pressed it fell to
  // <body> (where Space stops every forklift). A frame later it goes to the
  // first control in the region: the recovered feature's, or the new Retry.
  // Working if Retry keeps keyboard focus inside the feature's place.
  const regionRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    },
    []
  );
  const retryKeepingFocus = (reset: () => void) => {
    reset();
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected) return;
      regionRef.current?.querySelector<HTMLElement>(FOCUSABLE_IN_REGION)?.focus();
    });
  };
  return (
    <div className="contents" ref={regionRef}>
      <ErrorBoundary
        resetKeys={resetKeys}
        fallbackRender={({ error, resetErrorBoundary }) => (
          <FeatureErrorCard
            error={error}
            featureName={featureName}
            className={fallbackClassName}
            onRetry={() => retryKeepingFocus(resetErrorBoundary)}
            onDismiss={onDismiss}
            wayBack={wayBack}
          />
        )}
      >
        <div className="contents">{children}</div>
      </ErrorBoundary>
    </div>
  );
};

export default ErrorBoundary;
