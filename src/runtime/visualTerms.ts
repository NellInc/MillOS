/**
 * Named strengths for the visual terms that carry a same-page control.
 *
 * CLAUDE.md, "An absent term reads as exactly 1.000": a term that compiles and
 * contributes nothing is found only by switching it off in the page that drew
 * it. Each term here is ONE `{ value }` object, shared BY REFERENCE with the
 * uniform or the component that reads it, so
 * `window.__MILLOS_RUNTIME__.setVisualTerm(name, 0)` takes it out between two
 * held frames and `1` puts the authored look back. No recompile, no reload.
 *
 * A shader term uses the object as its uniform:
 *
 *   shader.uniforms.uAerialStrength = visualTerm('aerialPerspective');
 *
 * A term a uniform cannot carry (an instance count, a visibility) subscribes
 * with `onVisualTerm` and applies the value synchronously, so the next held
 * frame already shows it.
 *
 * A diagnostic instrument, never a quality setting: nothing persists a value
 * and no preset reads one. Every cost-bearing addition to the frame gets a term
 * so a failing budget run can be bisected one term at a time.
 */

export interface VisualTerm {
  value: number;
}

type VisualTermListener = (value: number) => void;

const terms = new Map<string, VisualTerm>();
const listeners = new Map<string, Set<VisualTermListener>>();

/** The shared strength object for `name`, created at 1 (as authored) on first use. */
export function visualTerm(name: string): VisualTerm {
  let term = terms.get(name);
  if (!term) {
    term = { value: 1 };
    terms.set(name, term);
  }
  return term;
}

/**
 * Set a registered term's strength.
 *
 * Returns false for a name nothing registered, and for a value that is not a
 * finite number: a typo in a probe must not read as a term that does nothing.
 */
export function setVisualTerm(name: string, value: number): boolean {
  const term = terms.get(name);
  if (!term || !Number.isFinite(value)) return false;
  term.value = value;
  const subscribed = listeners.get(name);
  if (subscribed) {
    for (const listener of subscribed) listener(value);
  }
  return true;
}

/**
 * Follow a term whose effect is not a uniform. The listener is called with the
 * current value at once, then on every change. Returns the unsubscribe.
 */
export function onVisualTerm(name: string, listener: VisualTermListener): () => void {
  const term = visualTerm(name);
  let subscribed = listeners.get(name);
  if (!subscribed) {
    subscribed = new Set();
    listeners.set(name, subscribed);
  }
  subscribed.add(listener);
  listener(term.value);
  return () => {
    subscribed.delete(listener);
  };
}

/** Every registered term and its current strength, sorted by name. */
export function visualTermSnapshot(): Record<string, number> {
  const snapshot: Record<string, number> = {};
  for (const name of [...terms.keys()].sort()) {
    snapshot[name] = terms.get(name)?.value ?? 1;
  }
  return snapshot;
}
