import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Route } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { formatFixed, formatGrouped, translate, useT } from '../../../i18n';
import { dispatchHoldsTruck } from '../../../simulation/dispatchProposal';
import { meetsMinimum, planShipment, shipmentOrdersFrom } from '../../../simulation/shipmentPlan';
import { customerDisplayName } from '../../../stores/customerNames';
import { dispatchBlockText } from '../../../stores/dispatchBlockText';
import {
  useMaterialFlowStore,
  type ProductionBatch,
  type SourceLot,
} from '../../../stores/materialFlowStore';
import { materialFlowStoreMessages } from '../../../stores/materialFlowStore.messages';
import {
  recordOperatorAction,
  useOperationsCampaignStore,
} from '../../../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { useProductionStore } from '../../../stores/productionStore';
import { BENCH_TEST_MINUTES, prioritiseBenchTest, useQCLabStore } from '../../../stores/qcLabStore';
import { dispatchFocusMachine } from '../../../utils/millosNavigation';
import { deriveDeliveryDeadline, shownShippedKg } from '../onboarding/deliveryJourney';
import { overviewPanelMessages } from './OverviewPanel.messages';
import { orderTrailMessages } from './OrderTrail.messages';

const selectClass =
  'block min-h-11 w-full min-w-0 rounded-lg border border-slate-600 bg-slate-900 px-2 text-xs text-white focus-visible:outline-2 focus-visible:outline-cyan-300';
const kg = (mass: number) =>
  mass > 0 && mass < 0.05
    ? '<' + formatFixed(0.1, 1)
    : formatGrouped(mass, { maximumFractionDigits: 1 });

// Inspecting a machine can unmount Overview. Bring only the selection back,
// once, and never join repeating batch IDs across material sessions.
type Selection = { session: string; order: string; evidence?: string; input?: string };
let returnTo: Selection | undefined;

export function OrderTrail() {
  const t = useT(orderTrailMessages);
  const session = useMaterialFlowStore((s) => s.sessionId);
  const [selection, setSelection] = useState<Selection | undefined>(() => returnTo);
  const summary = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (returnTo && returnTo === selection) {
      returnTo = undefined;
      if (selection.session === session) summary.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [selection, session]);
  const open = !!selection && selection.session === session;
  function toggle() {
    returnTo = undefined;
    const { activeOrderId, orders } = useOperationsCampaignStore.getState();
    setSelection(open ? undefined : { session, order: activeOrderId ?? orders.at(-1)?.id ?? '' });
  }
  return (
    <section className="millos-card rounded-xl text-xs text-slate-200">
      <button
        ref={summary}
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 font-semibold text-cyan-200 hover:bg-cyan-400/10 focus-visible:outline-2 focus-visible:outline-cyan-300"
      >
        <Route size={16} aria-hidden="true" />
        {t('follow')}
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={open ? 'ml-auto rotate-180' : 'ml-auto'}
        />
      </button>
      {open && <Trail selection={selection} select={setSelection} />}
    </section>
  );
}

function Trail({
  selection,
  select,
}: {
  selection: Selection;
  select: (selection: Selection) => void;
}) {
  const t = useT(orderTrailMessages);
  const overview = useT(overviewPanelMessages);
  const { orders, activeOrderId, execution, elapsedMinutes } = useOperationsCampaignStore(
    useShallow((s) => ({
      orders: s.orders,
      activeOrderId: s.activeOrderId,
      execution: s.execution,
      elapsedMinutes: s.elapsedMinutes,
    }))
  );
  const {
    productionBatches: stock,
    manifests,
    machineBuffers,
  } = useMaterialFlowStore(
    useShallow((s) => ({
      productionBatches: s.productionBatches,
      manifests: s.manifests,
      machineBuffers: s.machineBuffers,
    }))
  );
  const proposals = usePartnerProposalStore((s) => s.proposals);
  const order = orders.find((o) => o.id === selection.order);
  const open = shipmentOrdersFrom(orders);
  const openIds = new Set(open.map((o) => o.id));
  const choices = [
    ...orders.filter((o) => openIds.has(o.id)),
    ...orders.filter((o) => !openIds.has(o.id)).reverse(),
  ];
  const picker = (
    <select
      aria-label={t('choose')}
      className={selectClass}
      value={order?.id ?? ''}
      onChange={(e) => select({ session: selection.session, order: e.target.value })}
    >
      {!order && (
        <option value="" disabled>
          {t('choose')}
        </option>
      )}
      {choices.map((o) => (
        <option key={o.id} value={o.id}>
          {customerDisplayName(o.customer)} · {o.id}
        </option>
      ))}
    </select>
  );
  if (!order) return <div className="px-3 pb-3">{picker}</div>;
  const {
    finishedMaterial: product,
    minimumQuality: minimum,
    sourceMaterial: grain,
  } = order.recipe;
  const deadline = deriveDeliveryDeadline(order, elapsedMinutes);
  const truck = execution.dispatchLoad;
  const docked = truck.status !== 'away' && truck.status !== 'departed';
  // A departure keeps its old load on the snapshot. The next truck is empty.
  const active = open.find((o) => o.id === activeOrderId);
  const plan =
    deadline && active
      ? planShipment({
          orders: open,
          activeOrderId,
          stock,
          truck: docked ? truck : { ...truck, loadedKg: 0 },
        })
      : null;
  const first = orders.find((o) => o.id === plan?.loads[0]?.orderId);
  const planned = plan?.loads.filter((load) => load.orderId === order.id) ?? [];
  const pool = stock.filter(
    (b) =>
      b.materialType === product &&
      b.availableKg > 0 &&
      (b.disposition === 'released' || b.disposition === 'hold')
  );
  const totals = { eligible: 0, pending: 0, below: 0, held: 0 };
  for (const batch of pool) {
    const kind =
      batch.disposition === 'hold'
        ? 'held'
        : !meetsMinimum(batch.qualityScore, minimum)
          ? 'below'
          : batch.awaitingTest
            ? 'pending'
            : 'eligible';
    totals[kind] += batch.availableKg;
  }
  const line = orders.find((o) => o.id === execution.lineOrderId);
  const silos = [...machineBuffers.values()].filter((buffer) => buffer.machineType === 'silo');
  const grainKg = silos
    .flatMap((buffer) => buffer.outputBuffer)
    .reduce((sum, item) => sum + (item.type === grain ? item.amount : 0), 0);
  const evidence: { key: string; label: string; batch?: ProductionBatch }[] = [];
  const byId = new Map(stock.filter((b) => b.materialType === product).map((b) => [b.id, b]));
  for (const load of planned) {
    const id = load.batchId;
    evidence.push({ key: id, label: t('planned', { id, kg: kg(load.kg) }), batch: byId.get(id) });
  }
  // A preferred recipient or a batch ID alone never proves a shipment.
  for (const manifest of [...manifests].reverse()) {
    if (manifest.kind !== 'shipping' || !order.manifestIds.includes(manifest.id)) continue;
    for (const load of manifest.orderLoads ?? []) {
      if (load.orderId !== order.id) continue;
      const id = load.batchId;
      const batch = byId.get(id);
      evidence.push({
        key: manifest.id + ':' + id,
        label: t('dispatched', { manifest: manifest.id, id, kg: kg(load.kg) }),
        batch: batch?.dispatchManifestIds.includes(manifest.id) ? batch : undefined,
      });
    }
  }
  if (deadline && !planned.length) {
    for (const batch of pool)
      evidence.push({
        key: 'pool:' + batch.id,
        label: t('sample', { id: batch.id, kg: kg(batch.availableKg) }),
        batch,
      });
  }
  const chosen =
    evidence.find((row) => row.key === selection.evidence) ??
    evidence.find((row) => row.batch && row.batch.id === selection.evidence?.split(':').at(-1)) ??
    evidence[0];
  function inspect(id: string) {
    returnTo = { ...selection, evidence: chosen?.key };
    dispatchFocusMachine(id);
  }
  const progress =
    order.requiredKg > 0 ? Math.min(1, Math.max(0, shownShippedKg(order) / order.requiredKg)) : 0;
  const waiting =
    plan &&
    docked &&
    truck.status === 'loading' &&
    plan.releasedKg <= truck.loadedKg + 1e-6 &&
    truck.loadedKg < plan.readyAtKg - 1e-6;
  return (
    <div className="space-y-2 px-3 pb-3 leading-5 tabular-nums [overflow-wrap:anywhere]">
      {picker}
      <div>
        {order.recipe.label} · {t('minimum', { value: formatGrouped(minimum) })}
        <div>
          {t('shipped', {
            shipped: formatGrouped(shownShippedKg(order)),
            required: formatGrouped(order.requiredKg),
          })}{' '}
          ·{' '}
          <span className={deadline?.overdue ? 'text-rose-300' : 'text-cyan-200'}>
            {deadline?.label ?? t(order.status === 'fulfilled' ? 'fulfilled' : 'cancelled')}
          </span>
        </div>
        <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-700">
          <div
            className="h-full origin-left bg-teal-300"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      </div>
      {deadline && (
        <>
          <div className="rounded-lg bg-slate-950/45 p-2">
            <div className="font-semibold text-white">
              {t('plan', { kg: kg(planned.reduce((sum, l) => sum + l.kg, 0)) })}
            </div>
            <div>{docked ? t('truck', { kg: kg(truck.loadedKg) }) : t('away')}</div>
            {docked && truck.status === 'held' && (
              <div className="text-amber-200">{dispatchBlockText(truck)}</div>
            )}
            {waiting && (
              <div className="text-amber-200">
                {plan.awaitingTestKg > 1e-6
                  ? t('waiting')
                  : dispatchHoldsTruck(proposals, truck.cycleId, elapsedMinutes)
                    ? t('partner')
                    : null}
              </div>
            )}
            {!plan
              ? t('unassigned')
              : plan.materialType !== product
                ? t('other', { product: overview('material', { value: plan.materialType }) })
                : first &&
                  first.id !== order.id &&
                  t('ahead', { customer: customerDisplayName(first.customer) })}
          </div>
          <div>
            <div className="font-medium text-white">
              {t('pooled', { product: overview('material', { value: product }) })}
            </div>
            {(['eligible', 'pending', 'below', 'held'] as const).map(
              (key) =>
                (key === 'eligible' || totals[key] > 0) && (
                  <div
                    key={key}
                    className={key === 'eligible' ? 'text-emerald-200' : 'text-amber-200'}
                  >
                    {t(key, { kg: kg(totals[key]) })}
                  </div>
                )
            )}
            <div>
              {t('grain', { kg: kg(grainKg), grain: overview('material', { value: grain }) })}
            </div>
            {!chosen?.batch && grainKg > 0 && (
              <MachineStops
                inspect={inspect}
                path={silos
                  .filter((s) => s.outputBuffer.some((m) => m.type === grain && m.amount > 0))
                  .map((s) => s.machineId)}
              />
            )}
            {line && <div>{t('line', { customer: customerDisplayName(line.customer) })}</div>}
          </div>
        </>
      )}
      {chosen && (
        <select
          className={selectClass}
          aria-label={t('batch')}
          value={chosen.key}
          onChange={(e) => select({ ...selection, evidence: e.target.value, input: undefined })}
        >
          {evidence.map((row) => (
            <option key={row.key} value={row.key}>
              {row.label}
            </option>
          ))}
        </select>
      )}
      {chosen?.batch ? (
        <BatchPath
          batch={chosen.batch}
          minimum={minimum}
          inspect={inspect}
          input={selection.input}
          pick={(input) => select({ ...selection, evidence: chosen.key, input })}
        />
      ) : (
        (chosen || order.shippedKg > 0) && <p>{t('missing')}</p>
      )}
    </div>
  );
}

/** A lot's supplier in the current language; a named supplier stays as written. */
export function lotSupplierText(lot: SourceLot): string {
  if (lot.origin === 'opening_stock')
    return translate(materialFlowStoreMessages, 'openingInventory');
  if (lot.supplierKey) return translate(materialFlowStoreMessages, lot.supplierKey);
  return lot.supplier;
}

function BatchPath({
  batch,
  minimum,
  inspect,
  pick,
  input,
}: {
  batch: ProductionBatch;
  input?: string;
  pick: (input: string) => void;
  minimum: number;
  inspect: (id: string) => void;
}) {
  const t = useT(orderTrailMessages);
  const overview = useT(overviewPanelMessages);
  const running = useQCLabStore((s) =>
    s.qcLab.bench?.batchId === batch.id ? s.qcLab.bench : null
  );
  const next = useQCLabStore((s) => s.qcLab.benchFirst === batch.id);
  const tests = useQCLabStore((s) => s.qcLab.testHistory);
  const result = [...tests]
    .reverse()
    .find((test) => test.batchId === batch.id && batch.qcTestIds.includes(test.id));
  // Pick a real, long route before a short opening-stock path. Never imply a
  // particular lot's share of a split batch reached a particular customer.
  const keyOf = (part: ProductionBatch['sourceContributions'][number]) =>
    JSON.stringify([batch.id, part.lotId, ...part.path]);
  const source =
    (input ? batch.sourceContributions.find((part) => keyOf(part) === input) : undefined) ??
    batch.sourceContributions.reduce<(typeof batch.sourceContributions)[number] | undefined>(
      (best, item) =>
        !best ||
        item.path.length > best.path.length ||
        (item.path.length === best.path.length && item.amount > best.amount)
          ? item
          : best,
      undefined
    );
  const lot = useMaterialFlowStore((s) => (source ? s.sourceLots.get(source.lotId) : undefined));
  const path = [...(source?.path ?? [])];
  if (path.at(-1) !== batch.packerId) path.push(batch.packerId);
  return (
    <div className="border-l-2 border-cyan-500/40 pl-2">
      <div className="font-medium text-cyan-200">{t('route', { id: batch.id })}</div>
      {source && batch.sourceContributions.length > 1 && (
        <select
          className={selectClass}
          aria-label={t('input')}
          value={keyOf(source)}
          onChange={(e) => pick(e.target.value)}
        >
          {batch.sourceContributions.map((part) => {
            const id = keyOf(part);
            return (
              <option key={id} value={id}>
                {part.lotId} · {kg(part.amount)} kg · {part.path.join(' › ')}
              </option>
            );
          })}
        </select>
      )}
      <div>
        {source ? (
          <>
            {lot && (
              <div>
                {lotSupplierText(lot)} · {overview('material', { value: lot.materialType })}
              </div>
            )}
            {source.lotId} · {kg(source.amount)} kg
          </>
        ) : (
          t('unknown')
        )}
      </div>
      <MachineStops path={path} inspect={inspect} />
      <div>{t('packed', { kg: kg(batch.producedKg) })}</div>
      <div className={meetsMinimum(batch.qualityScore, minimum) ? '' : 'text-amber-200'}>
        {Number.isFinite(batch.qualityScore)
          ? t('stamp', { score: formatFixed(batch.qualityScore!, 1) })
          : t('unstamped')}{' '}
        · {overview('disposition', { value: batch.disposition })}
      </div>
      {batch.awaitingTest && batch.disposition === 'released' ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span role="status">
            {running
              ? overview('benchRunning', {
                  minutes: formatFixed(
                    Math.max(
                      1,
                      Math.ceil(
                        (1 - (Number.isFinite(running.progress) ? running.progress : 0)) *
                          BENCH_TEST_MINUTES
                      )
                    ),
                    0
                  ),
                })
              : next
                ? t('nextTest')
                : t('untested')}
          </span>
          {!running && (
            <button
              type="button"
              aria-pressed={next}
              aria-disabled={next}
              className="min-h-11 rounded-lg bg-cyan-800 px-3 font-semibold text-white focus-visible:outline-2 focus-visible:outline-cyan-300 aria-disabled:bg-slate-700"
              onClick={() => {
                const lab = useQCLabStore.getState().qcLab;
                if (lab.benchFirst === batch.id || lab.bench?.batchId === batch.id) return;
                if (prioritiseBenchTest(batch.id))
                  recordOperatorAction({ kind: 'batchTest', batch: batch.id });
              }}
            >
              {overview('testFirst')}
            </button>
          )}
        </div>
      ) : (
        <div>
          {batch.awaitingTest
            ? t('untested')
            : result
              ? t('lab', { id: result.id, grade: result.grade })
              : t('noTest')}
        </div>
      )}
    </div>
  );
}

function MachineStops({ path, inspect }: { path: string[]; inspect: (id: string) => void }) {
  const t = useT(orderTrailMessages);
  const machines = useProductionStore((s) => s.machines);
  return (
    <ol className="my-1 flex flex-wrap gap-1">
      {path.map((id, i) => {
        const machine = machines.find((m) => m.id === id);
        return (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <ChevronRight size={13} className="shrink-0 text-teal-300" aria-hidden />}
            {machine ? (
              <button
                type="button"
                className="min-h-11 rounded-lg border border-cyan-400/30 px-2 text-cyan-100 hover:bg-cyan-800/40 focus-visible:outline-2 focus-visible:outline-cyan-300"
                aria-label={t('focus', { name: machine.name })}
                onClick={() => inspect(id)}
              >
                {machine.name}
              </button>
            ) : (
              id
            )}
          </li>
        );
      })}
    </ol>
  );
}
