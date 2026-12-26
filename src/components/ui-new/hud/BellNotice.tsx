import React from 'react';
import {
  Bot,
  Check,
  CheckCircle,
  Eye,
  OctagonAlert,
  RotateCcw,
  ScrollText,
  Settings,
  ShieldCheck,
  TriangleAlert,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useT } from '../../../i18n';
import type { UIAlert } from '../../../stores/uiStore';
import type { AlertData } from '../../../types';
import { localModelNoticeMessages } from '../../../utils/localModelNotices.messages';
import { newVersionMessages } from '../../../utils/newVersionNotice.messages';
import { formatPlantStamp, formatTime } from '../../../utils/timeFormatting';
import { statusHudMessages } from './StatusHUD.messages';

/** `beside` and `below` are a phone's: 44 px actions beside the text, or on a row of their own. */
export type BellNoticeLayout = 'desktop' | 'beside' | 'below';

/**
 * Shape as well as colour, so a critical alarm, a warning and a success are told
 * apart without it. The kinds with no entry keep the plain dot.
 */
const KIND_ICON: Partial<Record<AlertData['type'], [icon: LucideIcon, colour: string]>> = {
  critical: [OctagonAlert, 'text-red-400'],
  warning: [TriangleAlert, 'text-amber-300'],
  success: [Check, 'text-emerald-400'],
};

function KindMark({ type }: { type: AlertData['type'] }) {
  const [Icon, colour] = KIND_ICON[type] ?? [];
  return (
    // As tall as the title's first line, and one width for every kind.
    <span className="flex h-4 w-3.5 shrink-0 items-center justify-center" aria-hidden="true">
      {Icon ? (
        <Icon size={14} className={colour} />
      ) : (
        <span
          className={`h-2 w-2 rounded-full ${type === 'safety' ? 'bg-orange-500' : 'bg-blue-500'}`}
        />
      )}
    </span>
  );
}

/**
 * One notice in the bell's list. Only the actions it is given are drawn, in the
 * order below, and the first is the row's main one: it carries its word, the
 * rest stay icons. The word is part of the button's accessible name, so asking
 * for it by voice finds it.
 *
 * Widths, at the usual text size. On a desktop the list is 320 px and the text
 * column 272; the actions share the time's line, so the title keeps all 272 (it
 * had 178 beside three icons). Upright on a phone the column is the same and
 * the actions sit under it. On its side the list is 480 px and the title keeps
 * about 235 beside the widest actions, Portuguese "Recarregar" and two icons.
 */
export const BellNotice: React.FC<{
  alert: UIAlert;
  title: string;
  message: string;
  unread: boolean;
  layout: BellNoticeLayout;
  onOpenQuestion?: () => void;
  onRepair?: () => void;
  onShowMachine?: () => void;
  onOpenSafety?: () => void;
  onOpenChronicle?: () => void;
  onReload?: () => void;
  onOpenAISettings?: () => void;
  onAcknowledge?: () => void;
  onDismiss: () => void;
}> = ({ alert, title, message, unread, layout, ...on }) => {
  const t = useT(statusHudMessages);
  const version = useT(newVersionMessages);
  const localModel = useT(localModelNoticeMessages);
  const phone = layout !== 'desktop';
  const all: {
    press?: () => void;
    Icon: LucideIcon;
    word: string;
    label: string;
    hover: string;
    /** An icon on its own that has always had one. */
    tooltip?: boolean;
  }[] = [
    {
      press: on.onOpenQuestion,
      Icon: Bot,
      word: t('openProposal'),
      label: t('openProposalLabel', { title }),
      hover: 'hover:text-cyan-300',
    },
    {
      press: on.onRepair,
      Icon: Wrench,
      word: t('repair'),
      label: t('openRepairLabel', { title }),
      hover: 'hover:text-amber-300',
    },
    {
      press: on.onShowMachine,
      Icon: Eye,
      word: t('focusMachine'),
      label: t('focusMachineLabel', { title }),
      hover: 'hover:text-cyan-300',
    },
    {
      press: on.onOpenSafety,
      Icon: ShieldCheck,
      word: t('safety'),
      label: t('openSafetyLabel', { title }),
      hover: 'hover:text-amber-300',
    },
    {
      press: on.onOpenChronicle,
      Icon: ScrollText,
      word: t('chronicle'),
      label: t('openChronicleLabel', { title }),
      hover: 'hover:text-cyan-300',
    },
    {
      press: on.onReload,
      Icon: RotateCcw,
      word: t('reload'),
      label: version('reloadLabel'),
      hover: 'hover:text-cyan-300',
    },
    {
      press: on.onOpenAISettings,
      Icon: Settings,
      word: localModel('settings'),
      label: localModel('settingsLabel'),
      hover: 'hover:text-cyan-300',
    },
    {
      press: on.onAcknowledge,
      Icon: CheckCircle,
      word: t('acknowledge'),
      label: t('acknowledgeLabel', { title }),
      hover: 'hover:text-green-400',
      tooltip: true,
    },
    {
      press: on.onDismiss,
      Icon: X,
      word: t('dismiss'),
      label: t('dismissLabel', { title }),
      hover: 'hover:text-red-400',
      tooltip: true,
    },
  ];
  const time = (
    <span className="text-[0.75rem] tabular-nums text-slate-300">
      {formatPlantStamp(alert.gameClock) ?? formatTime(alert.timestamp, { seconds: true })}
    </span>
  );
  const actions = (
    <div
      data-alert-actions=""
      className={`flex gap-1 ${layout === 'below' ? 'w-full justify-end' : 'shrink-0'} ${phone ? '' : 'ml-auto'}`}
    >
      {all
        .filter((action) => action.press)
        .map(({ press, Icon, word, label, hover, tooltip }, index) => (
          <button
            key={word}
            type="button"
            onClick={press}
            className={`flex items-center justify-center rounded transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${hover} ${
              phone ? 'min-h-11 min-w-11' : ''
            } ${
              index === 0
                ? 'gap-1 whitespace-nowrap bg-white/10 px-2 py-1.5 text-xs font-medium text-slate-100'
                : 'p-2 text-slate-300'
            }`}
            title={tooltip && index > 0 ? word : undefined}
            aria-label={label}
          >
            <Icon size={12} aria-hidden="true" />
            {index === 0 && <span>{word}</span>}
          </button>
        ))}
    </div>
  );
  return (
    <div
      data-alert-row=""
      className={`${layout === 'beside' ? 'px-3 py-1.5' : 'p-3'} border-b border-white/5 last:border-0 ${
        unread ? 'bg-white/5' : ''
      }`}
    >
      <div className={`flex items-start gap-2 ${layout === 'below' ? 'flex-wrap' : ''}`}>
        <KindMark type={alert.type} />
        {/* The mark's name, for screen readers. */}
        <span className="sr-only">{t('alertType', { type: alert.type })}: </span>
        <div className="min-w-0 flex-1">
          {/* Wraps: truncated, the Portuguese shift-close title lost its grade
              ("Turno da manhã encerrado: ..."). */}
          <div className="break-words text-xs font-medium text-white">{title}</div>
          <div className="break-words text-[0.75rem] text-slate-300">{message}</div>
          {/* Larger text wraps the actions under the time. */}
          <div className="mt-1 flex flex-wrap items-center gap-x-2">
            {time}
            {!phone && actions}
          </div>
        </div>
        {phone && actions}
      </div>
    </div>
  );
};
