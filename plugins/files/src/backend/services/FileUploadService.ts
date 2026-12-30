import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { link, mkdir, open, rename, unlink } from "node:fs/promises";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  FilesConflictError,
  FilesTooLargeError,
  FilesValidationError,
} from "../../shared/errors";
import {
  WORKSPACE_FILES_UPLOAD_MAX_BYTES,
  type WorkspaceFilesUploadResult,
} from "../../shared/workspace-files";
import {
  confinedError,
  errnoCode,
  relativeSegments,
  withFolder,
  type ConfinedSeams,
} from "../confined-files";
import { resolveRegisteredWorkspaceRoot } from "../workspace-root";

/** Test seams of {@link FileUploadService}. */
export interface FileUploadSeams extends ConfinedSeams {
  /** Smaller size limit for tests. */
  readonly maxBytes?: number;
}

/**
 * @description Write one uploaded file whole or not at all
 * @summary Registered as `harness-files-upload`. Bytes stream to a temporary
 * sibling inside the proved folder; missing folders of the path are created, so
 * a folder upload keeps its structure.
 * @class FileUploadService
 * @extends Service
 * @category Plugins
 */
@service("harness-files-upload")
export class FileUploadService extends Service {
  private seams: FileUploadSeams = {};

  constructor() {
    super();
  }

  /**
   * @description Set the test seams
   * @param {FileUploadSeams} [seams] - empty to clear them.
   * @returns {FileUploadService} this service.
   */
  configure(seams: FileUploadSeams = {}): FileUploadService {
    this.seams = seams;
    return this;
  }

  /**
   * @description Store one uploaded file
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative target, without empty segments.
   * @param {unknown} replace - `"false"` refuses an existing name; absent or `"true"` replaces it.
   * @param {AsyncIterable<Buffer>} chunks - the bytes.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<WorkspaceFilesUploadResult>} path and size written.
   * @throws {FilesValidationError} (400) bad path or flag.
   * @throws {FilesForbiddenError} (403) the path leaves the workspace.
   * @throws {FilesConflictError} (409) the name exists and `replace` is `"false"`.
   * @throws {FilesTooLargeError} (413) more than 134217728 bytes.
   */
  async upload(
    workspaceId: string,
    path: unknown,
    replace: unknown,
    chunks: AsyncIterable<Buffer>,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesUploadResult> {
    const { log } = (await this.logCtx(args, "upload", true)).for(this.upload);
    const segments = relativeSegments(path);
    const shown = segments.join("/");
    if (!segments.length || shown !== path) {
      throw new FilesValidationError("The path must name a file, without empty segments");
    }
    if (replace !== undefined && replace !== "true" && replace !== "false") {
      throw new FilesValidationError("replace is true or false");
    }
    const root = await resolveRegisteredWorkspaceRoot(workspaceId);
    const name = segments.pop() as string;
    // One level at a time, each inside its proved parent.
    for (let depth = 0; depth < segments.length; depth++) {
      await withFolder(
        root,
        segments.slice(0, depth),
        (folder) =>
          mkdir(folder.at(segments[depth])).catch((error: unknown) => {
            if (errnoCode(error) !== "EEXIST") throw error;
          }),
        this.seams
      );
    }
    const exists = () => new FilesConflictError(`Already exists: ${shown}`);
    const limit = this.seams.maxBytes ?? WORKSPACE_FILES_UPLOAD_MAX_BYTES;
    const size = await withFolder(
      root,
      segments,
      async (folder) => {
        const temporary = folder.at(`.dcf-upload-${randomUUID()}.tmp`);
        try {
          const out = await open(
            temporary,
            fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL
          );
          let written = 0;
          try {
            for await (const chunk of chunks) {
              written += chunk.length;
              if (written > limit) {
                throw new FilesTooLargeError(`The file exceeds ${limit} bytes`);
              }
              await out.writeFile(chunk);
            }
          } finally {
            await out.close();
          }
          // An upload replaces; `link` fails on an existing name by itself.
          if (replace !== "false") await rename(temporary, folder.at(name));
          else {
            await link(temporary, folder.at(name)).catch((error: unknown) => {
              throw errnoCode(error) === "EEXIST" ? exists() : error;
            });
          }
          return written;
        } catch (error: unknown) {
          throw confinedError(error, shown);
        } finally {
          await unlink(temporary).catch(() => undefined);
        }
      },
      this.seams
    );
    log.info("Uploaded workspace file", { workspaceId, path: shown, size });
    return { path: shown, size };
  }
}
