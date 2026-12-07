export const COMPOSER_ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024;

export const COMPOSER_ATTACHMENT_ALLOWED_TYPES = [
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

export const COMPOSER_ATTACHMENT_ACCEPT = [
  ...COMPOSER_ATTACHMENT_ALLOWED_TYPES,
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".json",
  ".pdf",
] as const;

export const COMPOSER_ATTACHMENT_EXTENSIONS: Record<string, string> = {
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

export const COMPOSER_ATTACHMENT_DENIED_EXTENSIONS = [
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

export type ComposerAttachmentStatus = "queued" | "uploading" | "ready" | "error";

export type ComposerAttachmentRejectionReason = "size" | "type";

export type ComposerAttachmentPreviewKind = "image" | "text" | "file";

export interface ComposerFileLike {
  name: string;
  type?: string;
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface HarnessComposerAttachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  status: ComposerAttachmentStatus;
  progress: number;
  retryCount: number;
  file: ComposerFileLike;
  error?: string;
  uploadedId?: string;
  url?: string;
}

export interface HarnessComposerAttachmentRejection {
  name: string;
  mime: string;
  size: number;
  reason: ComposerAttachmentRejectionReason;
  file: ComposerFileLike;
}

export interface ComposerAttachmentsCounts {
  total: number;
  queued: number;
  uploading: number;
  ready: number;
  error: number;
}

export interface ComposerAttachmentsState {
  items: HarnessComposerAttachment[];
  counts: ComposerAttachmentsCounts;
}

export interface ComposerAttachmentsOptions {
  maxBytes?: number;
  concurrency?: number;
}

let composerAttachmentSequence = 0;

export function nextComposerAttachmentId(prefix = "attachment"): string {
  composerAttachmentSequence += 1;
  return `${prefix}:${composerAttachmentSequence}`;
}

export function fileExtensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return "";
  return name.slice(dot).toLowerCase();
}

export function mimeOf(file: ComposerFileLike): string {
  if (typeof file.type === "string" && file.type.length > 0) return file.type;
  return COMPOSER_ATTACHMENT_EXTENSIONS[fileExtensionOf(file.name)] ?? "application/octet-stream";
}

export function isAllowedComposerMime(mime: string): boolean {
  return (COMPOSER_ATTACHMENT_ALLOWED_TYPES as readonly string[]).includes(mime);
}

export function attachmentRejectionReason(
  file: ComposerFileLike,
  maxBytes = COMPOSER_ATTACHMENT_MAX_BYTES,
): ComposerAttachmentRejectionReason | null {
  if (maxBytes > 0 && file.size > maxBytes) return "size";
  if ((COMPOSER_ATTACHMENT_DENIED_EXTENSIONS as readonly string[]).includes(fileExtensionOf(file.name))) {
    return "type";
  }
  if (!isAllowedComposerMime(mimeOf(file))) return "type";
  return null;
}

export function classifyComposerFiles(
  files: readonly ComposerFileLike[],
  maxBytes = COMPOSER_ATTACHMENT_MAX_BYTES,
): { accepted: ComposerFileLike[]; rejected: HarnessComposerAttachmentRejection[] } {
  const accepted: ComposerFileLike[] = [];
  const rejected: HarnessComposerAttachmentRejection[] = [];
  for (const file of files) {
    const reason = attachmentRejectionReason(file, maxBytes);
    if (reason) {
      rejected.push({ name: file.name, mime: mimeOf(file), size: file.size, reason, file });
    } else {
      accepted.push(file);
    }
  }
  return { accepted, rejected };
}

export function createComposerAttachment(
  file: ComposerFileLike,
  id = nextComposerAttachmentId(),
): HarnessComposerAttachment {
  return {
    id,
    name: file.name || "attachment",
    mime: mimeOf(file),
    size: file.size,
    status: "queued",
    progress: 0,
    retryCount: 0,
    file,
  };
}

export function markComposerUploading(
  item: HarnessComposerAttachment,
): HarnessComposerAttachment {
  return { ...item, status: "uploading", progress: 0, error: undefined };
}

export function markComposerProgress(
  item: HarnessComposerAttachment,
  progress: number,
): HarnessComposerAttachment {
  const clamped = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
  return { ...item, status: "uploading", progress: clamped };
}

export function markComposerReady(
  item: HarnessComposerAttachment,
  uploaded: { id: string; url: string },
): HarnessComposerAttachment {
  return {
    ...item,
    status: "ready",
    progress: 1,
    error: undefined,
    uploadedId: uploaded.id,
    url: uploaded.url,
  };
}

export function markComposerError(
  item: HarnessComposerAttachment,
  message: string,
): HarnessComposerAttachment {
  return { ...item, status: "error", progress: 0, error: message };
}

export function markComposerForRetry(
  item: HarnessComposerAttachment,
): HarnessComposerAttachment {
  return {
    ...item,
    status: "queued",
    progress: 0,
    error: undefined,
    retryCount: item.retryCount + 1,
    uploadedId: undefined,
    url: undefined,
  };
}

export function replaceComposerAttachment(
  items: readonly HarnessComposerAttachment[],
  id: string,
  next: HarnessComposerAttachment,
): HarnessComposerAttachment[] {
  return items.map((item) => (item.id === id ? next : item));
}

export function removeComposerAttachment(
  items: readonly HarnessComposerAttachment[],
  id: string,
): HarnessComposerAttachment[] {
  return items.filter((item) => item.id !== id);
}

export function findComposerAttachment(
  items: readonly HarnessComposerAttachment[],
  id: string,
): HarnessComposerAttachment | undefined {
  return items.find((item) => item.id === id);
}

export function countComposerAttachments(
  items: readonly HarnessComposerAttachment[],
): ComposerAttachmentsCounts {
  const counts: ComposerAttachmentsCounts = {
    total: items.length,
    queued: 0,
    uploading: 0,
    ready: 0,
    error: 0,
  };
  for (const item of items) counts[item.status] += 1;
  return counts;
}

export function composerStateOf(
  items: readonly HarnessComposerAttachment[],
): ComposerAttachmentsState {
  const copy = items.map((item) => ({ ...item }));
  return { items: copy, counts: countComposerAttachments(copy) };
}

export function readyComposerAttachments(
  items: readonly HarnessComposerAttachment[],
): HarnessComposerAttachment[] {
  return items.filter((item) => item.status === "ready");
}

export function canSubmitComposerAttachments(
  items: readonly HarnessComposerAttachment[],
): boolean {
  return items.every((item) => item.status === "ready");
}

export function composerProgressPercent(item: HarnessComposerAttachment): number {
  const progress = Number.isFinite(item.progress) ? Math.min(1, Math.max(0, item.progress)) : 0;
  return Math.round(progress * 100);
}

export function isImageMime(mime: string): boolean {
  return /^image\//i.test(mime || "");
}

export function isTextMime(mime: string): boolean {
  const normalized = (mime || "").toLowerCase();
  return (
    normalized.startsWith("text/") ||
    normalized === "application/json" ||
    normalized === "application/xml" ||
    normalized === "application/javascript"
  );
}

export function composerPreviewKind(item: HarnessComposerAttachment): ComposerAttachmentPreviewKind {
  if (isImageMime(item.mime)) return "image";
  if (isTextMime(item.mime)) return "text";
  return "file";
}

export function formatAttachmentBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
