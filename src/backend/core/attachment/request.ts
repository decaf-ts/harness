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
 * Options of {@link resolveRequestAttachments}.
 */
export interface ResolveAttachmentOptions {
  /** `false` for a model that declares `vision: false`; images become text placeholders. */
  acceptImages?: boolean;
  /** Reads the stored bytes of one attachment; rejects when it is missing or not owned. */
  read: (id: string) => Promise<AttachmentContent>;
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
 * Text sent in place of a file whose kind cannot be read as text.
 * @summary Tells the model the file was uploaded but its contents are not in
 * the message, so it reports the limitation instead of inventing a reading.
 * @param {AttachmentReference} reference - the stored file reference.
 * @return {string} deterministic handle text with name, type, size and digest.
 * @function unreadableFileText
 * @category Attachment
 */
export function unreadableFileText(reference: AttachmentReference): string {
  return `[File ${JSON.stringify(filenameOf(reference))} (${contentTypeOf(reference)}, ${sizeOf(reference)} bytes, sha256:${digestOf(reference)}) was uploaded, but its contents cannot be read in this message. Report that limitation to the user if its contents are needed; do not claim to have read it.]`;
}

function missingAttachmentText(reference: AttachmentReference): string {
  return `[Attachment ${JSON.stringify(filenameOf(reference))} could not be loaded for this request.]`;
}

/**
 * Expand the durable attachment blocks of a transcript for one provider request.
 * @summary Copies each message that cites an attachment; other messages keep the
 * same reference. An image becomes an `image_url` data URL block, or the
 * text-only placeholder when `acceptImages` is `false`. A textual file becomes a
 * text block with its content; any other file becomes a deterministic handle
 * naming the file and saying its contents cannot be read. A block whose bytes
 * cannot be read becomes a text placeholder instead of being dropped.
 * @param {readonly LlmMessage[]} messages - derived transcript with durable references.
 * @param {ResolveAttachmentOptions} options - image capability and byte reader.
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
        let resolved: AttachmentContent;
        try {
          resolved = await options.read(reference.id);
        } catch {
          blocks.push({ type: "text", text: missingAttachmentText(reference) });
          continue;
        }
        const view = resolved.attachment;
        const contentType =
          view.contentType || contentTypeOf(reference);
        if (isImage || contentType.startsWith("image/")) {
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
        if (isTextualAttachmentContentType(contentType)) {
          blocks.push({
            type: "text",
            text: `Attachment ${view.filename || filenameOf(reference)}:\n${resolved.data.toString(
              "utf8"
            )}`,
          });
          continue;
        }
        blocks.push({ type: "text", text: unreadableFileText(reference) });
      }
      return { ...message, content: blocks };
    })
  );
}
