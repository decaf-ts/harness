/**
 * @module harness-files/backend/workspace-search
 * @description Workspace-wide name and path search for the files tab.
 * @summary Walks the workspace with {@link indexWorkspace} under the approved
 * budgets (512 results, 100000 entries, 30 s), the exclusion rules, the hidden
 * filter and the `.gitignore` filter, and matches entry names (query without
 * `/`) or workspace-relative paths (query with `/`) ignoring case. `.gitignore`
 * is applied through `git ls-files -co --exclude-standard -z` spawned without a
 * shell in the workspace directory; no git or no repository means no filter.
 */
import { spawn } from "node:child_process";
import type { FileEntry } from "../shared/contracts";
import type { ExcludeTest } from "../shared/excluded-patterns";
import { FilesValidationError, WorkspaceSearchTimeoutError } from "../shared/errors";
import { normalizeRulePath } from "../shared/search-rules";
import {
  WORKSPACE_FILES_MAX_EXCLUDES,
  WORKSPACE_FILES_MAX_QUERY_LENGTH,
  WORKSPACE_FILES_SEARCH_LIMITS,
  type WorkspaceFilesSearchMatch,
  type WorkspaceFilesSearchResult,
} from "../shared/workspace-files";
import { indexWorkspace } from "./files";

/** Version-control metadata names never searched, at any depth. */
const VCS_NAMES = [".git", ".svn", ".hg", ".bzr", ".jj", ".sl"];

/** Validated query and filters of one workspace search. */
export interface WorkspaceSearchQuery {
  /** Trimmed, non-blank query. */
  readonly query: string;
  /** Normalized exclusion rules, newest first. */
  readonly exclude: readonly string[];
  /** Whether hidden entries take part. */
  readonly hidden: boolean;
  /** Whether `.gitignore` rules apply inside a git repository. */
  readonly gitignore: boolean;
}

/** Raw query parameters received by the search route. */
export interface WorkspaceSearchParams {
  /** `q` query parameter. */
  readonly q?: unknown;
  /** `exclude` query parameter, repeatable. */
  readonly exclude?: unknown;
  /** `hidden` query parameter (`true` or `false`). */
  readonly hidden?: unknown;
  /** `gitignore` query parameter (`true` or `false`). */
  readonly gitignore?: unknown;
}

/** Budgets of one workspace search. */
export interface WorkspaceSearchLimits {
  /** Cap on returned matches. */
  readonly maxResults: number;
  /** Cap on entries listed by the walk. */
  readonly maxEntries: number;
  /** Deadline in milliseconds; expiry rejects with a 503 timeout. */
  readonly timeoutMs: number;
}

/** Options of {@link searchWorkspace}. */
export interface WorkspaceSearchOptions extends WorkspaceSearchQuery {
  /** Overrides the default budgets. */
  readonly limits?: WorkspaceSearchLimits;
  /** Entries the settings patterns hide; never returned and never entered. */
  readonly excluded?: ExcludeTest;
  /** Cancels the search. */
  readonly signal?: AbortSignal;
  /** Receives non-fatal walk warnings. */
  readonly warn?: (message: string) => void;
  /** Host command environment builder for the git filter process. */
  readonly childEnvironment?: () => NodeJS.ProcessEnv;
}

function parseBooleanParam(
  value: unknown,
  field: string,
  fallback: boolean
): boolean {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new FilesValidationError(
    `The ${field} parameter must be true or false`
  );
}

/**
 * @description Validate and normalize the query parameters of the search route
 * @summary Refuses an empty or blank `q`, one over 256 characters or holding
 * NUL, more than 64 `exclude` values, and any `exclude` value that
 * {@link normalizeRulePath} refuses (empty, NUL, absolute, `.`/`..` segment or
 * glob character), with a 400 {@link FilesValidationError}. Dates nothing and
 * starts no walk.
 * @param {WorkspaceSearchParams} params - raw query parameters.
 * @returns {WorkspaceSearchQuery} the trimmed query, normalized exclusions and
 * boolean filters.
 * @throws {FilesValidationError} when a parameter is invalid.
 * @function parseWorkspaceSearchParams
 * @memberOf module:harness-files
 */
export function parseWorkspaceSearchParams(
  params: WorkspaceSearchParams
): WorkspaceSearchQuery {
  const rawQ = params.q;
  if (
    rawQ !== undefined &&
    rawQ !== null &&
    typeof rawQ !== "string"
  ) {
    throw new FilesValidationError("The q parameter must be a string");
  }
  const raw = typeof rawQ === "string" ? rawQ : "";
  if (raw.includes("\0")) {
    throw new FilesValidationError("The q parameter must not contain NUL");
  }
  if (raw.length > WORKSPACE_FILES_MAX_QUERY_LENGTH) {
    throw new FilesValidationError(
      `The q parameter must be at most ${WORKSPACE_FILES_MAX_QUERY_LENGTH} characters`
    );
  }
  const query = raw.trim();
  if (query.length === 0) {
    throw new FilesValidationError("The q parameter must not be empty");
  }

  const rawExclude = params.exclude;
  const values: unknown[] =
    rawExclude === undefined || rawExclude === null
      ? []
      : typeof rawExclude === "string"
        ? [rawExclude]
        : Array.isArray(rawExclude)
          ? rawExclude
          : (() => {
              throw new FilesValidationError(
                "The exclude parameter must be a string or a list of strings"
              );
            })();
  if (values.length > WORKSPACE_FILES_MAX_EXCLUDES) {
    throw new FilesValidationError(
      `At most ${WORKSPACE_FILES_MAX_EXCLUDES} exclude values are allowed`
    );
  }
  const exclude: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") {
      throw new FilesValidationError(
        "Every exclude value must be a string"
      );
    }
    const normalized = normalizeRulePath(value);
    if (normalized.kind === "invalid") {
      throw new FilesValidationError(
        `Invalid exclude rule "${value}": ${normalized.reason}`
      );
    }
    exclude.push(normalized.path);
  }

  return {
    query,
    exclude,
    hidden: parseBooleanParam(params.hidden, "hidden", false),
    gitignore: parseBooleanParam(params.gitignore, "gitignore", true),
  };
}

interface GitAllowList {
  allows(relative: string, kind: "file" | "dir"): boolean;
}

function createGitAllowList(entries: readonly string[]): GitAllowList {
  const files = new Set<string>();
  const dirs = new Set<string>();
  const prefixes: string[] = [];
  const addAncestors = (path: string): void => {
    let end = path.lastIndexOf("/");
    while (end > 0) {
      const dir = path.slice(0, end);
      if (dirs.has(dir)) break;
      dirs.add(dir);
      end = dir.lastIndexOf("/");
    }
  };
  for (const raw of entries) {
    if (raw === "") continue;
    const entry = raw.replace(/^\.\//, "");
    if (entry.endsWith("/")) {
      const folder = entry.replace(/\/+$/, "");
      if (folder === "") continue;
      prefixes.push(folder);
      addAncestors(folder);
      continue;
    }
    files.add(entry);
    addAncestors(entry);
  }
  const underPrefix = (relative: string): boolean =>
    prefixes.some(
      (prefix) => relative === prefix || relative.startsWith(`${prefix}/`)
    );
  return {
    allows(relative, kind) {
      if (relative === "") return true;
      if (underPrefix(relative)) return true;
      if (kind === "dir") {
        if (dirs.has(relative)) return true;
        // A submodule or nested repository is listed as a path without a
        // trailing slash; allow its whole subtree.
        if (files.has(relative)) {
          prefixes.push(relative);
          return true;
        }
        return false;
      }
      return files.has(relative);
    },
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function listGitAllowed(
  root: string,
  signal: AbortSignal,
  options: WorkspaceSearchOptions
): Promise<GitAllowList | undefined> {
  const warn = options.warn;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (value: GitAllowList | undefined): void => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const fail = (error: unknown): void => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(
        "git",
        ["ls-files", "-co", "--exclude-standard", "-z"],
        {
          cwd: root,
          shell: false,
          stdio: ["ignore", "pipe", "ignore"],
          signal,
          env: options.childEnvironment!(),
        }
      );
    } catch (error: unknown) {
      if (signal.aborted) {
        fail(signal.reason ?? error);
        return;
      }
      warn?.(`git ls-files is unavailable: ${messageOf(error)}`);
      finish(undefined);
      return;
    }
    const chunks: Buffer[] = [];
    child.stdout?.on("data", (chunk: Buffer | string) => {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    });
    child.once("error", (error: NodeJS.ErrnoException) => {
      if (signal.aborted) {
        fail(signal.reason ?? error);
        return;
      }
      warn?.(`git ls-files is unavailable: ${error.message}`);
      finish(undefined);
    });
    child.once("close", (code: number | null) => {
      if (signal.aborted) {
        fail(signal.reason ?? new Error("git ls-files was aborted"));
        return;
      }
      if (code !== 0) {
        if (code !== 128) {
          warn?.(
            `git ls-files exited with code ${String(code)}; ignore files are not applied`
          );
        }
        finish(undefined);
        return;
      }
      const text = Buffer.concat(chunks).toString("utf8");
      finish(
        createGitAllowList(text.split("\0").filter((entry) => entry.length > 0))
      );
    });
  });
}

function abortErrorOf(signal: AbortSignal, fallback: unknown): Error {
  if (signal.reason instanceof Error) return signal.reason;
  if (fallback instanceof Error) return fallback;
  const error = new Error("The operation was aborted");
  error.name = "AbortError";
  return error;
}

/**
 * @description Search files and folders across a workspace
 * @summary Walks `root` with {@link indexWorkspace} under the budgets of the
 * approved door: an excluded, hidden or gitignored directory is never entered,
 * symbolic links are neither listed nor followed, and unreadable directories or
 * an entry cap mark the result `incomplete`. Entries `excluded` hides (the
 * patterns of the settings) are neither returned nor entered. A query without `/` matches entry
 * names, one with `/` matches workspace-relative paths, both ignoring case.
 * Matches sort by depth then path and are capped at `maxResults`, reporting
 * `truncated` when more matched. Passing `timeoutMs` rejects with a
 * {@link WorkspaceSearchTimeoutError} (503).
 * @param {string} root - absolute workspace root.
 * @param {WorkspaceSearchOptions} options - query, filters, budgets, signal and warning sink.
 * @returns {Promise<WorkspaceFilesSearchResult>} matches and truncation/incompleteness flags.
 * @throws {WorkspaceSearchTimeoutError} when the walk passes its deadline.
 * @throws {FilesSearchError} when the root cannot be resolved or listed.
 * @function searchWorkspace
 * @memberOf module:harness-files
 */
export async function searchWorkspace(
  root: string,
  options: WorkspaceSearchOptions
): Promise<WorkspaceFilesSearchResult> {
  const query = options.query.trim();
  const searchOptions: WorkspaceSearchOptions = {
    ...options,
    childEnvironment: options.childEnvironment ?? (() => process.env),
  };
  const limits = options.limits ?? WORKSPACE_FILES_SEARCH_LIMITS;
  const external = options.signal;
  external?.throwIfAborted();
  const timeout = new AbortController();
  let timedOut = false;
  const timeoutError = new WorkspaceSearchTimeoutError(
    `Workspace file search timed out after ${limits.timeoutMs} ms; narrow the workspace or the query`
  );
  const timer = setTimeout(() => {
    timedOut = true;
    timeout.abort(timeoutError);
  }, limits.timeoutMs);
  const combined = external
    ? AbortSignal.any([external, timeout.signal])
    : timeout.signal;
  const interrupt = (error: unknown): Error => {
    if (timedOut) return timeoutError;
    if (external?.aborted) return abortErrorOf(external, error);
    return error instanceof Error ? error : new Error(String(error));
  };
  try {
    let allow: GitAllowList | undefined;
    if (options.gitignore !== false) {
      try {
        allow = await listGitAllowed(root, combined, searchOptions);
      } catch (error: unknown) {
        throw interrupt(error);
      }
    }
    let incomplete = false;
    let index: Awaited<ReturnType<typeof indexWorkspace>>;
    try {
      index = await indexWorkspace(
        root,
        {
          maxFiles: limits.maxEntries,
          ignoreDirs: [],
          ignoreFiles: [],
          exclude: [...options.exclude, ...VCS_NAMES],
          includeHidden: options.hidden,
          followSymlinks: false,
          unreadable: () => {
            incomplete = true;
          },
          filter: (relative, kind, name) =>
            !options.excluded?.(relative, name) &&
            (allow?.allows(relative, kind) ?? true),
          warn: options.warn,
        },
        combined
      );
    } catch (error: unknown) {
      throw interrupt(error);
    }
    if (index.truncated) incomplete = true;

    const matched = new Map<string, WorkspaceFilesSearchMatch>();
    for (const entry of index.files) {
      if (!matchesWorkspaceSearchQuery(entry, query)) continue;
      matched.set(entry.relative, {
        path: entry.relative,
        type: entry.kind === "dir" ? "directory" : "file",
      });
    }
    const matches = [...matched.values()].sort((a, b) => {
      const depth = a.path.split("/").length - b.path.split("/").length;
      return depth || (a.path < b.path ? -1 : 1);
    });
    return {
      query,
      matches: matches.slice(0, limits.maxResults),
      count: Math.min(matches.length, limits.maxResults),
      truncated: matches.length > limits.maxResults,
      incomplete,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @description Whether an indexed entry matches a workspace search query
 * @summary A query without `/` matches the entry's basename, one with `/`
 * matches its workspace-relative path; both ignore case.
 * @param {FileEntry} entry - indexed workspace entry.
 * @param {string} query - trimmed query.
 * @returns {boolean} `true` when the entry matches.
 * @function matchesWorkspaceSearchQuery
 * @memberOf module:harness-files
 */
export function matchesWorkspaceSearchQuery(
  entry: Pick<FileEntry, "relative">,
  query: string
): boolean {
  const normalized = query.trim();
  const needle = normalized.toLowerCase();
  const haystack = normalized.includes("/")
    ? entry.relative
    : entry.relative.slice(entry.relative.lastIndexOf("/") + 1);
  return haystack.toLowerCase().includes(needle);
}
