import React, { useState } from 'react';
import { render, fireEvent } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { handleRovingKeyDown } from './rovingFocus';

function TestTabs() {
  const [active, setActive] = useState('a');
  const tabs = ['a', 'b', 'c'];
  return (
    <div role="tablist" onKeyDown={(e) => handleRovingKeyDown(e, 'tab')}>
      {tabs.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={active === id}
          tabIndex={active === id ? 0 : -1}
          onClick={() => setActive(id)}
        >
          {id}
        </button>
      ))}
    </div>
  );
}

function TestRadios() {
  const [value, setValue] = useState('one');
  const options = [
    { id: 'one', disabled: false },
    { id: 'two', disabled: true },
    { id: 'three', disabled: false },
  ];
  return (
    <div role="radiogroup" onKeyDown={(e) => handleRovingKeyDown(e, 'radio')}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          disabled={option.disabled}
          tabIndex={value === option.id ? 0 : -1}
          onClick={() => setValue(option.id)}
        >
          {option.id}
        </button>
      ))}
    </div>
  );
}

describe('handleRovingKeyDown', () => {
  it('moves focus and activates tabs with ArrowRight, ArrowLeft, Home, and End', () => {
    const { getByRole } = render(<TestTabs />);
    const tabA = getByRole('tab', { name: 'a' });
    const tabB = getByRole('tab', { name: 'b' });
    const tabC = getByRole('tab', { name: 'c' });

    tabA.focus();
    fireEvent.keyDown(tabA, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tabB);
    expect(tabB.getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(tabB, { key: 'End' });
    expect(document.activeElement).toBe(tabC);
    expect(tabC.getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(tabC, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tabA);
    expect(tabA.getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(tabA, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(tabC);
    expect(tabC.getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(tabC, { key: 'Home' });
    expect(document.activeElement).toBe(tabA);
    expect(tabA.getAttribute('aria-selected')).toBe('true');
  });

  it('ignores ArrowDown on horizontal tabs so scrolling is untouched', () => {
    const { getByRole } = render(<TestTabs />);
    const tabA = getByRole('tab', { name: 'a' });
    tabA.focus();
    fireEvent.keyDown(tabA, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(tabA);
    expect(tabA.getAttribute('aria-selected')).toBe('true');
  });

  it('moves across enabled radios with ArrowDown/ArrowUp and skips disabled options', () => {
    const { getByRole } = render(<TestRadios />);
    const one = getByRole('radio', { name: 'one' });
    const three = getByRole('radio', { name: 'three' });

    one.focus();
    fireEvent.keyDown(one, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(three);
    expect(three.getAttribute('aria-checked')).toBe('true');

    fireEvent.keyDown(three, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(one);
    expect(one.getAttribute('aria-checked')).toBe('true');
  });
});
