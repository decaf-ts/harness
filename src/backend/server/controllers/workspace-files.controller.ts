import "reflect-metadata";
import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { Service } from "@decaf-ts/for-nest";
import { HarnessError } from "../../../shared/errors";
import { WorkspaceFiles } from "../../core/workspace/WorkspaceFiles";

/**
 * @description Minimal response writer used to set raw preview headers.
 * @summary Avoids a direct Express/Nest response dependency so the controller
 * can be unit-tested with a header-recording stub.
 * @interface HeaderWriter
 * @category Workspaces
 */
interface HeaderWriter {
  setHeader(name: string, value: string | number): void;
}

/**
 * @description Image extension to media-type mapping for raw previews.
 * @summary Keys are lowercase extensions without the leading dot; unknown
 * extensions fall back to `application/octet-stream`.
 * @const {Record<string, string>} IMAGE_TYPES
 * @category Workspaces
 */
const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  ico: "image/x-icon",
  avif: "image/avif",
};

function imageMediaTypeFor(path: string): string | undefined {
  const extension = (path.split(".").pop() ?? "").toLowerCase();
  return IMAGE_TYPES[extension];
}

function sanitizeFilename(path: string): string {
  const base = path.split("/").pop() ?? "file";
  const sanitized = base.replace(/[^A-Za-z0-9._-]/g, "_");
  return sanitized.length > 0 ? sanitized : "file";
}

function inlineDisposition(filename: string): string {
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `inline; filename="${filename}"; filename*=UTF-8''${encoded}`;
}

function optionalInteger(value: unknown, field: string): number | undefined {
  if (value === undefined || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    throw new HarnessError(
      `The ${field} query parameter must be an integer`,
      "ValidationError",
      400
    );
  }
  return parsed;
}

/**
 * @description Read-only REST surface for workspace file browsing.
 * @summary Mounted under `/workspaces/:workspaceId/files`; lists directory
 * entries, reads bounded text windows, serves raw bytes for image previews, and
 * returns path metadata for the tree/preview UI. Paths are resolved and guarded
 * by {@link WorkspaceFiles} against escaping the workspace root.
 * @class WorkspaceFilesController
 * @category Workspaces
 */
@Controller("workspaces")
export class WorkspaceFilesController {
  constructor(
    @Service("harness-workspace-files")
    private readonly files: WorkspaceFiles
  ) {}

  /**
   * @description Read a bounded text window of one workspace file.
   */
  @Get(":workspaceId/files/read")
  read(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: string = ".",
    @Query("offset") offset?: string,
    @Query("limit") limit?: string
  ) {
    return this.files.read(workspaceId, path, {
      offset: optionalInteger(offset, "offset"),
      limit: optionalInteger(limit, "limit"),
    });
  }

  /**
   * @description List workspace directory entries to a bounded depth.
   */
  @Get(":workspaceId/files/list")
  list(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: string = ".",
    @Query("depth") depth?: string
  ) {
    return this.files.list(
      workspaceId,
      path,
      optionalInteger(depth, "depth")
    );
  }

  /**
   * @description Stream the raw bytes of one image workspace file.
   * @summary Reads the file through {@link WorkspaceFiles.raw} within the
   * configured byte limit, sets the inferred content type, length, `nosniff`,
   * and inline disposition headers, and returns the bytes as a stream.
   * @param {string} workspaceId - the workspace id.
   * @param {string} path - workspace-relative file path.
   * @param {HeaderWriter} response - response writer for preview headers.
   * @returns {Promise<StreamableFile>} the raw file bytes.
   * @throws {HarnessError} when the path escapes the workspace, is not a file,
   * or exceeds the preview byte limit.
   */
  @Get(":workspaceId/files/raw")
  async raw(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: string = ".",
    @Res({ passthrough: true }) response: HeaderWriter
  ): Promise<StreamableFile> {
    const mediaType = imageMediaTypeFor(path);
    if (!mediaType) {
      throw new HarnessError(
        "Only raster image previews are served from the raw workspace endpoint",
        "UnsupportedMediaType",
        415
      );
    }
    const file = await this.files.raw(workspaceId, path);
    const resolvedMediaType = imageMediaTypeFor(file.path);
    if (!resolvedMediaType) {
      throw new HarnessError(
        "Only raster image previews are served from the raw workspace endpoint",
        "UnsupportedMediaType",
        415
      );
    }
    response.setHeader("Content-Type", resolvedMediaType);
    response.setHeader("Content-Length", file.size);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader(
      "Content-Disposition",
      inlineDisposition(sanitizeFilename(file.path))
    );
    response.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    response.setHeader("Cache-Control", "no-store");
    return new StreamableFile(file.bytes);
  }

  /**
   * @description Read metadata for one workspace path.
   */
  @Get(":workspaceId/files/meta")
  meta(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: string = "."
  ) {
    return this.files.meta(workspaceId, path);
  }
}
