// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfidenceBar } from './ConfidenceBar';

afterEach(cleanup);

describe('ConfidenceBar', () => {
  it('clamps non-finite and out-of-range confidence values safely', () => {
    const { rerender } = render(<ConfidenceBar confidence={Number.NaN} label="Trust" />);
    const bar = screen.getByRole('progressbar', { name: 'Trust: 0%' });
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByText('0%')).toBeInTheDocument();

    rerender(<ConfidenceBar confidence={140} label="Trust" />);
    expect(screen.getByRole('progressbar', { name: 'Trust: 100%' })).toHaveAttribute(
      'aria-valuenow',
      '100'
    );

    rerender(<ConfidenceBar confidence={-25} label="Trust" />);
    expect(screen.getByRole('progressbar', { name: 'Trust: 0%' })).toHaveAttribute(
      'aria-valuenow',
      '0'
    );
  });
});
