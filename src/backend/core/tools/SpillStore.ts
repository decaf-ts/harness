import "reflect-metadata";
import { createHash, randomBytes } from "node:crypto";
import {
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  realpath,
  rm,
  rmdir,
  unlink,
} from "node:fs/promises";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { HarnessError } from "../../../shared/errors";
import { isPathInside } from "./FileSystemService";

/**
 * @description Default spill root below the process working directory
 * @summary Sessions persist spilled artifacts under `<root>/session-<hash>/`.
 * The base bundle overrides this with the workspace-scoped `.harness/spill`
 * directory so the store is durable across restarts of the same checkout.
 * @const DEFAULT_SPILL_ROOT
 * @category Tools
 */
export const DEFAULT_SPILL_ROOT = join(
  process.cwd(),
  ".harness",
  "spill"
);

/**
 * @description Default number of days a spilled artifact is retained
 * @summary `0` disables retention cleanup entirely. The value is expressed in
 * days and converted to a wall-clock cutoff at cleanup time.
 * @const DEFAULT_SPILL_RETENTION_DAYS
 * @category Tools
 */
export const DEFAULT_SPILL_RETENTION_DAYS = 30;

/**
 * @description Default number of preview code points attached to a spill ref
 * @const DEFAULT_SPILL_PREVIEW_CHARS
 * @category Tools
 */
export const DEFAULT_SPILL_PREVIEW_CHARS = 240;

/**
 * @description Retrieval guidance shown to the model with a spill locator
 * @const SPILL_RETRIEVAL_HINT
 * @category Tools
 */
export const SPILL_RETRIEVAL_HINT =
  "Use the spill tool with this locator (offset/limit select lines), or grep the stored path to search within it.";

/**
 * @description Prefix shared by every per-session spill directory
 * @const SPILL_SESSION_DIR_PREFIX
 * @category Tools
 */
export const SPILL_SESSION_DIR_PREFIX = "session-";

const SESSION_DIR_RE = /^session-[0-9a-f]{12}$/;
const SPILL_FILE_RE = /^[0-9a-f]{12}-/;
const MS_PER_DAY = 86_400_000;

const IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".bmp",
  ".svg",
  ".avif",
  ".tif",
  ".tiff",
  ".img",
]);

const MIME_EXTENSIONS: Readonly<Record<string, string>> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/bmp": ".bmp",
  "image/svg+xml": ".svg",
  "image/avif": ".avif",
  "image/tiff": ".tiff",
};

const EXTENSION_MIME: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
};

/**
 * @description Kind of content persisted by the spill store
 * @summary `text` artifacts are written as UTF-8; `image` artifacts are written
 * as decoded binary from a base64 payload. The kind is recoverable from the
 * locator suffix so a reopened store can read an artifact without extra state.
 * @typedef SpillKind
 * @category Tools
 */
export type SpillKind = "text" | "image";

/**
 * @description Storage namespace for a spilled artifact
 * @summary Names the producing session so artifacts group under one directory.
 * It is not an access-control boundary.
 * @interface SpillOwner
 * @category Tools
 */
export interface SpillOwner {
  sessionId: string;
}

/**
 * @description Producer description for a spilled artifact
 * @summary Tool results carry their model-issued call id; session references
 * identify the captured source session instead. Descriptive only.
 * @typedef SpillSource
 * @category Tools
 */
export type SpillSource =
  | {
      kind: "tool";
      toolName: string;
      callId: string;
      label: string;
    }
  | {
      kind: "session-reference";
      sessionId: string;
      label: string;
    };

/**
 * @description One request to persist content to the spill store
 * @interface SaveSpillInput
 * @category Tools
 */
export interface SaveSpillInput {
  owner: SpillOwner;
  source?: SpillSource;
  suggestedName: string;
  content: string;
  kind?: SpillKind;
  mimeType?: string;
}

/**
 * @description Result of a successful spill save
 * @summary `locator` is an opaque model-facing handle (an absolute path for
 * this filesystem store); `bytes` is the exact stored byte length; `kind`
 * identifies text vs image; `preview` is a short, model-safe excerpt; and
 * `retrievalHint` is the guidance a consumer shows with the locator.
 * @interface SpillRef
 * @category Tools
 */
export interface SpillRef {
  locator: string;
  bytes: number;
  kind: SpillKind;
  retrievalHint: string;
  preview: string;
  mimeType?: string;
}

/**
 * @description Configurable spill-store policy
 * @interface SpillStoreConfig
 * @category Tools
 */
export interface SpillStoreConfig {
  root?: string;
  retentionDays?: number;
  previewChars?: number;
}

/**
 * @description Validated, detached spill-store configuration
 * @interface ResolvedSpillStoreConfig
 * @category Tools
 */
export interface ResolvedSpillStoreConfig {
  readonly root: string;
  readonly retentionDays: number;
  readonly previewChars: number;
}

/**
 * @description Optional collaborators for the spill store
 * @summary `clock` lets retention be evaluated against a deterministic time;
 * `startupCleanup` defaults to `true` so production reclaims expired artifacts
 * on boot, while tests can disable it and drive `cleanup()` explicitly.
 * @interface SpillStoreDependencies
 * @category Tools
 */
export interface SpillStoreDependencies {
  clock?: () => number;
  startupCleanup?: boolean;
}

/**
 * @description Line window for a retrieval read
 * @interface SpillReadOptions
 * @category Tools
 */
export interface SpillReadOptions {
  offset?: number;
  limit?: number;
}

/**
 * @description A retrieved spill artifact
 * @summary For text artifacts `content` is the selected lines joined verbatim;
 * for image artifacts `content` is the full base64 payload and `mimeType` names
 * the image media type.
 * @interface SpillRead
 * @category Tools
 */
export interface SpillRead {
  locator: string;
  kind: SpillKind;
  bytes: number;
  mimeType?: string;
  content: string;
  totalLines: number;
  offset: number;
  limit?: number;
  truncated: boolean;
}

/**
 * @description Outcome of a retention sweep
 * @interface SpillCleanupResult
 * @category Tools
 */
export interface SpillCleanupResult {
  readonly enabled: boolean;
  readonly removed: number;
  readonly prunedDirectories: number;
  readonly cutoff: number;
}

const CONFIG_KEYS: ReadonlySet<string> = new Set([
  "root",
  "retentionDays",
  "previewChars",
]);

function isErrno(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const actual = (error as { code?: unknown }).code;
  return typeof actual === "string" && actual === code;
}

/**
 * @description Encode an arbitrary string as one injective, path-safe segment
 * @summary Untrusted text (a suggested name) may contain separators, `..`,
 * absolute prefixes, or NUL. Every character outside `[A-Za-z0-9._-]` (minus
 * `~`) is escaped as `~XXXX`, and the whole-segment tokens `.`/`..` are escaped
 * too, so distinct inputs never collide and a single segment can never traverse.
 * @param {string} raw - untrusted text.
 * @returns {string} one filesystem-safe path segment.
 * @function encodeSegment
 * @category Tools
 */
export function encodeSegment(raw: string): string {
  if (raw.length === 0) return "~";
  if (raw === ".") return "~002E";
  if (raw === "..") return "~002E~002E";
  let out = "";
  for (let index = 0; index < raw.length; index += 1) {
    const code = raw.charCodeAt(index);
    const character = String.fromCharCode(code);
    out +=
      character !== "~" && /^[A-Za-z0-9._-]$/.test(character)
        ? character
        : `~${code.toString(16).toUpperCase().padStart(4, "0")}`;
  }
  return out;
}

/**
 * @description Stable per-session directory name for a session id
 * @param {string} sessionId - the owning session id.
 * @returns {string} `session-<12 hex>` derived from the session id.
 * @function spillSessionDirName
 * @category Tools
 */
export function spillSessionDirName(sessionId: string): string {
  const hash = createHash("sha256").update(sessionId).digest("hex").slice(0, 12);
  return `${SPILL_SESSION_DIR_PREFIX}${hash}`;
}

export { isPathInside };

function assertNonNegativeInteger(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new HarnessError(
      `SpillStoreConfig: ${name} (${value}) must be a non-negative integer`,
      "SpillStoreConfigurationError",
      400
    );
  }
}

/**
 * @description Resolve and validate a spill-store configuration
 * @summary Unknown keys are rejected so a stale setting never silently no-ops.
 * The root resolves to an absolute path; retention days and preview size must
 * be non-negative integers.
 * @param {SpillStoreConfig} [config] - raw configuration.
 * @returns {ResolvedSpillStoreConfig} a detached, frozen configuration.
 * @throws {HarnessError} named `SpillStoreConfigurationError` (400).
 * @function resolveSpillStoreConfig
 * @category Tools
 */
export function resolveSpillStoreConfig(
  config: SpillStoreConfig = {}
): ResolvedSpillStoreConfig {
  for (const key of Object.keys(config)) {
    if (!CONFIG_KEYS.has(key)) {
      throw new HarnessError(
        `SpillStoreConfig: unknown key "${key}" (allowed: root, retentionDays, previewChars)`,
        "SpillStoreConfigurationError",
        400
      );
    }
  }
  if (
    config.root !== undefined &&
    (typeof config.root !== "string" || config.root.length === 0)
  ) {
    throw new HarnessError(
      `SpillStoreConfig: root (${String(config.root)}) must be a non-empty string`,
      "SpillStoreConfigurationError",
      400
    );
  }
  const root =
    typeof config.root === "string" ? resolve(config.root) : resolve(DEFAULT_SPILL_ROOT);
  const retentionDays = config.retentionDays ?? DEFAULT_SPILL_RETENTION_DAYS;
  const previewChars = config.previewChars ?? DEFAULT_SPILL_PREVIEW_CHARS;
  if (typeof retentionDays !== "number") {
    throw new HarnessError(
      `SpillStoreConfig: retentionDays (${String(retentionDays)}) must be a number`,
      "SpillStoreConfigurationError",
      400
    );
  }
  if (typeof previewChars !== "number") {
    throw new HarnessError(
      `SpillStoreConfig: previewChars (${String(previewChars)}) must be a number`,
      "SpillStoreConfigurationError",
      400
    );
  }
  assertNonNegativeInteger("retentionDays", retentionDays);
  assertNonNegativeInteger("previewChars", previewChars);
  return Object.freeze({ root, retentionDays, previewChars });
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function makePreview(content: string, previewChars: number): string {
  if (previewChars <= 0) return "";
  const points = Array.from(normalizeWhitespace(content));
  if (points.length <= previewChars) return points.join("");
  return `${points.slice(0, Math.max(0, previewChars - 1)).join("")}…`;
}

function mimeFromExtension(extension: string): string | undefined {
  return EXTENSION_MIME[extension.toLowerCase()];
}

function extensionForMime(mimeType: string | undefined): string {
  if (!mimeType) return ".img";
  return MIME_EXTENSIONS[mimeType.toLowerCase()] ?? ".img";
}

function textExtension(suggestedName: string): string {
  return /\.txt$/i.test(suggestedName) ? "" : ".txt";
}

function imageExtension(mimeType: string | undefined, suggestedName: string): string {
  const extension = extensionForMime(mimeType);
  return suggestedName.toLowerCase().endsWith(extension) ? "" : extension;
}

function decodeImageContent(
  content: string,
  mimeType: string | undefined,
  suggestedName: string
): { bytes: Buffer; mimeType: string } {
  const dataUrl = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/i.exec(content);
  let mime = mimeType;
  let base64 = content;
  if (dataUrl) {
    if (!dataUrl[2]) {
      throw new HarnessError(
        "Spill image data URLs must be base64-encoded",
        "SpillStoreError",
        400
      );
    }
    mime = mime ?? dataUrl[1] ?? undefined;
    base64 = dataUrl[3];
  }
  const resolvedMime =
    mime ??
    mimeFromExtension(extname(suggestedName)) ??
    "application/octet-stream";
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0 && base64.trim().length > 0) {
    throw new HarnessError(
      "Spill image content is not valid base64",
      "SpillStoreError",
      400
    );
  }
  return { bytes, mimeType: resolvedMime };
}

function kindFromLocator(locator: string): SpillKind {
  return IMAGE_EXTENSIONS.has(extname(locator).toLowerCase())
    ? "image"
    : "text";
}

function assertSpillLocator(root: string, locator: string): string {
  if (typeof locator !== "string" || locator.trim().length === 0) {
    throw new HarnessError(
      "A spill locator is required",
      "SpillLocatorError",
      400
    );
  }
  if (locator.includes("\0")) {
    throw new HarnessError(
      "Spill locators cannot contain NUL bytes",
      "SpillLocatorError",
      400
    );
  }
  if (!isAbsolute(locator)) {
    throw new HarnessError(
      `Spill locator "${locator}" must be an absolute path`,
      "SpillLocatorError",
      400
    );
  }
  const resolvedRoot = resolve(root);
  const target = resolve(locator);
  if (!isPathInside(resolvedRoot, target)) {
    throw new HarnessError(
      `Spill locator "${locator}" escapes the spill root "${resolvedRoot}"`,
      "SpillLocatorError",
      400
    );
  }
  const parts = relative(resolvedRoot, target).split(sep);
  if (
    parts.length !== 2 ||
    !SESSION_DIR_RE.test(parts[0]) ||
    !SPILL_FILE_RE.test(parts[1])
  ) {
    throw new HarnessError(
      `Spill locator "${locator}" is not a valid spilled artifact path`,
      "SpillLocatorError",
      400
    );
  }
  return target;
}

function readWindow(
  text: string,
  offset: number,
  limit: number | undefined
): { content: string; totalLines: number; truncated: boolean } {
  const lines = text.split("\n");
  const selected = lines.slice(
    offset,
    limit === undefined ? undefined : offset + limit
  );
  const truncated =
    offset > 0 || (limit !== undefined && offset + limit < lines.length);
  return { content: selected.join("\n"), totalLines: lines.length, truncated };
}

/**
 * @description Durable filesystem store for oversized text and image tool output
 * @summary Persists full tool-result content under a private session-scoped
 * directory and returns an opaque locator plus a short preview and retrieval
 * guidance. Writes are exclusive and owner-only, the leaf name is unpredictable,
 * and the suggested name is encoded as one safe segment, so untrusted input can
 * never escape the root. Retention is configurable in days and reclaimed by an
 * explicit best-effort sweep; artifacts remain readable across store restarts
 * because the locator alone identifies the file.
 * @class SpillStore
 * @extends Service
 * @category Tools
 * @example
 * ```typescript
 * const store = new SpillStore();
 * store.initialize({}, { root: "/tmp/spill", retentionDays: 7 });
 * const ref = await store.save({
 *   owner: { sessionId: "s-1" },
 *   suggestedName: "shell.txt",
 *   content: "full output",
 * });
 * const read = await store.read(ref.locator);
 * ```
 */
@service("harness-spill-store")
export class SpillStore extends Service {
  private configValue: ResolvedSpillStoreConfig = resolveSpillStoreConfig();
  private clockRef?: () => number;
  private startupCleanup?: Promise<SpillCleanupResult>;

  constructor() {
    super();
  }

  /**
   * @description Effective, validated store configuration
   * @returns {ResolvedSpillStoreConfig} the current configuration.
   */
  get config(): ResolvedSpillStoreConfig {
    return this.configValue;
  }

  /**
   * @description Effective spill root
   * @returns {string} the absolute root directory.
   */
  get root(): string {
    return this.configValue.root;
  }

  /**
   * @description Configure the store and optionally run the retention sweep
   * @summary Applies a validated configuration and, unless `startupCleanup` is
   * explicitly disabled, launches one best-effort retention sweep without
   * delaying availability. Calling twice replaces the configuration.
   * @param {SpillStoreDependencies} [deps] - clock and startup-cleanup toggle.
   * @param {SpillStoreConfig} [config] - root, retention days, preview size.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {function(): void} a disposer that releases store state.
   * @method
   */
  initialize(
    deps: SpillStoreDependencies = {},
    config: SpillStoreConfig = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.configValue = resolveSpillStoreConfig(config);
    this.clockRef = deps.clock;
    log.info("Initialized harness spill store", {
      root: this.configValue.root,
      retentionDays: this.configValue.retentionDays,
      previewChars: this.configValue.previewChars,
    });
    if (deps.startupCleanup !== false) {
      this.startupCleanup = this.cleanup(...args).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        log.warn(`Spill retention sweep failed: ${message}`);
        return {
          enabled: this.configValue.retentionDays > 0,
          removed: 0,
          prunedDirectories: 0,
          cutoff: 0,
        };
      });
    }
    return () => this.dispose();
  }

  /**
   * @description Persist content as a new spill artifact
   * @summary Writes the full payload to a fresh, exclusive, owner-only file
   * below the owning session's directory. Text is written as UTF-8; image
   * content is decoded from base64 and written as binary. The locator is the
   * absolute file path and the suffix records the kind for later retrieval.
   * @param {SaveSpillInput} input - owner, optional source, name, and content.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<SpillRef>} locator, exact byte count, kind, preview, and hint.
   * @throws {HarnessError} when the input is invalid or the write fails.
   * @method
   */
  async save(
    input: SaveSpillInput,
    ...args: MaybeContextualArg<any>
  ): Promise<SpillRef> {
    const { log } = (await this.logCtx(args, "save", true)).for(this.save);
    const config = this.configValue;
    if (!input || typeof input.content !== "string") {
      throw new HarnessError(
        "SpillStore.save requires string content",
        "SpillStoreError",
        400
      );
    }
    const owner = input.owner?.sessionId;
    if (typeof owner !== "string" || owner.length === 0) {
      throw new HarnessError(
        "SpillStore.save requires an owner session id",
        "SpillStoreError",
        400
      );
    }
    const kind: SpillKind = input.kind === "image" ? "image" : "text";
    const suggestedName =
      typeof input.suggestedName === "string" && input.suggestedName.length > 0
        ? input.suggestedName
        : kind === "image"
          ? "image"
          : "spill";

    let payload: Buffer;
    let mimeType: string | undefined;
    let preview: string;
    let extension: string;
    if (kind === "image") {
      const decoded = decodeImageContent(
        input.content,
        input.mimeType,
        suggestedName
      );
      payload = decoded.bytes;
      mimeType = decoded.mimeType;
      preview = `[image ${mimeType}, ${payload.length} bytes]`;
      extension = imageExtension(mimeType, suggestedName);
    } else {
      payload = Buffer.from(input.content, "utf8");
      preview = makePreview(input.content, config.previewChars);
      extension = textExtension(suggestedName);
    }

    const directory = join(config.root, spillSessionDirName(owner));
    const name = `${randomBytes(6).toString("hex")}-${encodeSegment(
      suggestedName
    )}${extension}`;
    const locator = join(directory, name);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const directoryInfo = await lstat(directory);
    if (!directoryInfo.isDirectory()) {
      throw new HarnessError(
        `Spill session directory "${directory}" is not a real directory`,
        "SpillStoreError",
        500
      );
    }

    let handle;
    for (;;) {
      try {
        handle = await open(locator, "wx", 0o600);
        break;
      } catch (error: unknown) {
        if (isErrno(error, "ENOENT")) continue;
        throw new HarnessError(
          `Failed to create spill artifact under "${directory}"`,
          "SpillStoreError",
          500
        );
      }
    }
    try {
      await handle.writeFile(payload);
    } finally {
      await handle.close();
    }

    log.info("Saved spill artifact", {
      locator,
      kind,
      bytes: payload.length,
      source: input.source?.kind ?? "unspecified",
    });
    return {
      locator,
      bytes: payload.length,
      kind,
      retrievalHint: SPILL_RETRIEVAL_HINT,
      preview,
      ...(mimeType ? { mimeType } : {}),
    };
  }

  /**
   * @description Remove every spill artifact of one conversation
   * @summary Called when a conversation is deleted for good. Removes the
   * session directory below the configured root; the root and the session
   * directory must be real directories, never links, so nothing outside the
   * spill root is touched. A missing directory is a no-op.
   * @param {string} sessionId - conversation whose artifacts leave.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>}
   * @method
   */
  async deleteSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "deleteSession", true)).for(
      this.deleteSession
    );
    if (typeof sessionId !== "string" || sessionId.length === 0) return;
    const root = resolve(this.configValue.root);
    const directory = join(root, spillSessionDirName(sessionId));
    try {
      const rootInfo = await lstat(root);
      if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) return;
    } catch (error: unknown) {
      if (isErrno(error, "ENOENT")) return;
      throw error;
    }
    try {
      const info = await lstat(directory);
      if (info.isSymbolicLink() || !info.isDirectory()) return;
    } catch (error: unknown) {
      if (isErrno(error, "ENOENT")) return;
      throw error;
    }
    await rm(directory, { recursive: true, force: true });
    log.info("Removed spill artifacts of a deleted session", { sessionId });
  }

  /**
   * @description Read a spill artifact by locator
   * @summary Validates the locator against the configured root both lexically
   * and through `realpath`, rejects non-regular files (including symlinks), then
   * returns UTF-8 text (optionally line-windowed) or the full base64 image.
   * @param {string} locator - the locator returned by {@link save}.
   * @param {SpillReadOptions} [options] - zero-based line offset and limit.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<SpillRead>} the retrieved content and its accounting.
   * @throws {HarnessError} when the locator is unsafe or the artifact is missing.
   * @method
   */
  async read(
    locator: string,
    options: SpillReadOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SpillRead> {
    const { log } = (await this.logCtx(args, "read", true)).for(this.read);
    const config = this.configValue;
    const target = assertSpillLocator(config.root, locator);
    let info;
    try {
      info = await lstat(target);
    } catch (error: unknown) {
      if (isErrno(error, "ENOENT")) {
        throw new HarnessError(
          `Spill artifact "${locator}" was not found`,
          "SpillLocatorNotFoundError",
          404
        );
      }
      throw new HarnessError(
        `Failed to inspect spill artifact "${locator}": ${
          error instanceof Error ? error.message : String(error)
        }`,
        "SpillStoreError",
        500
      );
    }
    if (!info.isFile()) {
      throw new HarnessError(
        `Spill locator "${locator}" is not a regular file`,
        "SpillLocatorError",
        400
      );
    }
    const real = await realpath(target);
    if (!isPathInside(config.root, real)) {
      throw new HarnessError(
        `Spill locator "${locator}" resolves outside the spill root`,
        "SpillLocatorError",
        400
      );
    }

    const kind = kindFromLocator(target);
    if (kind === "image") {
      const buffer = await readFile(target);
      log.debug("Read spill image", { locator: target, bytes: buffer.length });
      return {
        locator: target,
        kind,
        bytes: buffer.length,
        mimeType: mimeFromExtension(extname(target)) ?? "application/octet-stream",
        content: buffer.toString("base64"),
        totalLines: 0,
        offset: 0,
        truncated: false,
      };
    }

    const text = await readFile(target, "utf8");
    const offset =
      Number.isInteger(options.offset) && (options.offset as number) >= 0
        ? (options.offset as number)
        : 0;
    const limit =
      Number.isInteger(options.limit) && (options.limit as number) > 0
        ? (options.limit as number)
        : undefined;
    const window = readWindow(text, offset, limit);
    log.debug("Read spill text", {
      locator: target,
      bytes: info.size,
      offset,
      limit,
    });
    return {
      locator: target,
      kind,
      bytes: info.size,
      content: window.content,
      totalLines: window.totalLines,
      offset,
      limit,
      truncated: window.truncated,
    };
  }

  /**
   * @description Resolve and validate a locator without reading the artifact
   * @param {string} locator - the locator to validate.
   * @returns {string} the absolute, in-root artifact path.
   * @throws {HarnessError} when the locator is missing, unsafe, or escapes.
   * @method
   */
  resolveLocator(locator: string): string {
    return assertSpillLocator(this.configValue.root, locator);
  }

  /**
   * @description Best-effort retention sweep of expired spill artifacts
   * @summary Deletes regular files whose modification time is strictly older
   * than `retentionDays`, skips symlinks and unrelated entries, and prunes empty
   * session directories. `retentionDays: 0` disables cleanup. Every filesystem
   * failure is contained so the sweep never throws.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<SpillCleanupResult>} removed file and pruned directory counts.
   * @method
   */
  async cleanup(
    ...args: MaybeContextualArg<any>
  ): Promise<SpillCleanupResult> {
    const { log } = (await this.logCtx(args, "cleanup", true)).for(
      this.cleanup
    );
    const config = this.configValue;
    const enabled = config.retentionDays > 0;
    const now = this.clockRef ? this.clockRef() : Date.now();
    const cutoff = now - config.retentionDays * MS_PER_DAY;
    if (!enabled) {
      log.info("Spill retention cleanup is disabled");
      return { enabled, removed: 0, prunedDirectories: 0, cutoff };
    }

    let removed = 0;
    let prunedDirectories = 0;
    let entries: string[];
    try {
      entries = await readdir(config.root);
    } catch (error: unknown) {
      if (!isErrno(error, "ENOENT")) {
        log.warn(
          `Spill cleanup could not read root "${
            config.root
          }": ${error instanceof Error ? error.message : String(error)}`
        );
      }
      return { enabled, removed, prunedDirectories, cutoff };
    }

    for (const name of entries) {
      if (!SESSION_DIR_RE.test(name)) continue;
      const directory = join(config.root, name);
      let directoryInfo;
      try {
        directoryInfo = await lstat(directory);
      } catch {
        continue;
      }
      if (!directoryInfo.isDirectory()) continue;

      let files: string[];
      try {
        files = await readdir(directory);
      } catch (error: unknown) {
        log.warn(
          `Spill cleanup could not read "${directory}": ${
            error instanceof Error ? error.message : String(error)
          }`
        );
        continue;
      }

      let remaining = 0;
      for (const file of files) {
        const path = join(directory, file);
        let fileInfo;
        try {
          fileInfo = await lstat(path);
        } catch {
          continue;
        }
        if (!fileInfo.isFile()) {
          remaining += 1;
          continue;
        }
        if (fileInfo.mtimeMs >= cutoff) {
          remaining += 1;
          continue;
        }
        try {
          await unlink(path);
          removed += 1;
        } catch (error: unknown) {
          if (!isErrno(error, "ENOENT")) {
            remaining += 1;
            log.warn(
              `Spill cleanup could not delete "${path}": ${
                error instanceof Error ? error.message : String(error)
              }`
            );
          }
        }
      }

      if (remaining === 0) {
        try {
          await rmdir(directory);
          prunedDirectories += 1;
        } catch (error: unknown) {
          if (!isErrno(error, "ENOENT") && !isErrno(error, "ENOTEMPTY")) {
            log.warn(
              `Spill cleanup could not prune "${directory}": ${
                error instanceof Error ? error.message : String(error)
              }`
            );
          }
        }
      }
    }

    log.info("Completed spill retention sweep", {
      removed,
      prunedDirectories,
      cutoff,
    });
    return { enabled, removed, prunedDirectories, cutoff };
  }

  /**
   * @description Release the in-flight startup sweep reference
   * @returns {void}
   * @method
   */
  dispose(): void {
    this.startupCleanup = undefined;
    this.clockRef = undefined;
  }
}
