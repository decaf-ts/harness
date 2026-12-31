/**
 * @module harness-git/ui/helpers/diff-view
 * @description What the diff body draws: files, hunk blocks, folds and coloured words.
 * @summary Pure functions over the diff model. Block-comment state is carried per side from line to
 * line, through hunks and through the folds whose rows are known.
 */
import { scanLine, type CodeToken } from "./diff-highlight";
import {
  coalesceInline,
  diffInline,
  displayPath,
  pairMods,
  type DiffFile,
  type DiffRow,
  type DiffSegment,
  type FoldSegment,
  type InlineSegment,
} from "./diff-rows";

/** Largest run of rows one text-diff element gets; its line table is quadratic. */
const BLOCK_ROWS = 400;

const TEST_PATH =
  /(^|\/)(?:__tests__|tests?|specs?|fixtures?|mocks?|snapshots?)(?:\/|$)|\.(?:test|spec)\.[^/]+$/i;
const DOC_PATH =
  /(^|\/)(?:docs?|documentation)(?:\/|$)|(^|\/)(?:readme|changelog|contributing|license|authors|notice)(\.[^/]*)?$/i;
const GENERATED_PATH =
  /(^|\/)(?:dist|build|coverage|generated|vendor|node_modules)(?:\/|$)|(^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|composer\.lock|cargo\.lock|poetry\.lock)$/i;
const SOURCE_PATH =
  /\.(?:js|jsx|mjs|cjs|ts|tsx|mts|cts|py|pyw|rb|php|java|kt|kts|scala|go|rs|swift|c|h|cc|cpp|cxx|hpp|hh|hxx|cs|fs|fsx|vb|dart|lua|r|ex|exs|erl|hrl|clj|cljs|cljc|groovy|sh|bash|zsh|fish|ps1|sql|vue|svelte|astro|html|htm|css|scss|sass|less)$/i;

/** The path a file of a patch is known by. */
export function filePath(file: DiffFile): string {
  return displayPath(file.newPath === "/dev/null" ? file.oldPath : file.newPath);
}

/**
 * @description Tells whether a file of a patch starts open
 * @summary Source files open; tests, documents, generated and unknown files stay folded.
 * @param {DiffFile} file - the file.
 * @returns {boolean} true when it starts open.
 */
export function startsOpenPath(path: string): boolean {
  return (
    !TEST_PATH.test(path) &&
    !DOC_PATH.test(path) &&
    !GENERATED_PATH.test(path) &&
    SOURCE_PATH.test(path)
  );
}

export function startsOpen(file: DiffFile): boolean {
  return !file.binary && file.hunks.length > 0 && startsOpenPath(filePath(file));
}

/** One coloured run of a line. */
export interface IDiffToken extends CodeToken {
  readonly changed: boolean;
  /** The text matches the current Find query. */
  readonly match?: boolean;
}

/** The two sides of a run of rows, line by line, as the shared text diff takes them. */
export interface IDiffBlock {
  readonly kind: "block";
  readonly previous: readonly string[];
  readonly current: readonly string[];
  readonly previousStart: number;
  readonly currentStart: number;
  /** Coloured runs by `o:<old line>` and `n:<new line>`. */
  readonly tokens: ReadonlyMap<string, readonly IDiffToken[]>;
  /** Marker lines attached to the rows, such as a missing final newline. */
  readonly notes: readonly string[];
}

/** A hidden run of unchanged lines. */
export interface IDiffFold {
  readonly kind: "fold";
  /** Position among the segments of the file. */
  readonly index: number;
  readonly segment: FoldSegment;
  /** Whether its lines follow. */
  readonly open: boolean;
}

export type DiffItem = IDiffBlock | IDiffFold;

/**
 * @description Builds what one file of a diff draws
 * @param {readonly DiffSegment[]} segments - hunks and folds of the file.
 * @param {string | undefined} lang - language of the file.
 * @param {ReadonlyMap<number, readonly DiffRow[]>} open - rows of the opened folds by position.
 * @returns {DiffItem[]} blocks and closed folds in file order.
 */
export function diffItems(
  segments: readonly DiffSegment[],
  lang: string | undefined,
  open: ReadonlyMap<number, readonly DiffRow[]> = new Map()
): DiffItem[] {
  const state = { previous: false, current: false };
  const items: DiffItem[] = [];
  segments.forEach((segment, index) => {
    const rows = segment.kind === "hunk" ? segment.rows : open.get(index);
    if (!rows) {
      const fold = segment as FoldSegment;
      // A closed fold with known rows still carries the comment state over.
      for (const row of fold.rows ?? []) advance(state, row, lang);
      items.push({ kind: "fold", index, segment: fold, open: false });
      return;
    }
    if (segment.kind === "fold") items.push({ kind: "fold", index, segment, open: true });
    for (let from = 0; from < rows.length; from += BLOCK_ROWS) {
      items.push(blockOf(pairMods(rows.slice(from, from + BLOCK_ROWS)), lang, state));
    }
  });
  return items;
}

function advance(
  state: { previous: boolean; current: boolean },
  row: DiffRow,
  lang: string | undefined
): void {
  if (row.oldLine !== undefined) state.previous = scanLine(row.text, lang, state.previous).inBlock;
  if (row.newLine !== undefined) state.current = scanLine(row.text, lang, state.current).inBlock;
}

function blockOf(
  rows: readonly DiffRow[],
  lang: string | undefined,
  state: { previous: boolean; current: boolean }
): IDiffBlock {
  const tokens = new Map<string, IDiffToken[]>();
  const words = changedWords(rows);
  const previous: string[] = [];
  const current: string[] = [];
  const notes: string[] = [];
  for (const row of rows) {
    if (row.kind === "meta") {
      notes.push(row.text);
      continue;
    }
    const entry = row.newLine !== undefined ? state.current : state.previous;
    const coloured = colour(row.text, lang, entry, words.get(row));
    if (row.oldLine !== undefined) {
      previous.push(row.text);
      tokens.set(`o:${row.oldLine}`, coloured);
    }
    if (row.newLine !== undefined) {
      current.push(row.text);
      tokens.set(`n:${row.newLine}`, coloured);
    }
    advance(state, row, lang);
  }
  return {
    kind: "block",
    previous,
    current,
    previousStart: rows.find((row) => row.oldLine !== undefined)?.oldLine ?? 1,
    currentStart: rows.find((row) => row.newLine !== undefined)?.newLine ?? 1,
    tokens,
    notes,
  };
}

/** Changed words of each rewritten pair: the n-th removed row of a run against its n-th added. */
function changedWords(rows: readonly DiffRow[]): Map<DiffRow, readonly InlineSegment[]> {
  const map = new Map<DiffRow, readonly InlineSegment[]>();
  for (let start = 0; start < rows.length; ) {
    if (rows[start].kind !== "mod") {
      start += 1;
      continue;
    }
    let end = start;
    while (end < rows.length && rows[end].kind === "mod") end += 1;
    const half = Math.floor((end - start) / 2);
    for (let pair = 0; pair < half; pair += 1) {
      const removed = rows[start + pair];
      const added = rows[start + half + pair];
      const inline = diffInline(removed.text, added.text);
      map.set(removed, coalesceInline(inline.old));
      map.set(added, coalesceInline(inline.next));
    }
    start = end;
  }
  return map;
}

/** The coloured runs of one line, split by its changed words. */
export function colour(
  text: string,
  lang: string | undefined,
  inBlock: boolean,
  words?: readonly InlineSegment[]
): IDiffToken[] {
  const out: IDiffToken[] = [];
  let state = inBlock;
  for (const word of words ?? [{ text, changed: false }]) {
    const scan = scanLine(word.text, lang, state);
    state = scan.inBlock;
    out.push(...scan.tokens.map((token) => ({ ...token, changed: word.changed })));
  }
  return out;
}
