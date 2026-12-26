import React from 'react';
import { formatGrouped, useT } from '../../../i18n';
import {
  useOperationsCampaignStore,
  type ShiftCampaignMetrics,
} from '../../../stores/operationsCampaignStore';
import { shiftMargin } from '../../../simulation/shiftReview';
import { statusHudMessages } from './StatusHUD.messages';

/** The open shift's net in whole pounds: the shift card's "this shift so far" figure. */
export const selectShiftNet = (state: { shiftMetrics: ShiftCampaignMetrics }): number => {
  const net = Math.round(shiftMargin(state.shiftMetrics));
  return Number.isFinite(net) ? net : 0;
};

/** Signed as the shift card signs it. */
export const formatShiftNet = (net: number): string =>
  `${net > 0 ? '+' : net < 0 ? '-' : ''}£${formatGrouped(Math.abs(net))}`;

/**
 * What this shift has earned so far. It moves with every kilowatt-hour, so it
 * subscribes alone, as HudFpsBadge does, and the bar does not render with it.
 * Working if it equals the shift card's Net while the shift runs.
 */
export const HudShiftNet: React.FC = React.memo(() => {
  const t = useT(statusHudMessages);
  const net = useOperationsCampaignStore(selectShiftNet);
  const text = formatShiftNet(net);
  return (
    <div
      role="group"
      data-testid="hud-shift-net"
      aria-label={t('shiftNetLabel', { net: text })}
      className={`hidden shrink-0 items-center font-mono text-[0.75rem] font-bold tabular-nums lg:flex ${
        net < 0 ? 'text-rose-300' : 'text-emerald-300'
      }`}
    >
      <span aria-hidden="true">{text}</span>
    </div>
  );
});
HudShiftNet.displayName = 'HudShiftNet';
