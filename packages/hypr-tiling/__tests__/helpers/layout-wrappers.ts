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
 * it is empty, so it draws nothing and is dropped too; one that holds words is kept, and fails.
 *
 * The SDK-shipped structural stylesheet also introduced internal `data-hpt-*` hook attributes and two strip hook
 * classes (`hpt-group-tab-label`, `hpt-tab-strip-trailing`) on existing elements so layout works without Tailwind
 * scanning; those passive hooks are stripped when comparing against recordings made before them.
 */
const STRUCTURAL_CSS_HOOK_ATTRS: ReadonlyArray<string> = [
  "data-hpt-bar-slot",
  "data-hpt-top-bar",
  "data-hpt-top-bar-title",
  "data-hpt-top-bar-group",
  "data-hpt-top-bar-toggle",
  "data-hpt-split",
  "data-hpt-split-branch",
  "data-hpt-master",
  "data-hpt-master-slot",
  "data-hpt-divider",
  "data-hpt-overflow",
  "data-hpt-tile-header",
  "data-hpt-tile-title",
  "data-hpt-tile-titlebar-content",
  "data-hpt-tile-controls",
  "data-hpt-tile-control-group",
  "data-hpt-tile-body",
];

const STRUCTURAL_CSS_HOOK_CLASSES: ReadonlyArray<string> = [
  "hpt-group-tab-label",
  "hpt-tab-strip-trailing",
];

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
    if (status.childNodes.length === 0) {
      status.remove();
    }
  }
  for (const attr of STRUCTURAL_CSS_HOOK_ATTRS) {
    for (const element of Array.from(copy.querySelectorAll<Element>(`[${attr}]`))) {
      element.removeAttribute(attr);
    }
  }
  for (const cls of STRUCTURAL_CSS_HOOK_CLASSES) {
    for (const element of Array.from(copy.querySelectorAll<Element>(`.${cls}`))) {
      element.classList.remove(cls);
    }
  }
  return copy;
}
