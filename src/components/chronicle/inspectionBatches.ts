import type { ProductionBatch } from '../../stores/materialFlowStore';
import type { QCLabState } from '../../stores/qcLabStore';

export function visibleLabBatches(
  productionBatches: readonly ProductionBatch[],
  alerts: QCLabState['contaminationAlerts']
) {
  const investigationBatchIds = new Set(
    alerts.filter((alert) => !alert.resolved).flatMap((alert) => alert.batchIds)
  );
  const newestFirst = [...productionBatches].reverse();
  // A recalled batch stays listed: it is the record of what was scrapped.
  const needsAttention = (batch: (typeof productionBatches)[number]) =>
    batch.disposition === 'hold' ||
    batch.disposition === 'recalled' ||
    investigationBatchIds.has(batch.id);
  // Quality recovery stays reachable as newer production arrives. Final
  // dispositions keep their existing trace-only controls even during an alert.
  return [
    ...newestFirst.filter(needsAttention),
    ...newestFirst.filter((batch) => !needsAttention(batch)).slice(0, 4),
  ];
}
