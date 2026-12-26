/**
 * Canonical cross-surface UI navigation events for MillOS.
 *
 * Centralises the wire contract for focusing a 3D machine, opening an
 * operations workspace, and jumping directly to a Datalinks guide so every
 * panel emits and parses one consistent shape.
 */

export const MILLOS_NAV_EVENTS = {
  focusMachine: 'millos:focus-machine',
  openWorkspace: 'millos:open-operations-workspace',
  openDatalinks: 'millos:open-datalinks',
  walkTo: 'millos:walk-to',
} as const;

export type OperationsWorkspaceTarget =
  | 'overview'
  | 'scada'
  | 'autonomy'
  | 'chronicle'
  | 'safety'
  | 'ai';

const WORKSPACE_TARGETS: ReadonlySet<string> = new Set<OperationsWorkspaceTarget>([
  'overview',
  'scada',
  'autonomy',
  'chronicle',
  'safety',
  'ai',
]);

export function isOperationsWorkspaceTarget(value: unknown): value is OperationsWorkspaceTarget {
  return typeof value === 'string' && WORKSPACE_TARGETS.has(value);
}

export function dispatchFocusMachine(machineId: string): void {
  if (typeof window === 'undefined' || !machineId) return;
  window.dispatchEvent(new CustomEvent(MILLOS_NAV_EVENTS.focusMachine, { detail: { machineId } }));
}

export function dispatchOpenWorkspace(workspace: OperationsWorkspaceTarget): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(MILLOS_NAV_EVENTS.openWorkspace, { detail: workspace }));
}

/** On foot: point the walk's directions at a place, by its goal (walkDirections.ts). */
export function dispatchWalkTo(goal: string): void {
  if (typeof window === 'undefined' || !goal) return;
  window.dispatchEvent(new CustomEvent(MILLOS_NAV_EVENTS.walkTo, { detail: goal }));
}

export function dispatchOpenDatalinks(entryId?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(MILLOS_NAV_EVENTS.openDatalinks, {
      detail: entryId ? { entryId } : undefined,
    })
  );
}

export function parseMachineFocusDetail(detail: unknown): string | null {
  if (typeof detail === 'string') return detail || null;
  if (detail && typeof detail === 'object' && 'machineId' in detail) {
    const id = (detail as { machineId?: unknown }).machineId;
    return typeof id === 'string' && id ? id : null;
  }
  return null;
}

export function parseDatalinksDetail(detail: unknown): string | null {
  if (typeof detail === 'string') return detail || null;
  if (detail && typeof detail === 'object' && 'entryId' in detail) {
    const id = (detail as { entryId?: unknown }).entryId;
    return typeof id === 'string' && id ? id : null;
  }
  return null;
}
