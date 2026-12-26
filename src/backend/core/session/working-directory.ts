import { isAbsolute, resolve as resolvePath } from "node:path";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import { sessionEventTypes, type SessionEvent } from "../../../shared/session/models";
import type { SessionLogService } from "./SessionLogService";

export const WORKSPACE_ROOT_CHANGE_EVENT = "workspace-root/change";
export const WORKING_DIRECTORY_CHANGE_EVENT = "working-directory/change";

/**
 * @description Safe folder name of a session under `.harness/sessions`
 * @summary Replaces every character outside letters, digits, `.`, `_` and `-`
 * with `_`; one function for the tool runtime and for session deletion.
 * @param {string} sessionId - the session id.
 * @return {string} the folder name.
 * @function sessionFolderName
 */
export function sessionFolderName(sessionId: string): string {
  return String(sessionId).replace(/[^a-zA-Z0-9._-]/g, "_");
}

/**
 * @description Per-session working directory under a workspace root
 * @summary `<root>/.harness/sessions/<name>` where the name comes from
 * {@link sessionFolderName}; one function for the tool runtime and for session
 * deletion.
 * @param {string} sessionId - the session id.
 * @param {string} root - the workspace root.
 * @return {string} the session working directory path.
 * @function sessionWorkingDirectory
 */
export function sessionWorkingDirectory(
  sessionId: string,
  root: string
): string {
  const base = String(root).replace(/[\\/]+$/, "");
  return `${base}/.harness/sessions/${sessionFolderName(sessionId)}`;
}

export type WorkingDirectoryErrorCode =
  | "WORKING_DIRECTORY_INVALID"
  | "WORKING_DIRECTORY_NOT_FOUND"
  | "WORKING_DIRECTORY_UNAVAILABLE";

const ERROR_STATUS: Record<WorkingDirectoryErrorCode, number> = {
  WORKING_DIRECTORY_INVALID: 400,
  WORKING_DIRECTORY_NOT_FOUND: 404,
  WORKING_DIRECTORY_UNAVAILABLE: 503,
};

export class WorkingDirectoryError extends HarnessError {
  readonly workingDirectoryCode: WorkingDirectoryErrorCode;

  constructor(message: string, code: WorkingDirectoryErrorCode) {
    super(message, "WorkingDirectoryError", ERROR_STATUS[code]);
    this.workingDirectoryCode = code;
  }
}

export interface WorkingDirectoryChange {
  sessionId: string;
  cwd: string;
  previousCwd: string | null;
  recovered: boolean;
  createdAt: number;
  seq: number;
}

export interface WorkingDirectoryState {
  sessionId: string;
  cwd: string | null;
  eventSeq: number;
  changes: WorkingDirectoryChange[];
}

export interface WorkingDirectoryServiceOptions {
  sessions: Pick<SessionLogService, "append" | "history" | "flush">;
  defaultDirectory?: string;
  now?: () => number;
  validate?: (cwd: string) => boolean | Promise<boolean>;
}

export function registerWorkingDirectoryEventTypes(
  registry: typeof sessionEventTypes = sessionEventTypes
): () => void {
  const disposeLegacy = registry.register({
    type: WORKING_DIRECTORY_CHANGE_EVENT,
    description:
      "Legacy working-directory change event; readers ignore it in favor of workspace-root/change",
  });
  const disposeRoot = registry.register({
    type: WORKSPACE_ROOT_CHANGE_EVENT,
    description:
      "A host move of the session working directory that survives restart and replay",
  });
  return () => {
    disposeRoot();
    disposeLegacy();
  };
}

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function asWorkingDirectoryChange(
  event: SessionEvent
): WorkingDirectoryChange | null {
  if (!event || event.type !== WORKSPACE_ROOT_CHANGE_EVENT) return null;
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const cwd = payload.cwd;
  if (typeof cwd !== "string" || cwd.length === 0) return null;
  return {
    sessionId:
      typeof payload.sessionId === "string" && payload.sessionId.length > 0
        ? payload.sessionId
        : event.sessionId,
    cwd,
    previousCwd:
      typeof payload.previousCwd === "string" ? payload.previousCwd : null,
    recovered: payload.recovered === true,
    createdAt: asFiniteNumber(payload.createdAt) ?? event.ts ?? 0,
    seq: event.seq,
  };
}

function foldChanges(events: readonly SessionEvent[]): WorkingDirectoryChange[] {
  const changes: WorkingDirectoryChange[] = [];
  for (const event of events) {
    const change = asWorkingDirectoryChange(event);
    if (change) changes.push(change);
  }
  return changes;
}

export class WorkingDirectoryService {
  private readonly sessions: Pick<
    SessionLogService,
    "append" | "history" | "flush"
  >;
  private readonly defaultDirectory?: string;
  private readonly now: () => number;
  private readonly validate?: (cwd: string) => boolean | Promise<boolean>;

  constructor(options: WorkingDirectoryServiceOptions) {
    if (!options?.sessions) {
      throw new HarnessError(
        "WorkingDirectoryService requires a session log"
      );
    }
    this.sessions = options.sessions;
    this.defaultDirectory = options.defaultDirectory;
    this.now = options.now ?? Date.now;
    this.validate = options.validate;
  }

  async changes(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkingDirectoryChange[]> {
    const events = await this.sessions.history(sessionId, ...args);
    return foldChanges(events);
  }

  async replay(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkingDirectoryState> {
    const changes = await this.changes(sessionId, ...args);
    const last = changes[changes.length - 1];
    return {
      sessionId,
      cwd: last ? last.cwd : this.defaultDirectory ?? null,
      eventSeq: last ? last.seq : -1,
      changes,
    };
  }

  async current(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string | null> {
    const state = await this.replay(sessionId, ...args);
    return state.cwd;
  }

  async set(
    sessionId: string,
    target: string,
    options: { recovered?: boolean } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<WorkingDirectoryChange> {
    if (!sessionId) {
      throw new HarnessError("A session id is required to set a directory");
    }
    if (typeof target !== "string" || target.trim().length === 0) {
      throw new WorkingDirectoryError(
        "working-directory: path must not be empty",
        "WORKING_DIRECTORY_INVALID"
      );
    }
    const previousCwd = await this.current(sessionId, ...args);
    const base = previousCwd ?? this.defaultDirectory ?? process.cwd();
    const cwd = isAbsolute(target) ? target : resolvePath(base, target);
    if (!isAbsolute(cwd)) {
      throw new WorkingDirectoryError(
        `working-directory: cannot resolve "${target}" to an absolute path`,
        "WORKING_DIRECTORY_INVALID"
      );
    }
    if (this.validate && !(await this.validate(cwd))) {
      throw new WorkingDirectoryError(
        `working-directory: directory does not exist: ${JSON.stringify(cwd)}`,
        "WORKING_DIRECTORY_NOT_FOUND"
      );
    }
    const createdAt = this.now();
    const event = await this.sessions.append(
      sessionId,
      WORKSPACE_ROOT_CHANGE_EVENT,
      {
        sessionId,
        cwd,
        previousCwd: previousCwd ?? this.defaultDirectory ?? null,
        recovered: options.recovered === true,
        createdAt,
      },
      ...args
    );
    await this.sessions.flush(sessionId, ...args);
    const change = asWorkingDirectoryChange(event);
    if (!change) {
      throw new HarnessError(
        `Failed to record the working directory for session "${sessionId}"`
      );
    }
    return change;
  }

  async ensure(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const current = await this.current(sessionId, ...args);
    if (current) {
      if (!this.validate || (await this.validate(current))) return current;
    }
    const fallback = this.defaultDirectory;
    if (fallback) {
      if (!this.validate || (await this.validate(fallback))) return fallback;
    }
    throw new WorkingDirectoryError(
      `working-directory: neither the current directory ${JSON.stringify(
        current
      )} nor a fallback directory is available for session "${sessionId}"`,
      "WORKING_DIRECTORY_UNAVAILABLE"
    );
  }

  contextText(cwd: string | null): string {
    if (!cwd) return "";
    return `Current working directory: ${JSON.stringify(cwd)}.`;
  }

  async render(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    return this.contextText(await this.current(sessionId, ...args));
  }
}
