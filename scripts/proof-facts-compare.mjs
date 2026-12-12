// What CI compares (proof-facts-check.mjs): the committed apps/web/src/proof-facts.generated.ts with the one this
// build wrote.
//
// Everything must be equal (version, suites, tests, dependencies, peer ranges, licence, the file's shape) except the
// gzip sizes, which may differ by `SIZE_TOLERANCE`. The same bytes compress to slightly different sizes with another
// zlib (Homebrew's Node uses macOS's own, an official Node carries its own: 0.05% apart here), so an exact check
// failed for every library change whose facts were generated on a Mac.

/** How far a built size may be from the committed one, as a share of the committed one. */
export const SIZE_TOLERANCE = 0.005;

/** A size's line in the facts object, whatever its value: `  gzipIndexBytes: 188491,`. */
const SIZE_LINE = /^( {2}(gzip\w*Bytes): )(.*)(,)$/gm;

/** @param {string} source @returns {{ sizes: Map<string, string>, rest: string[] }} the sizes as written, and every line with the sizes blanked out */
function read(source) {
  const sizes = new Map();
  const rest = source.replace(SIZE_LINE, (_line, head, name, size, tail) => {
    sizes.set(name, size);
    return `${head}<size>${tail}`;
  });
  return { sizes, rest: rest.split("\n") };
}

/** @param {string} written */
const isSize = (written) => /^[1-9]\d*$/.test(written);

/**
 * What is wrong with the committed facts, one line each; empty when they are up to date.
 * @param {string} committed
 * @param {string} built
 * @returns {string[]}
 */
export function staleFacts(committed, built) {
  const was = read(committed);
  const is = read(built);
  const problems = [];
  if (is.sizes.size === 0) problems.push("the built facts hold no gzip sizes: has the file's format changed?");
  for (let line = 0; line < Math.max(was.rest.length, is.rest.length); line += 1) {
    if (was.rest[line] !== is.rest[line]) {
      problems.push(`line ${line + 1}: committed "${(was.rest[line] ?? "").trim()}", built "${(is.rest[line] ?? "").trim()}"`);
    }
  }
  for (const [name, size] of is.sizes) {
    const before = was.sizes.get(name);
    // A size only one of them has is a line that differs, reported above.
    if (before === undefined) continue;
    if (!isSize(before) || !isSize(size)) {
      problems.push(`${name}: committed ${before}, built ${size}: a size is a whole number above 0`);
      continue;
    }
    const grown = Number(size) - Number(before);
    if (Math.abs(grown) <= Number(before) * SIZE_TOLERANCE) continue;
    const share = ((grown / Number(before)) * 100).toFixed(2);
    problems.push(`${name}: committed ${before}, built ${size} (${grown > 0 ? "+" : ""}${share}%, more than ${SIZE_TOLERANCE * 100}% apart)`);
  }
  return problems;
}
