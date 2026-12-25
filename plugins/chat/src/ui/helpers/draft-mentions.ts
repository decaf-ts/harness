/**
 * @module harness-chat/ui/helpers/draft-mentions
 * @description Workspace paths referenced in a composer draft, validated against the known index.
 * @summary Uses the same scanner as sent-message reference rendering ({@link scanReferenceTokens});
 * a draft token gets colour and a chip only when the path exists in the workspace index or was
 * picked from the menu. Pasted tokens carry the invisible marker and never match a known path.
 */
import { scanReferenceTokens } from "../components/reference-text/reference-tokens";

/** One known workspace path, from the session index or a pick in the `@` menu. */
export interface KnownDraftPath {
  /** Workspace-relative path with `/` separators. */
  readonly relative: string;
  /** Whether the path is a file or a folder. */
  readonly kind: "file" | "dir";
}

/** One `@path` token of the draft that resolves to a known workspace path. */
export interface DraftMention {
  /** Workspace-relative path without the leading `@` or trailing slash. */
  readonly relative: string;
  /** Kind of the known path. */
  readonly kind: "file" | "dir";
  /** Inclusive start offset of the token in the draft. */
  readonly start: number;
  /** Exclusive end offset of the token in the draft. */
  readonly end: number;
  /** Original spelling, including the leading `@` and a folder trailing slash. */
  readonly raw: string;
}

/** One segment of the draft rendered in the highlight layer. */
export interface DraftSegment {
  /** Literal text of the segment. */
  readonly text: string;
  /** Known path when the segment is a mention; absent for plain text. */
  readonly mention?: DraftMention;
}

/**
 * @description Tell whether a path can be spelled as an `@` mention
 * @summary Spaces and `@` are quoted by {@link mentionToken}; a quote or a control character cannot
 * be represented and is left out of the menu.
 * @param {string} path - Workspace-relative path.
 * @returns {boolean} `true` when the path can be mentioned.
 * @function canMentionPath
 */
export function canMentionPath(path: string): boolean {
  if (path.length === 0) return false;
  for (const char of path) {
    const code = char.codePointAt(0) as number;
    if (char === '"' || code < 0x20 || (code >= 0x7f && code <= 0x9f)) return false;
  }
  return true;
}

/** Build a lookup map from known path entries. */
export function knownPathMap(entries: readonly KnownDraftPath[]): ReadonlyMap<string, "file" | "dir"> {
  return new Map(entries.map((entry) => [entry.relative, entry.kind]));
}

/**
 * @description Find every draft `@path` token that resolves to a known workspace path
 * @summary Keeps duplicate occurrences so a removal can drop every mention of one path. A token
 * with a trailing slash resolves only to a folder; a token without one resolves to a file or folder.
 * `@path` tokens typed by hand to an unknown path are left as plain text.
 * @param {string} text - Draft or message text.
 * @param {ReadonlyMap<string, "file" | "dir">} known - Workspace-relative paths available.
 * @returns {DraftMention[]} Mentions in source order, including duplicates.
 * @function scanDraftMentions
 */
export function scanDraftMentions(
  text: string,
  known: ReadonlyMap<string, "file" | "dir">
): DraftMention[] {
  const out: DraftMention[] = [];
  for (const range of scanReferenceTokens(text)) {
    if (range.reference === "skill") continue;
    const kind = known.get(range.value);
    if (kind === undefined) continue;
    if (range.reference === "folder" && kind !== "dir") continue;
    out.push({
      relative: range.value,
      kind,
      start: range.start,
      end: range.end,
      raw: range.raw,
    });
  }
  return out;
}

/**
 * @description Collapse duplicate draft mentions to one entry per workspace path
 * @summary The first spelling of each path is kept, in draft order.
 * @param {readonly DraftMention[]} mentions - Mentions in source order.
 * @returns {DraftMention[]} One mention per relative path.
 * @function uniqueDraftMentions
 */
export function uniqueDraftMentions(mentions: readonly DraftMention[]): DraftMention[] {
  const seen = new Set<string>();
  return mentions.filter((mention) => {
    if (seen.has(mention.relative)) return false;
    seen.add(mention.relative);
    return true;
  });
}

/**
 * @description Split a draft into plain runs and highlighted mention tokens
 * @param {string} text - Draft text.
 * @param {readonly DraftMention[]} mentions - Known mentions in source order.
 * @returns {DraftSegment[]} Segments covering the whole text in order.
 * @function draftSegments
 */
export function draftSegments(text: string, mentions: readonly DraftMention[]): DraftSegment[] {
  const out: DraftSegment[] = [];
  let cursor = 0;
  for (const mention of mentions) {
    if (mention.start < cursor) continue;
    if (mention.start > cursor) out.push({ text: text.slice(cursor, mention.start) });
    out.push({ text: text.slice(mention.start, mention.end), mention });
    cursor = mention.end;
  }
  if (cursor < text.length) out.push({ text: text.slice(cursor) });
  return out;
}
