/** A finger that comes down while another is (an event that doesn't say, as a test's stub, is a first one). */
export function isSecondFinger(event: { readonly pointerType: string; readonly isPrimary?: boolean }): boolean {
  return event.pointerType === "touch" && event.isPrimary === false;
}
