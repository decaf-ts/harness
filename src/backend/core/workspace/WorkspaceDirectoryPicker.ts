import "reflect-metadata";
import { lstat, mkdir, readdir, realpath, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { WorkspaceError } from "./errors";
import {
  fullyQualifiedWorkspacePath,
  isFilesystemRoot,
  isForbiddenWorkspaceRoot,
  isSameOrInside,
} from "./paths";
import type { WorkspaceRegistry } from "./WorkspaceRegistry";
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

async function isGitRepository(path: string): Promise<boolean> {
  try {
    await lstat(join(path, ".git"));
    return true;
  } catch {
    return false;
  }
}

async function canonicalHome(): Promise<string> {
  try {
    return await realpath(homedir());
  } catch {
    return resolve(homedir());
  }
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

/**
 * @description Server-side folder browser and directory creator for workspaces
 * @summary Lists directories and creates single-segment child folders for the
 * workspace picker. Every access is restricted to the canonical allowed roots
 * of the registered workspace registry when available, or to the built-in
 * current-directory/home/temp roots otherwise; protected system and secret
 * locations are rejected and the default listing opens the first allowed root.
 * @class WorkspaceDirectoryPicker
 * @extends Service
 * @category Workspaces
 */
@service("harness-workspace-picker")
export class WorkspaceDirectoryPicker extends Service {
  /**
   * @description Create the directory picker service
   */
  constructor() {
    super();
  }

  private registry(): WorkspaceRegistry | undefined {
    try {
      return Service.get<WorkspaceRegistry>("harness-workspace-registry");
    } catch {
      return undefined;
    }
  }

  /**
   * @description Resolve the allowed picker roots
   * @summary Delegates to the workspace registry when registered; otherwise
   * returns canonicalised non-filesystem-root versions of the process working
   * directory, home directory, and temp directory.
   * @returns {Promise<string[]>} canonical allowed root paths.
   */
  private async allowedRoots(): Promise<string[]> {
    const registry = this.registry();
    if (registry) return registry.allowedRootPaths();
    const roots: string[] = [];
    for (const candidate of [resolve(process.cwd()), resolve(homedir()), resolve(tmpdir())]) {
      let canonical: string;
      try {
        canonical = await realpath(candidate);
      } catch {
        canonical = candidate;
      }
      if (isFilesystemRoot(canonical) || roots.includes(canonical)) continue;
      roots.push(canonical);
    }
    return roots;
  }

  /**
   * @description Enforce the allowed/forbidden-root policy on a canonical path
   * @summary Delegates to the workspace registry's `assertAllowedPath` when
   * registered; otherwise rejects protected locations with
   * `WORKSPACE_FORBIDDEN_ROOT` and paths outside the fallback allowed roots
   * with `WORKSPACE_PATH_NOT_ALLOWED`.
   * @param {string} canonical - canonical absolute path to validate.
   * @returns {Promise<void>} resolves when the path is allowed.
   * @throws {WorkspaceError} when the path is forbidden or not allowed.
   */
  private async assertAllowedPath(canonical: string): Promise<void> {
    const registry = this.registry();
    if (registry) {
      await registry.assertAllowedPath(canonical);
      return;
    }
    if (isForbiddenWorkspaceRoot(canonical)) {
      throw new WorkspaceError(
        "WORKSPACE_FORBIDDEN_ROOT",
        `Workspace path "${canonical}" is a protected system or secret location`
      );
    }
    const roots = await this.allowedRoots();
    if (!roots.some((root) => isSameOrInside(root, canonical))) {
      throw new WorkspaceError(
        "WORKSPACE_PATH_NOT_ALLOWED",
        `Workspace path "${canonical}" is outside the configured allowed roots`
      );
    }
  }

  /**
   * @description List one allowed directory for the workspace picker
   * @summary Defaults to the first allowed root when `path` is omitted,
   * canonicalises the requested path with `realpath`, validates it against the
   * allowed/forbidden-root policy, and returns sorted immediate children capped
   * at 1,000 entries with a `truncated` flag. Directory children that hold a
   * `.git` entry carry `git: true`; files omit it.
   * @param {string} [path] - fully qualified directory to list.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context arguments.
   * @returns {Promise<DirectoryListing>} canonical path, entries, cap flag and canonical home directory.
   * @throws {WorkspaceError} with `PICKER_INVALID_PATH`, `PICKER_UNREADABLE`,
   * `PICKER_NOT_DIRECTORY`, `WORKSPACE_FORBIDDEN_ROOT`, or
   * `WORKSPACE_PATH_NOT_ALLOWED` on invalid or disallowed input.
   * @method list
   * @category Workspace
   */
  async list(
    path?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<DirectoryListing> {
    const { log } = this.logCtx(withHarnessContext(args), this.list);
    const roots = await this.allowedRoots();
    const requested =
      path === undefined || path === ""
        ? roots[0] ?? homedir()
        : path;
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
    await this.assertAllowedPath(canonical);
    let dirents;
    try {
      dirents = await readdir(canonical, { withFileTypes: true });
    } catch (error: unknown) {
      throw asListingError(error, canonical);
    }
    const sorted: DirectoryEntry[] = dirents
      .map((dirent) => ({ name: dirent.name, type: entryType(dirent) }))
      .sort((left, right) =>
        left.name < right.name ? -1 : left.name > right.name ? 1 : 0
      );
    const listed = sorted.slice(0, MAX_ENTRIES);
    const entries: DirectoryEntry[] = await Promise.all(
      listed.map(async (entry) => {
        if (entry.type !== "directory" || entry.name === ".git") return entry;
        return (await isGitRepository(join(canonical, entry.name)))
          ? { ...entry, git: true }
          : entry;
      })
    );
    const home = await canonicalHome();
    log.debug(`Listed ${entries.length} directory entr(ies) under "${canonical}"`);
    return {
      path: canonical,
      entries,
      truncated: sorted.length > MAX_ENTRIES,
      home,
    };
  }

  /**
   * @description Create one child directory inside an allowed picker parent
   * @summary Canonicalises the parent with `realpath`, validates both the
   * parent and target against the allowed/forbidden-root policy, and creates a
   * single-segment folder. Rejects names containing path separators, `.`/`..`,
   * or blank names.
   * @param {string} path - fully qualified parent directory.
   * @param {string} name - single-segment name of the folder to create.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context arguments.
   * @returns {Promise<string>} canonical absolute path of the created folder.
   * @throws {WorkspaceError} with `PICKER_INVALID_PATH`, `PICKER_INVALID_NAME`,
   * `PICKER_UNREADABLE`, `PICKER_NOT_DIRECTORY`, `PICKER_EXISTS`,
   * `PICKER_CREATE_FAILED`, `WORKSPACE_FORBIDDEN_ROOT`, or
   * `WORKSPACE_PATH_NOT_ALLOWED` when validation or creation fails.
   * @method createDirectory
   * @category Workspace
   */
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
    await this.assertAllowedPath(parent);
    const target = join(parent, segment);
    await this.assertAllowedPath(target);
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
