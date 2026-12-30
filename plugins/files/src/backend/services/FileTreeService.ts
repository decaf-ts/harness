import "reflect-metadata";
import { opendir, stat } from "node:fs/promises";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  compileExcludedPatterns,
  DEFAULT_EXCLUDED_PATTERNS,
  type ExcludeTest,
} from "../../shared/excluded-patterns";
import {
  WORKSPACE_FILES_TREE_MAX_ENTRIES,
  type WorkspaceFilesTreeEntry,
  type WorkspaceFilesTreeResult,
} from "../../shared/workspace-files";
import { relativeSegments, withFolder, type ConfinedFolder } from "../confined-files";
import { resolveRegisteredWorkspaceRoot } from "../workspace-root";
import { FilesSettingsService } from "./FilesSettingsService";

/** Folders probed at once for links and single-folder chains. */
const PROBES = 32;

/**
 * @description One level of the workspace tree
 * @summary Registered as `harness-files-tree`. Entries hidden by the patterns of
 * the settings are left out; dot entries are listed and flagged; a link reports
 * the type of its target and `broken` when the target is missing.
 * @class FileTreeService
 * @extends Service
 * @category Plugins
 */
@service("harness-files-tree")
export class FileTreeService extends Service {
  constructor() {
    super();
  }

  /**
   * @description List one folder of a registered workspace
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative folder; `.` when absent.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<WorkspaceFilesTreeResult>} folders first, then names ignoring case.
   * @throws {FilesValidationError} (400) invalid path or not a folder.
   * @throws {FilesForbiddenError} (403) the folder leaves the workspace.
   * @throws {FilesNotFoundError} (404) unknown folder.
   * @throws {WorkspaceError} (404) unknown workspace.
   */
  async list(
    workspaceId: string,
    path: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesTreeResult> {
    const { log } = (await this.logCtx(args, "list", true)).for(this.list);
    const segments = relativeSegments(path ?? ".");
    const root = await resolveRegisteredWorkspaceRoot(workspaceId);
    const settings = await Service.get<FilesSettingsService>(
      "harness-files-settings"
    ).get(...args);
    const excluded = compileExcludedPatterns(
      settings.excludedPatterns ?? DEFAULT_EXCLUDED_PATTERNS,
      process.platform === "win32"
    );
    const prefix = segments.map((segment) => `${segment}/`).join("");
    const result = await withFolder(root, segments, (folder) =>
      this.read(folder, prefix, excluded)
    );
    log.info("Listed workspace folder", {
      workspaceId,
      path: prefix || ".",
      entries: result.entries.length,
    });
    return { path: segments.join("/") || ".", ...result };
  }

  private async read(
    folder: ConfinedFolder,
    prefix: string,
    excluded: ExcludeTest
  ): Promise<Pick<WorkspaceFilesTreeResult, "entries" | "truncated">> {
    const found: WorkspaceFilesTreeEntry[] = [];
    let truncated = false;
    for await (const dirent of await opendir(folder.at("."))) {
      const path = `${prefix}${dirent.name}`;
      if (excluded(path, dirent.name)) continue;
      if (found.length >= WORKSPACE_FILES_TREE_MAX_ENTRIES) {
        truncated = true;
        break;
      }
      found.push({
        name: dirent.name,
        path,
        type: dirent.isDirectory() ? "directory" : dirent.isFile() ? "file" : "other",
        hidden: dirent.name.startsWith("."),
        ...(dirent.isSymbolicLink() ? { link: true } : {}),
      });
    }
    const entries: WorkspaceFilesTreeEntry[] = [];
    for (let at = 0; at < found.length; at += PROBES) {
      entries.push(
        ...(await Promise.all(
          found.slice(at, at + PROBES).map((entry) => this.probe(folder, entry, excluded))
        ))
      );
    }
    entries.sort(
      (a, b) =>
        Number(b.type === "directory") - Number(a.type === "directory") ||
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
    );
    return { entries, truncated };
  }

  /** The target of a link, or whether a folder holds exactly one folder. */
  private async probe(
    folder: ConfinedFolder,
    entry: WorkspaceFilesTreeEntry,
    excluded: ExcludeTest
  ): Promise<WorkspaceFilesTreeEntry> {
    if (entry.link) {
      const target = await stat(folder.at(entry.name)).catch(() => undefined);
      if (!target) return { ...entry, type: "other", broken: true };
      return {
        ...entry,
        type: target.isDirectory() ? "directory" : target.isFile() ? "file" : "other",
      };
    }
    if (entry.type !== "directory") return entry;
    try {
      let count = 0;
      let folders = 0;
      // Dot entries count: this tree shows them, so joining would hide them.
      for await (const child of await opendir(folder.at(entry.name))) {
        if (excluded(`${entry.path}/${child.name}`, child.name)) continue;
        if (child.isDirectory()) folders++;
        if (++count > 1) break;
      }
      return count === 1 && folders === 1 ? { ...entry, compact: true } : entry;
    } catch {
      return entry;
    }
  }
}
