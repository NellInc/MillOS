/** Left live under a full-screen cover: the page's announcements, and what never takes focus. */
const LEFT_LIVE = '[role="status"], [role="alert"], [aria-live], script, style, link, template';

/**
 * Makes everything on the page except `cover` inert, so neither focus nor a
 * screen reader reaches what a full-screen cover hides. The cover and the live
 * regions (LiveRegionPortal) are children of <body>, beside the application.
 * Returns the undo; whatever was inert before stays so. The loading cover lies
 * over this one and has a way out of its own, so the page it is in is left be.
 * Working if nothing behind the cover can be reached and announcements are
 * still read.
 */
export function holdBackground(cover: HTMLElement): () => void {
  const held: Element[] = [];
  for (const node of Array.from(document.body.children)) {
    if (
      node.contains(cover) ||
      node.matches(LEFT_LIVE) ||
      node.hasAttribute('inert') ||
      node.querySelector('[data-millos-loading-cover]')
    )
      continue;
    node.setAttribute('inert', '');
    held.push(node);
  }
  return () => held.forEach((node) => node.removeAttribute('inert'));
}
