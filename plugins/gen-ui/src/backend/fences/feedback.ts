import { createHash } from "node:crypto";
import { resolveFence } from "../../shared/fence-resolve";
import { isGenuiFenceLanguage } from "../../shared/fence-language";
import { droppedNodeFailure } from "../tools/genui-diagnostic";

/**
 * @description Shared hard cap on corrections in one repair sequence
 * @summary A repair sequence starts at the first failing turn and continues
 * through the turns it triggers; a failure-free assistant turn ends it.
 * @const MAX_CORRECTIONS_PER_SEQUENCE
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const MAX_CORRECTIONS_PER_SEQUENCE = 2;

/**
 * @description Stable marker prefix inside every correction text
 * @const FENCE_REPAIR_MARKER_PREFIX
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const FENCE_REPAIR_MARKER_PREFIX = "[genui-fence-repair #";

/**
 * @description Source attributed to every event and message this loop writes
 * @const GENUI_FEEDBACK_SOURCE
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_FEEDBACK_SOURCE = "plugin:@decaf-ts/harness-genui";

const FENCE_OPEN = /^ {0,3}```[ \t]*([^` \t]+)[ \t]*$/u;
const FENCE_CLOSE = /^ {0,3}```[ \t]*$/u;
const MAX_FENCES = 40;

/**
 * @description One ```decaf-ui (or legacy ```dsh-ui) fence found in an assistant reply
 * @interface ExtractedFence
 * @category Plugins
 * @memberOf module:harness-genui
 */
export interface ExtractedFence {
  readonly raw: string;
  readonly closed: boolean;
  readonly index: number;
}

/**
 * @description One fence the guard refuses to render
 * @interface FenceFailure
 * @category Plugins
 * @memberOf module:harness-genui
 */
export interface FenceFailure {
  readonly index: number;
  readonly fingerprint: string;
  readonly detail: string;
}

/**
 * @description Extract every ```decaf-ui or legacy ```dsh-ui fence from one assistant reply
 * @param {string} text - the assistant message text.
 * @return {Array<ExtractedFence>} the fences in document order.
 * @function extractGenuiFences
 * @category Plugins
 * @memberOf module:harness-genui
 */
export function extractGenuiFences(text: string): ExtractedFence[] {
  const lines = text.split("\n");
  const fences: ExtractedFence[] = [];
  let open: { start: number; index: number } | null = null;
  for (let line = 0; line < lines.length; line++) {
    const current = lines[line] ?? "";
    if (open === null) {
      const label = FENCE_OPEN.exec(current)?.[1];
      if (isGenuiFenceLanguage(label)) {
        open = { start: line + 1, index: fences.length + 1 };
      }
      continue;
    }
    if (!FENCE_CLOSE.test(current)) continue;
    fences.push({
      raw: lines.slice(open.start, line).join("\n"),
      closed: true,
      index: open.index,
    });
    open = null;
    if (fences.length >= MAX_FENCES) return fences;
  }
  if (open !== null && fences.length < MAX_FENCES) {
    fences.push({
      raw: lines.slice(open.start).join("\n"),
      closed: false,
      index: open.index,
    });
  }
  return fences;
}

/**
 * @description Stable identity of one fence body
 * @param {string} raw - the fence body.
 * @return {string} a 12-character sha256 prefix.
 * @function fenceFingerprint
 * @category Plugins
 * @memberOf module:harness-genui
 */
export function fenceFingerprint(raw: string): string {
  return createHash("sha256").update(raw.trim()).digest("hex").slice(0, 12);
}

function fenceFailureDetail(fence: ExtractedFence): string | null {
  const resolution = resolveFence(fence.raw, { settled: true });
  if (resolution.unconsumedText !== undefined) {
    return "error=unconsumed_content\nrequired=close_fence_before_following_content\npreserve_unconsumed_content=true";
  }
  if (resolution.spec !== null) return null;
  if (!fence.closed) return "error=unterminated_fence\nrequired=closing_fence";
  if (resolution.processed !== null) {
    const dropped = droppedNodeFailure(resolution.processed, resolution.value);
    return (
      dropped?.join("\n") ??
      [
        "error=invalid_spec",
        ...resolution.processed.errors.map(
          (error) => `diagnostic=${JSON.stringify(error)}`
        ),
      ].join("\n")
    );
  }
  return "error=invalid_json\nrepair=failed";
}

/**
 * @description Validate every fence the way the renderer would
 * @param {string} text - the assistant message text.
 * @return {Array<FenceFailure>} fences that would stay a raw code block.
 * @function fenceFailures
 * @category Plugins
 * @memberOf module:harness-genui
 */
export function fenceFailures(text: string): FenceFailure[] {
  const failures: FenceFailure[] = [];
  for (const fence of extractGenuiFences(text)) {
    const detail = fenceFailureDetail(fence);
    if (detail !== null) {
      failures.push({
        index: fence.index,
        fingerprint: fenceFingerprint(fence.raw),
        detail,
      });
    }
  }
  return failures;
}

/**
 * @description Build the correction input for unrenderable fences
 * @param {Array<FenceFailure>} failures - the rejected fences.
 * @return {string} the message text steered to the model.
 * @function fenceCorrectionText
 * @category Plugins
 * @memberOf module:harness-genui
 */
export function fenceCorrectionText(
  failures: readonly FenceFailure[]
): string {
  const body = failures
    .map(
      (failure) =>
        `fence=${failure.index}\nfingerprint=${failure.fingerprint}\n${failure.detail}`
    )
    .join("\n\n");
  const marker = failures
    .map((failure) => `${FENCE_REPAIR_MARKER_PREFIX}${failure.fingerprint}]`)
    .join(" ");
  const next = failures.some((failure) =>
    failure.detail.startsWith("error=unconsumed_content")
  )
    ? "resend_corrected_fence_and_preserved_text"
    : "resend_corrected_fence_only";
  return `${marker}\n\n[genui-fence-repair]\nstatus=render_failed\nfences=${failures.length}\nnext=${next}\nrepeat_rendered_content=false\nreply_language=conversation\n\n${body}\n`;
}

/**
 * @description Extract the visible text of one durable assistant message
 * @param {unknown} message - a projected `assistant/message` payload.
 * @return {string} the joined text content, or an empty string.
 * @function assistantText
 * @category Plugins
 * @memberOf module:harness-genui
 */
export function assistantText(message: unknown): string {
  if (typeof message === "string") return message;
  if (!message || typeof message !== "object") return "";
  const content = (message as Record<string, unknown>).content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object") {
        const text = (part as Record<string, unknown>).text;
        if (typeof text === "string") return text;
      }
      return "";
    })
    .join("");
}
