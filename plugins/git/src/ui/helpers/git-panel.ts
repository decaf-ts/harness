/**
 * @module harness-git/ui/helpers/git-panel
 * @description Pure rules of the git side panel: filters, file rows, large diff and viewed marks.
 */
import type {
  GitBranchChangeEntry,
  GitBranchChanges,
  GitLineCounts,
  GitStatusEntry,
  GitStatusResult,
} from "../../shared/index";
import { parseUnifiedDiff } from "./diff-rows";
import { fileOperations, type GitFileOp } from "./session-operations";
import type { GitSessionEvent } from "../transport/git.transport";

/** Filter chosen in the header, or one set from the Commits section. */
export type GitFilterKey = "unstaged" | "staged" | "branch" | "lastTurn" | "uncommitted" | "commit";

/** The four filters of the header menu, in menu order. */
export const GIT_FILTERS: readonly GitFilterKey[] = ["unstaged", "staged", "branch", "lastTurn"];

/** Saved filters: a commit and the uncommitted view are not kept. */
export const isSavedFilter = (filter: GitFilterKey): boolean =>
  (GIT_FILTERS as readonly string[]).includes(filter);

/** One file listed for the current filter. */
export interface GitPanelFile {
  readonly path: string;
  readonly from?: string;
  /** `A`, `D`, `R`, `U` (untracked) or `M`/empty for modified. */
  readonly letter: string;
  readonly counts?: GitLineCounts;
  /** The status line, when the filter reads it. */
  readonly xy?: string;
  readonly untracked?: boolean;
  readonly staged?: boolean;
  readonly binary?: boolean;
  /** Identity of the file's status and counts: a viewed mark falls when it changes. */
  readonly signature: string;
}

/** File count and changed lines above which the panel shows "Large diff". */
export const LARGE_FILES = 100;
export const LARGE_LINES = 5000;

export function isStagedEntry(entry: GitStatusEntry): boolean {
  return entry.xy[0] !== " " && entry.xy[0] !== "?";
}

export function isUnstagedEntry(entry: GitStatusEntry): boolean {
  return entry.xy === "??" || (entry.xy[1] !== " " && entry.xy[1] !== "?");
}

/** Letter drawn before the counts of a status entry. */
export function statusLetter(entry: GitStatusEntry): string {
  if (entry.xy === "??") return "U";
  if (entry.xy.includes("U")) return "U";
  const code = isStagedEntry(entry) ? entry.xy[0] : entry.xy[1];
  if (code === "A" || code === "D" || code === "R" || code === "C") return code === "C" ? "A" : code;
  return "";
}

/** Numeric counts of a side, or `undefined` for a binary marker. */
export function numericCounts(counts: GitLineCounts | undefined): { additions: number; deletions: number } | undefined {
  return counts && !("binary" in counts) ? counts : undefined;
}

function countsOf(entry: GitStatusEntry): GitLineCounts | undefined {
  const parts = [entry.staged, entry.unstaged].filter((part): part is GitLineCounts => !!part);
  if (!parts.length) return undefined;
  if (parts.some((part) => "binary" in part)) return { binary: true };
  return parts.reduce<{ additions: number; deletions: number }>(
    (sum, part) => {
      const counts = numericCounts(part)!;
      return { additions: sum.additions + counts.additions, deletions: sum.deletions + counts.deletions };
    },
    { additions: 0, deletions: 0 }
  );
}

function statusFile(entry: GitStatusEntry, staged: boolean): GitPanelFile {
  const counts = staged ? entry.staged : entry.unstaged ?? countsOf(entry);
  const letter = statusLetter(entry);
  const effective = counts ?? countsOf(entry);
  const numeric = numericCounts(effective);
  return {
    path: entry.path,
    letter,
    ...(effective ? { counts: effective } : {}),
    xy: entry.xy,
    untracked: entry.xy === "??",
    staged,
    ...(effective && "binary" in effective ? { binary: true } : {}),
    signature: `${entry.xy}:${numeric?.additions ?? 0}:${numeric?.deletions ?? 0}`,
  };
}

/** Files of the Unstaged filter: worktree changes, untracked included. */
export function unstagedFiles(status: GitStatusResult | undefined): GitPanelFile[] {
  return (status?.entries ?? []).filter(isUnstagedEntry).map((entry) => statusFile(entry, false));
}

/** Files of the Staged filter: index changes. */
export function stagedFiles(status: GitStatusResult | undefined): GitPanelFile[] {
  return (status?.entries ?? []).filter(isStagedEntry).map((entry) => statusFile(entry, true));
}

/** Files of the Uncommitted view: every status entry, `HEAD` to worktree. */
export function uncommittedFiles(status: GitStatusResult | undefined): GitPanelFile[] {
  return (status?.entries ?? []).map((entry) => ({
    ...statusFile(entry, isStagedEntry(entry)),
    staged: isStagedEntry(entry) || isUnstagedEntry(entry),
  }));
}

function changeFile(entry: GitBranchChangeEntry): GitPanelFile {
  const letter = entry.letter === "U" ? "U" : entry.letter;
  return {
    path: entry.path,
    ...(entry.from ? { from: entry.from } : {}),
    letter,
    ...(entry.counts ? { counts: entry.counts } : {}),
    untracked: letter === "U",
    signature: `${letter}:${entry.from ?? ""}:${
      numericCounts(entry.counts)?.additions ?? 0
    }:${numericCounts(entry.counts)?.deletions ?? 0}`,
  };
}

/** Files of the All branch changes filter. */
export function branchFiles(changes: GitBranchChanges | undefined): GitPanelFile[] {
  return (changes?.entries ?? []).map(changeFile);
}

/** The operations of the last turn: file tools after the last `turn/start`, writes and edits kept. */
export function lastTurnOperations(events: readonly GitSessionEvent[]): GitFileOp[] {
  let start = -1;
  events.forEach((event, index) => {
    if (event.type === "turn/start") start = index;
  });
  if (start < 0) return [];
  return fileOperations(events.slice(start)).filter((op) => op.kind === "write" || op.kind === "edit");
}

/** One file per path of the last turn, newest operation kept. */
export function lastTurnFiles(operations: readonly GitFileOp[]): GitPanelFile[] {
  const byPath = new Map<string, GitFileOp>();
  for (const op of operations) if (!byPath.has(op.path)) byPath.set(op.path, op);
  return [...byPath.entries()].map(([path, op]) => ({
    path,
    letter: op.isError ? "M" : op.kind === "write" ? "A" : "M",
    signature: `${op.id}:${op.time}`,
    untracked: false,
  }));
}

/** Files of one commit: the paths of its patch. */
export function commitFiles(diff: string): GitPanelFile[] {
  return parseUnifiedDiff(diff).files.map((file) => {
    const path = file.newPath === "/dev/null" ? file.oldPath.replace(/^a\//, "") : file.newPath.replace(/^b\//, "");
    const from = file.oldPath.replace(/^a\//, "");
    const added = file.hunks.reduce((sum, hunk) => sum + hunk.lines.filter((line) => line.kind === "add").length, 0);
    const removed = file.hunks.reduce((sum, hunk) => sum + hunk.lines.filter((line) => line.kind === "del").length, 0);
    const letter =
      file.oldPath === "/dev/null" ? "A" : file.newPath === "/dev/null" ? "D" : from !== path ? "R" : "";
    return {
      path,
      ...(from !== path && from !== "/dev/null" ? { from } : {}),
      letter,
      ...(file.binary
        ? { counts: { binary: true } }
        : added || removed
          ? { counts: { additions: added, deletions: removed } }
          : {}),
      binary: file.binary,
      signature: `${letter}:${added}:${removed}`,
    };
  });
}

/** Changed lines of the files listed. */
export function changedLines(files: readonly GitPanelFile[]): number {
  return files.reduce((sum, file) => {
    const counts = numericCounts(file.counts);
    return sum + (counts?.additions ?? 0) + (counts?.deletions ?? 0);
  }, 0);
}

/** Whether the filter is large: more than 100 files or more than 5000 changed lines. */
export function isLargeDiff(files: readonly GitPanelFile[]): boolean {
  return files.length > LARGE_FILES || changedLines(files) > LARGE_LINES;
}

/** Key of the viewed mark of one file with the tab. */
export function viewedKey(
  repository: string,
  worktree: string | undefined,
  filter: GitFilterKey,
  path: string
): string {
  return `${repository}|${worktree ?? ""}|${filter}|${path}`;
}

/** Saved shape of the tab. */
export interface GitChangesSavedState {
  readonly filter?: GitFilterKey;
  readonly fileListWidth?: number;
  readonly fileListOpen?: boolean;
  readonly previewHeight?: number;
  /** Viewed files with the signature they had: a changed signature drops the mark. */
  readonly viewed?: Readonly<Record<string, string>>;
}

/** Trims the viewed map to its newest 500 entries. */
export function trimViewed(viewed: Readonly<Record<string, string>>): Record<string, string> {
  const entries = Object.entries(viewed);
  return entries.length <= 500 ? { ...viewed } : Object.fromEntries(entries.slice(-500));
}

/**
 * Text sent to the conversation for a comment on the whole file (`line` absent), one line or a
 * range of lines on one side.
 */
export function commentMessage(path: string, line: number | undefined, text: string, lineEnd?: number): string {
  if (line === undefined) return `\`${path}\`: ${text}`;
  if (lineEnd === undefined || lineEnd === line) return `\`${path}\` line ${line}: ${text}`;
  const from = Math.min(line, lineEnd);
  const to = Math.max(line, lineEnd);
  return `\`${path}\` lines ${from}-${to}: ${text}`;
}
