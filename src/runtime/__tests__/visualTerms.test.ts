import { describe, expect, it, vi } from 'vitest';
import { onVisualTerm, setVisualTerm, visualTerm, visualTermSnapshot } from '../visualTerms';

describe('visual terms', () => {
  it('hands every caller the same object, so a uniform and a probe share one value', () => {
    const uniform = visualTerm('test-shared');
    expect(uniform.value).toBe(1);
    expect(visualTerm('test-shared')).toBe(uniform);
    expect(setVisualTerm('test-shared', 0)).toBe(true);
    expect(uniform.value).toBe(0);
    setVisualTerm('test-shared', 1);
  });

  it('refuses a name nothing registered, so a typo cannot pass for an inert term', () => {
    expect(setVisualTerm('test-never-registered', 0)).toBe(false);
    expect(visualTermSnapshot()).not.toHaveProperty('test-never-registered');
  });

  it('refuses a value that is not a finite number and keeps the old one', () => {
    const term = visualTerm('test-finite');
    expect(setVisualTerm('test-finite', Number.NaN)).toBe(false);
    expect(setVisualTerm('test-finite', Number.POSITIVE_INFINITY)).toBe(false);
    expect(term.value).toBe(1);
  });

  it('tells a subscriber the current value at once, then each change, until it leaves', () => {
    const listener = vi.fn();
    const leave = onVisualTerm('test-listener', listener);
    expect(listener).toHaveBeenLastCalledWith(1);
    setVisualTerm('test-listener', 0.5);
    expect(listener).toHaveBeenLastCalledWith(0.5);
    leave();
    setVisualTerm('test-listener', 1);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('reports every registered term, sorted by name', () => {
    visualTerm('test-b');
    visualTerm('test-a');
    const names = Object.keys(visualTermSnapshot()).filter((name) => /^test-[ab]$/.test(name));
    expect(names).toEqual(['test-a', 'test-b']);
  });
});
