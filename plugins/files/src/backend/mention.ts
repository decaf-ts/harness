import { realpath, stat } from "node:fs/promises";
import {
  isAbsolute,
  relative as pathRelative,
  resolve,
  sep,
} from "node:path";
import type {
  Mention,
  MentionContentBlock,
  MentionMessage,
} from "../shared/contracts";
import {
  isProtectedMentionToken,
  PASTED_MENTION_MARKER,
  stripPastedMentionMarkers,
} from "../shared/paste";

const USER_ROLE = "user";
const MENTION_PATTERN = /(^|\s)(@(?:"[^"\n]*"?|[^\s@]+))/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}]+$/u;

/** One lexically scanned mention: its decoded path and whether it was written quoted. */
interface MentionToken {
  readonly path: string;
  readonly quoted: boolean;
}

/**
 * Scan raw mention tokens, keeping whether each one was quoted.
 * A mention starts at the beginning of the text or after whitespace; a quoted
 * spelling needs a closed quote, or an open quote that ends with `/` while the
 * user drills into a folder. Trailing punctuation stays on unquoted tokens so
 * resolution can try the exact name before retrying without it.
 */
function scanMentionTokens(
  text: string,
  ignorePastedMentions: boolean
): MentionToken[] {
  const out: MentionToken[] = [];
  for (const match of text.matchAll(MENTION_PATTERN)) {
    const raw = match[2].slice(1);
    if (ignorePastedMentions && isProtectedMentionToken(raw)) continue;
    let unmarked = ignorePastedMentions
      ? raw
      : stripPastedMentionMarkers(raw);
    let quoted = false;
    if (unmarked.startsWith('"')) {
      quoted = true;
      const closed = unmarked.length > 2 && unmarked.endsWith('"');
      if (!closed && !unmarked.endsWith("/")) continue;
      unmarked = unmarked.slice(1, closed ? -1 : undefined);
    }
    const relative = unmarked.endsWith("/") ? unmarked.slice(0, -1) : unmarked;
    if (relative === "") continue;
    out.push({ path: relative, quoted });
  }
  return out;
}

/**
 * @description Extract `@path` tokens from text
 * @summary Matches a mention that starts at the beginning of the text or after
 * whitespace: `@` followed by a quoted path (`@"my docs/"`) or a non-empty run
 * of non-space, non-`@` characters, unquotes quoted paths, strips one trailing
 * `/`, and deduplicates the results in first-seen order. Trailing sentence
 * punctuation stays on unquoted tokens; {@link expandMentions} and
 * {@link rewriteRequestMentions} resolve the exact token first and retry it
 * without the punctuation only when it does not resolve. When
 * `ignorePastedMentions` is `true`, tokens carrying the pasted-mention marker
 * are skipped; when `false`, the marker is removed and the token is kept.
 * @param {string} text - message text to scan.
 * @param {boolean} [ignorePastedMentions=true] - skip tokens that came from a paste.
 * @returns {string[]} deduplicated relative paths without the leading `@`.
 * @function scanMentions
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import { scanMentions } from "@decaf-ts/harness-files";
 *
 * console.log(scanMentions("see @src/index.ts and @src/"));
 * // ["src/index.ts", "src"]
 * ```
 */
export function scanMentions(
  text: string,
  ignorePastedMentions = true
): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of scanMentionTokens(text, ignorePastedMentions)) {
    if (seen.has(token.path)) continue;
    seen.add(token.path);
    out.push(token.path);
  }
  return out;
}

/**
 * Resolve one scanned token against the workspace: try the exact name first,
 * then, for an unquoted token, retry without its trailing sentence punctuation.
 */
async function resolveMentionToken(
  token: MentionToken,
  cwd: string,
  signal: AbortSignal
): Promise<Mention | undefined> {
  const direct = await resolveMention(token.path, cwd, signal);
  if (direct !== undefined || token.quoted) return direct;
  const stripped = token.path.replace(TRAILING_PUNCTUATION, "");
  if (stripped === token.path || stripped === "") return undefined;
  return resolveMention(stripped, cwd, signal);
}

/**
 * @description Validate one mention token against the workspace root
 * @summary Rejects absolute tokens and tokens that escape `cwd` after
 * resolution, canonicalises both the root and target with `realpath`, and
 * rejects targets that escape the canonical root (including symlink escapes)
 * or cannot be resolved. Stats the canonical target and accepts only regular
 * files and directories. Returns `undefined` for anything that does not exist
 * or is not a file/directory, so callers can leave the token as plain prose.
 * @param {string} token - the relative path without the leading `@`.
 * @param {string} cwd - absolute workspace root.
 * @param {AbortSignal} signal - cancels the lookup.
 * @returns {Promise<Mention | undefined>} the normalized reference, or `undefined` when invalid.
 * @throws {Error} when `signal` aborts (via `throwIfAborted`).
 * @function resolveMention
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import { resolveMention } from "@decaf-ts/harness-files";
 *
 * const controller = new AbortController();
 * const mention = await resolveMention("src/index.ts", "/work/repo", controller.signal);
 * console.log(mention); // { relative: "src/index.ts", kind: "file" }
 * ```
 */
export async function resolveMention(
  token: string,
  cwd: string,
  signal: AbortSignal
): Promise<Mention | undefined> {
  if (isAbsolute(token)) return undefined;
  const absolute = resolve(cwd, token);
  const confined = pathRelative(cwd, absolute);
  if (
    confined === ".." ||
    confined.startsWith(`..${sep}`) ||
    isAbsolute(confined)
  ) {
    return undefined;
  }
  signal.throwIfAborted();
  const canonicalRoot = await realpath(cwd).catch(() => undefined);
  const canonicalTarget = await realpath(absolute).catch(() => undefined);
  signal.throwIfAborted();
  if (canonicalRoot === undefined || canonicalTarget === undefined) {
    return undefined;
  }
  const canonicalConfined = pathRelative(canonicalRoot, canonicalTarget);
  if (
    canonicalConfined === ".." ||
    canonicalConfined.startsWith(`..${sep}`) ||
    isAbsolute(canonicalConfined)
  ) {
    return undefined;
  }
  const info = await stat(canonicalTarget).catch(() => undefined);
  signal.throwIfAborted();
  if (info === undefined) return undefined;
  if (!info.isFile() && !info.isDirectory()) return undefined;
  const relative = confined.split(sep).join("/") || ".";
  return { relative, kind: info.isDirectory() ? "dir" : "file" };
}

/**
 * @description Escape a value for use inside an XML attribute
 * @summary Escapes `&`, `"`, `<`, and `>` so a reference path can never break
 * out of the `<workspace-reference>` marker or inject markup.
 * @param {string} value - the raw attribute value.
 * @returns {string} the escaped value.
 * @function escapeAttribute
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import { escapeAttribute } from "@decaf-ts/harness-files";
 *
 * console.log(escapeAttribute('a"b<c')); // a&quot;b&lt;c
 * ```
 */
export function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * @description Render an existence-only workspace reference marker
 * @summary Produces `<workspace-reference path="…" kind="file|directory" />`
 * with the path XML-escaped. Only the path and kind are emitted; file content
 * is never included.
 * @param {Mention} mention - the validated reference.
 * @returns {string} the reference marker.
 * @function referenceForm
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import { referenceForm } from "@decaf-ts/harness-files";
 *
 * console.log(referenceForm({ relative: "src", kind: "dir" }));
 * // <workspace-reference path="src" kind="directory" />
 * ```
 */
export function referenceForm(mention: Mention): string {
  const kind = mention.kind === "dir" ? "directory" : "file";
  return `<workspace-reference path="${escapeAttribute(
    mention.relative
  )}" kind="${kind}" />`;
}

function textBlocks(
  message: MentionMessage
): Array<{ block: MentionContentBlock; index: number }> {
  if (typeof message.content === "string") return [];
  const blocks: Array<{ block: MentionContentBlock; index: number }> = [];
  message.content.forEach((block, index) => {
    if (block && block.type === "text" && typeof block.text === "string") {
      blocks.push({ block, index });
    }
  });
  return blocks;
}

function messageText(message: MentionMessage): string {
  if (typeof message.content === "string") return message.content;
  return textBlocks(message)
    .map(({ block }) => block.text as string)
    .join("\n");
}

/**
 * @description Collect every validated mention across user messages
 * @summary Scans only `role: "user"` messages, resolves each token inside
 * `cwd`, and returns the deduplicated references in first-seen order. Returns
 * an empty list when `cwd` is missing or not absolute.
 * @param {MentionMessage[]} messages - conversation messages.
 * @param {string | undefined} cwd - absolute workspace root, if configured.
 * @param {AbortSignal} signal - cancels scanning and lookups.
 * @param {boolean} [ignorePastedMentions=true] - skip tokens that came from a paste.
 * @returns {Promise<Mention[]>} deduplicated validated references.
 * @throws {Error} when `signal` aborts.
 * @function expandMentions
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import { expandMentions } from "@decaf-ts/harness-files";
 *
 * const controller = new AbortController();
 * const mentions = await expandMentions(
 *   [{ role: "user", content: "review @src/index.ts" }],
 *   "/work/repo",
 *   controller.signal,
 * );
 * console.log(mentions); // [{ relative: "src/index.ts", kind: "file" }]
 * ```
 */
export async function expandMentions(
  messages: readonly MentionMessage[],
  cwd: string | undefined,
  signal: AbortSignal,
  ignorePastedMentions = true
): Promise<Mention[]> {
  if (cwd === undefined || !isAbsolute(cwd)) return [];
  const tokens: MentionToken[] = [];
  for (const message of messages) {
    if (message.role !== USER_ROLE) continue;
    tokens.push(...scanMentionTokens(messageText(message), ignorePastedMentions));
  }
  const injections: Mention[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    signal.throwIfAborted();
    const mention = await resolveMentionToken(token, cwd, signal);
    if (mention === undefined || seen.has(mention.relative)) continue;
    seen.add(mention.relative);
    injections.push(mention);
  }
  return injections;
}

function cleanMessage(
  message: MentionMessage,
  ignorePastedMentions: boolean
): { message: MentionMessage; changed: boolean } {
  if (message.role !== USER_ROLE) return { message, changed: false };
  if (typeof message.content === "string") {
    if (
      !ignorePastedMentions ||
      !message.content.includes(PASTED_MENTION_MARKER)
    ) {
      return { message, changed: false };
    }
    return {
      message: {
        ...message,
        content: stripPastedMentionMarkers(message.content),
      },
      changed: true,
    };
  }
  let changed = false;
  const content = message.content.map((block) => {
    if (
      block.type !== "text" ||
      typeof block.text !== "string" ||
      !block.text.includes(PASTED_MENTION_MARKER)
    ) {
      return block;
    }
    changed = true;
    return { ...block, text: stripPastedMentionMarkers(block.text) };
  });
  return {
    message: changed ? { ...message, content } : message,
    changed,
  };
}

function appendReferences(
  message: MentionMessage,
  references: readonly string[]
): MentionMessage {
  if (references.length === 0) return message;
  const block = references.join("\n");
  if (typeof message.content === "string") {
    return { ...message, content: `${message.content}\n\n${block}` };
  }
  return {
    ...message,
    content: [...message.content, { type: "text", text: block }],
  };
}

/**
 * @description Rewrite an agent request so `@path` mentions become references
 * @summary Cleans pasted-mention markers from user messages, then resolves the
 * `@path` tokens found in the newest user message and appends existence-only
 * {@link referenceForm} markers to that message. Non-user messages are never
 * scanned, so tool or assistant output cannot forge a reference, and the
 * rewrite is not persisted. Returns the original request object when nothing
 * changed and a shallow copy otherwise. When `cwd` is missing or not absolute,
 * only marker cleanup runs.
 * @template T The request shape carrying a `messages` array.
 * @param {T} request - the outgoing agent request.
 * @param {string | undefined} cwd - absolute workspace root, if configured.
 * @param {AbortSignal | undefined} signal - cancels lookups; without it only cleanup runs.
 * @param {boolean} ignorePastedMentions - whether pasted tokens are ignored.
 * @returns {Promise<T>} the original or rewritten request.
 * @throws {Error} when `signal` aborts.
 * @function rewriteRequestMentions
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import { rewriteRequestMentions } from "@decaf-ts/harness-files";
 *
 * const controller = new AbortController();
 * const request = await rewriteRequestMentions(
 *   { messages: [{ role: "user", content: "review @src/index.ts" }] },
 *   "/work/repo",
 *   controller.signal,
 *   true,
 * );
 * console.log(String(request.messages[0].content).includes("workspace-reference"));
 * // true
 * ```
 * @mermaid
 * %%{init: {'theme':'base','themeVariables':{'primaryColor':'#e3f2fd','primaryBorderColor':'#90caf9','primaryTextColor':'#1a237e','lineColor':'#78909c','secondaryColor':'#fce4ec','tertiaryColor':'#e8f5e9'}}}%%
 * sequenceDiagram
 *   autonumber
 *   participant B as EventBus
 *   participant H as filesBundle handler
 *   participant R as rewriteRequestMentions
 *   participant F as node:fs
 *   B->>H: agent/request (serial)
 *   activate H
 *   H->>H: read live settings
 *   H->>R: rewriteRequestMentions(request, workspace, signal, ignorePasted)
 *   activate R
 *   R->>R: clean pasted markers from user messages
 *   R->>R: scan newest user message for @tokens
 *   R->>F: stat each confined token
 *   activate F
 *   F-->>R: exists as file or directory
 *   deactivate F
 *   R->>R: append escaped workspace-reference markers
 *   R-->>H: rewritten request
 *   deactivate R
 *   H-->>B: request (or original on failure)
 *   deactivate H
 */
export async function rewriteRequestMentions<T extends { messages: MentionMessage[] }>(
  request: T,
  cwd: string | undefined,
  signal: AbortSignal | undefined,
  ignorePastedMentions: boolean
): Promise<T> {
  const messages = Array.isArray(request.messages) ? request.messages : [];
  let changed = false;
  const next: MentionMessage[] = [];
  for (const message of messages) {
    const cleaned = cleanMessage(message, ignorePastedMentions);
    changed = changed || cleaned.changed;
    next.push(cleaned.message);
  }
  if (cwd === undefined || !isAbsolute(cwd) || signal === undefined) {
    return changed ? { ...request, messages: next } : request;
  }
  let currentUser = -1;
  next.forEach((message, index) => {
    if (message.role === USER_ROLE) currentUser = index;
  });
  if (currentUser < 0) {
    return changed ? { ...request, messages: next } : request;
  }
  const rewritten = [...next];
  const message = next[currentUser];
  const tokens = scanMentionTokens(
    messageText(messages[currentUser]),
    ignorePastedMentions
  );
  const references: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    signal.throwIfAborted();
    const mention = await resolveMentionToken(token, cwd, signal);
    if (mention === undefined || seen.has(mention.relative)) continue;
    seen.add(mention.relative);
    references.push(referenceForm(mention));
  }
  if (references.length > 0) {
    rewritten[currentUser] = appendReferences(message, references);
    changed = true;
  }
  return changed ? { ...request, messages: rewritten } : request;
}
