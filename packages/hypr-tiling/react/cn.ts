/** What {@link cn} takes: a class string, a number, a list of these, or a map of classes to whether each is on. */
export type ClassValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ReadonlyArray<ClassValue>
  | { readonly [className: string]: unknown };

function classOf(value: ClassValue): string {
  if (!value || value === true) return "";
  if (typeof value !== "object") return String(value);
  if (Array.isArray(value)) return cn(...(value as ReadonlyArray<ClassValue>));
  return cn(...Object.entries(value).map(([name, on]: [string, unknown]): string => (on ? name : "")));
}

/**
 * Joins class names with one space, in the order given; what is empty or off is left out. Nothing is merged: of two
 * classes that set one property, the style sheet decides. The library's own rules weigh nothing, so a host's class wins
 * over them; two of the host's own that clash are its theme's to merge (`TilingTheme.join`).
 */
export function cn(...values: ReadonlyArray<ClassValue>): string {
  return values.map(classOf).filter((part: string): boolean => part !== "").join(" ");
}
