import { useEffect, useState } from 'react';
import { defineMessages, useT } from '../../i18n';
import { exchangeLoaf, loafAction } from '../../stores/meadowLoaf';
import { isNavigationBlockedTarget } from '../../utils/cameraNavigation';

const messages = defineMessages({
  en: {
    collect: 'Collect your shift loaf',
    carrying: 'Loaf in your bag for No. 42',
    deliver: 'Leave the loaf at No. 42',
    delivered: 'Today’s loaf is at No. 42',
  },
  'pt-BR': {
    collect: 'Retirar o pão do turno',
    carrying: 'Pão na bolsa para a casa 42',
    deliver: 'Deixar o pão na casa 42',
    delivered: 'O pão de hoje está na casa 42',
  },
});

export function LoafPrompt({ compact }: { compact: boolean }) {
  const t = useT(messages);
  const [action, set] = useState(loafAction);
  const take = action === 'collect' || action === 'deliver' ? action : null;
  useEffect(() => {
    const timer = setInterval(() => set(loafAction()), 160);
    const key = (e: KeyboardEvent) => {
      if (
        !take ||
        e.code !== 'KeyJ' ||
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.isComposing ||
        isNavigationBlockedTarget(e.target) ||
        e.repeat
      )
        return;
      if (exchangeLoaf(take)) e.preventDefault();
      set(loafAction());
    };
    // Claim J only at a live handoff, before the strategic-overlay shortcut.
    window.addEventListener('keydown', key, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener('keydown', key, true);
    };
  }, [take]);
  if (!action) return null;
  return (
    <div
      aria-live="polite"
      data-loaf-prompt=""
      className="pointer-events-none fixed bottom-[max(6.5rem,22%)] left-1/2 z-20 -translate-x-1/2 rounded-xl border border-amber-200/35 bg-slate-950/90 px-3 text-sm font-medium text-amber-100 shadow-md"
    >
      {take ? (
        <button
          type="button"
          aria-keyshortcuts="J"
          className="pointer-events-auto min-h-11 underline"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            exchangeLoaf(take);
            set(loafAction());
            document
              .querySelector<HTMLCanvasElement>('canvas[data-millos-fps-entry="true"]')
              ?.focus({ preventScroll: true });
          }}
        >
          {!compact && <kbd aria-hidden="true">J · </kbd>}
          {t(take)}
        </button>
      ) : (
        <p className="py-2">{t(action)}</p>
      )}
    </div>
  );
}
