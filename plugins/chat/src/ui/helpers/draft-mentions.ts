/**
 * @module harness-chat/ui/helpers/draft-mentions
 * @description Workspace paths referenced in a composer draft, validated against the known index.
 * @summary Uses the shared boundary scanner ({@link scanMentionLexemes}) of `@decaf-ts/harness-core/ui/common`
 * for paths and the shared agent call rule of `@decaf-ts/harness/shared` wherever the server calls
 * an agent; a draft token gets colour only when the path exists in the workspace index or was picked
 * from the menu.
 * An unquoted token tries its exact spelling first (so a name that ends in `)`, `]`, `}` or `!` is
 * coloured) and falls back to the spelling without trailing sentence punctuation (so `@README.md.`
 * is coloured). Quoted `@"..."` tokens keep their exact path. Pasted tokens carry the invisible
 * marker and never match a known path.
 */
import { stripMentionPunctuation } from "../components/reference-text/reference-tokens";
import { scanMentionLexemes, type MentionLexeme } from "@decaf-ts/harness-core/ui/common";
import { scanAgentCalls } from "@decaf-ts/harness/shared";

/** One known workspace path, from the session index or a pick in the `@` menu. */
export interface KnownDraftPath {
  /** Workspace-relative path with `/` separators. */
  readonly relative: string;
  /** Whether the path is a file or a folder. */
  readonly kind: "file" | "dir";
}

/** One known agent that can be mentioned by its call name. */
export interface KnownDraftAgent {
  /** Call name written after `@agent:`. */
  readonly callName: string;
  /** Display name shown in the picker and the message. */
  readonly name: string;
}

/** One `@path` token of the draft that resolves to a known workspace path. */
export interface DraftPathMention {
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

/** One `@agent:` token of the draft that resolves to a known agent. */
export interface DraftAgentMention {
  /** Call name after `@agent:`. */
  readonly callName: string;
  /** Display name of the agent. */
  readonly name: string;
  /** Discriminator of an agent mention. */
  readonly kind: "agent";
  /** Inclusive start offset of the token in the draft. */
  readonly start: number;
  /** Exclusive end offset of the token in the draft. */
  readonly end: number;
  /** Original spelling, `@agent:<call name>`. */
  readonly raw: string;
}

/** One known mention of a draft: a path or an agent. */
export type DraftMention = DraftPathMention | DraftAgentMention;

/** One segment of the draft rendered in the highlight layer. */
export interface DraftSegment {
  /** Literal text of the segment. */
  readonly text: string;
  /** Known mention when the segment is highlighted; absent for plain text. */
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

/** Build a lookup map from known agents by call name. */
export function knownAgentMap(entries: readonly KnownDraftAgent[]): ReadonlyMap<string, KnownDraftAgent> {
  return new Map(entries.map((entry) => [entry.callName, entry]));
}

/**
 * @description Find every draft `@path` or `@agent:` token that resolves to a known target
 * @summary Keeps duplicate occurrences so a removal can drop every mention of one path. A token
 * with a trailing slash resolves only to a folder; a token without one resolves to a file or folder.
 * `@agent:<call name>` is found by the shared rule wherever the server calls it and resolves only
 * to a known agent; an unknown or pasted token stays plain text.
 * @param {string} text - Draft or message text.
 * @param {ReadonlyMap<string, "file" | "dir">} known - Workspace-relative paths available.
 * @param {ReadonlyMap<string, KnownDraftAgent>} [agents] - Agents available by call name.
 * @returns {DraftMention[]} Mentions in source order, including duplicates.
 * @function scanDraftMentions
 */
export function scanDraftMentions(
  text: string,
  known: ReadonlyMap<string, "file" | "dir">,
  agents?: ReadonlyMap<string, KnownDraftAgent>
): DraftMention[] {
  const out: DraftMention[] = [];
  const calls = agents ? scanAgentCalls(text) : [];
  if (agents) {
    for (const call of calls) {
      const agent = agents.get(call.callName);
      if (!agent) continue;
      out.push({
        callName: call.callName,
        name: agent.name,
        kind: "agent",
        start: call.start,
        end: call.end,
        raw: call.raw,
      });
    }
  }
  for (const lexeme of scanMentionLexemes(text)) {
    if (calls.some((call) => lexeme.start < call.end && lexeme.end > call.start)) continue;
    if (
      agents &&
      !lexeme.quoted &&
      stripMentionPunctuation(lexeme.value).startsWith("agent:")
    ) {
      continue;
    }
    for (const candidate of draftMentionCandidates(lexeme)) {
      const kind = known.get(candidate.relative);
      if (kind === undefined) continue;
      if (candidate.reference === "folder" && kind !== "dir") continue;
      out.push({
        relative: candidate.relative,
        kind,
        start: candidate.start,
        end: candidate.end,
        raw: candidate.raw,
      });
      break;
    }
  }
  out.sort((left, right) => left.start - right.start);
  return out;
}

/** One mention spelling candidate: the exact token first, then the punctuation-stripped fallback. */
interface DraftMentionCandidate {
  readonly relative: string;
  readonly reference: "file" | "folder";
  readonly raw: string;
  readonly start: number;
  readonly end: number;
}

function draftMentionCandidates(lexeme: MentionLexeme): DraftMentionCandidate[] {
  const out: DraftMentionCandidate[] = [];
  const add = (value: string, raw: string, end: number): void => {
    if (value === "") return;
    const folder = value.endsWith("/");
    const relative = folder ? value.slice(0, -1) : value;
    if (relative === "") return;
    out.push({
      relative,
      reference: folder ? "folder" : "file",
      raw,
      start: lexeme.start,
      end,
    });
  };
  if (lexeme.quoted) {
    add(lexeme.value, lexeme.raw, lexeme.end);
    return out;
  }
  add(lexeme.value, lexeme.raw, lexeme.end);
  const stripped = stripMentionPunctuation(lexeme.value);
  if (stripped !== lexeme.value && stripped !== "") {
    const raw = `@${stripped}`;
    add(stripped, raw, lexeme.start + raw.length);
  }
  return out;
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
