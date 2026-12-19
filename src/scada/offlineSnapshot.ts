import { MILL_TAGS, MILL_THROUGHPUT_TAG_ID, OPERATION_TAG_IDS } from './tagDatabase';
import type { TagDefinition, TagValue } from './types';

const format = 'MillOS-ReadOnly-Snapshot-v1';
const crosswalk = 'Weihenstephan Standards: category review only (OPC 40600, Table 10)';
const reference = 'https://reference.opcfoundation.org/specs/OPC-40600/4.1';

// Category candidates only. A local alias is neither a WS BrowseName nor a NodeId.
// Leave mixed status codes and quantities without a clear equivalent unmapped.
function candidate(tag: TagDefinition) {
  if (tag.group === 'SETPOINT') return 'Parameters';
  if (
    tag.id === OPERATION_TAG_IDS.packerFlow ||
    tag.id === MILL_THROUGHPUT_TAG_ID ||
    tag.id === OPERATION_TAG_IDS.materialBalanceError
  )
    return 'Computed values';
  if (['TEMPERATURE', 'PRESSURE', 'VIBRATION', 'HUMIDITY', 'CURRENT'].includes(tag.group))
    return 'Measured values';
  return null;
}

function metadata(tag: TagDefinition) {
  return {
    tagId: tag.id,
    equipmentId: tag.machineId,
    localAlias: `millos/${tag.machineId}/${tag.id}`,
    unit: tag.engUnit,
    dataType: tag.dataType,
    weihenstephanCategoryCandidate: candidate(tag),
  };
}

function check(valid: unknown): asserts valid {
  if (!valid) throw new Error('Invalid MillOS snapshot');
}

const validTime = (time: unknown) =>
  typeof time === 'number' && Number.isFinite(time) && time >= 0 && time <= 8.64e15;

function sample(tag: TagDefinition, reading: TagValue) {
  const { value, quality, timestamp, sourceTimestamp } = reading;
  check(validTime(timestamp) && (sourceTimestamp === undefined || validTime(sourceTimestamp)));
  check(['GOOD', 'UNCERTAIN', 'BAD', 'STALE'].includes(quality));
  switch (tag.dataType) {
    case 'BOOL':
      check(typeof value === 'boolean' || value === 0 || value === 1);
      break;
    case 'STRING':
      check(typeof value === 'string');
      break;
    case 'INT16':
    case 'INT32': {
      const limit = tag.dataType === 'INT16' ? 32768 : 2147483648;
      check(
        typeof value === 'number' && Number.isInteger(value) && value >= -limit && value < limit
      );
      break;
    }
    default:
      check(Number.isFinite(value));
  }
  return {
    value,
    quality,
    timestamp,
    ...(sourceTimestamp === undefined ? {} : { sourceTimestamp }),
  };
}

export function offlineSnapshot(
  source: 'simulation' | 'live' | 'disconnected',
  readings: readonly TagValue[],
  capturedAt: number
) {
  check((source === 'simulation' || source === 'live') && validTime(capturedAt));
  const byId = new Map(readings.map((row) => [row.tagId, row]));
  check(byId.size > 0 && byId.size === readings.length);
  const tags = MILL_TAGS.map((tag) => {
    const row = byId.get(tag.id);
    byId.delete(tag.id);
    return { ...metadata(tag), sample: row ? sample(tag, row) : null };
  });
  check(byId.size === 0);
  return { format, source, capturedAt, timeUnit: 'unix-ms', crosswalk, reference, tags };
}

// Validate against the installed catalogue. No service, adapter or write path.
export function readOfflineSnapshot(json: string) {
  const file: ReturnType<typeof offlineSnapshot> = JSON.parse(json);
  check(file && Array.isArray(file.tags) && file.tags.length === MILL_TAGS.length);
  const readings: TagValue[] = [];
  const rows = new Map(
    file.tags.map((row) => {
      check(row && typeof row.tagId === 'string');
      if (row.sample !== null) readings.push({ ...row.sample, tagId: row.tagId });
      return [row.tagId, row];
    })
  );
  const canonical = offlineSnapshot(file.source, readings, file.capturedAt);
  const matches = (actual: object, expected: object) =>
    Object.keys(actual).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, value]) => Reflect.get(actual, key) === value);
  check(matches({ ...file, tags: null }, { ...canonical, tags: null }));
  for (const tag of canonical.tags) {
    const row = rows.get(tag.tagId);
    check(row && matches({ ...row, sample: null }, { ...tag, sample: null }));
    check(
      tag.sample === null ? row.sample === null : row.sample && matches(row.sample, tag.sample)
    );
  }
  return canonical;
}
