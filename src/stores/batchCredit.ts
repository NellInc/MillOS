import type { ProductionBatch } from './materialFlowStore';

type BatchCreditEvidence = Pick<
  ProductionBatch,
  'id' | 'simulationTime' | 'materialType' | 'producedKg' | 'sourceContributions'
>;

// Batch IDs restart with material flow, so a credit key carries immutable
// production evidence: a save cannot re-credit the same batch on a new manifest.
// The source contributions enter as a digest, not verbatim, so saved size no
// longer grows with every lot and path a shipped batch drew from.
// Working if a key stays under ~160 chars and a credit saved under the older
// full-evidence key still blocks re-crediting after an upgrade.
function contributionDigest(contributions: BatchCreditEvidence['sourceContributions']): string {
  const text = JSON.stringify(contributions ?? []);
  let hash = 0x811c9dc5; // FNV-1a, 32-bit
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${contributions?.length ?? 0}:${(hash >>> 0).toString(36)}`;
}

export function batchCreditKey(sessionId: string | null, batch: BatchCreditEvidence): string {
  return [
    'b2',
    sessionId ?? '~',
    batch.id,
    batch.simulationTime,
    batch.materialType,
    batch.producedKg,
    contributionDigest(batch.sourceContributions),
  ].join('|');
}

/** The key format saved before compact keys; read only to migrate old credit. */
function legacyBatchCreditKey(sessionId: string | null, batch: BatchCreditEvidence): string {
  return JSON.stringify([
    sessionId,
    batch.id,
    batch.simulationTime,
    batch.materialType,
    batch.producedKg,
    batch.sourceContributions,
  ]);
}

function compactLegacyCreditKey(key: string): string {
  if (!key.startsWith('[')) return key;
  try {
    const parsed: unknown = JSON.parse(key);
    if (!Array.isArray(parsed) || parsed.length !== 6) return key;
    const [sessionId, id, simulationTime, materialType, producedKg, sourceContributions] = parsed;
    if (
      (sessionId !== null && typeof sessionId !== 'string') ||
      typeof id !== 'string' ||
      typeof simulationTime !== 'number' ||
      typeof materialType !== 'string' ||
      typeof producedKg !== 'number' ||
      !Array.isArray(sourceContributions)
    )
      return key;
    return batchCreditKey(sessionId, {
      id,
      simulationTime,
      materialType: materialType as BatchCreditEvidence['materialType'],
      producedKg,
      sourceContributions,
    });
  } catch {
    return key;
  }
}

/** Credit keys kept: every listed batch's, then the last CREDIT_KEY_TAIL of the rest. */
const CREDIT_KEY_TAIL = 24;
export function retainCreditKeys(
  credited: Record<string, number>,
  listed: ReadonlySet<string>
): Record<string, number> {
  const entries = Object.entries(credited);
  const others = entries.filter(([key]) => !listed.has(key)).slice(-CREDIT_KEY_TAIL);
  const keep = new Set(others.map(([key]) => key));
  return Object.fromEntries(entries.filter(([key]) => listed.has(key) || keep.has(key)));
}

/** Rewrites full-evidence credit keys from older saves into the compact form. */
export function compactBatchCreditKeys(credited: Record<string, number>): Record<string, number> {
  const compacted: Record<string, number> = {};
  for (const [key, kg] of Object.entries(credited)) {
    if (!Number.isFinite(kg) || kg < 0) continue;
    const next = compactLegacyCreditKey(key);
    compacted[next] = Math.max(compacted[next] ?? 0, kg);
  }
  return compacted;
}

/** Settle against a pre-upgrade credit at most once, even before the next save. */
export function claimBatchCredit(
  creditedBatchKg: Record<string, number>,
  sessionId: string | null,
  batch: BatchCreditEvidence
): string {
  const creditKey = batchCreditKey(sessionId, batch);
  if (creditedBatchKg[creditKey] === undefined) {
    // Adopt credit a record from before compact keys still holds.
    const legacyKey = legacyBatchCreditKey(sessionId, batch);
    if (creditedBatchKg[legacyKey] !== undefined) {
      creditedBatchKg[creditKey] = creditedBatchKg[legacyKey];
      delete creditedBatchKg[legacyKey];
    }
  }
  return creditKey;
}
