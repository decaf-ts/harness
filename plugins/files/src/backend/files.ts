import { opendir, realpath, stat } from "node:fs/promises";
import type { Dir, Dirent } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import type {
  FileEntry,
  FileIgnoreRuleInput,
  WorkspaceIndex,
} from "../shared/contracts";
import { compileIgnoreRules } from "../shared/defaults";
import { FilesSearchError } from "../shared/errors";

/**
 * @description Bounds and filters for one workspace walk
 * @summary Directory names in `ignoreDirs` are matched on basename; file rules
 * from `ignoreFiles` are matched on basename by {@link indexWorkspace}.
 * @interface IndexOptions
 * @property {number} maxFiles - hard cap on returned entries.
 * @property {string[]} ignoreDirs - directory basenames to skip.
 * @property {FileIgnoreRuleInput[]} ignoreFiles - file basename rules.
 * @property {Function} [warn] - receives non-fatal walk warnings.
 * @property {string[]} [exclude] - normalized exclusion rules: a rule without
 * `/` skips every entry of that name at any depth, a rule with `/` skips that
 * workspace-relative path. An excluded directory is never entered.
 * @property {boolean} [includeHidden=true] - when `false`, entries whose name
 * starts with `.` are left out and hidden directories are never entered.
 * @property {boolean} [followSymlinks=true] - when `false`, symbolic links are
 * neither listed nor followed.
 * @property {Function} [filter] - extra predicate over the relative path,
 * kind and name; returning `false` leaves the entry out and skips the
 * directory.
 * @property {Function} [unreadable] - receives the workspace-relative path of
 * every directory that could not be opened or read.
 * @memberOf module:harness-files
 */
export interface IndexOptions {
  /** Hard cap on the number of returned entries. */
  readonly maxFiles: number;
  readonly ignoreDirs: readonly string[];
  readonly ignoreFiles: readonly FileIgnoreRuleInput[];
  /** Receives non-fatal warnings, such as unreadable subdirectories. */
  readonly warn?: (message: string) => void;
  /** Normalized exclusion rules applied by name or workspace-relative path. */
  readonly exclude?: readonly string[];
  /** Whether entries whose name starts with `.` are listed (default `true`). */
  readonly includeHidden?: boolean;
  /** Whether symbolic links are listed and followed (default `true`). */
  readonly followSymlinks?: boolean;
  /** Extra predicate; `false` leaves the entry out and skips a directory. */
  readonly filter?: (
    relative: string,
    kind: "file" | "dir",
    name: string
  ) => boolean;
  /** Receives the workspace-relative path of every unreadable directory. */
  readonly unreadable?: (relative: string) => void;
}

/**
 * @description Directory opener used by {@link indexWorkspace}
 * @summary Defaults to `node:fs/promises.opendir`; injectable for tests and
 * alternate filesystems.
 * @typedef {function(string): Promise<Dir>} OpenWorkspaceDirectory
 * @memberOf module:harness-files
 */
export type OpenWorkspaceDirectory = (path: string) => Promise<Dir>;

interface DirectoryTask {
  readonly path: string;
  readonly canonical: string;
  readonly ancestors: ReadonlySet<string>;
}

function raceAbort<T>(
  operation: Promise<T>,
  signal: AbortSignal | undefined
): Promise<T> {
  if (signal === undefined) return operation;
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      operation.catch(() => undefined);
      reject(asError(signal.reason));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    operation.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (reason: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(asError(reason));
      }
    );
  });
}

function asError(reason: unknown): Error {
  return reason instanceof Error ? reason : new Error(String(reason));
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function displayRelative(root: string, child: string): string {
  return relative(root, child).split(sep).join("/");
}

function insideRoot(rootCanonical: string, target: string): boolean {
  const confined = relative(rootCanonical, target);
  return (
    confined === "" ||
    (confined !== ".." &&
      !confined.startsWith(`..${sep}`) &&
      !isAbsolute(confined))
  );
}

function closeOrSwallow(
  handle: Dir,
  signal: AbortSignal | undefined
): Promise<void> {
  const closing = handle.close();
  if (signal?.aborted) {
    closing.catch(() => undefined);
    return Promise.resolve();
  }
  return closing;
}

/**
 * @description Walk a workspace and return bounded path metadata
 * @summary Performs a breadth-first walk of `root`, returning files and
 * directories with absolute and workspace-relative paths. `ignoreDirs` are
 * skipped by basename, `ignoreFiles` rules filter file basenames, and the walk
 * stops as soon as `maxFiles` entries are collected, reporting `truncated`.
 * Directory symlinks are listed but only descended when their canonical target
 * stays inside the canonical root; symlink cycles are broken by tracking the
 * canonical ancestors of each queued directory. Optional `exclude` rules,
 * `includeHidden: false`, `followSymlinks: false` and a `filter` predicate
 * leave entries out before they are listed, and an excluded, hidden or
 * filtered directory is never entered. Non-fatal read failures for
 * subdirectories are reported through `options.warn` and
 * `options.unreadable`, while a failure on the root itself raises
 * {@link FilesSearchError}. The walk is cancellable through `signal`.
 * @param {string} root - absolute path of the workspace root.
 * @param {IndexOptions} options - bounds, ignore settings, and warning sink.
 * @param {AbortSignal} [signal] - cancels the walk between filesystem operations.
 * @param {OpenWorkspaceDirectory} [openDirectory=opendir] - directory opener, injectable for tests.
 * @returns {Promise<WorkspaceIndex>} the sorted entries and the truncation flag.
 * @throws {FilesSearchError} when the root cannot be resolved or listed.
 * @function indexWorkspace
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import { indexWorkspace } from "@decaf-ts/harness-files";
 *
 * const index = await indexWorkspace("/work/repo", {
 *   maxFiles: 5000,
 *   ignoreDirs: ["node_modules", ".git"],
 *   ignoreFiles: ["Thumbs.db"],
 * });
 * console.log(index.files[0]?.relative, index.truncated);
 * ```
 * @mermaid
 * %%{init: {'theme':'base','themeVariables':{'primaryColor':'#e3f2fd','primaryBorderColor':'#90caf9','primaryTextColor':'#1a237e','lineColor':'#78909c','secondaryColor':'#fce4ec','tertiaryColor':'#e8f5e9'}}}%%
 * sequenceDiagram
 *   autonumber
 *   participant C as Caller
 *   participant I as indexWorkspace
 *   participant FS as node:fs
 *   C->>I: indexWorkspace(root, options, signal)
 *   activate I
 *   I->>FS: realpath(root)
 *   activate FS
 *   FS-->>I: canonical root
 *   deactivate FS
 *   loop while the directory queue is not empty
 *     I->>FS: opendir(dir)
 *     activate FS
 *     FS-->>I: Dir handle
 *     deactivate FS
 *     I->>FS: read()
 *     activate FS
 *     FS-->>I: Dirent or null
 *     deactivate FS
 *     opt symlink entry
 *       I->>FS: realpath + stat
 *       activate FS
 *       FS-->>I: canonical target
 *       deactivate FS
 *     end
 *   end
 *   I-->>C: { files, truncated }
 *   deactivate I
 */
export async function indexWorkspace(
  root: string,
  options: IndexOptions,
  signal?: AbortSignal,
  openDirectory: OpenWorkspaceDirectory = opendir
): Promise<WorkspaceIndex> {
  const ignoreDirs = new Set(Array.from(options.ignoreDirs));
  const includeHidden = options.includeHidden !== false;
  const followSymlinks = options.followSymlinks !== false;
  const excludedNames = new Set<string>();
  const excludedPaths = new Set<string>();
  for (const rule of options.exclude ?? []) {
    if (rule.includes("/")) excludedPaths.add(rule);
    else excludedNames.add(rule);
  }
  const isExcluded = (relative: string, name: string): boolean =>
    excludedNames.has(name) || excludedPaths.has(relative);
  const accept = (
    relative: string,
    kind: "file" | "dir",
    name: string
  ): boolean => options.filter?.(relative, kind, name) !== false;
  const ignoreRules = compileIgnoreRules(options.ignoreFiles);
  const compiledRegex = new Map(
    ignoreRules
      .filter((rule) => rule.kind === "regex")
      .map((rule) => [
        rule,
        new RegExp(rule.pattern, rule.caseSensitive ? "" : "i"),
      ])
  );
  const isIgnoredFile = (name: string): boolean =>
    ignoreRules.some((rule) => {
      if (rule.kind === "exact") {
        return rule.caseSensitive
          ? name === rule.pattern
          : name.toLowerCase() === rule.pattern.toLowerCase();
      }
      return (compiledRegex.get(rule) as RegExp).test(name);
    });

  const files: FileEntry[] = [];
  let rootCanonical: string;
  try {
    rootCanonical = await raceAbort(realpath(root), signal);
  } catch (error: unknown) {
    signal?.throwIfAborted();
    throw new FilesSearchError(
      `at-file: cannot list "${root}": ${messageOf(error)}`
    );
  }

  const queue: DirectoryTask[] = [
    { path: root, canonical: rootCanonical, ancestors: new Set() },
  ];
  let truncated = false;

  while (queue.length > 0) {
    signal?.throwIfAborted();
    const task = queue.shift() as DirectoryTask;
    const dir = task.path;
    if (task.ancestors.has(task.canonical)) continue;
    const childAncestors = new Set(task.ancestors);
    childAncestors.add(task.canonical);

    let handle: Dir;
    try {
      handle = await raceAbort(openDirectory(dir), signal);
    } catch (error: unknown) {
      signal?.throwIfAborted();
      if (dir === root) {
        throw new FilesSearchError(
          `at-file: cannot list "${dir}": ${messageOf(error)}`
        );
      }
      options.unreadable?.(displayRelative(root, dir));
      options.warn?.(
        `at-file: skipping unreadable directory "${dir}": ${messageOf(error)}`
      );
      continue;
    }

    try {
      for (;;) {
        let dirent: Dirent | null;
        try {
          dirent = await raceAbort(handle.read(), signal);
        } catch (error: unknown) {
          signal?.throwIfAborted();
          options.unreadable?.(displayRelative(root, dir));
          options.warn?.(
            `at-file: stopped reading directory "${dir}": ${messageOf(error)}`
          );
          break;
        }
        if (dirent === null) break;
        if (files.length >= options.maxFiles) {
          truncated = true;
          break;
        }
        const name = dirent.name;
        if (!includeHidden && name.startsWith(".")) continue;
        if (dirent.isSymbolicLink() && !followSymlinks) continue;
        const child = join(dir, name);
        const relative = displayRelative(root, child);

        if (dirent.isSymbolicLink()) {
          if (isExcluded(relative, name)) continue;
          let targetPath: string;
          let target: Awaited<ReturnType<typeof stat>>;
          try {
            targetPath = await raceAbort(realpath(child), signal);
            target = await raceAbort(stat(targetPath), signal);
          } catch {
            signal?.throwIfAborted();
            continue;
          }
          if (target.isDirectory()) {
            if (ignoreDirs.has(name)) continue;
            if (!accept(relative, "dir", name)) continue;
            files.push({
              path: child,
              relative,
              kind: "dir",
            });
            if (insideRoot(rootCanonical, targetPath)) {
              queue.push({
                path: child,
                canonical: targetPath,
                ancestors: childAncestors,
              });
            }
            continue;
          }
          if (target.isFile() && !isIgnoredFile(name)) {
            if (!accept(relative, "file", name)) continue;
            files.push({
              path: child,
              relative,
              kind: "file",
            });
          }
          continue;
        }

        if (dirent.isDirectory()) {
          if (ignoreDirs.has(name)) continue;
          if (isExcluded(relative, name)) continue;
          if (!accept(relative, "dir", name)) continue;
          files.push({
            path: child,
            relative,
            kind: "dir",
          });
          queue.push({
            path: child,
            canonical: join(task.canonical, name),
            ancestors: childAncestors,
          });
          continue;
        }

        if (dirent.isFile() && !isIgnoredFile(name)) {
          if (isExcluded(relative, name)) continue;
          if (!accept(relative, "file", name)) continue;
          files.push({
            path: child,
            relative,
            kind: "file",
          });
        }
      }
    } finally {
      await closeOrSwallow(handle, signal);
    }
    if (truncated) break;
  }

  files.sort((a, b) => (a.relative < b.relative ? -1 : 1));
  return { files, truncated };
}
