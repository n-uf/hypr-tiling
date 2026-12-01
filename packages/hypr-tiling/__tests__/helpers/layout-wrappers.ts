/**
 * Markup as recorded before a stable renderer kept the panes it doesn't show mounted in their places.
 *
 * Two wrappers came in then: the tree's own element (`[data-hpt-tree]`, `display: contents`, or `display: none` while
 * a pane is maximized) and a stable group's per-member place (`[data-hpt-group-member]`, `display: contents` for the
 * active tab, `display: none` for the others). A `display: contents` wrapper draws no box, so a recording from before
 * them compares equal once each is replaced by its children; a hidden one draws nothing and is dropped. Anything else
 * that changed still fails the comparison.
 */
export function withoutLayoutWrappers<T extends Element>(root: T): T {
  const copy: T = root.cloneNode(true) as T;
  for (const wrapper of Array.from(copy.querySelectorAll<HTMLElement>("[data-hpt-tree], [data-hpt-group-member]"))) {
    if (wrapper.style.display === "none") {
      wrapper.remove();
    } else {
      wrapper.replaceWith(...Array.from(wrapper.childNodes));
    }
  }
  return copy;
}
