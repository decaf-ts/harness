import type { BlobStoreService } from "@decaf-ts/integrations/blob";
import type { LlmMessage } from "../../../shared/session/models";

/**
 * Request headers consulted for the attachment owner id.
 */
export const ATTACHMENT_OWNER_HEADERS = [
  "x-harness-owner",
  "x-owner-id",
  "x-user-id",
  "x-principal",
] as const;

/**
 * Owner id used when no request header supplies one.
 */
export const DEFAULT_ATTACHMENT_OWNER = "local";

/**
 * Default maximum attachment size in bytes.
 */
export const DEFAULT_ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024;

/**
 * Default blob-store key prefix for attachments.
 */
export const DEFAULT_ATTACHMENT_PREFIX = "attachments";

/**
 * Content type used when an upload does not declare one.
 */
export const DEFAULT_ATTACHMENT_CONTENT_TYPE = "application/octet-stream";

/**
 * Default persistence adapter for attachment metadata.
 */
export const DEFAULT_ATTACHMENT_ADAPTER = "fs";

/**
 * Default persistence alias for attachment metadata.
 */
export const DEFAULT_ATTACHMENT_ALIAS = "harness-attachments";

/**
 * Content types accepted by the attachment service.
 */
export const ALLOWED_ATTACHMENT_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "application/pdf",
] as const;

/**
 * One accepted attachment content type.
 */
export type AllowedAttachmentContentType =
  (typeof ALLOWED_ATTACHMENT_CONTENT_TYPES)[number];

/**
 * Filename extension to content-type mapping.
 */
export const ATTACHMENT_EXTENSION_CONTENT_TYPES: Record<
  string,
  AllowedAttachmentContentType
> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".csv": "text/csv",
  ".json": "application/json",
  ".pdf": "application/pdf",
};

/**
 * Filename extensions rejected by the attachment service.
 */
export const DENIED_ATTACHMENT_EXTENSIONS = [
  ".exe",
  ".dll",
  ".bat",
  ".cmd",
  ".com",
  ".scr",
  ".msi",
  ".ps1",
  ".sh",
  ".js",
  ".mjs",
  ".cjs",
  ".jar",
] as const;

/**
 * Persistence adapter backing attachment metadata.
 */
export type AttachmentAdapterKind = "fs" | "ram";

/**
 * Input for uploading one attachment.
 */
export interface AttachmentUploadInput {
  filename: string;
  contentType?: string;
  data: Buffer | Uint8Array | ArrayBuffer | string;
}

/**
 * Validated and normalized attachment upload.
 */
export interface NormalizedAttachmentInput {
  filename: string;
  contentType: AllowedAttachmentContentType;
  data: Buffer;
  size: number;
}

/**
 * Durable reference to one stored attachment.
 * @summary What a session message keeps instead of the bytes: the id the
 * attachment service stores the record under and the safe display metadata. The
 * bytes stay in the attachment store and are read when a provider request is
 * built.
 */
export interface AttachmentReference {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  sha256: string;
}

/**
 * Client-facing view of one attachment.
 */
export interface AttachmentView {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  sha256: string;
  createdAt: number;
  url: string;
}

/**
 * An attachment view paired with its bytes.
 */
export interface AttachmentContent {
  attachment: AttachmentView;
  data: Buffer;
}

/**
 * Result of storing attachment bytes.
 */
export interface AttachmentStorePutResult {
  storageKey: string;
  sha256: string;
  size: number;
  deduped: boolean;
}

/**
 * Configuration for the attachment service.
 */
export interface AttachmentServiceConfig {
  adapter?: AttachmentAdapterKind;
  root?: string;
  alias?: string;
  watch?: boolean;
  blobRoot?: string;
  prefix?: string;
  store?: BlobStoreService;
  maxBytes?: number;
}

/**
 * Injected dependencies for the attachment service.
 */
export interface AttachmentServiceDependencies {
  store?: BlobStoreService;
}

/**
 * Input for composing an LLM message with attachments.
 */
export interface ComposeAttachmentMessageInput {
  text?: string;
  attachmentIds: readonly string[];
  id?: string;
}

/**
 * An LLM message carrying attachment views.
 */
export type AttachmentLlmMessage = LlmMessage & {
  attachments?: AttachmentView[];
};
