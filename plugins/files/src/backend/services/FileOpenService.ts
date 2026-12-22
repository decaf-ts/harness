import "reflect-metadata";
import { open, type FileHandle } from "node:fs/promises";
import { relative, sep } from "node:path";
import type { Readable } from "node:stream";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type {
  FileOpenAction,
  FileOpenRequest,
  FileOpenResult,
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
  launchDetached,
  openCommandFor,
  resolveOpenTarget,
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

export interface FileOpenServiceOptions {
  readonly platform?: NodeJS.Platform;
  readonly dryRun?: boolean;
  readonly launch?: FileOpenLauncher;
}

function isAction(value: unknown): value is FileOpenAction {
  return value === "open" || value === "reveal";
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

  async open(
    request: FileOpenRequest,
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
    const action = request.action ?? "open";
    if (!isAction(action)) {
      throw new FilesOpenError(
        "FILES_OPEN_INVALID_PATH",
        `Unknown open action "${String(action)}"`
      );
    }
    const target = await resolveOpenTarget(
      this.workspace(...args),
      request.path
    );
    const platform = this.options.platform ?? process.platform;
    const command = openCommandFor(platform, action, target.path);
    const dryRun =
      this.options.dryRun ??
      (config !== undefined && envFlag(config.dryRun));
    if (!dryRun) {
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
    log.info("Opened workspace path", {
      action,
      kind: target.kind,
      dryRun,
    });
    return {
      opened: true,
      path: target.path,
      action,
      dryRun,
    };
  }

  /**
   * @description Open one workspace file for a streamed attachment download
   * @summary Resolves the workspace root through
   * `harness-workspace-registry` (`requireRoot`), confines the workspace-relative
   * path with {@link resolveOpenTarget} (lexical and realpath check), refuses a
   * directory with a 400 {@link FilesValidationError}, opens the file, reads
   * the size from the opened handle and refuses a file above
   * `files.download.maxBytes` with a 413 {@link FilesTooLargeError}. The
   * returned stream owns the closed handle when it ends.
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
    const target = await resolveOpenTarget(root, path);
    if (target.kind === "directory") {
      throw new FilesValidationError(
        "The download path must name a file"
      );
    }
    const maxBytes = FilesEnvironment.files.download.maxBytes;
    let handle: FileHandle;
    try {
      handle = await open(target.path, "r");
    } catch {
      throw new FilesOpenError(
        "FILES_OPEN_NOT_FOUND",
        `The download path does not exist: ${path}`
      );
    }
    let size: number;
    try {
      const info = await handle.stat();
      if (!info.isFile()) {
        throw new FilesValidationError(
          "The download path must name a file"
        );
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
    const relativePath = relative(root, target.path).split(sep).join("/");
    log.info("Opened workspace file for download", {
      workspaceId,
      size,
    });
    return {
      path: target.path,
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
