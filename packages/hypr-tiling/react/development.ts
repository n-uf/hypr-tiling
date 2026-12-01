/**
 * Not a production build: the gate of the library's development warnings. Bundlers replace `process.env.NODE_ENV` in
 * place (Vite included, where `process` itself is undefined in the page), so the built package keeps the read and a
 * host's production build drops what it gates. Where nothing replaced it and there is no `process`, the read throws:
 * no warnings then.
 *
 * Internal: no entry exports this module.
 */
export function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}
