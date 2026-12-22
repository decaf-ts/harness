import "reflect-metadata";
import { constants as fsConstants } from "node:fs";
import { open, readlink, realpath, stat, type FileHandle } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { Readable } from "node:stream";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type {
  FileOpenAction,
  FileOpenRequest,
  FileOpenResult,
  WorkspaceFileOpenRequest,
} from "../../shared/contracts";
import { FilesEnvironment } from "../../shared/config";
import {
  asFilesError,
  FilesDisabledError,
  FilesOpenError,
  FilesTooLargeError,
  FilesValidationError,
} from "../../shared/errors";
import {
  decideLocalOnlyAccess,
  insideRoot,
  launchDetached,
  openCommandFor,
  resolveOpenTarget,
  validateWorkspaceRelativePath,
  type FileOpenLauncher,
} from "../open";
import { resolveRegisteredWorkspaceRoot } from "../workspace-root";
import { FileSearchService } from "./FileSearchService";

/**
 * @description Open file stream ready to be served as an attachment
 * @summary Returned by {@link FileOpenService.download}. `relative` is the
 * workspace-relative path with `/` separators and `stream` reads the opened
 * file handle, closing it when the stream ends.
 * @interface FileDownload
 * @memberOf module:harness-files
 */
export interface FileDownload {
  /** Canonical absolute path of the file (never sent to the client). */
  readonly path: string;
  /** Workspace-relative path of the file with `/` separators. */
  readonly relative: string;
  /** Size in bytes read from the opened file handle. */
  readonly size: number;
  /** Read stream of the opened file. */
  readonly stream: Readable;
}

/**
 * @description Injectable seams around the handle proof of {@link FileOpenService.download}
 * @summary Hooks called after the file descriptor opens and after the first
 * canonical path resolution, plus an override for reading the canonical path
 * of the open descriptor (`null` selects the no-`/proc` fallback). Production
 * leaves them unset; tests and embedders use them to swap paths without timing.
 * @interface FileDownloadSeams
 * @memberOf module:harness-files
 */
export interface FileDownloadSeams {
  /** Invoked after the file descriptor opens, before its proof (test seam). */
  readonly afterOpen?: (handle: FileHandle) => void | Promise<void>;
  /** Invoked after the first canonical path resolution, before its stat (test seam). */
  readonly afterResolution?: () => void | Promise<void>;
  /** Reads the canonical path of an open descriptor; `null` means `/proc` is unavailable. */
  readonly openedPath?: (fd: number) => Promise<string | null>;
}

export interface FileOpenServiceOptions {
  readonly platform?: NodeJS.Platform;
  readonly dryRun?: boolean;
  readonly launch?: FileOpenLauncher;
  /** Optional seams around the download proof used by tests and embedders. */
  readonly downloadSeams?: FileDownloadSeams;
}

function isAction(value: unknown): value is FileOpenAction {
  return value === "open" || value === "reveal";
}

function errnoCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

/**
 * @description Read the kernel path of an open descriptor on Linux.
 * @summary Reads `/proc/self/fd/<fd>`; returns `null` when `/proc` is absent
 * (not Linux, or procfs not mounted) so the caller falls back to the dual path
 * resolution check. A deleted file still resolves with the ` (deleted)` suffix.
 * @param {number} fd - open file descriptor number.
 * @returns {Promise<string | null>} canonical opened path, or `null` without `/proc`.
 * @function defaultOpenedFilePath
 * @memberOf module:harness-files
 */
async function defaultOpenedFilePath(fd: number): Promise<string | null> {
  if (process.platform !== "linux") return null;
  try {
    return await readlink(`/proc/self/fd/${fd}`);
  } catch (error: unknown) {
    const code = errnoCode(error);
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw new FilesOpenError(
      "FILES_OPEN_FORBIDDEN",
      "The opened file cannot be verified"
    );
  }
}

/**
 * @description Validate a workspace-scoped open body
 * @summary Accepts exactly `{ workspaceId, path, action? }` with non-empty
 * string ids, a validated workspace-relative path and an `open` or `reveal`
 * action; every other key or shape is a 400 `FILES_OPEN_INVALID_PATH`.
 * @param {unknown} input - raw request body that carries `workspaceId`.
 * @returns {WorkspaceFileOpenRequest} the validated request.
 * @throws {FilesOpenError} with reason `FILES_OPEN_INVALID_PATH` (400).
 * @function validateWorkspaceOpenBody
 * @memberOf module:harness-files
 */
export function validateWorkspaceOpenBody(
  input: unknown
): Required<WorkspaceFileOpenRequest> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new FilesOpenError(
      "FILES_OPEN_INVALID_PATH",
      "The open request must be a JSON object with workspaceId, path and action"
    );
  }
  const record = input as Record<string, unknown>;
  const extra = Object.keys(record).filter(
    (key) => key !== "workspaceId" && key !== "path" && key !== "action"
  );
  if (extra.length) {
    throw new FilesOpenError(
      "FILES_OPEN_INVALID_PATH",
      `The open request accepts only workspaceId, path and action (unexpected: ${extra.join(
        ", "
      )})`
    );
  }
  if (
    typeof record["workspaceId"] !== "string" ||
    record["workspaceId"].trim().length === 0
  ) {
    throw new FilesOpenError(
      "FILES_OPEN_INVALID_PATH",
      "The open request requires a non-empty workspaceId string"
    );
  }
  const path = validateWorkspaceRelativePath(record["path"]);
  const action = record["action"] ?? "open";
  if (!isAction(action)) {
    throw new FilesOpenError(
      "FILES_OPEN_INVALID_PATH",
      `Unknown open action "${String(action)}"`
    );
  }
  return {
    workspaceId: record["workspaceId"],
    path,
    action,
  };
}

function isWorkspaceOpenRequest(
  request: unknown
): request is Partial<WorkspaceFileOpenRequest> & Record<string, unknown> {
  return (
    typeof request === "object" &&
    request !== null &&
    !Array.isArray(request) &&
    Object.hasOwn(request, "workspaceId")
  );
}

function envFlag(value: unknown): boolean {
  if (value === true || value === 1) return true;
  if (typeof value === "string") {
    return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
  }
  return false;
}

function envDisabled(value: unknown): boolean {
  if (value === false) return true;
  if (typeof value === "string") {
    return ["0", "false", "no", "off"].includes(value.trim().toLowerCase());
  }
  return false;
}

@service("harness-files-open")
export class FileOpenService extends Service {
  private options: FileOpenServiceOptions = {};

  constructor() {
    super();
  }

  configure(options: FileOpenServiceOptions): FileOpenService {
    this.options = { ...this.options, ...options };
    return this;
  }

  reset(): FileOpenService {
    this.options = {};
    return this;
  }

  /**
   * @description Open or reveal one workspace path
   * @summary Without `workspaceId` keeps the original contract: resolves the
   * path under the configured workspace root and replies with the canonical
   * path. With `workspaceId` (accepted only from a loopback peer, checked
   * before any lookup) the body is exactly `{ workspaceId, path, action? }`,
   * the path passes {@link validateWorkspaceRelativePath} before resolution,
   * the workspace root comes from `harness-workspace-registry` (`requireRoot`),
   * realpath confinement runs through {@link resolveOpenTarget}, and the reply
   * path is workspace-relative. When launching, the canonical target is
   * re-resolved right before the spawn and a changed target is refused with
   * 403; the external opener still opens by path afterwards.
   * @param {FileOpenRequest | WorkspaceFileOpenRequest} request - the open request body.
   * @param {string} [remoteAddress] - peer socket address used for the loopback rule.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<FileOpenResult>} the open receipt with the path, action and dryRun flag.
   * @throws {FilesDisabledError} (403) when open-path is disabled.
   * @throws {FilesOpenError} (400) invalid body or path, (403) non-loopback or escape, (404) missing, (502) launch failure.
   * @throws {WorkspaceError} (404) when the workspace is unknown.
   */
  async open(
    request: FileOpenRequest | WorkspaceFileOpenRequest,
    remoteAddress?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<FileOpenResult> {
    const { log } = this.logCtx(args, this.open);
    const config = FilesEnvironment.files.open;
    if (config !== undefined && envDisabled(config.enabled)) {
      throw new FilesDisabledError("files open-path is disabled");
    }
    if (request === undefined || request === null) {
      throw new FilesOpenError(
        "FILES_OPEN_INVALID_PATH",
        "An open request requires a path"
      );
    }
    let workspaceMode = false;
    let workspaceId = "";
    let requestedPath: unknown;
    let action: unknown;
    if (isWorkspaceOpenRequest(request)) {
      workspaceMode = true;
      const access = decideLocalOnlyAccess(remoteAddress);
      if (!access.allowed) {
        throw new FilesOpenError(
          "FILES_OPEN_FORBIDDEN",
          access.reason ?? "Opening files is only allowed from the local machine"
        );
      }
      const validated = validateWorkspaceOpenBody(request);
      workspaceId = validated.workspaceId;
      requestedPath = validated.path;
      action = validated.action;
    } else {
      requestedPath = (request as FileOpenRequest).path;
      action = (request as FileOpenRequest).action ?? "open";
      if (!isAction(action)) {
        throw new FilesOpenError(
          "FILES_OPEN_INVALID_PATH",
          `Unknown open action "${String(action)}"`
        );
      }
    }
    const root = workspaceMode
      ? await resolveRegisteredWorkspaceRoot(workspaceId)
      : this.workspace(...args);
    let target = await resolveOpenTarget(root, requestedPath as string);
    const platform = this.options.platform ?? process.platform;
    const dryRun =
      this.options.dryRun ??
      (config !== undefined && envFlag(config.dryRun));
    if (!dryRun) {
      // Re-check immediately before the launch so a link swapped after the first
      // check is refused instead of handed to the external opener.
      const confirmed = await resolveOpenTarget(root, requestedPath as string);
      if (confirmed.path !== target.path || confirmed.kind !== target.kind) {
        throw new FilesOpenError(
          "FILES_OPEN_FORBIDDEN",
          "The open target changed before launch"
        );
      }
      target = confirmed;
      const command = openCommandFor(
        platform,
        action as FileOpenAction,
        target.path
      );
      try {
        await (this.options.launch ?? launchDetached)(
          command.command,
          command.args
        );
      } catch (error: unknown) {
        throw new FilesOpenError(
          "FILES_OPEN_FAILED",
          `Failed to open ${target.path}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
    const replyPath = workspaceMode
      ? relative(root, target.path).split(sep).join("/")
      : target.path;
    log.info("Opened workspace path", {
      action,
      kind: target.kind,
      dryRun,
      workspace: workspaceMode,
    });
    return {
      opened: true,
      path: replyPath,
      action: action as FileOpenAction,
      dryRun,
    };
  }

  /**
   * @description Open one workspace file for a streamed attachment download
   * @summary Resolves the workspace root through
   * `harness-workspace-registry` (`requireRoot`), checks the lexical escape
   * with 403, resolves a link (403 when it leaves the workspace) and opens the
   * target with `O_NOFOLLOW | O_NONBLOCK` before reading anything. It then requires a regular, non-deleted file and proves
   * the opened handle itself: on Linux it reads `/proc/self/fd/<fd>` after the
   * open and requires that canonical path to be inside the fresh canonical
   * root and match the handle's `dev` and `ino` on a fresh `stat`; without
   * `/proc` it runs the canonical resolution twice and refuses any difference.
   * A swapped parent or final link refuses with 403 and no bytes. Only then it
   * reads the size, refuses a file above `files.download.maxBytes` with a 413
   * {@link FilesTooLargeError}, and returns the stream that owns the closed
   * handle when it ends.
   * @param {string} workspaceId - registered workspace id.
   * @param {string} path - workspace-relative path of the file.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<FileDownload>} canonical path, workspace-relative path, size and stream.
   * @throws {WorkspaceError} (404) when the workspace is unknown.
   * @throws {FilesOpenError} (403) escape, (404) missing, (400) invalid path.
   * @throws {FilesValidationError} (400) when the path names a directory.
   * @throws {FilesTooLargeError} (413) when the file exceeds `files.download.maxBytes`.
   */
  async download(
    workspaceId: string,
    path: string,
    ...args: MaybeContextualArg<any>
  ): Promise<FileDownload> {
    const { log } = this.logCtx(args, this.download);
    const root = await resolveRegisteredWorkspaceRoot(workspaceId);
    if (typeof path !== "string" || path.length === 0) {
      throw new FilesOpenError(
        "FILES_OPEN_INVALID_PATH",
        "An open request requires a non-empty workspace path"
      );
    }
    if (isAbsolute(path)) {
      throw new FilesOpenError(
        "FILES_OPEN_INVALID_PATH",
        "An open request path must be workspace-relative"
      );
    }
    const lexicalRoot = resolve(root);
    const lexical = resolve(lexicalRoot, path);
    if (!insideRoot(lexicalRoot, lexical)) {
      throw new FilesOpenError(
        "FILES_OPEN_FORBIDDEN",
        "The open request path escapes the workspace"
      );
    }
    const maxBytes = FilesEnvironment.files.download.maxBytes;
    const flags =
      fsConstants.O_RDONLY |
      (fsConstants.O_NOFOLLOW ?? 0) |
      (fsConstants.O_NONBLOCK ?? 0);
    // A link to a file inside the workspace is served;
    // the proof below still runs on the opened handle.
    const target = await realpath(lexical).catch(() => lexical);
    if (target !== lexical) {
      const realRoot = await realpath(lexicalRoot).catch(() => lexicalRoot);
      if (!insideRoot(realRoot, target)) {
        throw new FilesOpenError(
          "FILES_OPEN_FORBIDDEN",
          "The download path escapes the workspace through a link"
        );
      }
    }
    let handle: FileHandle;
    try {
      handle = await open(target, flags);
    } catch (error: unknown) {
      const code = errnoCode(error);
      if (code === "ELOOP" || code === "EMLINK") {
        throw new FilesOpenError(
          "FILES_OPEN_FORBIDDEN",
          "The download path escapes the workspace through a link"
        );
      }
      if (code === "EACCES" || code === "EPERM") {
        throw new FilesOpenError(
          "FILES_OPEN_FORBIDDEN",
          `The download path is not accessible: ${path}`
        );
      }
      throw new FilesOpenError(
        "FILES_OPEN_NOT_FOUND",
        `The download path does not exist: ${path}`
      );
    }
    let canonicalRoot: string;
    let canonical: string;
    let size: number;
    try {
      const info = await handle.stat();
      if (!info.isFile()) {
        throw new FilesValidationError(
          "The download path must name a file"
        );
      }
      if (info.nlink === 0) {
        throw new FilesOpenError(
          "FILES_OPEN_FORBIDDEN",
          "The download path was deleted while it was being opened"
        );
      }
      await this.options.downloadSeams?.afterOpen?.(handle);
      try {
        canonicalRoot = await realpath(lexicalRoot);
      } catch {
        throw new FilesOpenError(
          "FILES_OPEN_FORBIDDEN",
          "The download path changed while it was being opened"
        );
      }
      const hooks = this.options.downloadSeams;
      const openedPath = hooks?.openedPath
        ? await hooks.openedPath(handle.fd)
        : await defaultOpenedFilePath(handle.fd);
      if (openedPath !== null) {
        // The descriptor itself is the proof: read the kernel path of the open
        // handle after the open, not a path that can be resolved again.
        if (
          openedPath.length === 0 ||
          !isAbsolute(openedPath) ||
          openedPath.endsWith(" (deleted)")
        ) {
          throw new FilesOpenError(
            "FILES_OPEN_FORBIDDEN",
            "The opened file is not a live path inside the workspace"
          );
        }
        if (!insideRoot(canonicalRoot, openedPath)) {
          throw new FilesOpenError(
            "FILES_OPEN_FORBIDDEN",
            "The opened file is outside the workspace"
          );
        }
        const fresh = await stat(openedPath).catch(() => undefined);
        if (
          !fresh ||
          !fresh.isFile() ||
          fresh.dev !== info.dev ||
          fresh.ino !== info.ino
        ) {
          throw new FilesOpenError(
            "FILES_OPEN_FORBIDDEN",
            "The opened file changed while it was being verified"
          );
        }
        canonical = openedPath;
      } else {
        // No /proc: keep the previous realpath + stat + dev/ino check and run
        // the identical resolution a second time; any difference refuses.
        const resolveOnce = async (
          afterResolution?: () => void | Promise<void>
        ): Promise<{ root: string; target: string; dev: number; ino: number }> => {
          let root: string;
          let target: string;
          try {
            root = await realpath(lexicalRoot);
            target = await realpath(lexical);
          } catch {
            throw new FilesOpenError(
              "FILES_OPEN_FORBIDDEN",
              "The download path changed while it was being opened"
            );
          }
          await afterResolution?.();
          if (!insideRoot(root, target)) {
            throw new FilesOpenError(
              "FILES_OPEN_FORBIDDEN",
              "The download path escapes the workspace through a link"
            );
          }
          const fresh = await stat(target).catch(() => undefined);
          if (
            !fresh ||
            !fresh.isFile() ||
            fresh.dev !== info.dev ||
            fresh.ino !== info.ino
          ) {
            throw new FilesOpenError(
              "FILES_OPEN_FORBIDDEN",
              "The download path changed while it was being opened"
            );
          }
          return { root, target, dev: fresh.dev, ino: fresh.ino };
        };
        const first = await resolveOnce(hooks?.afterResolution);
        const second = await resolveOnce();
        if (
          first.root !== second.root ||
          first.target !== second.target ||
          first.dev !== second.dev ||
          first.ino !== second.ino
        ) {
          throw new FilesOpenError(
            "FILES_OPEN_FORBIDDEN",
            "The download path changed between verification passes"
          );
        }
        canonicalRoot = first.root;
        canonical = first.target;
      }
      if (info.size > maxBytes) {
        throw new FilesTooLargeError(
          `The file exceeds the download limit of ${maxBytes} bytes`
        );
      }
      size = info.size;
    } catch (error: unknown) {
      await handle.close().catch(() => undefined);
      throw error;
    }
    const stream = handle.createReadStream({ autoClose: true });
    // Named as asked: a link downloads under its own name.
    const relativePath = relative(lexicalRoot, lexical).split(sep).join("/");
    log.info("Opened workspace file for download", {
      workspaceId,
      size,
    });
    return {
      path: canonical,
      relative: relativePath,
      size,
      stream,
    };
  }

  private workspace(...args: MaybeContextualArg<any>): string {
    try {
      return Service.get<FileSearchService>("harness-files-search").workspace(
        ...args
      );
    } catch (error: unknown) {
      throw asFilesError(
        error,
        "files open-path requires the files search workspace",
        "FilesOpenError"
      );
    }
  }
}
