// The CHANGELOG.md reader: markdown text in, typed release records out. Pure
// (no imports of the file itself), so tests can read any text. It knows the
// markdown the changelog uses: `## ` releases, `### ` headings, paragraphs,
// `- ` and `1. ` lists, tables and fenced code. Tables and code are blocks of
// their own, never paragraphs, so a release's lead is always prose.

export type ChangelogInline =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "code"; readonly text: string }
  | { readonly kind: "strong"; readonly text: string }
  | { readonly kind: "link"; readonly text: string; readonly href: string };

export interface ChangelogBullet {
  readonly isBreaking: boolean;
  readonly inlines: ReadonlyArray<ChangelogInline>;
}

/** One table cell's content. */
export type ChangelogCell = ReadonlyArray<ChangelogInline>;

export type ChangelogBlock =
  | {
      readonly kind: "paragraph";
      readonly inlines: ReadonlyArray<ChangelogInline>;
    }
  | { readonly kind: "heading"; readonly text: string }
  | {
      readonly kind: "list";
      /** A `1. ` list (numbered) rather than a `- ` list. */
      readonly ordered: boolean;
      readonly bullets: ReadonlyArray<ChangelogBullet>;
    }
  | {
      readonly kind: "table";
      readonly header: ReadonlyArray<ChangelogCell>;
      readonly rows: ReadonlyArray<ReadonlyArray<ChangelogCell>>;
    }
  | { readonly kind: "code"; readonly lang: string; readonly text: string };

export interface ChangelogRelease {
  readonly id: string;
  readonly heading: string;
  readonly versionLabel: string;
  readonly date: string | null;
  readonly blocks: ReadonlyArray<ChangelogBlock>;
}

const VERSION_AT_HEAD: RegExp = /^(\d+\.\d+\.\d+)\b/;
const VERSION_WITH_DATE: RegExp = /^(\d+\.\d+\.\d+)\s+—\s+(\d{4}-\d{2}-\d{2})\b/;
const INLINE_TOKEN: RegExp = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
const ORDERED_ITEM: RegExp = /^\d+\.\s/;
const FENCE: RegExp = /^\s*```/;
/** A table's second row: `|---|:---:|` (GFM's delimiter row). */
const TABLE_DELIMITER_ROW: RegExp = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

function parseInlines(raw: string): ReadonlyArray<ChangelogInline> {
  const out: Array<ChangelogInline> = [];
  let lastIndex: number = 0;
  const matcher: RegExp = new RegExp(INLINE_TOKEN.source, "g");
  let match: RegExpExecArray | null = matcher.exec(raw);
  while (match !== null) {
    const token: string = match[0];
    const start: number = match.index;
    if (start > lastIndex) {
      out.push({ kind: "text", text: raw.slice(lastIndex, start) });
    }
    if (token.startsWith("**") && token.endsWith("**") && token.length >= 4) {
      out.push({ kind: "strong", text: token.slice(2, -2) });
    } else if (token.startsWith("`") && token.endsWith("`") && token.length >= 2) {
      out.push({ kind: "code", text: token.slice(1, -1) });
    } else {
      const linkMatch: RegExpExecArray | null = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(
        token,
      );
      if (linkMatch !== null) {
        out.push({
          kind: "link",
          text: linkMatch[1] ?? "",
          href: linkMatch[2] ?? "",
        });
      } else {
        out.push({ kind: "text", text: token });
      }
    }
    lastIndex = start + token.length;
    match = matcher.exec(raw);
  }
  if (lastIndex < raw.length) {
    out.push({ kind: "text", text: raw.slice(lastIndex) });
  }
  return out;
}

/** A table row's cells: split on `|` except an escaped `\|`, which is a `|` in the cell. */
function tableCells(row: string): ReadonlyArray<ChangelogCell> {
  const inner: string = row.trim().replace(/^\|/, "");
  const cells: Array<string> = [];
  let cell: string = "";
  // An unescaped `|` that ends the row closes the last cell; it opens none after it.
  let closed: boolean = false;
  for (let i = 0; i < inner.length; i += 1) {
    const char: string = inner.charAt(i);
    closed = false;
    if (char === "\\" && inner.charAt(i + 1) === "|") {
      cell += "|";
      i += 1;
    } else if (char === "|") {
      cells.push(cell);
      cell = "";
      closed = true;
    } else {
      cell += char;
    }
  }
  if (!closed) {
    cells.push(cell);
  }
  return cells.map((text: string): ChangelogCell => parseInlines(text.trim()));
}

function isBreakingBullet(raw: string): boolean {
  return /^\*\*BREAKING\b/.test(raw) || /^BREAKING\b/.test(raw);
}

function releaseId(heading: string): string {
  if (heading.toLowerCase().startsWith("unreleased")) {
    return "changelog-unreleased";
  }
  const versionMatch: RegExpExecArray | null = VERSION_AT_HEAD.exec(heading);
  const version: string = versionMatch?.[1] ?? heading;
  return `changelog-${version.replace(/\./g, "-")}`;
}

function releaseVersionLabel(heading: string): string {
  if (heading.toLowerCase().startsWith("unreleased")) {
    return "Unreleased";
  }
  const versionMatch: RegExpExecArray | null = VERSION_AT_HEAD.exec(heading);
  return versionMatch?.[1] ?? heading;
}

function releaseDate(heading: string): string | null {
  const dateMatch: RegExpExecArray | null = VERSION_WITH_DATE.exec(heading);
  return dateMatch?.[2] ?? null;
}

interface ParseAccumulator {
  preamble: Array<string>;
  releases: Array<ChangelogRelease>;
  currentHeading: string | null;
  blocks: Array<ChangelogBlock>;
  paragraphLines: Array<string>;
  bullets: Array<ChangelogBullet>;
  listOrdered: boolean;
  bulletBuffer: string | null;
  tableLines: Array<string>;
  /** Inside a fenced code block: its lines so far (null outside one). */
  codeLines: Array<string> | null;
  codeLang: string;
}

function flushParagraph(acc: ParseAccumulator): void {
  if (acc.paragraphLines.length === 0) {
    return;
  }
  const text: string = acc.paragraphLines.join(" ").replace(/\s+/g, " ").trim();
  acc.paragraphLines = [];
  if (text === "") {
    return;
  }
  acc.blocks.push({ kind: "paragraph", inlines: parseInlines(text) });
}

function flushBullet(acc: ParseAccumulator): void {
  if (acc.bulletBuffer === null) {
    return;
  }
  const raw: string = acc.bulletBuffer.replace(/\s+/g, " ").trim();
  acc.bulletBuffer = null;
  if (raw === "") {
    return;
  }
  acc.bullets.push({
    isBreaking: isBreakingBullet(raw),
    inlines: parseInlines(raw),
  });
}

function flushList(acc: ParseAccumulator): void {
  flushBullet(acc);
  if (acc.bullets.length === 0) {
    return;
  }
  acc.blocks.push({ kind: "list", ordered: acc.listOrdered, bullets: acc.bullets });
  acc.bullets = [];
}

/** Rows that start with `|`: a table when the second is a delimiter row, else plain paragraph text. */
function flushTable(acc: ParseAccumulator): void {
  const lines: ReadonlyArray<string> = acc.tableLines;
  if (lines.length === 0) {
    return;
  }
  acc.tableLines = [];
  const [head, delimiter, ...rows] = lines;
  if (head === undefined || delimiter === undefined || !TABLE_DELIMITER_ROW.test(delimiter)) {
    acc.paragraphLines.push(...lines);
    flushParagraph(acc);
    return;
  }
  acc.blocks.push({ kind: "table", header: tableCells(head), rows: rows.map(tableCells) });
}

function flushCode(acc: ParseAccumulator): void {
  if (acc.codeLines === null) {
    return;
  }
  acc.blocks.push({ kind: "code", lang: acc.codeLang, text: acc.codeLines.join("\n") });
  acc.codeLines = null;
  acc.codeLang = "";
}

function flushBlocks(acc: ParseAccumulator): void {
  flushParagraph(acc);
  flushList(acc);
  flushTable(acc);
  flushCode(acc);
}

function flushRelease(acc: ParseAccumulator): void {
  flushBlocks(acc);
  if (acc.currentHeading === null) {
    return;
  }
  acc.releases.push({
    id: releaseId(acc.currentHeading),
    heading: acc.currentHeading,
    versionLabel: releaseVersionLabel(acc.currentHeading),
    date: releaseDate(acc.currentHeading),
    blocks: acc.blocks,
  });
  acc.currentHeading = null;
  acc.blocks = [];
}

/** A list item (`- ` or `1. `): it starts a new list when the list open is of the other kind. */
function startBullet(acc: ParseAccumulator, ordered: boolean, text: string): void {
  flushParagraph(acc);
  if (acc.listOrdered !== ordered) {
    flushList(acc);
  }
  flushBullet(acc);
  acc.listOrdered = ordered;
  acc.bulletBuffer = text;
}

export function parseChangelog(markdown: string): {
  preamble: ReadonlyArray<string>;
  releases: ReadonlyArray<ChangelogRelease>;
} {
  const acc: ParseAccumulator = {
    preamble: [],
    releases: [],
    currentHeading: null,
    blocks: [],
    paragraphLines: [],
    bullets: [],
    listOrdered: false,
    bulletBuffer: null,
    tableLines: [],
    codeLines: null,
    codeLang: "",
  };
  const lines: ReadonlyArray<string> = markdown.replace(/\r\n/g, "\n").split("\n");
  for (const line of lines) {
    if (acc.codeLines !== null) {
      if (FENCE.test(line)) {
        flushCode(acc);
      } else {
        acc.codeLines.push(line);
      }
      continue;
    }
    if (line.startsWith("# ") && acc.currentHeading === null) {
      continue;
    }
    if (line.startsWith("## ")) {
      if (acc.currentHeading === null) {
        const joined: string = acc.paragraphLines.join(" ").replace(/\s+/g, " ").trim();
        if (joined !== "") {
          acc.preamble.push(joined);
        }
        acc.paragraphLines = [];
      } else {
        flushRelease(acc);
      }
      acc.currentHeading = line.slice(3).trim();
      continue;
    }
    if (acc.currentHeading === null) {
      if (line.trim() === "") {
        const joined: string = acc.paragraphLines.join(" ").replace(/\s+/g, " ").trim();
        if (joined !== "") {
          acc.preamble.push(joined);
        }
        acc.paragraphLines = [];
      } else {
        acc.paragraphLines.push(line.trim());
      }
      continue;
    }
    if (FENCE.test(line)) {
      flushBlocks(acc);
      acc.codeLines = [];
      acc.codeLang = line.trim().slice(3).trim();
      continue;
    }
    if (line.trimStart().startsWith("|")) {
      flushParagraph(acc);
      flushList(acc);
      acc.tableLines.push(line.trim());
      continue;
    }
    flushTable(acc);
    if (line.startsWith("### ")) {
      flushBlocks(acc);
      acc.blocks.push({ kind: "heading", text: line.slice(4).trim() });
      continue;
    }
    if (line.startsWith("- ")) {
      startBullet(acc, false, line.slice(2));
      continue;
    }
    if (ORDERED_ITEM.test(line)) {
      startBullet(acc, true, line.replace(ORDERED_ITEM, ""));
      continue;
    }
    if (line.trim() === "") {
      flushParagraph(acc);
      flushList(acc);
      continue;
    }
    if (acc.bulletBuffer !== null) {
      acc.bulletBuffer = `${acc.bulletBuffer} ${line.trim()}`;
      continue;
    }
    acc.paragraphLines.push(line.trim());
  }
  if (acc.currentHeading === null) {
    const joined: string = acc.paragraphLines.join(" ").replace(/\s+/g, " ").trim();
    if (joined !== "") {
      acc.preamble.push(joined);
    }
  } else {
    flushRelease(acc);
  }
  return { preamble: acc.preamble, releases: acc.releases };
}

export function changelogInlinesText(
  inlines: ReadonlyArray<ChangelogInline>,
): string {
  return inlines
    .map((inline: ChangelogInline): string => inline.text)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A release's one-line summary, as plain text: its first prose paragraph, else the text of its first list item.
 * Never a table or a code block (they are blocks of their own, see {@link parseChangelog}).
 */
export function releaseLead(release: ChangelogRelease): string {
  for (const block of release.blocks) {
    if (block.kind === "paragraph") {
      const text: string = changelogInlinesText(block.inlines);
      if (text !== "") {
        return text;
      }
    }
  }
  for (const block of release.blocks) {
    if (block.kind === "list") {
      const first: ChangelogBullet | undefined = block.bullets[0];
      if (first != null) {
        const text: string = changelogInlinesText(first.inlines);
        if (text !== "") {
          return text;
        }
      }
    }
  }
  return "";
}
