import "reflect-metadata";
import { mkdir, readdir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { WorkspaceError } from "./errors";
import { fullyQualifiedWorkspacePath } from "./paths";
import type {
  DirectoryEntry,
  DirectoryListing,
  WorkspaceDirectoryEntryType,
} from "./types";

const MAX_ENTRIES = 1_000;

function entryType(dirent: {
  isDirectory(): boolean;
  isFile(): boolean;
}): WorkspaceDirectoryEntryType {
  if (dirent.isDirectory()) return "directory";
  if (dirent.isFile()) return "file";
  return "other";
}

function asListingError(error: unknown, path: string): WorkspaceError {
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code === "ENOENT") {
    return new WorkspaceError(
      "PICKER_UNREADABLE",
      `Directory "${path}" does not exist`
    );
  }
  if (code === "EACCES" || code === "EPERM") {
    return new WorkspaceError(
      "PICKER_UNREADABLE",
      `Directory "${path}" cannot be read`
    );
  }
  return new WorkspaceError(
    "PICKER_UNREADABLE",
    `Directory "${path}" cannot be read`
  );
}

@service("harness-workspace-picker")
export class WorkspaceDirectoryPicker extends Service {
  constructor() {
    super();
  }

  async list(
    path?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<DirectoryListing> {
    const { log } = this.logCtx(withHarnessContext(args), this.list);
    const requested = path === undefined || path === "" ? homedir() : path;
    if (!fullyQualifiedWorkspacePath(requested)) {
      throw new WorkspaceError(
        "PICKER_INVALID_PATH",
        `Directory picker path is not fully qualified: "${requested}"`
      );
    }
    let canonical: string;
    try {
      canonical = await realpath(requested);
    } catch (error: unknown) {
      throw asListingError(error, requested);
    }
    let info;
    try {
      info = await stat(canonical);
    } catch (error: unknown) {
      throw asListingError(error, canonical);
    }
    if (!info.isDirectory()) {
      throw new WorkspaceError(
        "PICKER_NOT_DIRECTORY",
        `"${canonical}" is not a directory`
      );
    }
    let dirents;
    try {
      dirents = await readdir(canonical, { withFileTypes: true });
    } catch (error: unknown) {
      throw asListingError(error, canonical);
    }
    const entries: DirectoryEntry[] = dirents
      .map((dirent) => ({ name: dirent.name, type: entryType(dirent) }))
      .sort((left, right) =>
        left.name < right.name ? -1 : left.name > right.name ? 1 : 0
      );
    log.debug(`Listed ${entries.length} directory entr(ies) under "${canonical}"`);
    return {
      path: canonical,
      entries: entries.slice(0, MAX_ENTRIES),
      truncated: entries.length > MAX_ENTRIES,
    };
  }

  async createDirectory(
    path: string,
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const { log } = this.logCtx(withHarnessContext(args), this.createDirectory);
    if (!fullyQualifiedWorkspacePath(path)) {
      throw new WorkspaceError(
        "PICKER_INVALID_PATH",
        `Directory picker parent is not fully qualified: "${path}"`
      );
    }
    const segment = this.normalizeName(name);
    let parent: string;
    try {
      parent = await realpath(path);
    } catch (error: unknown) {
      throw asListingError(error, path);
    }
    let info;
    try {
      info = await stat(parent);
    } catch (error: unknown) {
      throw asListingError(error, parent);
    }
    if (!info.isDirectory()) {
      throw new WorkspaceError(
        "PICKER_NOT_DIRECTORY",
        `"${parent}" is not a directory`
      );
    }
    const target = join(parent, segment);
    try {
      await mkdir(target);
    } catch (error: unknown) {
      const code = (error as NodeJS.ErrnoException)?.code;
      if (code === "EEXIST") {
        throw new WorkspaceError(
          "PICKER_EXISTS",
          `A child named "${segment}" already exists`
        );
      }
      throw new WorkspaceError(
        "PICKER_CREATE_FAILED",
        `Cannot create directory "${segment}" under "${parent}"`
      );
    }
    const created = await realpath(target);
    log.debug(`Created directory "${created}"`);
    return created;
  }

  private normalizeName(name: string): string {
    if (typeof name !== "string") {
      throw new WorkspaceError(
        "PICKER_INVALID_NAME",
        "A directory name must be a string"
      );
    }
    const trimmed = name.trim();
    if (
      trimmed.length === 0 ||
      trimmed === "." ||
      trimmed === ".." ||
      trimmed.includes("/") ||
      trimmed.includes("\\")
    ) {
      throw new WorkspaceError(
        "PICKER_INVALID_NAME",
        "A directory name must be a single non-empty path segment"
      );
    }
    return trimmed;
  }
}
