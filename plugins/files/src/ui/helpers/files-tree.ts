/**
 * @module harness-files/ui/helpers/files-tree
 * @description Pure rules of the workspace files tree.
 * @summary Orders and filters directory entries, derives each directory's state
 * line, maps file names to sprite icons, computes search-match ranges for
 * highlighting and classifies file-system failures. No Angular or Node type is
 * used here, so the rules stay directly testable.
 */
import { isHiddenEntry } from "../../shared/search-rules";
import type { WorkspaceFilesListEntry } from "../../shared/workspace-files";

/** Natural, case-insensitive collator used for every directory level. */
const COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

/** Rendering state of one listed directory. */
export type FilesTreeLevelState =
  | "loading"
  | "empty"
  | "hidden-only"
  | "error"
  | "ready";

/** One directory listing as the component stores it. */
export interface FilesTreeDirectoryRecord {
  /** Request state of the directory. */
  readonly status: "loading" | "ready" | "error";
  /** Entries currently drawn for the directory. */
  readonly entries: readonly WorkspaceFilesListEntry[];
  /** Whether the server cut the listing at its entry cap. */
  readonly truncated: boolean;
  /** Classified failure of the last listing, when it failed. */
  readonly error?: FilesTreeError | null;
}

/** Classified failure of a directory listing or file request. */
export interface FilesTreeError {
  /** Failure bucket that selects the state-line translation key. */
  readonly kind: "not-found" | "outside" | "not-directory" | "other";
  /** Human-readable reason, cleaned of the server error wrapper. */
  readonly message: string;
  /** Raw file-system code when the failure carried one. */
  readonly code?: string;
}

/** One highlighted range inside a label. */
export interface MatchRange {
  /** Inclusive start offset. */
  readonly start: number;
  /** Exclusive end offset. */
  readonly end: number;
}

/** One slice of a label split around search matches. */
export interface HighlightPart {
  /** Text of the slice. */
  readonly text: string;
  /** Whether the slice matches the query and renders inside `<mark>`. */
  readonly match: boolean;
}

/** Sprite icon names available for tree rows. */
export type FilesTreeIcon =
  | "folder"
  | "folder-open"
  | "file"
  | "file-text"
  | "file-code"
  | "photo"
  | "json";

const CODE_EXTENSIONS = new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "jsonc",
  "css",
  "scss",
  "sass",
  "less",
  "html",
  "htm",
  "xml",
  "svg",
  "yml",
  "yaml",
  "toml",
  "ini",
  "sh",
  "bash",
  "zsh",
  "py",
  "rb",
  "go",
  "rs",
  "java",
  "kt",
  "kts",
  "c",
  "cc",
  "cpp",
  "h",
  "hpp",
  "cs",
  "php",
  "swift",
  "sql",
  "graphql",
  "gql",
  "vue",
  "svelte",
]);
const TEXT_EXTENSIONS = new Set([
  "md",
  "markdown",
  "mdx",
  "txt",
  "rst",
  "adoc",
  "log",
  "csv",
  "tsv",
]);
const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "bmp",
  "ico",
  "avif",
]);
const JSON_EXTENSIONS = new Set(["json"]);

/**
 * @description Tell whether an entry can be expanded
 * @summary Only directories expand; symlinks and other non-file,
 * non-directory entries stay closed (AC 7).
 * @param {WorkspaceFilesListEntry} entry - listed entry.
 * @returns {boolean} `true` for a directory entry.
 * @function isExpandableEntry
 * @memberOf module:harness-files/ui/helpers/files-tree
 */
export function isExpandableEntry(entry: WorkspaceFilesListEntry): boolean {
  return entry.type === "directory";
}

/**
 * @description Tell whether an entry can be opened as a file
 * @summary Only files open in the file view; symlinks and other entries have
 * no open action (AC 7).
 * @param {WorkspaceFilesListEntry} entry - listed entry.
 * @returns {boolean} `true` for a file entry.
 * @function isOpenableEntry
 * @memberOf module:harness-files/ui/helpers/files-tree
 */
export function isOpenableEntry(entry: WorkspaceFilesListEntry): boolean {
  return entry.type === "file";
}

/**
 * @description Sort one directory level
 * @summary Folders come first, then every other entry; each group is sorted by
 * name with a natural, case-insensitive collator (AC 2). The input is never
 * mutated.
 * @param {readonly WorkspaceFilesListEntry[]} entries - listed entries.
 * @returns {WorkspaceFilesListEntry[]} ordered entries.
 * @function orderEntries
 * @memberOf module:harness-files/ui/helpers/files-tree
 */
export function orderEntries(
  entries: readonly WorkspaceFilesListEntry[]
): WorkspaceFilesListEntry[] {
  return [...entries].sort((left, right) => {
    const leftDirectory = isExpandableEntry(left) ? 0 : 1;
    const rightDirectory = isExpandableEntry(right) ? 0 : 1;
    if (leftDirectory !== rightDirectory) {
      return leftDirectory - rightDirectory;
    }
    const byName = COLLATOR.compare(left.name, right.name);
    if (byName !== 0) return byName;
    return left.path.localeCompare(right.path);
  });
}

/**
 * @description Apply the hidden-entry filter
 * @summary When hidden entries are off, drops every entry whose name starts
 * with `.`; the subtree below a hidden folder disappears with its row (AC 4).
 * @param {readonly WorkspaceFilesListEntry[]} entries - listed entries.
 * @param {boolean} showHidden - whether hidden entries are drawn.
 * @returns {WorkspaceFilesListEntry[]} visible entries.
 * @function filterHiddenEntries
 * @memberOf module:harness-files/ui/helpers/files-tree
 */
export function filterHiddenEntries(
  entries: readonly WorkspaceFilesListEntry[],
  showHidden: boolean
): WorkspaceFilesListEntry[] {
  return showHidden
    ? [...entries]
    : entries.filter((entry) => !isHiddenEntry(entry));
}

/**
 * @description Filter and order one directory level
 * @param {readonly WorkspaceFilesListEntry[]} entries - listed entries.
 * @param {boolean} showHidden - whether hidden entries are drawn.
 * @returns {WorkspaceFilesListEntry[]} visible ordered entries.
 * @function visibleEntries
 * @memberOf module:harness-files/ui/helpers/files-tree
 */
export function visibleEntries(
  entries: readonly WorkspaceFilesListEntry[],
  showHidden: boolean
): WorkspaceFilesListEntry[] {
  return orderEntries(filterHiddenEntries(entries, showHidden));
}

/**
 * @description Derive the single state line of one directory
 * @summary A first listing in flight reads as loading; a failed listing as
 * error even while older entries stay drawn; an empty listing as empty; a
 * listing whose every entry is hidden while hidden entries are off as
 * hidden-only; anything else as ready. A reload in flight with drawn entries
 * remains ready so the rows stay visible (AC 5).
 * @param {FilesTreeDirectoryRecord | undefined} record - stored directory record.
 * @param {boolean} showHidden - whether hidden entries are drawn.
 * @returns {FilesTreeLevelState} the state line to render.
 * @function levelState
 * @memberOf module:harness-files/ui/helpers/files-tree
 */
export function levelState(
  record: FilesTreeDirectoryRecord | undefined,
  showHidden: boolean
): FilesTreeLevelState {
  if (!record) return "loading";
  if (record.status === "error") return "error";
  if (record.status === "loading" && record.entries.length === 0) {
    return "loading";
  }
  if (record.entries.length === 0) return "empty";
  if (
    !showHidden &&
    record.entries.length > 0 &&
    record.entries.every((entry) => isHiddenEntry(entry))
  ) {
    return "hidden-only";
  }
  return "ready";
}

/**
 * @description Find every occurrence of a query in a label
 * @summary Case-insensitive, non-overlapping ranges in document order. A blank
 * query yields no ranges (AC 8).
 * @param {string} text - label to scan.
 * @param {string} query - trimmed or untrimmed search query.
 * @returns {MatchRange[]} matching ranges.
 * @function matchRanges
 * @memberOf module:harness-files/ui/helpers/files-tree
 */
export function matchRanges(text: string, query: string): MatchRange[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const haystack = text.toLowerCase();
  const ranges: MatchRange[] = [];
  let from = 0;
  while (from <= haystack.length - needle.length) {
    const index = haystack.indexOf(needle, from);
    if (index < 0) break;
    ranges.push({ start: index, end: index + needle.length });
    from = index + needle.length;
  }
  return ranges;
}

/**
 * @description Split a label around the query matches
 * @param {string} text - label to split.
 * @param {string} query - search query.
 * @returns {HighlightPart[]} ordered slices, marking matched text.
 * @function highlightParts
 * @memberOf module:harness-files/ui/helpers/files-tree
 */
export function highlightParts(text: string, query: string): HighlightPart[] {
  const ranges = matchRanges(text, query);
  if (ranges.length === 0) {
    return text.length > 0 ? [{ text, match: false }] : [];
  }
  const parts: HighlightPart[] = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start > cursor) {
      parts.push({ text: text.slice(cursor, range.start), match: false });
    }
    parts.push({ text: text.slice(range.start, range.end), match: true });
    cursor = range.end;
  }
  if (cursor < text.length) {
    parts.push({ text: text.slice(cursor), match: false });
  }
  return parts;
}

/**
 * @description Pick the sprite icon of a tree row
 * @summary Folders draw closed or open by expansion state; files pick a 16 px
 * icon by extension (`.ts` code, `.md` text, raster image, `.json`, generic
 * file) (AC 3).
 * @param {WorkspaceFilesListEntry} entry - listed entry.
 * @param {boolean} [expanded] - whether a folder is expanded.
 * @returns {FilesTreeIcon} sprite icon name.
 * @function fileIconName
 * @memberOf module:harness-files/ui/helpers/files-tree
 */
export function fileIconName(
  entry: WorkspaceFilesListEntry,
  expanded = false
): FilesTreeIcon {
  if (entry.type === "directory") {
    return expanded ? "folder-open" : "folder";
  }
  const extension = fileExtension(entry.name);
  if (CODE_EXTENSIONS.has(extension)) return "file-code";
  if (TEXT_EXTENSIONS.has(extension)) return "file-text";
  if (IMAGE_EXTENSIONS.has(extension)) return "photo";
  if (JSON_EXTENSIONS.has(extension)) return "json";
  return "file";
}

/**
 * @description Extract the lowercase extension of a file name
 * @param {string} name - basename.
 * @returns {string} lowercase extension without the dot, or the lowercase
 * basename for known extensionless manifests, or an empty string.
 * @function fileExtension
 * @memberOf module:harness-files/ui/helpers/files-tree
 */
function fileExtension(name: string): string {
  const lower = name.toLowerCase();
  if (lower === "makefile" || lower === "dockerfile") return lower;
  if (lower.startsWith(".") && !lower.slice(1).includes(".")) {
    return lower.slice(1);
  }
  const dot = lower.lastIndexOf(".");
  return dot >= 0 ? lower.slice(dot + 1) : "";
}

/**
 * @description Tell whether a path can be inserted as an `@` mention
 * @summary Mentions cannot carry whitespace or `@` (AC 20). A path with either
 * disables Add to chat.
 * @param {string} path - workspace-relative path.
 * @returns {boolean} `true` when the path can be mentioned.
 * @function canMentionPath
 * @memberOf module:harness-files/ui/helpers/files-tree
 */
export function canMentionPath(path: string): boolean {
  return path.length > 0 && !/[\s@]/.test(path);
}

/**
 * @description Classify a failed file-system request
 * @summary Maps `FS_NOT_FOUND`, `FS_PATH_ESCAPE` and `FS_NOT_DIRECTORY` to
 * their state lines and keeps any other failure under `other` with its cleaned
 * message. Status codes act as a fallback when no file-system code is present.
 * @param {unknown} error - caught failure.
 * @returns {FilesTreeError} classified failure.
 * @function classifyFilesError
 * @memberOf module:harness-files/ui/helpers/files-tree
 */
export function classifyFilesError(error: unknown): FilesTreeError {
  const record =
    error && typeof error === "object"
      ? (error as Record<string, unknown>)
      : undefined;
  const nested =
    record?.["error"] && typeof record["error"] === "object"
      ? (record["error"] as Record<string, unknown>)
      : undefined;
  const rawCode =
    stringValue(record?.["fsCode"]) ??
    stringValue(record?.["code"]) ??
    stringValue(record?.["reason"]) ??
    stringValue(nested?.["fsCode"]) ??
    stringValue(nested?.["code"]);
  const message = cleanErrorMessage(error, nested);
  const code =
    rawCode ??
    /(FS_[A-Z_]+)/.exec(message)?.[1] ??
    undefined;
  const status = numberValue(record?.["status"]) ?? numberValue(record?.["statusCode"]);
  if (code === "FS_NOT_FOUND" || (code === undefined && status === 404)) {
    return { kind: "not-found", message, ...(code ? { code } : {}) };
  }
  if (code === "FS_PATH_ESCAPE" || (code === undefined && status === 403)) {
    return { kind: "outside", message, ...(code ? { code } : {}) };
  }
  if (code === "FS_NOT_DIRECTORY") {
    return { kind: "not-directory", message, ...(code ? { code } : {}) };
  }
  return { kind: "other", message, ...(code ? { code } : {}) };
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function cleanErrorMessage(
  error: unknown,
  nested: Record<string, unknown> | undefined
): string {
  const candidates: unknown[] = [
    nested?.["message"],
    nested?.["error"],
    typeof error === "object" && error !== null
      ? (error as Record<string, unknown>)["error"]
      : undefined,
    typeof error === "object" && error !== null
      ? (error as Record<string, unknown>)["message"]
      : undefined,
    error,
  ];
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const cleaned = candidate
      .trim()
      .replace(/^\[[^\]]+\]\[\d+\]\s*\|\s*/u, "")
      .replace(/^\[[^\]]+\]\[\d+\]\s*/u, "");
    if (cleaned.length > 0) return cleaned;
  }
  return "Request failed";
}
