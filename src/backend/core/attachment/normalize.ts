import { basename, extname } from "node:path";
import {
  AttachmentTooLargeError,
  AttachmentTypeError,
  AttachmentValidationError,
} from "./errors";
import {
  ALLOWED_ATTACHMENT_CONTENT_TYPES,
  ATTACHMENT_EXTENSION_CONTENT_TYPES,
  ATTACHMENT_OWNER_HEADERS,
  DEFAULT_ATTACHMENT_MAX_BYTES,
  DEFAULT_ATTACHMENT_OWNER,
  DENIED_ATTACHMENT_EXTENSIONS,
  type AllowedAttachmentContentType,
  type AttachmentUploadInput,
  type NormalizedAttachmentInput,
} from "./types";

const ALLOWED_CONTENT_TYPES = new Set<string>(
  ALLOWED_ATTACHMENT_CONTENT_TYPES
);

const DENIED_EXTENSIONS = new Set<string>(DENIED_ATTACHMENT_EXTENSIONS);

export function isAllowedAttachmentContentType(
  value: string
): value is AllowedAttachmentContentType {
  return ALLOWED_CONTENT_TYPES.has(value);
}

function stripContentTypeParameters(value: string): string {
  return value.split(";")[0]!.trim().toLowerCase();
}

export function resolveAttachmentMaxBytes(value?: number): number {
  if (value === undefined || value === null) {
    return DEFAULT_ATTACHMENT_MAX_BYTES;
  }
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new AttachmentValidationError(
      "Attachment maxBytes must be a positive safe integer"
    );
  }
  return value;
}

export function normalizeAttachmentFilename(raw: string): string {
  if (typeof raw !== "string") {
    throw new AttachmentValidationError(
      "An attachment requires a filename string"
    );
  }
  const normalizedSeparators = raw.replace(/\\/g, "/");
  const trimmed = basename(normalizedSeparators).trim();
  const cleaned = Array.from(trimmed)
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code > 0x1f && code !== 0x7f;
    })
    .join("")
    .trim();
  if (
    cleaned.length === 0 ||
    cleaned === "." ||
    cleaned === ".." ||
    cleaned.includes("\u0000")
  ) {
    throw new AttachmentValidationError(
      "An attachment requires a non-empty filename"
    );
  }
  return cleaned.length > 255 ? cleaned.slice(0, 255) : cleaned;
}

export function resolveAttachmentContentType(
  filename: string,
  provided?: string
): AllowedAttachmentContentType {
  const extension = extname(filename).toLowerCase();
  if (DENIED_EXTENSIONS.has(extension)) {
    throw new AttachmentTypeError(
      `Attachment extension "${extension || filename}" is not allowed`
    );
  }
  const inferred = ATTACHMENT_EXTENSION_CONTENT_TYPES[extension];
  const declared =
    typeof provided === "string" && provided.trim().length > 0
      ? stripContentTypeParameters(provided)
      : undefined;

  if (declared) {
    if (!isAllowedAttachmentContentType(declared)) {
      throw new AttachmentTypeError(
        `Attachment content type "${declared}" is not allowed`
      );
    }
    if (inferred && inferred !== declared) {
      throw new AttachmentTypeError(
        `Attachment content type "${declared}" does not match extension "${extension}"`
      );
    }
    return declared;
  }

  if (inferred) return inferred;

  throw new AttachmentTypeError(
    `Attachment "${filename}" has no allowed extension and no content type`
  );
}

export function toAttachmentBuffer(
  data: AttachmentUploadInput["data"]
): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data);
  if (data instanceof ArrayBuffer) return Buffer.from(new Uint8Array(data));
  if (typeof data === "string") {
    const comma = data.indexOf(",");
    const payload =
      data.startsWith("data:") && comma >= 0 ? data.slice(comma + 1) : data;
    return Buffer.from(payload, "base64");
  }
  throw new AttachmentValidationError(
    "Attachment data must be a Buffer, Uint8Array, ArrayBuffer, or base64 string"
  );
}

export function normalizeAttachmentInput(
  input: AttachmentUploadInput,
  maxBytes?: number
): NormalizedAttachmentInput {
  if (!input || typeof input !== "object") {
    throw new AttachmentValidationError(
      "An attachment upload requires a filename and data"
    );
  }
  const filename = normalizeAttachmentFilename(input.filename);
  const contentType = resolveAttachmentContentType(
    filename,
    input.contentType
  );
  const data = toAttachmentBuffer(input.data);
  if (data.length === 0) {
    throw new AttachmentValidationError(
      `Attachment "${filename}" is empty`
    );
  }
  const limit = resolveAttachmentMaxBytes(maxBytes);
  if (data.length > limit) {
    throw new AttachmentTooLargeError(
      `Attachment "${filename}" is ${data.length} bytes, exceeding the ${limit} byte limit`
    );
  }
  return { filename, contentType, data, size: data.length };
}

export function isTextualAttachmentContentType(contentType: string): boolean {
  const normalized = stripContentTypeParameters(contentType);
  return normalized.startsWith("text/") || normalized === "application/json";
}

export function isContextLike(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const candidate = value as {
    get?: unknown;
    accumulate?: unknown;
    override?: unknown;
    toOverrides?: unknown;
  };
  return (
    typeof candidate.get === "function" &&
    typeof candidate.accumulate === "function" &&
    typeof candidate.override === "function" &&
    typeof candidate.toOverrides === "function"
  );
}

function readContextKey(context: any, key: string): unknown {
  if (!context || typeof context !== "object") return undefined;
  if (typeof context.getOrUndefined === "function") {
    try {
      const value = context.getOrUndefined(key);
      if (value !== undefined && value !== null) return value;
    } catch {
      /* ignore a context that cannot answer */
    }
  }
  if (typeof context.get === "function") {
    try {
      const value = context.get(key);
      if (value !== undefined && value !== null) return value;
    } catch {
      /* ignore a missing key */
    }
  }
  return undefined;
}

export function resolveAttachmentOwner(context?: unknown): string {
  if (!context) return DEFAULT_ATTACHMENT_OWNER;
  for (const key of ["owner", "ownerId", "userId", "principal", "sub"]) {
    const value = readContextKey(context, key);
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  const candidate = context as any;
  const headers =
    candidate?.headers ??
    candidate?.request?.headers ??
    candidate?.req?.headers;
  if (headers && typeof headers === "object") {
    for (const name of ATTACHMENT_OWNER_HEADERS) {
      const raw =
        headers[name] ??
        headers[name.toLowerCase()] ??
        headers[name.toUpperCase()];
      const value = Array.isArray(raw) ? raw[0] : raw;
      if (typeof value === "string" && value.trim().length > 0) {
        return value.trim();
      }
    }
  }
  return DEFAULT_ATTACHMENT_OWNER;
}
