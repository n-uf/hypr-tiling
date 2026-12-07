/**
 * Markup as recorded before a stable renderer kept the panes it doesn't show mounted in their places.
 *
 * Two wrappers came in then: the tree's own element (`[data-hpt-tree]`, always `display: contents`) and a stable
 * group's per-member place (`[data-hpt-group-member]`, `display: contents` for the
 * active tab, `display: none` for the others). A `display: contents` wrapper draws no box, so a recording from before
 * them compares equal once each is replaced by its children; a hidden one draws nothing and is dropped. Anything else
 * that changed still fails the comparison.
 *
 * Later, the viewport gained one status element (`role="status"`, the words for a pane that comes up short). At rest
 * it is empty and hidden, so it draws nothing and is dropped too; one that holds words is kept, and fails.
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
  for (const status of Array.from(copy.querySelectorAll<HTMLElement>('[data-hpt-viewport] > [role="status"]'))) {
    if (status.style.visibility === "hidden" && status.childNodes.length === 0) {
      status.remove();
    }
  }
  return copy;
}
