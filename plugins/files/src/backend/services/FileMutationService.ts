import "reflect-metadata";
import { constants as fsConstants } from "node:fs";
import { lstat, mkdir, open, rename, rm, unlink } from "node:fs/promises";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { FilesConflictError, FilesValidationError } from "../../shared/errors";
import type {
  WorkspaceFilesCreated,
  WorkspaceFilesPathResult,
} from "../../shared/workspace-files";
import {
  confinedError,
  errnoCode,
  relativeSegments,
  withFolder,
  type ConfinedFolder,
  type ConfinedSeams,
} from "../confined-files";
import { resolveRegisteredWorkspaceRoot } from "../workspace-root";

/** True for a value that names exactly one entry of a folder. */
function isEntryName(name: string): boolean {
  return name !== "" && name !== "." && name !== ".." && !/[\\/\0]/.test(name);
}

/** The body of a mutation: an object with exactly the named string keys. */
function fields<K extends string>(body: unknown, ...keys: K[]): Record<K, string> {
  const record = (body ?? {}) as Record<string, unknown>;
  if (
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(record).length !== keys.length ||
    !keys.every((key) => typeof record[key] === "string")
  ) {
    throw new FilesValidationError(`The request body is { ${keys.join(", ")} }`);
  }
  return record as Record<K, string>;
}

/**
 * @description Create, rename and delete entries of a workspace
 * @summary Registered as `harness-files-mutations`. Every operation works by name
 * inside the proved parent folder, so a link is renamed or removed itself and its
 * target is left alone.
 * @class FileMutationService
 * @extends Service
 * @category Plugins
 */
@service("harness-files-mutations")
export class FileMutationService extends Service {
  private seams: ConfinedSeams = {};

  constructor() {
    super();
  }

  /**
   * @description Set the test seams
   * @param {ConfinedSeams} [seams] - empty to clear them.
   * @returns {FileMutationService} this service.
   */
  configure(seams: ConfinedSeams = {}): FileMutationService {
    this.seams = seams;
    return this;
  }

  /**
   * @description Create an empty file or a folder
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} body - exactly `{ path, kind }`, `kind` `file` or `directory`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<WorkspaceFilesCreated>} what was created.
   * @throws {FilesValidationError} (400), {FilesForbiddenError} (403), {FilesNotFoundError} (404) no parent.
   * @throws {FilesConflictError} (409) the name exists.
   */
  async create(
    workspaceId: string,
    body: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesCreated> {
    const { log } = (await this.logCtx(args, "create", true)).for(this.create);
    const { path, kind } = fields(body, "path", "kind");
    if (kind !== "file" && kind !== "directory") {
      throw new FilesValidationError("The kind is file or directory");
    }
    // `a/`, `a/.` and `a\\b` name no new entry and must not collapse into one.
    if (!isEntryName(path.slice(path.lastIndexOf("/") + 1))) {
      throw new FilesValidationError("The name must be a single entry name");
    }
    const shown = await this.inParent(workspaceId, path, async (folder, name, shown) => {
      try {
        if (kind === "directory") await mkdir(folder.at(name));
        else {
          const handle = await open(
            folder.at(name),
            fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL
          );
          await handle.close();
        }
      } catch (error: unknown) {
        if (errnoCode(error) !== "EEXIST") throw error;
        throw new FilesConflictError(`Already exists: ${shown}`);
      }
      return shown;
    });
    log.info("Created workspace entry", { workspaceId, path: shown, kind });
    return { path: shown, kind };
  }

  /**
   * @description Rename an entry inside its folder
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} body - exactly `{ path, name }`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<WorkspaceFilesPathResult>} the new path.
   * @throws {FilesValidationError} (400) for the root or a name that is not one segment.
   * @throws {FilesForbiddenError} (403), {FilesNotFoundError} (404), {FilesConflictError} (409).
   */
  async rename(
    workspaceId: string,
    body: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesPathResult> {
    const { log } = (await this.logCtx(args, "rename", true)).for(this.rename);
    const { path, name: to } = fields(body, "path", "name");
    if (!isEntryName(to)) {
      throw new FilesValidationError("The name must be a single entry name");
    }
    const renamed = await this.inParent(workspaceId, path, async (folder, name, shown) => {
      await lstat(folder.at(name));
      const next = `${shown.slice(0, shown.length - name.length)}${to}`;
      if (to === name) return next;
      // Checked first because rename replaces an existing file silently.
      if (await lstat(folder.at(to)).catch(() => undefined)) {
        throw new FilesConflictError(`Already exists: ${next}`);
      }
      await rename(folder.at(name), folder.at(to));
      return next;
    });
    log.info("Renamed workspace entry", { workspaceId, path, renamed });
    return { path: renamed };
  }

  /**
   * @description Delete an entry permanently; a folder goes with its content
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} body - exactly `{ path }`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<WorkspaceFilesPathResult>} the removed path.
   * @throws {FilesValidationError} (400) for the root.
   * @throws {FilesForbiddenError} (403), {FilesNotFoundError} (404).
   */
  async remove(
    workspaceId: string,
    body: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesPathResult> {
    const { log } = (await this.logCtx(args, "remove", true)).for(this.remove);
    const { path } = fields(body, "path");
    const removed = await this.inParent(workspaceId, path, async (folder, name, shown) => {
      const info = await lstat(folder.at(name));
      // `rm` unlinks the links it meets; it never enters their targets.
      if (info.isDirectory()) await rm(folder.at(name), { recursive: true });
      else await unlink(folder.at(name));
      return shown;
    });
    log.info("Deleted workspace entry", { workspaceId, path: removed });
    return { path: removed };
  }

  /** Run one operation on the last segment of `path` inside its proved folder. */
  private async inParent<T>(
    workspaceId: string,
    path: string,
    work: (folder: ConfinedFolder, name: string, shown: string) => Promise<T>
  ): Promise<T> {
    const segments = relativeSegments(path);
    const name = segments.pop();
    if (name === undefined) {
      throw new FilesValidationError("The workspace root cannot be changed");
    }
    const shown = [...segments, name].join("/");
    const root = await resolveRegisteredWorkspaceRoot(workspaceId);
    try {
      return await withFolder(
        root,
        segments,
        (folder) => work(folder, name, shown),
        this.seams
      );
    } catch (error: unknown) {
      throw confinedError(error, shown);
    }
  }
}
