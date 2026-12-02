import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../i18n';
import {
  getDecisionPriorityBadge,
  getDecisionStatusIcon,
  getDecisionTypeColor,
  getDecisionTypeIcon,
} from './decisionIcons';

describe('decisionIcons', () => {
  afterEach(() => {
    setLocale('en');
  });

  it('marks all decorative decision type icons aria-hidden', () => {
    for (const type of [
      'coordination',
      'optimization',
      'prediction',
      'maintenance',
      'safety',
      'other',
    ]) {
      const { container } = render(<>{getDecisionTypeIcon(type)}</>);
      const svg = container.querySelector('svg');
      expect(svg).not.toBeNull();
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('gives status icons role="img" and localized aria-label', () => {
    setLocale('pt-BR');
    const { container } = render(<>{getDecisionStatusIcon('in_progress')}</>);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('role', 'img');
    expect(svg?.getAttribute('aria-label')).toBeTruthy();
  });

  it('uses translucent tinted containers so colored type icons stay legible', () => {
    for (const type of ['coordination', 'optimization', 'prediction', 'maintenance', 'safety']) {
      const classes = getDecisionTypeColor(type);
      expect(classes).toContain('/20');
      expect(classes).toContain('border');
    }
  });

  it('uses high-contrast -200 text on dark translucent priority badges', () => {
    for (const priority of ['critical', 'high', 'medium', 'low'] as const) {
      const badge = getDecisionPriorityBadge(priority);
      expect(badge).toMatch(/text-[a-z]+-200/);
    }
  });
});
