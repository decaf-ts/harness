import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  Condition,
  ModelService,
  OrderDirection,
  PagingError,
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessError } from "../../../../shared/errors";
import { SESSION_PAGE_MAX } from "../../../../shared/session/page";
import type { EventBus } from "../../events/EventBus";
import { scrubSensitivePatterns } from "../../llm/redaction";
import {
  childEnvironment,
  isolatedEnvironment,
} from "../../tools/childEnvironment";
import type { SubprocessService } from "../../tools/SubprocessService";
import type { ToolExecutionContext } from "../../tools/Tool";
import {
  WORKSPACE_REGISTRY_CHANNEL,
  type WorkspaceRegistry,
} from "../../workspace/WorkspaceRegistry";
import { TaskError, TaskTransitionError } from "../errors";
import {
  WorkspaceCheckRun,
  WorkspaceChecks,
  type CheckRunResult,
  type WorkspaceCheck,
} from "./models";
import { CHECKS_FILE_VERSION, validateCi } from "./parse";
import { inferredSetup } from "./setup";
import { suggestChecks, type CheckSuggestion } from "./suggest";

/** Folder of the repository that holds the checks file. */
const CHECKS_FOLDER = ".harness";
/** Name of the checks file inside {@link CHECKS_FOLDER}. */
const CHECKS_FILE = "checks.json";
/** Biggest checks file read, in bytes. */
const MAX_FILE_BYTES = 64 * 1024;
/** Default time limit of the setup, in minutes. */
const DEFAULT_SETUP_MINUTES = 30;
/** Folder under the temporary directory that holds the package manager caches. */
const CACHE_FOLDER = "harness-checks";
/** Most characters of what a command printed that a run keeps, the last ones. */
const MAX_LOG_CHARS = 65536;
/** Most runs kept for each name in each workspace and place. */
const KEEP_RUNS = 20;
/** Runs one page of the history holds when `limit` is absent. */
const RUN_PAGE_LIMIT = 10;

/**
 * @description Where the checks that run come from
 * @summary `file` when the folder of the repository has `.harness/checks.json`,
 * `stored` when it has none and the workspace row holds checks or a setup, and
 * `none` when there are none.
 * @typedef {('file'|'stored'|'none')} ChecksSource
 * @category Tasks
 */
export type ChecksSource = "file" | "stored" | "none";

/**
 * @description What runs in the folder of a workspace
 * @summary The effective setup and checks of the winning source, and the state
 * of the `.harness/checks.json` file of the folder when one is there: its
 * SHA-256, whether the person approved that content, and why it cannot be read
 * when it is wrong. `checks` holds the checks of the winning source; the flow
 * runs nothing while `file.approved` is false or `file.error` is set.
 * `ownerWorkspaceId` is the workspace whose stored row answers (the workspace
 * itself, or the main copy when a copy of the repository has no row of its
 * own). `updatedAt` is the time of the stored row. `running` is present only
 * while a person runs the checks of this workspace.
 * @interface ChecksView
 * @category Tasks
 */
export interface ChecksView {
  workspaceId: string;
  ownerWorkspaceId: string;
  source: ChecksSource;
  setup?: string;
  setupMinutes: number;
  checks: WorkspaceCheck[];
  /** Time of the stored row that answers, when there is one. */
  updatedAt?: number;
  /** The person's run of the checks that is active, when one is. */
  running?: { names: string[]; current: string };
  /** The file exists and was not approved, or changed since. */
  file?: {
    hash: string;
    approved: boolean;
    error?: string;
    setup?: string;
    checks: WorkspaceCheck[];
  };
}

/**
 * @description What one check left
 * @summary `result` is `pass` when the command exited zero, `timeout` when it
 * passed its limit and `fail` for any other end (a command stopped by the
 * signal is `fail` here, and `stopped` on its kept row). `tail` is the last 20
 * lines, each cut at 500 characters and scrubbed. `seconds` is how long it ran,
 * rounded.
 * @interface CheckResult
 * @category Tasks
 */
export interface CheckResult {
  name: string;
  result: "pass" | "fail" | "timeout";
  seconds: number;
  tail: string;
}

/**
 * @description One kept run of a check, without its log
 * @summary The row of `harness_workspace_check_runs` as the routes answer it:
 * every field but the log and the command's output.
 * @interface CheckRunView
 * @category Tasks
 */
export interface CheckRunView {
  id: string;
  workspaceId: string;
  place: "workspace" | "task";
  taskId?: string;
  name: string;
  command: string;
  result: CheckRunResult;
  startedAt: number;
  seconds?: number;
  cut?: boolean;
}

/** The record of one check command, closed at its end. */
interface CheckOutcome {
  name: string;
  rowResult: CheckRunResult;
  result: "pass" | "fail" | "timeout";
  seconds: number;
  tail: string;
  log: string;
  cut: boolean;
}

/** One run of a person that is active for a workspace. */
interface ActiveRun {
  names: string[];
  pending: WorkspaceCheck[];
  current?: string;
  running: boolean;
  stopped: boolean;
  controller: AbortController;
}

interface ChecksFileRead {
  present: boolean;
  hash?: string;
  error?: string;
  body?: { setup?: string; setupMinutes: number; checks: WorkspaceCheck[] };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Whether an error is the timeout of a managed process. */
function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "ProcessTimeoutError";
}

/** Whether an error is the cancellation of a managed process by its signal. */
function isCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === "ProcessCancelledError";
}

/** Output captured by a timeout or cancellation error, when it carries one. */
function errorOutput(error: unknown): {
  stdout: string;
  stderr: string;
  truncated: boolean;
} {
  const output = (
    error as {
      output?: {
        stdout?: string;
        stderr?: string;
        stdoutTruncated?: boolean;
        stderrTruncated?: boolean;
      };
    }
  )?.output;
  if (!output) return { stdout: "", stderr: "", truncated: false };
  return {
    stdout: output.stdout ?? "",
    stderr: output.stderr ?? "",
    truncated: Boolean(output.stdoutTruncated || output.stderrTruncated),
  };
}

function combineOutput(stdout: string, stderr: string): string {
  return [stdout, stderr].filter((part) => part.length > 0).join("\n");
}

/** What a command printed: stdout, then stderr after a blank line when both have text. */
function printedOutput(stdout: string, stderr: string): string {
  return [stdout, stderr].filter((part) => part.length > 0).join("\n\n");
}

/**
 * Scrub secrets first, then keep the last {@link MAX_LOG_CHARS} characters, so
 * a cut never leaves half a secret.
 */
function keptLog(
  text: string,
  truncated = false
): { log: string; cut: boolean } {
  const scrubbed = scrubSensitivePatterns(text);
  const cut = truncated || scrubbed.length > MAX_LOG_CHARS;
  return {
    log: cut ? scrubbed.slice(-MAX_LOG_CHARS) : scrubbed,
    cut,
  };
}

/** Last 20 lines of a text, each cut at 500 characters and scrubbed. */
function tailOf(text: string): string {
  const body = text.replace(/\r\n/g, "\n").replace(/\n$/, "");
  if (!body.length) return "";
  const lines = body.split("\n").slice(-20);
  return scrubSensitivePatterns(
    lines.map((line) => line.slice(0, 500)).join("\n")
  );
}

/** Whether a `bash` program exists where this platform would find it. */
function bashAvailable(): boolean {
  if (process.platform !== "win32") return true;
  const path = process.env.PATH ?? "";
  return path
    .split(";")
    .filter(Boolean)
    .some((folder) => existsSync(join(folder, "bash.exe")));
}

/** A whole number from a query value, between 1 and `max`. */
function pageNumber(
  value: unknown,
  name: string,
  max: number,
  absent: number
): number {
  if (value === undefined || value === "") return absent;
  const text = String(value);
  if (!/^\d+$/.test(text)) {
    throw new TaskError(`"${name}" must be a whole number from 1 to ${max}`);
  }
  const number = Number(text);
  if (Number.isInteger(number) && number >= 1 && number <= max) return number;
  throw new TaskError(`"${name}" must be a whole number from 1 to ${max}`);
}

/** The view of a kept run, without its log. */
function runView(row: WorkspaceCheckRun): CheckRunView {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    place: row.place,
    ...(row.taskId !== undefined ? { taskId: row.taskId } : {}),
    name: row.name,
    command: row.command,
    result: row.result,
    startedAt: row.startedAt,
    ...(row.seconds !== undefined ? { seconds: row.seconds } : {}),
    ...(row.cut !== undefined ? { cut: row.cut } : {}),
  };
}

/**
 * @description The checks of a workspace: the row, the file and their commands
 * @summary Reads the `.harness/checks.json` file of a folder (real folder and
 * real file, at most 64 KiB, version 1, parsed and bounded) and the stored row
 * of the workspace; decides which one runs (the file only while its SHA-256 is
 * the approved one, else the stored row); approves a file by its hash; runs the
 * setup, the checks and each command through the subprocess seam, one after the
 * other, in the folder given. Every command is confined by the sandbox of
 * `SubprocessService`; refusal or absent isolation is a `fail`. The package
 * manager caches go under the temporary folder, never the home folder. Every
 * run of a check keeps one row in `harness_workspace_check_runs` from its start
 * to its end, with command, result, seconds and the last 65,536 characters of
 * its log without secrets; the last 20 runs of each name in each workspace and
 * place are kept. A person can run the checks of a workspace (one at a time),
 * stop them, read the last result of each check and the history by page, and
 * read the log of one run. A copy of the repository without checks of its own
 * uses the stored row of the main copy. It suggests checks from the files of
 * the folder (`suggest`) and writes `.harness/checks.json` from the stored row
 * (`writeFile`), approving what it wrote.
 * @class TaskChecksService
 * @extends Service
 * @category Tasks
 */
@service("harness-task-checks")
export class TaskChecksService extends Service {
  private subprocess?: SubprocessService;
  private repo?: ModelService<WorkspaceChecks>;
  private runRepo?: ModelService<WorkspaceCheckRun>;
  private mainFolderFind?: (folder: string) => Promise<string | undefined>;
  private readonly listeners = new Set<(workspaceId: string) => void>();
  private readonly active = new Map<string, ActiveRun>();
  private readonly queues = new Map<string, Promise<void>>();

  constructor() {
    super();
    try {
      const bus = Service.get<EventBus>("harness-event-bus");
      bus.register(WORKSPACE_REGISTRY_CHANNEL, "emit", (frame: unknown) => {
        this.registryFrame(frame);
      });
    } catch {
      // Without the event bus a removed workspace keeps its rows.
    }
  }

  /**
   * @description Give the checks the subprocess seam that runs its commands
   * @summary A new one replaces the previous; the disposer puts back
   * `undefined` when it is still the current one. With none, every command is a `fail`.
   * @param {SubprocessService} subprocess - the runner, with the long time limit.
   * @return {function(): void} stops using this subprocess service.
   * @category Tasks
   */
  useSubprocess(subprocess: SubprocessService): () => void {
    this.subprocess = subprocess;
    return () => {
      if (this.subprocess === subprocess) this.subprocess = undefined;
    };
  }

  /**
   * @description Give the checks the way to find the main copy of a repository
   * @summary A new one replaces the previous; the disposer puts back
   * `undefined` when it is still the current one. Without one, a copy of the
   * repository uses only its own checks.
   * @param {function(string): Promise<string|undefined>} find - answers the main folder of a linked checkout, or `undefined`.
   * @return {function(): void} stops using this finder.
   * @category Tasks
   */
  useMainFolder(
    find: (folder: string) => Promise<string | undefined>
  ): () => void {
    this.mainFolderFind = find;
    return () => {
      if (this.mainFolderFind === find) this.mainFolderFind = undefined;
    };
  }

  /**
   * @description Listen to the changes of the checks and the runs
   * @summary The listener receives the workspace whose checks or runs changed;
   * it is called after a save, after an approval, at the start and at the end
   * of each run, after `stop` and after a workspace left the list.
   * @param {function(string): void} listener - called with the workspace id.
   * @return {function(): void} stops listening.
   * @category Tasks
   */
  onChange(listener: (workspaceId: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(workspaceId: string): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(workspaceId);
      } catch {
        // A listener that throws never breaks the write.
      }
    }
  }

  private store(): ModelService<WorkspaceChecks> {
    this.repo ??= ModelService.forModel<
      WorkspaceChecks,
      ModelService<WorkspaceChecks>
    >(WorkspaceChecks);
    return this.repo;
  }

  private runs(): ModelService<WorkspaceCheckRun> {
    this.runRepo ??= ModelService.forModel<
      WorkspaceCheckRun,
      ModelService<WorkspaceCheckRun>
    >(WorkspaceCheckRun);
    return this.runRepo;
  }

  /** The run table for queries that page or order. */
  private runRows(): Repo<WorkspaceCheckRun> {
    return Repository.forModel<WorkspaceCheckRun, Repo<WorkspaceCheckRun>>(
      WorkspaceCheckRun
    ).override({
      forcePrepareSimpleQueries: false,
      forcePrepareComplexQueries: false,
    });
  }

  private async warn(
    args: MaybeContextualArg<any>[],
    message: string,
    error: unknown
  ): Promise<void> {
    try {
      const { log } = await this.logCtx(args, "runOne", true);
      log.warn(message, { error: messageOf(error) });
    } catch {
      // A missing logger never changes a result.
    }
  }

  private async storedRow(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceChecks | undefined> {
    try {
      return await this.store().read(workspaceId, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error instanceof HarnessError ? error : new TaskError(error);
    }
  }

  private async workspaceRoot(workspaceId: string): Promise<string> {
    const registry = Service.get<WorkspaceRegistry>(
      "harness-workspace-registry"
    );
    return registry.requireRoot(workspaceId);
  }

  /**
   * @description The workspace whose stored row answers for this one
   * @summary The workspace itself when it has a stored `WorkspaceChecks`; else
   * the main copy of its repository (`useMainFolder`, then `resolveByPath`)
   * when that workspace has a stored row; else itself.
   * @param {string} workspaceId - the workspace of the folder.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<string>} the workspace that owns the stored checks.
   * @category Tasks
   */
  async ownerOf(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const own = await this.storedRow(workspaceId, ...args);
    if (own) return workspaceId;
    if (!this.mainFolderFind) return workspaceId;
    let folder: string;
    try {
      folder = await this.workspaceRoot(workspaceId);
    } catch {
      return workspaceId;
    }
    let mainFolder: string | undefined;
    try {
      mainFolder = await this.mainFolderFind(folder);
    } catch {
      mainFolder = undefined;
    }
    if (!mainFolder) return workspaceId;
    let mainWorkspaceId: string | undefined;
    try {
      const registry = Service.get<WorkspaceRegistry>(
        "harness-workspace-registry"
      );
      const resolved = await registry.resolveByPath(mainFolder, ...args);
      mainWorkspaceId = resolved?.workspaceId;
    } catch {
      mainWorkspaceId = undefined;
    }
    if (!mainWorkspaceId || mainWorkspaceId === workspaceId) return workspaceId;
    const mainRow = await this.storedRow(mainWorkspaceId, ...args);
    return mainRow ? mainWorkspaceId : workspaceId;
  }

  private async readChecksFile(folder: string): Promise<ChecksFileRead> {
    const directory = join(folder, CHECKS_FOLDER);
    const path = join(directory, CHECKS_FILE);
    let dirInfo;
    try {
      dirInfo = await lstat(directory);
    } catch {
      return { present: false };
    }
    if (dirInfo.isSymbolicLink() || !dirInfo.isDirectory()) {
      return {
        present: true,
        hash: "",
        error: `The folder ${CHECKS_FOLDER} of the checks must be a real folder, not a link`,
      };
    }
    let info;
    try {
      info = await lstat(path);
    } catch {
      return { present: false };
    }
    if (info.isSymbolicLink() || !info.isFile()) {
      return {
        present: true,
        hash: "",
        error: `The file ${CHECKS_FOLDER}/${CHECKS_FILE} must be a real file, not a link`,
      };
    }
    if (info.size > MAX_FILE_BYTES) {
      return {
        present: true,
        hash: "",
        error: `The file ${CHECKS_FOLDER}/${CHECKS_FILE} is larger than 64 KiB`,
      };
    }
    const content = await readFile(path);
    if (content.byteLength > MAX_FILE_BYTES) {
      return {
        present: true,
        hash: "",
        error: `The file ${CHECKS_FOLDER}/${CHECKS_FILE} is larger than 64 KiB`,
      };
    }
    const hash = createHash("sha256").update(content).digest("hex");
    let parsed: unknown;
    try {
      parsed = JSON.parse(content.toString("utf8"));
    } catch (error: unknown) {
      return {
        present: true,
        hash,
        error: `The file ${CHECKS_FOLDER}/${CHECKS_FILE} is not valid JSON: ${messageOf(error)}`,
      };
    }
    try {
      return { present: true, hash, body: validateCi(parsed, { file: true }) };
    } catch (error: unknown) {
      return { present: true, hash, error: messageOf(error) };
    }
  }

  private hasStored(row: WorkspaceChecks | undefined): boolean {
    return Boolean(row?.setup || (row?.checks?.length ?? 0) > 0);
  }

  private storedView(row: WorkspaceChecks | undefined): {
    setup?: string;
    setupMinutes: number;
    checks: WorkspaceCheck[];
  } {
    return {
      ...(row?.setup ? { setup: row.setup } : {}),
      setupMinutes: row?.setupMinutes ?? DEFAULT_SETUP_MINUTES,
      checks: row?.checks ?? [],
    };
  }

  private runningOf(workspaceId: string): ChecksView["running"] | undefined {
    const active = this.active.get(workspaceId);
    if (!active) return undefined;
    return { names: [...active.names], current: active.current ?? "" };
  }

  /**
   * @description Read the checks of a workspace as its folder has them now
   * @summary Reads the stored row of its owner and the file of the workspace
   * folder; an unknown workspace is `404`.
   * @param {string} workspaceId - the workspace.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ChecksView>} what runs and from where.
   * @category Tasks
   */
  async view(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ChecksView> {
    const root = await this.workspaceRoot(workspaceId);
    return this.resolve(workspaceId, root, undefined, ...args);
  }

  /**
   * @description Decide what runs in a folder of a task
   * @summary Reads `.harness/checks.json` in `folder` and the stored row of
   * the owner workspace of `workspaceId` ({@link ownerOf}). A file that exists
   * decides the source: its setup, minutes and checks are answered with its
   * hash and whether it is approved (its hash is the stored `approvedFileHash`,
   * or one of `approved`, the hashes the person approved for this request). A
   * wrong file carries `error` and no checks. With no file the stored row
   * answers, else `source: "none"`.
   * @param {string} workspaceId - id of the workspace of the task.
   * @param {string} folder - folder whose file is read (the folder of the task).
   * @param {readonly string[]} [approved] - hashes approved for this request.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ChecksView>} what runs and from where.
   * @category Tasks
   */
  async resolve(
    workspaceId: string,
    folder: string,
    approved?: readonly string[],
    ...args: MaybeContextualArg<any>
  ): Promise<ChecksView> {
    const owner = await this.ownerOf(workspaceId, ...args);
    const row = await this.storedRow(owner, ...args);
    const stored = this.storedView(row);
    const running = this.runningOf(workspaceId);
    const base = {
      workspaceId,
      ownerWorkspaceId: owner,
      ...(row?.updatedAt !== undefined ? { updatedAt: row.updatedAt } : {}),
      ...(running ? { running } : {}),
    };
    const read = await this.readChecksFile(folder);
    if (!read.present) {
      return {
        ...base,
        source: this.hasStored(row) ? "stored" : "none",
        ...stored,
      };
    }
    if (read.error || !read.body) {
      return {
        ...base,
        source: "file",
        setupMinutes: DEFAULT_SETUP_MINUTES,
        checks: [],
        file: {
          hash: read.hash ?? "",
          approved: false,
          error: read.error ?? "The checks file could not be read",
          checks: [],
        },
      };
    }
    const hash = read.hash ?? "";
    const body = read.body;
    const approvedFlag =
      hash === row?.approvedFileHash || Boolean(approved?.includes(hash));
    return {
      ...base,
      source: "file",
      ...(approvedFlag && body.setup ? { setup: body.setup } : {}),
      setupMinutes: body.setupMinutes,
      checks: approvedFlag ? body.checks : [],
      file: {
        hash,
        approved: approvedFlag,
        ...(body.setup ? { setup: body.setup } : {}),
        checks: body.checks,
      },
    };
  }

  /** One change at a time for each workspace row. */
  private enqueue<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const result = previous.then(work, work);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    this.queues.set(key, tail);
    void tail.then(() => {
      if (this.queues.get(key) === tail) this.queues.delete(key);
    });
    return result;
  }

  /**
   * @description Save the stored checks of a workspace
   * @summary Validates the body like the repository file (without `version`,
   * with an optional `updatedAt` of the row it was read at): unknown keys are
   * refused with `400` naming the field; the stored `approvedFileHash` is kept
   * and written to the row of the owner workspace ({@link ownerOf}). When
   * `updatedAt` is there and is not the one of the stored row (0 when none),
   * the save is refused with `409` "The checks changed meanwhile" and nothing
   * is stored; the comparison and the write are one step in a queue by
   * workspace. `updatedAt` always grows. An unknown workspace is `404`.
   * @param {string} workspaceId - the workspace.
   * @param {unknown} body - `{ setup?, setupMinutes?, checks, updatedAt? }`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ChecksView>} the new view of the workspace.
   * @throws {TaskError} (400) when a field is invalid.
   * @throws {TaskTransitionError} (409) when the checks changed meanwhile.
   * @category Tasks
   */
  async save(
    workspaceId: string,
    body: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<ChecksView> {
    await this.logCtx(args, "save", true);
    const parsed = validateCi(body);
    const root = await this.workspaceRoot(workspaceId);
    const owner = await this.ownerOf(workspaceId, ...args);
    const requested = (
      body as { updatedAt?: unknown } | undefined
    )?.updatedAt;
    return this.enqueue(owner, async () => {
      const row = await this.storedRow(owner, ...args);
      if (
        requested !== undefined &&
        requested !== (row?.updatedAt ?? 0)
      ) {
        throw new TaskTransitionError("The checks changed meanwhile");
      }
      const before = row?.updatedAt ?? 0;
      const next = new WorkspaceChecks({
        id: owner,
        ...(parsed.setup ? { setup: parsed.setup } : {}),
        setupMinutes: parsed.setupMinutes,
        checks: parsed.checks,
        ...(row?.approvedFileHash
          ? { approvedFileHash: row.approvedFileHash }
          : {}),
        updatedAt: Math.max(Date.now(), before + 1),
      });
      if (row) await this.store().update(next, ...args);
      else await this.store().create(next, ...args);
      this.notify(owner);
      return this.resolve(workspaceId, root, undefined, ...args);
    });
  }

  /**
   * @description Approve the `.harness/checks.json` of the workspace folder
   * @summary Stores the hash as `approvedFileHash` only when it is the SHA-256
   * of the file of the folder of the workspace; a changed file or a hash that
   * is not its own is `409`. A wrong file cannot be approved. When the owner
   * of the workspace ({@link ownerOf}) is another workspace, the row of that
   * owner is written only when its approved hash is the same as this one; with
   * another content (or none) the row of this workspace is written, copying
   * `setup`, `setupMinutes` and `checks` from the owner and keeping the owner's
   * row unchanged.
   * @param {string} workspaceId - the workspace.
   * @param {string} hash - SHA-256 of the approved content.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ChecksView>} the new view of the workspace.
   * @throws {TaskTransitionError} (409) when the hash is not the one of the file.
   * @category Tasks
   */
  async approveFile(
    workspaceId: string,
    hash: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ChecksView> {
    await this.logCtx(args, "approveFile", true);
    const root = await this.workspaceRoot(workspaceId);
    const read = await this.readChecksFile(root);
    if (!read.present) {
      throw new TaskTransitionError(
        `There is no ${CHECKS_FOLDER}/${CHECKS_FILE} in the folder of the workspace`
      );
    }
    if (read.error || !read.hash) {
      throw new TaskTransitionError(
        `The file of the checks cannot be approved: ${read.error ?? "it could not be read"}`
      );
    }
    if (read.hash !== hash) {
      throw new TaskTransitionError(
        "The file of the checks changed. Look at it again."
      );
    }
    const owner = await this.ownerOf(workspaceId, ...args);
    return this.enqueue(owner, async () => {
      await this.storeApproval(workspaceId, owner, read.hash!, ...args);
      return this.resolve(workspaceId, root, undefined, ...args);
    });
  }

  /**
   * Store an approved file hash in the row that owns it, or in the row of this
   * workspace for a copy with another content; called inside the owner queue.
   */
  private async storeApproval(
    workspaceId: string,
    owner: string,
    hash: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const ownerRow = await this.storedRow(owner, ...args);
    if (owner === workspaceId || ownerRow?.approvedFileHash === hash) {
      const row = ownerRow;
      const before = row?.updatedAt ?? 0;
      const next = new WorkspaceChecks({
        ...(row ?? {}),
        id: owner,
        setupMinutes: row?.setupMinutes ?? DEFAULT_SETUP_MINUTES,
        checks: row?.checks ?? [],
        approvedFileHash: hash,
        updatedAt: Math.max(Date.now(), before + 1),
      });
      if (row) await this.store().update(next, ...args);
      else await this.store().create(next, ...args);
      this.notify(owner);
    } else {
      const ownRow = await this.storedRow(workspaceId, ...args);
      const before = ownRow?.updatedAt ?? 0;
      const next = new WorkspaceChecks({
        ...(ownRow ?? {}),
        id: workspaceId,
        ...(ownerRow?.setup ? { setup: ownerRow.setup } : {}),
        setupMinutes: ownerRow?.setupMinutes ?? DEFAULT_SETUP_MINUTES,
        checks: ownerRow?.checks ?? [],
        approvedFileHash: hash,
        updatedAt: Math.max(Date.now(), before + 1),
      });
      if (ownRow) await this.store().update(next, ...args);
      else await this.store().create(next, ...args);
      this.notify(workspaceId);
    }
  }

  /**
   * @description Suggest the checks of the folder of a workspace
   * @summary Calls `suggestChecks` on the folder of the workspace: the setup of
   * its lock file and one check for each script it knows, without storing or
   * running anything ({@link suggestChecks}). An unknown workspace is `404`.
   * @param {string} workspaceId - the workspace.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CheckSuggestion>} the setup, its minutes and the suggested checks.
   * @category Tasks
   */
  async suggest(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CheckSuggestion> {
    await this.logCtx(args, "suggest", true);
    const root = await this.workspaceRoot(workspaceId);
    return suggestChecks(root);
  }

  /**
   * @description Write `.harness/checks.json` from the stored checks and approve it
   * @summary Writes what is stored in the row of {@link ownerOf} into the folder
   * of the workspace. Nothing stored is `409` "There are no checks to write".
   * `.harness` is made when absent; when it is there and is a link or is not a
   * folder, `409` "The folder .harness is not a real folder". The file is
   * `{ "version": 1, "setup"?, "setupMinutes"?, "checks" }`, two spaces, a line
   * break at the end, created with the flag `wx` in one write; when it exists,
   * a link too, `409` "The file .harness/checks.json already exists" and
   * nothing changes. Then its SHA-256 is approved like {@link approveFile}:
   * in the owner's row, or in this workspace's row for a copy with another
   * content, and listeners are told. An unknown workspace is `404`.
   * @param {string} workspaceId - the workspace.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ChecksView>} the new view of the workspace.
   * @throws {TaskTransitionError} (409) when there is nothing to write, the folder is not real or the file exists.
   * @category Tasks
   */
  async writeFile(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ChecksView> {
    await this.logCtx(args, "writeFile", true);
    const root = await this.workspaceRoot(workspaceId);
    const owner = await this.ownerOf(workspaceId, ...args);
    return this.enqueue(owner, async () => {
      const row = await this.storedRow(owner, ...args);
      if (!this.hasStored(row)) {
        throw new TaskTransitionError("There are no checks to write");
      }
      const directory = join(root, CHECKS_FOLDER);
      await this.ensureChecksFolder(directory);
      const body = {
        version: CHECKS_FILE_VERSION,
        ...(row?.setup ? { setup: row.setup } : {}),
        ...(row?.setupMinutes !== undefined
          ? { setupMinutes: row.setupMinutes }
          : {}),
        checks: row?.checks ?? [],
      };
      const content = Buffer.from(
        `${JSON.stringify(body, null, 2)}\n`,
        "utf8"
      );
      const path = join(directory, CHECKS_FILE);
      try {
        await writeFile(path, content, { flag: "wx" });
      } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException)?.code === "EEXIST") {
          throw new TaskTransitionError(
            `The file ${CHECKS_FOLDER}/${CHECKS_FILE} already exists`
          );
        }
        throw error instanceof HarnessError ? error : new TaskError(error);
      }
      const hash = createHash("sha256").update(content).digest("hex");
      await this.storeApproval(workspaceId, owner, hash, ...args);
      return this.resolve(workspaceId, root, undefined, ...args);
    });
  }

  /** Makes `.harness` when absent; refuses a link or anything that is not a folder. */
  private async ensureChecksFolder(directory: string): Promise<void> {
    let info;
    try {
      info = await lstat(directory);
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
        throw error instanceof HarnessError ? error : new TaskError(error);
      }
      try {
        await mkdir(directory);
      } catch (createError: unknown) {
        if ((createError as NodeJS.ErrnoException)?.code === "EEXIST") {
          throw new TaskTransitionError(
            `The folder ${CHECKS_FOLDER} is not a real folder`
          );
        }
        throw createError instanceof HarnessError
          ? createError
          : new TaskError(createError);
      }
      return;
    }
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw new TaskTransitionError(
        `The folder ${CHECKS_FOLDER} is not a real folder`
      );
    }
  }

  /**
   * @description Whether a folder is the folder of the person (the workspace root)
   * @summary The inferred setup never runs there; only a task folder has one.
   * @private
   */
  private async isPersonFolder(
    workspaceId: string | undefined,
    folder: string
  ): Promise<boolean> {
    if (!workspaceId) return false;
    let root: string;
    try {
      root = await this.workspaceRoot(workspaceId);
    } catch {
      return false;
    }
    const actual = await realpath(folder).catch(() => resolve(folder));
    return resolve(actual) === resolve(root);
  }

  /**
   * @description Run the setup of a task folder before its checks or its agent
   * @summary Uses the setup of the view (the approved file or the stored row);
   * with none configured, the install of the lock file of the folder. Never
   * runs in the folder of the person (the workspace root). Answers `undefined`
   * when there is nothing to run. The kept row is named `setup` and its
   * `taskId` is the task of `record`.
   * @param {ChecksView} view - the checks view of the task folder.
   * @param {string} folder - the folder of the task.
   * @param {ToolExecutionContext} context - session, signal and folders of the command.
   * @param {{ workspaceId: string; taskId?: string }} record - workspace and task whose run is kept.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<(CheckResult & { runId: string }) | undefined>} the setup result and its row id, or `undefined` when none runs.
   * @category Tasks
   */
  async setup(
    view: ChecksView,
    folder: string,
    context: ToolExecutionContext,
    record: { workspaceId: string; taskId?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<(CheckResult & { runId: string }) | undefined> {
    if (await this.isPersonFolder(view.workspaceId, folder)) return undefined;
    const configured = view.setup?.trim() ? view.setup : undefined;
    const command = configured ?? (await inferredSetup(folder));
    if (!command) return undefined;
    const minutes = configured ? view.setupMinutes : DEFAULT_SETUP_MINUTES;
    return this.runOne(
      "setup",
      command,
      minutes,
      folder,
      context,
      record,
      ...args
    );
  }

  /**
   * @description Run the checks of a folder, one after the other
   * @summary Every check runs, also after a failure. Each is confined as a
   * command of the session of the context; the caches of the package managers
   * go under the temporary folder. Each keeps a row from its start to its end.
   * @param {string} folder - the folder of the task.
   * @param {readonly WorkspaceCheck[]} checks - the checks to run.
   * @param {ToolExecutionContext} context - session, signal and folders of the commands.
   * @param {{ workspaceId: string; taskId?: string }} record - workspace and task whose runs are kept.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<(CheckResult & { runId: string })[]>} one result for each check, in order.
   * @category Tasks
   */
  async run(
    folder: string,
    checks: readonly WorkspaceCheck[],
    context: ToolExecutionContext,
    record: { workspaceId: string; taskId?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<(CheckResult & { runId: string })[]> {
    const results: (CheckResult & { runId: string })[] = [];
    for (const check of checks) {
      results.push(
        await this.runOne(
          check.name,
          check.run,
          check.minutes,
          folder,
          context,
          record,
          ...args
        )
      );
    }
    return results;
  }

  /**
   * @description Run checks of a workspace for a person, one after the other
   * @summary Reads the checks of the workspace (`view`) and refuses with `409`
   * in this order: a run is already active ("The checks of this workspace are
   * running"), the file is wrong ("The file of the checks is wrong: <error>"),
   * the file waits for approval ("The checks of the repository wait for your
   * approval"), or there is no check ("This workspace has no checks"). A name
   * that is not among them is `400` `Unknown check "<name>"`. The workspace is
   * taken before the first `await` after the refusals, so two requests at once
   * start one. Answers the names, then runs them as `place: "workspace"` in the
   * folder of the workspace with `sessionId` `checks-<workspaceId>`, one after
   * the other, never the setup; a failure of one does not stop the others.
   * @param {string} workspaceId - the workspace.
   * @param {readonly string[] | undefined} names - the checks to run, or `undefined` for all.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ names: string[] }>} the names that will run.
   * @throws {TaskError} (400) for an unknown check name.
   * @throws {TaskTransitionError} (409) when they are refused.
   * @category Tasks
   */
  async runNow(
    workspaceId: string,
    names: readonly string[] | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<{ names: string[] }> {
    await this.logCtx(args, "runNow", true);
    const view = await this.view(workspaceId, ...args);
    const folder = await this.workspaceRoot(workspaceId);
    if (this.active.has(workspaceId)) {
      throw new TaskTransitionError("The checks of this workspace are running");
    }
    if (view.source === "file" && view.file?.error) {
      throw new TaskTransitionError(
        `The file of the checks is wrong: ${view.file.error}`
      );
    }
    if (
      view.source === "file" &&
      view.file &&
      !view.file.approved
    ) {
      throw new TaskTransitionError(
        "The checks of the repository wait for your approval"
      );
    }
    if (!view.checks.length) {
      throw new TaskTransitionError("This workspace has no checks");
    }
    let selected: WorkspaceCheck[];
    if (names === undefined) {
      selected = [...view.checks];
    } else {
      const wanted = new Set(names);
      for (const name of names) {
        if (!view.checks.some((check) => check.name === name)) {
          throw new TaskError(`Unknown check "${name}"`, 400);
        }
      }
      selected = view.checks.filter((check) => wanted.has(check.name));
    }
    const controller = new AbortController();
    const active: ActiveRun = {
      names: selected.map((check) => check.name),
      pending: [...selected],
      running: false,
      stopped: false,
      controller,
    };
    this.active.set(workspaceId, active);
    this.notify(workspaceId);
    void this.runPersonRun(workspaceId, folder, active, args);
    return { names: active.names };
  }

  /** Runs the checks of a person one after the other, outside the request. */
  private async runPersonRun(
    workspaceId: string,
    folder: string,
    active: ActiveRun,
    args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const context: ToolExecutionContext = {
      sessionId: `checks-${workspaceId}`,
      workspaceRoot: folder,
      workingDirectory: folder,
      signal: active.controller.signal,
    };
    try {
      while (!active.stopped && !active.controller.signal.aborted) {
        const next = active.pending.shift();
        if (!next) break;
        active.current = next.name;
        active.running = true;
        try {
          await this.runOne(
            next.name,
            next.run,
            next.minutes,
            folder,
            context,
            { workspaceId },
            ...args
          );
        } catch {
          // runOne records its own failures; one check never stops the others.
        } finally {
          active.running = false;
        }
      }
    } finally {
      if (this.active.get(workspaceId) === active) {
        this.active.delete(workspaceId);
      }
      this.notify(workspaceId);
    }
  }

  /**
   * @description Stop the person's run of the checks of a workspace
   * @summary Aborts the command that runs; no other check starts. Answers how
   * many were running or waiting, 0 when none was.
   * @param {string} workspaceId - the workspace.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ stopped: number }>} how many were stopped.
   * @throws {TaskError} (404) when the workspace is not registered.
   * @category Tasks
   */
  async stop(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ stopped: number }> {
    await this.logCtx(args, "stop", true);
    await this.workspaceRoot(workspaceId);
    return this.abortActive(workspaceId);
  }

  /** Stops what runs in a workspace without asking the registry whether it still exists. */
  private abortActive(workspaceId: string): { stopped: number } {
    const active = this.active.get(workspaceId);
    if (!active) return { stopped: 0 };
    if (active.stopped) return { stopped: 0 };
    const count = (active.running ? 1 : 0) + active.pending.length;
    active.stopped = true;
    active.pending = [];
    active.controller.abort();
    this.notify(workspaceId);
    return { stopped: count };
  }

  /**
   * @description Read the newest run of each check of the workspace
   * @summary For each check that `view` gives, and no other name, the newest
   * row with `place: "workspace"` of this workspace; a check that never ran is
   * left out. The log is never read.
   * @param {string} workspaceId - the workspace.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CheckRunView[]>} one view for each check that ran, in the order of `view`.
   * @category Tasks
   */
  async last(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CheckRunView[]> {
    await this.logCtx(args, "last", true);
    const view = await this.view(workspaceId, ...args);
    const names = view.checks.map((check) => check.name);
    if (!names.length) return [];
    const rows = (await this.runRows()
      .select()
      .where(
        Condition.attr<WorkspaceCheckRun>("workspaceId")
          .eq(workspaceId)
          .and(Condition.attr<WorkspaceCheckRun>("place").eq("workspace"))
      )
      .orderBy("startedAt", OrderDirection.DSC)
      .thenBy("id", OrderDirection.ASC)
      .execute(...args)) as WorkspaceCheckRun[];
    const newest = new Map<string, WorkspaceCheckRun>();
    for (const row of rows) {
      if (!names.includes(row.name)) continue;
      if (!newest.has(row.name)) newest.set(row.name, row);
    }
    return names
      .map((name) => newest.get(name))
      .filter((row): row is WorkspaceCheckRun => row !== undefined)
      .map(runView);
  }

  /**
   * @description One page of the runs of a workspace, newest first
   * @summary Ordered by `startedAt` descending then `id` ascending. `limit` is
   * 1 to `SESSION_PAGE_MAX` (10 when absent), `page` from 1; a value that is
   * not such a number is `400`. After the last page there are no rows and the
   * total is still answered. The log is never read.
   * @param {string} workspaceId - the workspace.
   * @param {{ page?: unknown; limit?: unknown; taskId?: string }} query - the page, rows of a page and optional task filter.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ rows: CheckRunView[]; total: number }>} the rows without the log and the total.
   * @throws {TaskError} (400) when `page` or `limit` is not a whole number in its range.
   * @category Tasks
   */
  async page(
    workspaceId: string,
    query: { page?: unknown; limit?: unknown; taskId?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<{ rows: CheckRunView[]; total: number }> {
    await this.logCtx(args, "page", true);
    await this.workspaceRoot(workspaceId);
    const page = pageNumber(query?.page, "page", Number.MAX_SAFE_INTEGER, 1);
    const limit = pageNumber(query?.limit, "limit", SESSION_PAGE_MAX, RUN_PAGE_LIMIT);
    let where = Condition.attr<WorkspaceCheckRun>("workspaceId").eq(
      workspaceId
    );
    if (typeof query?.taskId === "string" && query.taskId.length > 0) {
      where = where.and(
        Condition.attr<WorkspaceCheckRun>("taskId").eq(query.taskId)
      );
    }
    const pager = await this.runRows()
      .select()
      .where(where)
      .orderBy("startedAt", OrderDirection.DSC)
      .thenBy("id", OrderDirection.ASC)
      .paginate(limit, ...args);
    let rows: WorkspaceCheckRun[] = [];
    try {
      rows = (await pager.page(page, ...args)) as WorkspaceCheckRun[];
    } catch (error: unknown) {
      if (!(error instanceof PagingError)) throw error;
    }
    return { rows: rows.map(runView), total: pager.count ?? 0 };
  }

  /**
   * @description Read the log kept for one run
   * @summary A run of another workspace, or none, is `404`.
   * @param {string} workspaceId - the workspace.
   * @param {string} runId - id of the kept run.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ log: string; cut: boolean }>} the kept log and whether it was cut.
   * @throws {TaskError} (404) when the run does not exist or belongs to another workspace.
   * @category Tasks
   */
  async runLog(
    workspaceId: string,
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ log: string; cut: boolean }> {
    await this.logCtx(args, "runLog", true);
    let row: WorkspaceCheckRun;
    try {
      row = await this.runs().read(runId, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new TaskError("The check run was not found", 404);
      }
      throw error instanceof HarnessError ? error : new TaskError(error);
    }
    if (!row || row.workspaceId !== workspaceId) {
      throw new TaskError("The check run was not found", 404);
    }
    return { log: row.log ?? "", cut: Boolean(row.cut) };
  }

  /**
   * @description Leave what was running as stopped after a start
   * @summary Every row still `running` becomes `stopped`. Nothing runs.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves when the rows are settled.
   * @category Tasks
   */
  async recover(...args: MaybeContextualArg<any>): Promise<void> {
    await this.logCtx(args, "recover", true);
    this.active.clear();
    const rows = (await this.runRows()
      .select()
      .where(Condition.attr<WorkspaceCheckRun>("result").eq("running"))
      .execute(...args)) as WorkspaceCheckRun[];
    const changed = new Set<string>();
    for (const row of rows) {
      await this.runs().update(
        new WorkspaceCheckRun({ ...row, result: "stopped" }),
        ...args
      );
      changed.add(row.workspaceId);
    }
    for (const workspaceId of changed) this.notify(workspaceId);
  }

  /** One run of a check: its row from the start to the end, and its result. */
  private async runOne(
    name: string,
    command: string,
    minutes: number,
    folder: string,
    context: ToolExecutionContext,
    record: { workspaceId: string; taskId?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<CheckResult & { runId: string }> {
    const started = Date.now();
    const elapsed = (): number => Math.round((Date.now() - started) / 1000);
    const runId = randomUUID();
    const place: "workspace" | "task" =
      record.taskId !== undefined ? "task" : "workspace";
    const initial = new WorkspaceCheckRun({
      id: runId,
      workspaceId: record.workspaceId,
      place,
      ...(record.taskId !== undefined ? { taskId: record.taskId } : {}),
      name,
      command,
      result: "running",
      startedAt: started,
    });
    try {
      await this.runs().create(initial, ...args);
    } catch (error: unknown) {
      await this.warn(args, "Could not keep the start of a check run", error);
    }
    this.notify(record.workspaceId);
    const finish = async (outcome: CheckOutcome): Promise<CheckResult & { runId: string }> => {
      const seconds = outcome.seconds;
      try {
        await this.runs().update(
          new WorkspaceCheckRun({
            ...initial,
            result: outcome.rowResult,
            seconds,
            log: outcome.log,
            cut: outcome.cut,
          }),
          ...args
        );
      } catch (error: unknown) {
        await this.warn(args, "Could not keep the end of a check run", error);
      }
      try {
        await this.prune(record.workspaceId, place, name, ...args);
      } catch (error: unknown) {
        await this.warn(args, "Could not prune the check runs", error);
      }
      this.notify(record.workspaceId);
      return {
        name: outcome.name,
        result: outcome.result,
        seconds,
        tail: outcome.tail,
        runId,
      };
    };
    const failed = (
      rowResult: "fail" | "timeout" | "stopped",
      result: "fail" | "timeout",
      text: string,
      truncated = false
    ): Promise<CheckResult & { runId: string }> => {
      const kept = keptLog(text, truncated);
      return finish({
        name,
        rowResult,
        result,
        seconds: elapsed(),
        tail: tailOf(text),
        log: kept.log,
        cut: kept.cut,
      });
    };
    if (!this.subprocess) {
      return failed("fail", "fail", "The subprocess service is not available");
    }
    if (!bashAvailable()) {
      return failed("fail", "fail", "bash was not found");
    }
    const base = join(tmpdir(), CACHE_FOLDER);
    const npmCache = join(base, "npm-cache");
    const pnpmStore = join(base, "pnpm-store");
    const yarnCache = join(base, "yarn-cache");
    try {
      await mkdir(base, { recursive: true });
      await Promise.all([
        mkdir(npmCache, { recursive: true }),
        mkdir(pnpmStore, { recursive: true }),
        mkdir(yarnCache, { recursive: true }),
      ]);
    } catch {
      // The command itself says when its cache folder cannot be created.
    }
    try {
      const result = await this.subprocess.run(
        ["bash", "-lc", command],
        {
          sessionId: context.sessionId,
          workspaceRoot: folder,
          workingDirectory: folder,
          signal: context.signal,
        },
        {
          cwd: folder,
          timeoutMs: Math.max(1, minutes) * 60_000,
          toolName: "task_checks",
          env: isolatedEnvironment(
            childEnvironment({
              npm_config_cache: npmCache,
              npm_config_store_dir: pnpmStore,
              YARN_CACHE_FOLDER: yarnCache,
            })
          ),
        }
      );
      const output = combineOutput(result.stdout, result.stderr);
      const printed = printedOutput(result.stdout, result.stderr);
      const truncated = Boolean(
        result.stdoutTruncated || result.stderrTruncated
      );
      if (context.signal?.aborted) {
        return failed("stopped", "fail", printed, truncated);
      }
      if (result.sandboxDenied) {
        const text = `${printed}\nThe sandbox refused this command.`.trim();
        return failed("fail", "fail", text, truncated);
      }
      const kept = keptLog(printed, truncated);
      return finish({
        name,
        rowResult: result.exitCode === 0 ? "pass" : "fail",
        result: result.exitCode === 0 ? "pass" : "fail",
        seconds: elapsed(),
        tail: tailOf(output),
        log: kept.log,
        cut: kept.cut,
      });
    } catch (error: unknown) {
      if (isTimeout(error)) {
        const output = errorOutput(error);
        return failed(
          "timeout",
          "timeout",
          printedOutput(output.stdout, output.stderr) || messageOf(error),
          output.truncated
        );
      }
      if (isCancelled(error) || context.signal?.aborted) {
        const output = errorOutput(error);
        return failed(
          "stopped",
          "fail",
          printedOutput(output.stdout, output.stderr),
          output.truncated
        );
      }
      const output = errorOutput(error);
      const captured = combineOutput(output.stdout, output.stderr);
      const detail = messageOf(error);
      return failed(
        "fail",
        "fail",
        captured ? `${captured}\n${detail}` : detail,
        output.truncated
      );
    }
  }

  /** Keep the newest {@link KEEP_RUNS} runs of a name in a workspace and place, never one running. */
  private async prune(
    workspaceId: string,
    place: "workspace" | "task",
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const rows = (await this.runRows()
      .select()
      .where(
        Condition.attr<WorkspaceCheckRun>("workspaceId")
          .eq(workspaceId)
          .and(Condition.attr<WorkspaceCheckRun>("place").eq(place))
          .and(Condition.attr<WorkspaceCheckRun>("name").eq(name))
      )
      .orderBy("startedAt", OrderDirection.DSC)
      .thenBy("id", OrderDirection.ASC)
      .execute(...args)) as WorkspaceCheckRun[];
    for (const row of rows.slice(KEEP_RUNS)) {
      if (row.result === "running") continue;
      await this.runs().delete(row.id, ...args);
    }
  }

  /** Handles the workspace registry frames this service cares about. */
  private registryFrame(frame: unknown): void {
    if (!frame || typeof frame !== "object") return;
    const value = frame as { type?: unknown; workspaceId?: unknown };
    if (value.type !== "remove") return;
    if (typeof value.workspaceId !== "string" || !value.workspaceId) return;
    void this.removeWorkspace(value.workspaceId);
  }

  /** Stops what runs in a removed workspace and deletes its runs and its checks row. */
  private async removeWorkspace(workspaceId: string): Promise<void> {
    const args: MaybeContextualArg<any>[] = [];
    try {
      this.abortActive(workspaceId);
    } catch (error: unknown) {
      await this.warn(args, "Could not stop the checks of a removed workspace", error);
    }
    try {
      const rows = (await this.runRows()
        .select()
        .where(Condition.attr<WorkspaceCheckRun>("workspaceId").eq(workspaceId))
        .execute()) as WorkspaceCheckRun[];
      for (const row of rows) {
        await this.runs().delete(row.id);
      }
    } catch (error: unknown) {
      await this.warn(args, "Could not delete the runs of a removed workspace", error);
    }
    try {
      const row = await this.storedRow(workspaceId);
      if (row) await this.store().delete(workspaceId);
    } catch (error: unknown) {
      await this.warn(args, "Could not delete the checks of a removed workspace", error);
    }
    this.notify(workspaceId);
  }
}
