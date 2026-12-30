import { scanAgentCalls } from '@decaf-ts/harness/shared';

/**
 * @description Kind of reference recognized in user-authored message text
 * @summary Mirrors the upstream user-text reference rules: `@relative` tokens
 * are workspace file references, a trailing slash marks a folder, a leading
 * `/name` token references a skill, and `@agent:<call name>` references a
 * registered agent wherever the shared server rule calls it.
 * @typedef {"file" | "folder" | "skill" | "agent"} ReferenceTokenKind
 * @memberOf module:for-angular.agent
 */
export type ReferenceTokenKind = 'file' | 'folder' | 'skill' | 'agent';

/**
 * @description A plain text run between reference chips
 * @interface ReferenceTextToken
 * @memberOf module:for-angular.agent
 */
export interface ReferenceTextToken {
  /** Discriminator. */
  readonly kind: 'text';
  /** Literal text to render. */
  readonly value: string;
}

/**
 * @description One parsed reference chip
 * @interface ReferenceChipToken
 * @memberOf module:for-angular.agent
 */
export interface ReferenceChipToken {
  /** Discriminator. */
  readonly kind: 'reference';
  /** Reference category. */
  readonly reference: ReferenceTokenKind;
  /** Decoded value without the leading `@`/`/`. */
  readonly value: string;
  /** Short label rendered inside the chip. */
  readonly label: string;
  /** Original spelling, exposed as the chip title. */
  readonly raw: string;
}

/**
 * @description A parsed segment of user text
 * @typedef {ReferenceTextToken | ReferenceChipToken} ReferenceToken
 * @memberOf module:for-angular.agent
 */
export type ReferenceToken = ReferenceTextToken | ReferenceChipToken;

/** Trailing punctuation stripped from a `@mention` before it becomes a chip. */
const TRAILING_PUNCTUATION = /[.,;:!?)\]}]+$/u;

/** Mention/skill scanner: a reference must start at text start or after whitespace. */
const REFERENCE_PATTERN = /(^|\s)(@(?:"[^"\n]*"?|[^\s@]+)|\/[A-Za-z][\w./-]*)/gu;

/**
 * @description Remove trailing sentence punctuation from an unquoted mention path
 * @summary Shared by draft resolution and sent-message display so `@README.md.` and
 * `@a.ts,` resolve without the final punctuation, while a name that really ends in
 * punctuation is tried first.
 * @param {string} value - Unquoted mention path without the leading `@`.
 * @returns {string} The path without trailing sentence punctuation.
 * @function stripMentionPunctuation
 * @memberOf module:for-angular.agent
 */
export function stripMentionPunctuation(value: string): string {
  return value.replace(TRAILING_PUNCTUATION, '');
}

/**
 * @description One lexically scanned reference token with its source offsets
 * @summary Keeps the exact raw spelling and whether a `@` token was quoted. Unquoted
 * `@` tokens keep trailing punctuation in {@link value}; consumers try the exact name
 * first and fall back to {@link stripMentionPunctuation}.
 * @interface ReferenceLexeme
 * @memberOf module:for-angular.agent
 */
export interface ReferenceLexeme {
  /** Reference category. */
  readonly reference: ReferenceTokenKind;
  /** Exact source spelling, including the leading `@` or `/`. */
  readonly raw: string;
  /** Decoded path for `@` tokens (quotes removed, trailing punctuation kept) or skill name. */
  readonly value: string;
  /** Whether a `@` token was written quoted as `@"..."`. */
  readonly quoted: boolean;
  /** Inclusive start offset in the source text. */
  readonly start: number;
  /** Exclusive end offset in the source text. */
  readonly end: number;
}

/**
 * @description Scan raw reference lexemes at word boundaries in source order
 * @summary A reference starts at the text start or after whitespace. Quoted `@` tokens
 * need a closing quote, or an open quote ending with `/` while drilling into a folder.
 * Unquoted `@` tokens keep trailing punctuation so resolution can prefer the exact name.
 * @param {string} text The message or draft text.
 * @returns {ReferenceLexeme[]} Lexemes in source order.
 * @function scanReferenceLexemes
 * @memberOf module:for-angular.agent
 */
export function scanReferenceLexemes(text: string): ReferenceLexeme[] {
  const lexemes: ReferenceLexeme[] = [];
  if (!text) return lexemes;
  let match: RegExpExecArray | null;
  REFERENCE_PATTERN.lastIndex = 0;
  while ((match = REFERENCE_PATTERN.exec(text)) !== null) {
    const lead = match[1] ?? '';
    const candidate = match[2] ?? '';
    const start = match.index + lead.length;
    const end = start + candidate.length;
    if (candidate.startsWith('@"')) {
      const closed = candidate.length > 3 && candidate.endsWith('"');
      if (!closed && !candidate.endsWith('/')) continue;
      const inner = candidate.slice(2, closed ? -1 : undefined);
      if (inner === '') continue;
      lexemes.push({
        reference: inner.endsWith('/') ? 'folder' : 'file',
        raw: candidate,
        value: inner,
        quoted: true,
        start,
        end,
      });
      continue;
    }
    if (candidate.startsWith('@')) {
      const path = candidate.slice(1);
      if (path === '') continue;
      lexemes.push({
        reference: path.endsWith('/') ? 'folder' : 'file',
        raw: candidate,
        value: path,
        quoted: false,
        start,
        end,
      });
      continue;
    }
    lexemes.push({
      reference: 'skill',
      raw: candidate,
      value: candidate.slice(1),
      quoted: false,
      start,
      end,
    });
  }
  return lexemes;
}

/**
 * @description One recognized reference token with its source offsets
 * @summary Extends {@link ReferenceChipToken} with the half-open offsets in the source text.
 * @interface ReferenceTokenRange
 * @memberOf module:for-angular.agent
 */
export interface ReferenceTokenRange extends ReferenceChipToken {
  /** Inclusive start offset in the source text. */
  readonly start: number;
  /** Exclusive end offset in the source text. */
  readonly end: number;
}

/**
 * @description Basename of a `/`-separated path
 * @param {string} path Workspace-relative path.
 * @returns {string} The text after the final `/`, or the path itself.
 * @function referenceBasename
 * @memberOf module:for-angular.agent
 */
export function referenceBasename(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? path : path.slice(index + 1);
}

/**
 * @description Scan reference tokens in source order with their offsets
 * @summary The single scanner shared by sent-message rendering (and the legacy draft path).
 * Recognizes `@relative/path` file/folder mentions and `/skill` references only at a word
 * boundary, so `a@b.com` and mid-path slashes stay plain text, and `@agent:<call name>` wherever
 * the shared server rule calls it (parentheses, quotes, bold, before an apostrophe). Trailing
 * punctuation is stripped from unquoted `@` mentions and stays outside the token range; quoted
 * `@"..."` tokens keep their exact path and punctuation. Folder tokens keep their trailing slash
 * in `raw` and drop it from `value`.
 * @param {string} text The message or draft text.
 * @returns {ReferenceTokenRange[]} Reference tokens in source order.
 * @function scanReferenceTokens
 * @memberOf module:for-angular.agent
 * @example
 * ```typescript
 * import { scanReferenceTokens } from "./reference-tokens";
 *
 * scanReferenceTokens("see @src/index.ts and /summarize");
 * // file token [4, 17), skill token [22, 32)
 * ```
 */
export function scanReferenceTokens(text: string): ReferenceTokenRange[] {
  const calls = scanAgentCalls(text);
  const tokens: ReferenceTokenRange[] = calls.map((call) => ({
    kind: 'reference',
    reference: 'agent',
    value: call.callName,
    label: call.raw,
    raw: call.raw,
    start: call.start,
    end: call.end,
  }));
  for (const lexeme of scanReferenceLexemes(text)) {
    if (calls.some((call) => lexeme.start < call.end && lexeme.end > call.start)) continue;
    if (lexeme.reference === 'skill') {
      tokens.push({
        kind: 'reference',
        reference: 'skill',
        value: lexeme.value,
        label: lexeme.raw,
        raw: lexeme.raw,
        start: lexeme.start,
        end: lexeme.end,
      });
      continue;
    }
    if (lexeme.quoted) {
      const folder = lexeme.value.endsWith('/');
      const value = folder ? lexeme.value.slice(0, -1) : lexeme.value;
      tokens.push({
        kind: 'reference',
        reference: folder ? 'folder' : 'file',
        value,
        label: referenceBasename(value),
        raw: lexeme.raw,
        start: lexeme.start,
        end: lexeme.end,
      });
      continue;
    }
    let path = lexeme.value;
    const stripped = stripMentionPunctuation(path);
    if (stripped !== path) {
      if (stripped === '') continue;
      path = stripped;
    }
    if (path === '') continue;
    // Valid agent calls are emitted from the shared rule above; any other `@agent:` spelling stays plain.
    if (path.startsWith('agent:')) continue;
    const folder = path.endsWith('/');
    const value = folder ? path.slice(0, -1) : path;
    const raw = `@${path}`;
    tokens.push({
      kind: 'reference',
      reference: folder ? 'folder' : 'file',
      value,
      label: referenceBasename(value),
      raw,
      start: lexeme.start,
      end: lexeme.start + raw.length,
    });
  }
  tokens.sort((left, right) => left.start - right.start);
  return tokens;
}

/**
 * @description Resolve `@agent:` reference tokens against the known agents
 * @summary A known agent shows its display name; an unknown one (for example an old
 * message whose agent was removed) stays the raw text.
 * @param {readonly ReferenceToken[]} tokens - Parsed tokens in source order.
 * @param {ReadonlyMap<string, { readonly name: string }>} agents - Known agents by call name.
 * @returns {ReferenceToken[]} Tokens with agent references resolved.
 * @function resolveAgentReferences
 * @memberOf module:for-angular.agent
 */
export function resolveAgentReferences(
  tokens: readonly ReferenceToken[],
  agents: ReadonlyMap<string, { readonly name: string }>
): ReferenceToken[] {
  const out: ReferenceToken[] = [];
  for (const token of tokens) {
    if (token.kind === 'reference' && token.reference === 'agent') {
      const agent = agents.get(token.value);
      if (agent) out.push({ ...token, label: agent.name });
      else out.push({ kind: 'text', value: token.raw });
      continue;
    }
    out.push(token);
  }
  return out;
}

/**
 * @description Split user-authored text into text runs and reference chips
 * @summary Recognizes `@relative/path` file/folder mentions and `/skill`
 * references only at a word boundary, so `a@b.com` and mid-path slashes stay
 * plain text. A reference is emitted as a chip with a short label; the original
 * spelling is preserved on `raw` for the chip title.
 * @param {string} text The message or draft text.
 * @returns {ReferenceToken[]} Ordered text and reference segments.
 * @function parseReferenceTokens
 * @memberOf module:for-angular.agent
 * @example
 * ```typescript
 * import { parseReferenceTokens } from "./reference-tokens";
 *
 * parseReferenceTokens("see @src/index.ts and /summarize");
 * // text "see ", file chip "src/index.ts", text " and ", skill chip "/summarize"
 * ```
 */
export function parseReferenceTokens(text: string): ReferenceToken[] {
  const tokens: ReferenceToken[] = [];
  if (!text) return tokens;
  let cursor = 0;
  for (const range of scanReferenceTokens(text)) {
    if (range.start < cursor) continue;
    const before = text.slice(cursor, range.start);
    if (before) tokens.push({ kind: 'text', value: before });
    tokens.push({
      kind: 'reference',
      reference: range.reference,
      value: range.value,
      label: range.label,
      raw: range.raw,
    });
    cursor = range.end;
  }
  if (cursor < text.length) {
    tokens.push({ kind: 'text', value: text.slice(cursor) });
  }
  return tokens;
}

/**
 * @description Whether text contains at least one reference chip
 * @param {string} text The candidate text.
 * @returns {boolean} `true` when at least one reference token is present.
 * @function hasReferenceTokens
 * @memberOf module:for-angular.agent
 */
export function hasReferenceTokens(text: string): boolean {
  return scanReferenceTokens(text).length > 0;
}
