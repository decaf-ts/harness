/**
 * @module harness-git/ui/helpers/session-operations
 * @description The file operations of a session, from its durable events.
 * @summary Folds `tool/call` and `tool/result` of the file tools into one operation per file and
 * call, newest first.
 */
import type { GitSessionEvent } from "../transport/git.transport";

export type GitFileOpKind = "read" | "write" | "edit";

/** One file operation of the session. */
export interface GitFileOp {
  /** Unique per call and file. */
  readonly id: string;
  readonly callId: string;
  readonly kind: GitFileOpKind;
  /** As the model spelled it. */
  readonly path: string;
  /** Epoch milliseconds of the call. */
  readonly time: number;
  readonly running: boolean;
  readonly isError: boolean;
  readonly errorText?: string;
  readonly edit?: { readonly oldString: string; readonly newString: string };
  /** Part of a patch that touches this file. */
  readonly patch?: string;
  readonly content?: string;
  /** Result of a read: `<line>|<text>` rows. */
  readonly read?: string;
}

const KINDS: Readonly<Record<string, GitFileOpKind>> = {
  fs_read: "read",
  fs_write: "write",
  fs_edit: "edit",
  str_replace: "edit",
  apply_patch: "edit",
};

const PATCH_FILE = /^(?:\*\*\* (?:Add|Update|Delete) File: |\+\+\+ (?:b\/)?)(.+)$/;

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

/** The part of a patch text that belongs to each file it names. */
export function patchSections(patch: string): Map<string, string> {
  const sections = new Map<string, string[]>();
  let lines: string[] | undefined;
  for (const line of patch.split("\n")) {
    // A move belongs to the file being updated, it does not end its part.
    if (line.startsWith("*** Move to: ")) continue;
    const header = PATCH_FILE.exec(line);
    if (header && header[1] !== "/dev/null") {
      lines = [];
      sections.set(header[1].trim(), lines);
    } else if (/^(?:\*\*\* |diff --git |--- )/.test(line)) {
      lines = undefined;
    } else {
      lines?.push(line);
    }
  }
  return new Map([...sections].map(([path, body]) => [path, body.join("\n")]));
}

interface Call {
  readonly name: string;
  readonly args: Record<string, unknown>;
  readonly time: number;
  result?: { content: string; isError: boolean; meta?: Record<string, unknown> };
}

/**
 * @description Folds the events of a session into its file operations
 * @param {readonly GitSessionEvent[]} events - events, oldest first.
 * @returns {GitFileOp[]} operations, newest first.
 */
export function fileOperations(events: readonly GitSessionEvent[]): GitFileOp[] {
  const calls = new Map<string, Call>();
  for (const event of events) {
    if (event.type !== "tool/call" && event.type !== "tool/result") continue;
    const call = event.payload["call"] as
      | { id?: string; name?: string; args?: Record<string, unknown> }
      | undefined;
    if (!call?.id || !call.name || !KINDS[call.name]) continue;
    if (event.type === "tool/call") {
      calls.set(call.id, { name: call.name, args: call.args ?? {}, time: event.ts });
      continue;
    }
    const known = calls.get(call.id);
    if (known) known.result = event.payload["result"] as Call["result"];
  }
  const operations: GitFileOp[] = [];
  for (const [callId, call] of calls) operations.push(...operationsOf(callId, call));
  return operations.sort((left, right) => right.time - left.time);
}

function operationsOf(callId: string, call: Call): GitFileOp[] {
  const { args, result, name } = call;
  const kind = KINDS[name];
  const base = {
    callId,
    kind,
    time: call.time,
    running: !result,
    isError: result?.isError === true,
    ...(result?.isError ? { errorText: result.content } : {}),
  };
  if (name === "apply_patch") {
    const sections = patchSections(text(args["input"]) ?? "");
    const files = result?.meta?.["files"] as
      | { relativePath?: string; relativeDestination?: string }[]
      | undefined;
    const paths = files?.length
      ? files.map((file) => ({ path: file.relativeDestination ?? file.relativePath ?? "", from: file.relativePath ?? "" }))
      : [...sections.keys()].map((path) => ({ path, from: path }));
    return paths
      .filter((file) => file.path)
      .map((file) => ({
        ...base,
        id: `${callId}:${file.path}`,
        path: file.path,
        patch: sections.get(file.from) ?? sections.get(file.path),
      }));
  }
  const path = text(args["path"]);
  if (!path) return [];
  const oldString = text(args["old_string"]) ?? text(args["old_str"]);
  const newString = text(args["new_string"]) ?? text(args["new_str"]);
  return [
    {
      ...base,
      id: callId,
      path,
      ...(kind === "edit" && oldString !== undefined && newString !== undefined
        ? { edit: { oldString, newString } }
        : {}),
      ...(kind === "write" ? { content: text(args["content"]) ?? "" } : {}),
      ...(kind === "read" && result && !result.isError ? { read: result.content } : {}),
    },
  ];
}

/**
 * @description The content a file is known to have had before an operation
 * @param {readonly GitFileOp[]} operations - operations, newest first.
 * @param {GitFileOp} before - the operation.
 * @returns {string | undefined} the last content written before it.
 */
export function contentBefore(
  operations: readonly GitFileOp[],
  before: GitFileOp
): string | undefined {
  return operations.find(
    (op) =>
      op.id !== before.id &&
      op.path === before.path &&
      op.time <= before.time &&
      !op.isError &&
      op.content !== undefined
  )?.content;
}

/** The numbered rows of a read result; notes without a number are left out. */
export function readLines(raw: string): { line: number; text: string }[] {
  const lines: { line: number; text: string }[] = [];
  for (const row of raw.split("\n")) {
    const match = /^\s*(\d+)\|(.*)$/.exec(row);
    if (match) lines.push({ line: Number(match[1]), text: match[2] });
  }
  return lines;
}
