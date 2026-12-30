import type { LlmMessage } from "../../../shared/session/models";
import { isTextualAttachmentContentType } from "./normalize";
import type {
  AttachmentContent,
  AttachmentReference,
  AttachmentView,
} from "./types";

/**
 * Durable content block of a user message that cites a stored attachment.
 * @summary `image` holds an image; `file` holds every other attachment (text
 * files, PDFs and unknown kinds). The block carries only the reference; the
 * bytes are read from the attachment store when a provider request is built.
 */
export interface DurableAttachmentBlock extends Record<string, any> {
  type: "image" | "file";
  attachment: AttachmentReference;
}

/**
 * Largest textual attachment sent inline in a provider request. A larger
 * textual file is delivered as a read-only path handle like every other file.
 * @const INLINE_TEXT_ATTACHMENT_MAX_BYTES
 * @category Attachment
 */
export const INLINE_TEXT_ATTACHMENT_MAX_BYTES = 32 * 1024;

/**
 * Options of {@link resolveRequestAttachments}.
 */
export interface ResolveAttachmentOptions {
  /** `false` for a model that declares `vision: false`; images become text placeholders. */
  acceptImages?: boolean;
  /** `false` for a model that cannot call file tools; its file handle says so honestly. */
  hasFileTools?: boolean;
  /** Resolves the read-only path of one stored file, or undefined when unavailable. */
  readablePath?: (
    reference: AttachmentReference
  ) => Promise<string | undefined> | string | undefined;
  /** Reads the stored bytes of one attachment; rejects when it is missing or not owned. */
  read: (id: string) => Promise<AttachmentContent>;
}

/**
 * Per-turn cache of attachment reads and readable paths, shared by every
 * provider request of one turn so a stored file is read once, not per step.
 * @interface AttachmentTurnCache
 * @category Attachment
 */
export interface AttachmentTurnCache {
  readonly content: Map<string, Promise<AttachmentContent>>;
  readonly paths: Map<string, Promise<string | undefined>>;
}

/**
 * @description Create an empty per-turn attachment cache
 * @return {AttachmentTurnCache} a fresh cache for one turn.
 * @function createAttachmentTurnCache
 * @category Attachment
 */
export function createAttachmentTurnCache(): AttachmentTurnCache {
  return { content: new Map(), paths: new Map() };
}

/**
 * Whether a content block cites a stored attachment.
 * @param {unknown} block - candidate content block.
 * @return {boolean} true for a durable `image` or `file` block with a reference id.
 * @function isDurableAttachmentBlock
 * @category Attachment
 */
export function isDurableAttachmentBlock(
  block: unknown
): block is DurableAttachmentBlock {
  if (!block || typeof block !== "object" || Array.isArray(block)) return false;
  const record = block as Record<string, unknown>;
  if (record["type"] !== "image" && record["type"] !== "file") return false;
  const attachment = record["attachment"];
  if (!attachment || typeof attachment !== "object" || Array.isArray(attachment)) {
    return false;
  }
  const id = (attachment as Record<string, unknown>)["id"];
  return typeof id === "string" && id.length > 0;
}

/**
 * Build the durable reference stored with a message from one attachment view.
 * @param {AttachmentView} view - the safe projection of a stored attachment.
 * @return {AttachmentReference} the reference without the derived content URL.
 * @function attachmentReferenceOf
 * @category Attachment
 */
export function attachmentReferenceOf(
  view: AttachmentView
): AttachmentReference {
  return {
    id: view.id,
    filename: view.filename,
    contentType: view.contentType,
    size: view.size,
    sha256: view.sha256,
  };
}

/**
 * Whether any message of a transcript cites a stored attachment.
 * @param {readonly LlmMessage[]} messages - derived transcript.
 * @return {boolean} true when at least one durable attachment block is present.
 * @function hasDurableAttachmentBlocks
 * @category Attachment
 */
export function hasDurableAttachmentBlocks(
  messages: readonly LlmMessage[]
): boolean {
  return messages.some(
    (message) =>
      Array.isArray(message.content) &&
      message.content.some(isDurableAttachmentBlock)
  );
}

function fieldOf(reference: AttachmentReference, key: string): unknown {
  return (reference as unknown as Record<string, unknown>)?.[key];
}

function digestOf(reference: AttachmentReference): string {
  const sha256 = fieldOf(reference, "sha256");
  return typeof sha256 === "string" ? sha256.slice(0, 8) : "";
}

function filenameOf(reference: AttachmentReference): string {
  const filename = fieldOf(reference, "filename");
  return typeof filename === "string" && filename.length > 0
    ? filename
    : "attachment";
}

function contentTypeOf(reference: AttachmentReference): string {
  const contentType = fieldOf(reference, "contentType");
  return typeof contentType === "string" && contentType.length > 0
    ? contentType
    : "application/octet-stream";
}

function sizeOf(reference: AttachmentReference): number {
  const size = fieldOf(reference, "size");
  return typeof size === "number" && Number.isFinite(size) ? size : 0;
}

/**
 * Stable text sent to a model that declares it does not read images.
 * @param {AttachmentReference} reference - the omitted image reference.
 * @return {string} deterministic placeholder naming the attachment digest.
 * @function textOnlyImageText
 * @category Attachment
 */
export function textOnlyImageText(reference: AttachmentReference): string {
  return `[image omitted because this model accepts text only; attachment sha256:${digestOf(reference)}]`;
}

/**
 * Model-facing handle of one stored non-image file.
 * @summary Names the file, its content type, size and digest and points the
 * model at the read-only copy when a readable path exists and the model has
 * file tools. Without a path or file tools it says so honestly, as the
 * reference does, so the model reports the limitation instead of pretending.
 * @param {AttachmentReference} reference - the stored file reference.
 * @param {string | undefined} readonlyPath - read-only path of the stored copy, when resolvable.
 * @param {boolean} [hasFileTools=true] - whether the model can call file tools.
 * @return {string} deterministic handle text.
 * @function fileHandleText
 * @category Attachment
 */
export function fileHandleText(
  reference: AttachmentReference,
  readonlyPath: string | undefined,
  hasFileTools = true
): string {
  const identity = `File ${JSON.stringify(filenameOf(reference))} (${contentTypeOf(reference)}, ${sizeOf(reference)} bytes, sha256:${digestOf(reference)})`;
  if (!hasFileTools) {
    return `[${identity} was uploaded, but this model has no file tools to read a saved path. Report that limitation to the user if its contents are needed; do not claim to have read it.]`;
  }
  if (!readonlyPath) {
    return `[${identity} was uploaded, but no readable path is available for its contents. Report that limitation to the user if its contents are needed; do not claim to have read it.]`;
  }
  return `[${identity}: verbatim read-only copy saved at ${JSON.stringify(readonlyPath)}. Read that path with your file tools when its contents are needed; copy it to a writable location before modifying it. When delegating file work, include this saved path in the delegation prompt; only subagents sharing this execution environment can read it.]`;
}

/**
 * Text sent in place of a file whose kind cannot be read as text.
 * @param {AttachmentReference} reference - the stored file reference.
 * @return {string} deterministic unavailability text with name, type, size and digest.
 * @function unreadableFileText
 * @category Attachment
 */
export function unreadableFileText(reference: AttachmentReference): string {
  return fileHandleText(reference, undefined, true);
}

function missingAttachmentText(reference: AttachmentReference): string {
  return `[Attachment ${JSON.stringify(filenameOf(reference))} could not be loaded for this request.]`;
}

async function readablePathOf(
  reference: AttachmentReference,
  resolver: ResolveAttachmentOptions["readablePath"]
): Promise<string | undefined> {
  if (!resolver) return undefined;
  try {
    return await resolver(reference);
  } catch {
    return undefined;
  }
}

/**
 * Expand the durable attachment blocks of a transcript for one provider request.
 * @summary Copies each message that cites an attachment; other messages keep the
 * same reference. An image becomes an `image_url` data URL block, or the
 * text-only placeholder when `acceptImages` is `false`. A textual file of at
 * most {@link INLINE_TEXT_ATTACHMENT_MAX_BYTES} becomes a text block with its
 * content; a larger textual file and every other file become a deterministic
 * handle naming the file and its read-only path, or an honest note when no path
 * or no file tools exist. A block whose bytes cannot be read becomes a text
 * placeholder instead of being dropped.
 * @param {readonly LlmMessage[]} messages - derived transcript with durable references.
 * @param {ResolveAttachmentOptions} options - image capability, file-tool capability, path resolver and byte reader.
 * @return {Promise<LlmMessage[]>} the transcript ready for provider serialization.
 * @function resolveRequestAttachments
 * @category Attachment
 */
export async function resolveRequestAttachments(
  messages: readonly LlmMessage[],
  options: ResolveAttachmentOptions
): Promise<LlmMessage[]> {
  if (!hasDurableAttachmentBlocks(messages)) return [...messages];
  const acceptImages = options.acceptImages !== false;
  const hasFileTools = options.hasFileTools !== false;
  return Promise.all(
    messages.map(async (message) => {
      const content = message.content;
      if (
        !Array.isArray(content) ||
        !content.some(isDurableAttachmentBlock)
      ) {
        return message;
      }
      const blocks: Array<Record<string, any>> = [];
      for (const block of content) {
        if (!isDurableAttachmentBlock(block)) {
          blocks.push(block);
          continue;
        }
        const reference = block.attachment;
        const isImage = block.type === "image";
        if (isImage && !acceptImages) {
          blocks.push({ type: "text", text: textOnlyImageText(reference) });
          continue;
        }
        if (isImage) {
          let resolved: AttachmentContent;
          try {
            resolved = await options.read(reference.id);
          } catch {
            blocks.push({ type: "text", text: missingAttachmentText(reference) });
            continue;
          }
          const view = resolved.attachment;
          const contentType = view.contentType || contentTypeOf(reference);
          if (!acceptImages) {
            blocks.push({ type: "text", text: textOnlyImageText(reference) });
            continue;
          }
          blocks.push({
            type: "image_url",
            image_url: {
              url: `data:${contentType};base64,${resolved.data.toString(
                "base64"
              )}`,
            },
          });
          continue;
        }
        const referenceContentType = contentTypeOf(reference);
        const referenceSize = sizeOf(reference);
        let inlineText: string | undefined;
        if (
          isTextualAttachmentContentType(referenceContentType) &&
          referenceSize <= INLINE_TEXT_ATTACHMENT_MAX_BYTES
        ) {
          let resolved: AttachmentContent;
          try {
            resolved = await options.read(reference.id);
          } catch {
            blocks.push({ type: "text", text: missingAttachmentText(reference) });
            continue;
          }
          const contentType =
            resolved.attachment.contentType || referenceContentType;
          if (
            isTextualAttachmentContentType(contentType) &&
            resolved.data.length <= INLINE_TEXT_ATTACHMENT_MAX_BYTES
          ) {
            inlineText = `Attachment ${resolved.attachment.filename || filenameOf(reference)}:\n${resolved.data.toString(
              "utf8"
            )}`;
          }
        }
        if (inlineText !== undefined) {
          blocks.push({ type: "text", text: inlineText });
          continue;
        }
        const readonlyPath = hasFileTools
          ? await readablePathOf(reference, options.readablePath)
          : undefined;
        blocks.push({
          type: "text",
          text: fileHandleText(reference, readonlyPath, hasFileTools),
        });
      }
      return { ...message, content: blocks };
    })
  );
}
