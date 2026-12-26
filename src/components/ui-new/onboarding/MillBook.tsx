import { ReceiptPractice } from '../../knowledge/ReceiptPractice';
import { useTruckScheduleStore } from '../../../stores/truckScheduleStore';
import { forecastContract } from '../../../simulation/contractForecast';
import {
  capacityOffers,
  contractPlant,
  reachableNow,
  unpackedKg,
} from '../../../systems/capacityRuntime';
import { bestOffer } from '../../../simulation/capacityProposal';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { dockState } from '../../../systems/partnerProposalRuntime';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import { useUIStore } from '../../../stores/uiStore';
import { shipmentOrdersFrom } from '../../../simulation/shipmentPlan';
import { openContractsBook, subscribeContractsBook, takeContractsBook } from './contractsBookFocus';
import { showGrainStop } from './GrainRoute';
import { cameraControllerMessages } from '../../CameraController.messages';
import { useEffect, useRef, useState } from 'react';
import { formatFixed, formatGrouped, useT } from '../../../i18n';
import {
  buyers,
  offer,
  requiresPlan,
  result,
  terms,
  duration,
  raiseOffer,
  type Buyer,
  type Booking,
} from '../../../simulation/millTerms';
import {
  canTrade,
  opening,
  trialFor,
  raiseCapacity,
  signCapacity,
  unlocked,
} from '../../../systems/millBook';
import { useOperationsCampaignStore as campaign } from '../../../stores/operationsCampaignStore';
import { useChronicleStore } from '../../../stores/chronicleStore';
import { useProductionStore } from '../../../stores/productionStore';
import { copy } from './MillBook.messages';

const field =
  'block w-full min-h-11 rounded border border-slate-600 bg-slate-900 px-2 text-white focus-visible:outline-cyan-300';
export function PlanBuyer({ id }: { id: string }) {
  const t = useT(copy);
  const buyer = buyers.find((b) => requiresPlan[b] === id);
  return buyer ? (
    <span className="block text-xs text-cyan-200">
      {t('unlock', { buyer: t(`${buyer}Buyer`) })}
    </span>
  ) : null;
}
function Evidence({ booking: b }: { booking: Booking }) {
  const t = useT(copy);
  const { metric, target, cap } = terms(b);
  return (
    <div className="tabular-nums">
      {t('progress', {
        done: formatGrouped(Math.floor(b.work[metric] + 1e-6)),
        goal: formatGrouped(target),
      })}
      {cap !== null && (
        <span className={b.work.power > cap ? 'text-amber-300' : ''}>
          {' '}
          · {t('power', { used: formatFixed(b.work.power, 1), cap: formatGrouped(cap) })} ·{' '}
          {t(b.work.power > cap + 1e-6 ? 'excess' : 'margin', {
            energy: formatFixed(Math.abs(cap - b.work.power), 1),
          })}
        </span>
      )}
    </div>
  );
}
export function Receipt({ booking: b }: { booking: Booking }) {
  const t = useT(copy);
  const value = result(b);
  const difference = b.variant === 'raised' ? value - result({ ...b, variant: undefined }) : 0;
  const buyer = t(`${b.buyer}Buyer`);
  const { cap, metric, target } = terms(b);
  const advice =
    cap !== null && b.work.power > cap
      ? 'gridFail'
      : metric === 'shipped'
        ? 'busy'
        : metric === 'premium'
          ? 'premiumFail'
          : metric === 'packed'
            ? 'packFail'
            : 'millFail';
  return (
    <div className="my-2 border-l-2 border-slate-500 pl-2 text-xs">
      <strong>
        {buyer} · {b.variant && <>{t(b.variant)} · </>}{' '}
        {t(value > 0 ? 'earned' : cap !== null && b.work.power > cap + 1e-6 ? 'over' : 'lost', {
          amount: formatGrouped(Math.abs(value)),
        })}
      </strong>
      <Evidence booking={b} />
      {b.work[metric] + 1e-6 < target && (
        <p>{t('short', { kg: formatGrouped(Math.ceil(target - b.work[metric] - 1e-6)) })}</p>
      )}
      {metric === 'shipped' && b.work.shipped + 1e-6 < target && (
        <ReceiptPractice topic="dispatch" />
      )}
      {difference !== 0 && (
        <div className={difference > 0 ? 'text-emerald-200' : 'text-amber-200'}>
          {t(difference > 0 ? 'gain' : 'regret', { amount: formatGrouped(Math.abs(difference)) })}
        </div>
      )}
      {value > 0 ? (
        !b.repeat && t('more', { buyer })
      ) : (
        <>
          {t(advice)} {b.repeat && t('again', { buyer })}
        </>
      )}
    </div>
  );
}
/** What leaves on trucks by the deadline: the partner's own forecast, so its card and this line agree. */
function DispatchWindow({ booking }: { booking: Booking }) {
  const t = useT(copy);
  const minute = campaign((s) => s.elapsedMinutes);
  const signed = campaign((s) => !!s.shiftMetrics.book?.active);
  const load = campaign((s) => s.execution.dispatchLoad);
  // Read whole below, by dockState: these only say when to look again.
  campaign((s) => s.orders);
  useTruckScheduleStore((s) => s.truckSchedule.shipping);
  useMaterialFlowStore((s) => s.productionBatches);
  const dock = dockState(reachableNow());
  const { kg } = forecastContract(
    signed ? booking : { ...booking, start: minute },
    contractPlant(dock)
  );
  const loaded = load.status === 'departed' || load.status === 'away' ? 0 : load.loadedKg;
  const short = loaded + booking.work.shipped + 1e-6 < terms(booking).target;
  return (
    <span
      className={kg + booking.work.shipped + 1e-6 < terms(booking).target ? 'text-amber-300' : ''}
    >
      <span
        className={
          'block text-xs ' +
          (load.status === 'held' || short ? 'text-amber-200' : 'text-emerald-200')
        }
      >
        {t(load.status === 'held' ? 'heldLoad' : 'loaded', {
          kg: formatGrouped(Math.floor(loaded + 1e-6)),
        })}
      </span>
      {load.status !== 'held' &&
        t('slots', {
          minutes: formatGrouped(Math.ceil(dock.nextTruckInMinutes)),
          kg: formatGrouped(Math.floor(kg + 1e-6)),
        })}
    </span>
  );
}
function OrderRoom({ booking }: { booking: Booking }) {
  const t = useT(copy);
  const orders = campaign((s) => s.orders);
  const active = campaign((s) => s.activeOrderId);
  const batches = useMaterialFlowStore((s) => s.productionBatches);
  const { metric } = terms(booking);
  const unpacked = unpackedKg({ orders, activeOrderId: active }, batches);
  const kg =
    metric === 'shipped'
      ? shipmentOrdersFrom(orders).reduce((sum, o) => sum + Math.max(0, o.remainingKg), 0)
      : unpacked.flour + (metric === 'premium' || metric === 'screened' ? 0 : unpacked.semolina);
  return (
    <span className="block text-xs text-slate-300">
      {metric !== 'shipped' && kg < 1
        ? t('noWork')
        : t(metric === 'shipped' ? 'owed' : 'unpacked', {
            kg: formatGrouped(Math.ceil(kg - 1e-6)),
          })}
    </span>
  );
}
function TrialQuote({
  buyer,
  selected,
  onSelect,
}: {
  buyer: Buyer;
  selected: boolean;
  onSelect: () => void;
}) {
  const t = useT(copy);
  const trial: Booking = { ...offer(buyer, 0, false), variant: 'trial' };
  const { metric, target, fee, penalty, cap } = terms(trial);
  return (
    <button
      type="button"
      className={field + ' py-2 text-left aria-pressed:border-cyan-300'}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <strong className="text-cyan-100">
        {t('trial')} · {t(`${buyer}Buyer`)}
      </strong>
      <span className="block">
        {t(metric, { kg: formatGrouped(target) })}
        {cap !== null && <> · {t('cap', { value: formatGrouped(cap) })}</>}
      </span>
      <span className="block text-xs">
        {t('quote', { fee: formatGrouped(fee), cost: formatGrouped(penalty) })}
      </span>
      {metric === 'shipped' ? <DispatchWindow booking={trial} /> : <OrderRoom booking={trial} />}
    </button>
  );
}
function useTrial() {
  const t = useT(copy);
  const book = campaign((s) => s.shiftMetrics.book);
  const lead = campaign(opening);
  const chronicle = useChronicleStore((s) => s.chronicle);

  const reportId = campaign((s) => s.reports.at(-1)?.id);
  const trials = buyers.filter(
    (id) => trialFor(lead, id) && !book?.invitations.includes(id) && unlocked(id, chronicle)
  );
  const pitch =
    lead && trials.length
      ? t(result(lead) > 0 ? 'referral' : 'retry', { buyer: t(`${lead.buyer}Buyer`) })
      : null;

  return {
    pitch,
    trials,
    reportId,
    canRefer: buyers.some((id) => !book?.invitations.includes(id) && unlocked(id, chronicle)),
  };
}
export function CapacityTicker({ inBook = false }: { inBook?: boolean } = {}) {
  const t = useT(copy);
  const b = campaign((s) => s.shiftMetrics.book?.active);
  const left = campaign((s) => (b ? Math.max(0, b.start + duration(b) - s.elapsedMinutes) : 0));
  const recent = campaign(
    (s) => s.shiftMetrics.book?.closed.at(-1) ?? s.reports.at(-1)?.metrics.book?.closed.at(-1)
  );
  const { pitch, canRefer } = useTrial();
  const show = campaign((s) => !!recent && s.elapsedMinutes - recent.start - duration(recent) < 10);
  if (!b && pitch && !inBook)
    return (
      <div role="status" className="mt-2 text-xs text-amber-200">
        {pitch}
      </div>
    );
  if (!b)
    // Silent to a screen reader: the HUD's result line has read the settlement (contractResults).
    return recent && show ? (
      <div>
        <Receipt booking={recent} />
        {!inBook && canRefer && (
          <div className="text-xs text-cyan-200">
            {t(result(recent) > 0 ? 'nextWin' : 'nextLoss')}
          </div>
        )}
      </div>
    ) : null;
  const { metric, target, cap } = terms(b);
  return (
    <div className="mt-2 border-t border-slate-600 pt-2 text-xs text-cyan-100">
      {t(`${b.buyer}Buyer`)} · {t('left', { minutes: formatGrouped(Math.ceil(left)) })}
      {!inBook && raiseOffer(b, b.start + duration(b) - left) && (
        <div className="text-amber-200">{t('bid')}</div>
      )}
      <Evidence booking={b} />
      <div aria-hidden="true" className="mt-1 h-1 overflow-hidden rounded bg-slate-700">
        <div
          className="h-full bg-cyan-300"
          style={{ width: Math.min(100, (b.work[metric] / target) * 100) + '%' }}
        />
      </div>
      {cap !== null && (
        <div aria-hidden="true" className="mt-1 mb-1 h-1 overflow-hidden rounded bg-slate-700">
          <div
            className={
              b.work.power / cap > 1 - left / duration(b)
                ? 'h-full bg-amber-400'
                : 'h-full bg-emerald-400'
            }
            style={{ width: Math.min(100, (b.work.power / cap) * 100) + '%' }}
          />
        </div>
      )}
      {left > 0 &&
        (cap !== null && b.work.power <= cap ? (
          <div>
            {t('budget', { kw: formatGrouped(Math.floor(((cap - b.work.power) * 60) / left)) })}
            {b.drawKw !== undefined && (
              <div
                className={
                  (b.drawKw * left) / 60 > cap - b.work.power
                    ? 'text-amber-200'
                    : 'text-emerald-200'
                }
              >
                {t('drawing', { kw: formatGrouped(Math.round(b.drawKw)) })}
              </div>
            )}
          </div>
        ) : metric !== 'shipped' && b.work[metric] < target ? (
          <div>
            {t('pace', { kg: formatGrouped(Math.ceil(((target - b.work[metric]) * 60) / left)) })}
          </div>
        ) : null)}
      {cap !== null && b.work.power > cap ? (
        <span className="text-amber-300">{t('missedPower')}</span>
      ) : cap === null && b.work[metric] >= target ? (
        <span className="text-emerald-300">{t('booked')}</span>
      ) : null}
    </div>
  );
}
/** `held`: a handoff trial's forecast rests on the line rate; contracts and policy stay free. */
export function MillBook({ held }: { held: boolean }) {
  const t = useT(copy);
  const book = campaign((s) => s.shiftMetrics.book);
  const last = campaign(
    (s) => s.shiftMetrics.book?.closed.at(-1) ?? s.reports.at(-1)?.metrics.book?.closed.at(-1)
  );
  const open = campaign((s) =>
    s.orders.some((o) => o.status !== 'fulfilled' && o.status !== 'cancelled')
  );

  const chronicle = useChronicleStore((s) => s.chronicle);
  const { pitch, trials, reportId } = useTrial();
  const [selection, select] = useState<Buyer>('growers');
  const [trial, setTrial] = useState<string>();
  const buyer = unlocked(selection, chronicle) ? selection : 'growers';
  const [call, setCall] = useState<Buyer | null>(null);
  const minute = campaign((s) => (s.shiftMetrics.book?.active ? s.elapsedMinutes : 0));
  const b = book?.active ?? offer(buyer, 0, book?.invitations.includes(buyer) ?? false);
  if (!book?.active && b.repeat && call === buyer) b.variant = 'call';
  if (trial && trial === reportId && trials.includes(buyer)) b.variant = 'trial';
  const raised = book?.active && raiseOffer(b, minute);
  const bid = raised && terms(raised);
  const { target, metric, fee, penalty, cap } = terms(b);
  const disabled = !canTrade();
  const camera = useT(cameraControllerMessages);
  const fps = useUIStore((s) => s.fpsMode);
  const stage =
    metric === 'shipped'
      ? 'Shipping'
      : metric === 'grain'
        ? 'Milling'
        : metric === 'screened'
          ? 'Sifting'
          : 'Packing';
  const [expanded, expand] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);
  // A settlement's line or the debrief's offer asked for the book at one buyer.
  useEffect(() => {
    let frame = 0;
    const land = () => {
      const wanted = takeContractsBook();
      if (!wanted) return;
      setCall(null);
      setTrial(undefined);
      select(wanted);
      expand(true);
      if (details.current) details.current.open = true;
      // After the panel has opened, and instead of its heading taking focus.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        useUIStore.getState().clearPanelFocus();
        details.current?.scrollIntoView?.({ block: 'start' });
        details.current?.querySelector('summary')?.focus({ preventScroll: true });
      });
    };
    land();
    const stop = subscribeContractsBook(land);
    return () => {
      stop();
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <details
      ref={details}
      onToggle={(e) => expand(e.currentTarget.open)}
      className="my-3 rounded-lg border border-cyan-800 bg-slate-950/50 px-3 text-sm"
    >
      <summary className="cursor-pointer py-3 font-semibold text-cyan-200">
        {t('title')}
        {book?.active && <> · {t(`${b.buyer}Buyer`)}</>}
        {pitch && <span className="block text-xs text-amber-200">{pitch}</span>}
      </summary>
      {expanded && (
        <div className="grid min-w-0 gap-2 pb-3">
          {last && <Receipt booking={last} />}
          {trials.map((id) => (
            <TrialQuote
              key={id}
              buyer={id}
              selected={b.variant === 'trial' && buyer === id}
              onSelect={() => {
                setCall(null);
                setTrial(reportId);
                select(id);
              }}
            />
          ))}
          {!book?.active && (
            <select
              className={field}
              aria-label={t('title')}
              value={b.variant === 'trial' ? 'trial:' + buyer : buyer}
              onChange={(e) => {
                setCall(null);
                const value = e.target.value;
                setTrial(value.startsWith('trial:') ? reportId : undefined);
                select(value.replace(/^trial:/, '') as Buyer);
              }}
            >
              {b.variant === 'trial' && (
                <option value={'trial:' + buyer}>
                  {t('trial')} · {t(`${buyer}Buyer`)}
                </option>
              )}
              {buyers
                .filter((id) => unlocked(id, chronicle))
                .map((id) => (
                  <option key={id} value={id}>
                    {t(`${id}Buyer`)}
                  </option>
                ))}
            </select>
          )}
          <div>
            {!book?.active && b.repeat && (
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={b.variant === 'call'}
                  onChange={(e) => setCall(e.target.checked ? buyer : null)}
                />
                {t('call')}
              </label>
            )}
            {b.repeat && <span className="text-amber-200">{t('repeat')} · </span>}
            {t(metric, { kg: formatGrouped(target) })}
            {cap !== null && <> · {t('cap', { value: formatGrouped(cap) })}</>}
            <div className="text-slate-300">
              {t('quote', { fee: formatGrouped(fee), cost: formatGrouped(penalty) })}
            </div>
          </div>
          <OrderRoom booking={b} />
          {metric === 'shipped' && <DispatchWindow booking={b} />}
          {!book?.active && last && last.buyer !== buyer && (
            <div className="text-xs">
              {t('previous', { kg: formatGrouped(Math.floor(last.work[metric] + 1e-6)) })}
              {cap !== null && (
                <>
                  {' '}
                  · {t('power', { used: formatFixed(last.work.power, 1), cap: formatGrouped(cap) })}
                </>
              )}
            </div>
          )}
          {book?.active ? (
            <>
              <CapacityTicker inBook />
              {bid && (
                <button type="button" disabled={disabled} onClick={raiseCapacity} className={field}>
                  {t('raise', { minutes: formatGrouped(Math.ceil(75 - (minute - b.start))) })} ·{' '}
                  {t(bid.metric, { kg: formatGrouped(bid.target) })}
                  {bid.cap !== null && <> · {t('cap', { value: formatGrouped(bid.cap) })}</>}
                  <span className="block text-amber-200">
                    {t('quote', { fee: formatGrouped(bid.fee), cost: formatGrouped(bid.penalty) })}
                  </span>
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              disabled={disabled || !open}
              className="min-h-11 rounded bg-cyan-200 font-semibold text-slate-950 disabled:opacity-50"
              onClick={() => {
                if (
                  signCapacity(
                    buyer,
                    b.variant === 'call',
                    b.variant === 'trial' ? reportId : undefined
                  )
                ) {
                  setCall(null);
                  setTrial(undefined);
                }
              }}
            >
              {open ? t('take', { minutes: formatGrouped(duration(b)) }) : t('noOrders')}
            </button>
          )}
          {!fps && (
            <button type="button" className={field} onClick={() => showGrainStop(stage)}>
              {t('view', { stage: camera('presetName', { name: stage }) })}
            </button>
          )}
          <LineRate held={held} />
        </div>
      )}
    </details>
  );
}

/**
 * A contract that can be signed now, one line on the shift debrief (FH5): the
 * buyer whose offer the plant is best placed for. Not while the partner is
 * already asking about one. Working if a press opens the book at that buyer.
 */
export function ContractOffer({ className }: { className: string }) {
  const t = useT(copy);
  // The forecast moves slowly: looked at again every five game minutes.
  campaign((s) => Math.floor(s.elapsedMinutes / 5));
  const signable = campaign(
    (s) =>
      !s.shiftMetrics.book?.active &&
      !s.activeChallenge &&
      s.orders.some((o) => o.status !== 'fulfilled' && o.status !== 'cancelled')
  );
  const asked = usePartnerProposalStore((s) =>
    s.proposals.some((p) => p.kind === 'capacity' && p.status === 'open')
  );
  if (!signable || asked || !canTrade()) return null;
  const lead = bestOffer(capacityOffers(dockState(reachableNow())), 0);
  if (!lead) return null;
  return (
    <button type="button" className={className} onClick={() => openContractsBook(lead.buyer)}>
      {t('onOffer', {
        buyer: t(`${lead.buyer}Buyer`),
        work: t(lead.metric, { kg: formatGrouped(lead.targetKg) }),
        minutes: formatGrouped(lead.minutes),
        fee: formatGrouped(lead.fee),
      })}
    </button>
  );
}

function LineRate({ held }: { held: boolean }) {
  const rate = useProductionStore((s) => s.productionSpeed);
  const t = useT(copy);
  return (
    <label className="flex flex-wrap items-center gap-2">
      {t('rate')} {formatFixed(rate * 100, 0)}%
      <input
        className="min-h-11 min-w-0 flex-1 accent-cyan-300"
        type="range"
        min="0"
        max="2"
        step="0.05"
        disabled={held || !canTrade()}
        value={rate}
        onChange={(e) => {
          if (!held && canTrade())
            useProductionStore.getState().setProductionSpeed(e.target.valueAsNumber);
        }}
      />
      {held && <span className="w-full text-xs text-amber-200">{t('rateHeld')}</span>}
    </label>
  );
}

export function OpeningBook({ held, decline }: { held: boolean; decline: () => void }) {
  const t = useT(copy);
  const book = campaign((s) => s.shiftMetrics.book);
  const openingShift = campaign((s) => !s.programmeCount && !s.reports.length);
  const challenge = campaign((s) => s.activeChallenge);
  const disabled = !!challenge || !canTrade();
  if (!openingShift || book?.closed.length) return null;
  if (book?.active) return <LineRate held={held} />;
  return (
    <details className="mt-1">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold text-amber-200 focus-visible:outline-2 focus-visible:outline-white">
        {t('compare')}
      </summary>
      <p>{t('rateTrade')}</p>
      <LineRate held={held} />
      {disabled && <p>{t('heldReview')}</p>}
      {(['grid', 'bakers'] as const).map((buyer) => {
        const booking = offer(buyer, 0, book?.invitations.includes(buyer) ?? false);
        const { metric, target, cap, fee, penalty } = terms(booking);
        return (
          <div key={buyer} className="border-t border-slate-600 py-2">
            <strong>{t(`${buyer}Buyer`)}</strong> · {t(metric, { kg: formatGrouped(target) })}
            {cap !== null && (
              <>
                {' '}
                · {t('cap', { value: formatGrouped(cap) })} ·{' '}
                {t('budget', { kw: formatGrouped(Math.floor((cap * 60) / duration(booking))) })}
              </>
            )}
            <p>{t('quote', { fee: formatGrouped(fee), cost: formatGrouped(penalty) })}</p>
            {cap !== null ? <DispatchWindow booking={booking} /> : <OrderRoom booking={booking} />}
            <button
              type="button"
              disabled={disabled}
              className={field + ' mt-1 hover:bg-slate-800 disabled:opacity-60'}
              onClick={() => signCapacity(buyer)}
            >
              {t('sign', { buyer: t(`${buyer}Buyer`), minutes: formatGrouped(duration(booking)) })}
            </button>
          </div>
        );
      })}
      <button type="button" className="min-h-11 w-full text-cyan-200 underline" onClick={decline}>
        {t('decline')}
      </button>
    </details>
  );
}
