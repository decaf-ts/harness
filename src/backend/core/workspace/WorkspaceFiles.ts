import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  FileSystemService,
} from "../tools/FileSystemService";
import { HarnessError } from "../../../shared/errors";
import { withHarnessContext } from "../context";
import type { WorkspaceRegistry } from "./WorkspaceRegistry";
import type {
  WorkspaceDirectoryResult,
  WorkspaceFileMeta,
  WorkspaceFileRange,
  WorkspaceFileText,
  WorkspaceFilesConfig,
} from "./types";

/**
 * @description Workspace-scoped file browsing service
 * @summary Resolves each workspace id to its registered root and exposes
 * bounded text reads, directory listings, raw byte reads for image previews,
 * and path metadata through a per-call {@link FileSystemService}.
 * @class WorkspaceFiles
 * @extends Service
 * @category Workspaces
 */
@service("harness-workspace-files")
export class WorkspaceFiles extends Service {
  private registry?: WorkspaceRegistry;
  private config: WorkspaceFilesConfig = {};

  constructor() {
    super();
  }

  initialize(
    registry: WorkspaceRegistry,
    config: WorkspaceFilesConfig = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.registry = registry;
    log.debug("Initialized workspace file service");
    this.config = { ...this.config, ...config };
    return () => {
      this.registry = undefined;
      this.config = {};
    };
  }

  async read(
    workspaceId: string,
    path: string,
    range: WorkspaceFileRange = {},
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFileText> {
    const { log } = this.logCtx(withHarnessContext(args), this.read);
    const service = await this.serviceFor(workspaceId);
    const requestedOffset =
      range.offset === undefined ? 0 : Math.max(0, range.offset - 1);
    const result = await service.read(path, {
      offset: requestedOffset,
      limit: range.limit,
    });
    const pageLines = result.lines.map((line) => line.text);
    const trailingFinalLine =
      !result.truncatedByBytes &&
      result.text.endsWith("\n") &&
      result.totalLines > 0;
    const totalLines = trailingFinalLine
      ? result.totalLines - 1
      : result.totalLines;
    const lastSelected = result.offset + pageLines.length;
    if (
      trailingFinalLine &&
      pageLines.length > 0 &&
      lastSelected === result.totalLines
    ) {
      pageLines.pop();
    }
    const lines = pageLines.length;
    const lastLine = result.offset + lines;
    log.debug(`Read workspace "${workspaceId}" file "${result.relativePath}"`);
    return {
      path: result.relativePath,
      offset: result.offset + 1,
      limit: lines,
      lines,
      text: pageLines.join("\n"),
      eof: lastLine >= totalLines,
      truncated: result.truncated,
      totalLines,
      totalBytes: result.totalBytes,
    };
  }

  async list(
    workspaceId: string,
    path: string = ".",
    depth: number = 1,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceDirectoryResult> {
    const { log } = this.logCtx(withHarnessContext(args), this.list);
    const service = await this.serviceFor(workspaceId);
    const result = await service.list(path, { depth });
    log.debug(
      `Listed workspace "${workspaceId}" directory "${result.relativePath}"`
    );
    return {
      path: result.relativePath,
      depth: result.depth,
      entries: result.entries.map((entry) => ({
        name: entry.name,
        path: entry.relativePath,
        type: entry.type,
      })),
      truncated: result.truncated,
    };
  }

  /**
   * @description Read raw bytes of one workspace file for binary previews.
   * @summary Resolves the workspace root, reads the file up to the configured
   * `maxReadBytes` limit through {@link FileSystemService.readBytes}, and
   * returns a forward-slash relative path, bytes buffer, and byte size.
   * @param {string} workspaceId - the workspace id.
   * @param {string} path - workspace-relative file path.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context arguments.
   * @returns {Promise<Object>} `{ path, bytes, size }` for the file.
   * @throws {HarnessError} when the workspace is unknown or the path is invalid,
   * not a file, too large, or unreadable.
   * @method
   */
  async raw(
    workspaceId: string,
    path: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ path: string; bytes: Buffer; size: number }> {
    const { log } = this.logCtx(withHarnessContext(args), this.raw);
    const service = await this.serviceFor(workspaceId);
    const result = await service.readBytes(path, { maxBytes: this.config.maxReadBytes });
    log.debug(`Read raw workspace "${workspaceId}" file "${result.relativePath}"`);
    return {
      path: result.relativePath.split("\\").join("/"),
      bytes: result.bytes,
      size: result.size,
    };
  }

  async meta(
    workspaceId: string,
    path: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFileMeta> {
    const { log } = this.logCtx(withHarnessContext(args), this.meta);
    const service = await this.serviceFor(workspaceId);
    const result = await service.meta(path);
    log.debug(`Read workspace "${workspaceId}" metadata for "${result.relativePath}"`);
    return {
      path: result.relativePath,
      type: result.type,
      size: result.size,
      mtimeMs: result.mtimeMs,
    };
  }

  private async serviceFor(workspaceId: string): Promise<FileSystemService> {
    if (!this.registry) {
      throw new HarnessError(
        "The workspace file service is not initialized",
        "WorkspaceFilesError",
        500
      );
    }
    const workspaceRoot = await this.registry.requireRoot(workspaceId);
    return new FileSystemService({
      workspaceRoot,
      ...this.config,
    });
  }
}
