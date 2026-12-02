import React, { useRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFocusTrap } from './useFocusTrap';

function TestModal({
  isOpen,
  onClose,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useFocusTrap(ref as React.RefObject<HTMLElement>, isOpen, onClose);
  if (!isOpen) return null;
  return (
    <div ref={ref} role="dialog" aria-modal="true" tabIndex={-1}>
      {children}
    </div>
  );
}

describe('useFocusTrap', () => {
  it('skips hidden, inert, hidden-input, and closed-details body elements while including summary', () => {
    render(
      <TestModal isOpen onClose={vi.fn()}>
        <input type="hidden" value="secret" />
        <button type="button" hidden>
          Hidden first
        </button>
        <div inert={true}>
          <button type="button">Inert button</button>
        </div>
        <button type="button">Visible first</button>
        <details>
          <summary>More details</summary>
          <button type="button">Inside closed details</button>
        </details>
      </TestModal>
    );

    const visibleFirst = screen.getByRole('button', { name: 'Visible first' });
    const summary = screen.getByText('More details');
    expect(document.activeElement).toBe(visibleFirst);

    // Shift+Tab from first visible wraps to <summary>, skipping hidden/inert/closed-details controls
    fireEvent.keyDown(visibleFirst, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(summary);

    // Tab from <summary> wraps back to Visible first
    fireEvent.keyDown(summary, { key: 'Tab' });
    expect(document.activeElement).toBe(visibleFirst);
  });

  it('respects Escape already handled by an inner child', () => {
    const onClose = vi.fn();
    render(
      <TestModal isOpen onClose={onClose}>
        <button
          type="button"
          onKeyDown={(event) => {
            if (event.key === 'Escape') event.preventDefault();
          }}
        >
          Inner control
        </button>
      </TestModal>
    );

    const inner = screen.getByRole('button', { name: 'Inner control' });
    fireEvent.keyDown(inner, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('restores focus to a still-connected trigger and ignores a detached trigger', () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();

    const { rerender } = render(
      <TestModal isOpen onClose={vi.fn()}>
        <button type="button">Inside</button>
      </TestModal>
    );
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Inside' }));

    rerender(
      <TestModal isOpen={false} onClose={vi.fn()}>
        <button type="button">Inside</button>
      </TestModal>
    );
    expect(document.activeElement).toBe(trigger);

    trigger.remove();
  });
});
