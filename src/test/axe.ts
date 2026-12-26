import axe from 'axe-core';
import { WCAG_TAGS } from './wcagTags';

/**
 * Off by name because jsdom draws nothing: it has no colours behind text and
 * every box is 0 by 0, so these two could only guess. The whole-page scans in
 * e2e/master-refinement.spec.ts run both on the real screen.
 */
const NEEDS_A_DRAWN_PAGE = {
  'color-contrast': { enabled: false },
  'target-size': { enabled: false },
};

/**
 * Fails, naming the rule and the element, when a mounted surface breaks a WCAG
 * A or AA rule axe can judge without drawing it. Give it the surface itself, as
 * found on the page: a menu or dialog drawn in document.body is outside what
 * `render` returns, and scanning an empty box would pass on nothing.
 */
export async function expectAccessible(surface: Element): Promise<void> {
  if (!surface.isConnected) throw new Error('The surface is not on the page');
  const { passes, violations } = await axe.run(surface, {
    runOnly: { type: 'tag', values: WCAG_TAGS },
    // Not a WCAG rule to axe, but an unnamed dialog is announced as nothing.
    rules: { ...NEEDS_A_DRAWN_PAGE, 'aria-dialog-name': { enabled: true } },
  });
  if (violations.length > 0)
    throw new Error(
      violations
        .flatMap(({ id, help, nodes }) =>
          nodes.map((node) => `${id}: ${help}\n  ${node.target.join(' ')}\n  ${node.html}`)
        )
        .join('\n')
    );
  if (passes.length === 0) throw new Error('axe found nothing to check in the surface');
}
