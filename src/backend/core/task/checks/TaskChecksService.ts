import "reflect-metadata";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, readFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessError } from "../../../../shared/errors";
import { scrubSensitivePatterns } from "../../llm/redaction";
import {
  childEnvironment,
  isolatedEnvironment,
} from "../../tools/childEnvironment";
import type { SubprocessService } from "../../tools/SubprocessService";
import type { ToolExecutionContext } from "../../tools/Tool";
import type { WorkspaceRegistry } from "../../workspace/WorkspaceRegistry";
import { TaskError, TaskTransitionError } from "../errors";
import { WorkspaceChecks, type WorkspaceCheck } from "./models";
import { validateCi } from "./parse";
import { inferredSetup } from "./setup";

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
 * @interface ChecksView
 * @category Tasks
 */
export interface ChecksView {
  workspaceId: string;
  source: ChecksSource;
  setup?: string;
  setupMinutes: number;
  checks: WorkspaceCheck[];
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
 * passed its limit and `fail` for any other end. `tail` is the last 20 lines,
 * each cut at 500 characters and scrubbed. `seconds` is how long it ran, rounded.
 * @interface CheckResult
 * @category Tasks
 */
export interface CheckResult {
  name: string;
  result: "pass" | "fail" | "timeout";
  seconds: number;
  tail: string;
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

/** Output captured by a timeout error, when it carries one. */
function timeoutOutput(error: unknown): string {
  const output = (error as { output?: { stdout?: string; stderr?: string } })
    ?.output;
  if (!output) return "";
  return combineOutput(output.stdout ?? "", output.stderr ?? "");
}

function combineOutput(stdout: string, stderr: string): string {
  return [stdout, stderr].filter((part) => part.length > 0).join("\n");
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

/**
 * @description The checks of a workspace: the row, the file and their commands
 * @summary Reads the `.harness/checks.json` file of a folder (real folder and
 * real file, at most 64 KiB, version 1, parsed and bounded) and the stored row
 * of the workspace; decides which one runs (the file only while its SHA-256 is
 * the approved one, else the stored row); approves a file by its hash; runs the
 * setup, the checks and each command through the subprocess seam, one after the
 * other, in the folder given. Every command is confined by the sandbox of
 * `SubprocessService`; refusal or absent isolation is a `fail`. The package
 * manager caches go under the temporary folder, never the home folder.
 * @class TaskChecksService
 * @extends Service
 * @category Tasks
 */
@service("harness-task-checks")
export class TaskChecksService extends Service {
  private subprocess?: SubprocessService;
  private repo?: ModelService<WorkspaceChecks>;

  constructor() {
    super();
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

  private store(): ModelService<WorkspaceChecks> {
    this.repo ??= ModelService.forModel<
      WorkspaceChecks,
      ModelService<WorkspaceChecks>
    >(WorkspaceChecks);
    return this.repo;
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

  private async workspaceRoot(
    workspaceId: string
  ): Promise<string> {
    const registry = Service.get<WorkspaceRegistry>(
      "harness-workspace-registry"
    );
    return registry.requireRoot(workspaceId);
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

  /**
   * @description Read the checks of a workspace as its folder has them now
   * @summary Reads the stored row and the file of the workspace folder; an
   * unknown workspace is `404`.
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
   * `workspaceId`. A file that exists decides the source: its setup, minutes
   * and checks are answered with its hash and whether it is approved (its hash
   * is the stored `approvedFileHash`, or one of `approved`, the hashes the
   * person approved for this request). A wrong file carries `error` and no
   * checks. With no file the stored row answers, else `source: "none"`.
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
    const row = await this.storedRow(workspaceId ?? "", ...args);
    const stored = this.storedView(row);
    const read = await this.readChecksFile(folder);
    if (!read.present) {
      return {
        workspaceId,
        source: this.hasStored(row) ? "stored" : "none",
        ...stored,
      };
    }
    if (read.error || !read.body) {
      return {
        workspaceId,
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
      workspaceId,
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

  /**
   * @description Save the stored checks of a workspace
   * @summary Validates the body like the repository file (without `version`):
   * unknown keys are refused with `400` naming the field; the stored
   * `approvedFileHash` is kept. An unknown workspace is `404`.
   * @param {string} workspaceId - the workspace.
   * @param {unknown} body - `{ setup?, setupMinutes?, checks }`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ChecksView>} the new view of the workspace.
   * @throws {TaskError} (400) when a field is invalid.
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
    const row = await this.storedRow(workspaceId, ...args);
    const next = new WorkspaceChecks({
      id: workspaceId,
      ...(parsed.setup ? { setup: parsed.setup } : {}),
      setupMinutes: parsed.setupMinutes,
      checks: parsed.checks,
      ...(row?.approvedFileHash
        ? { approvedFileHash: row.approvedFileHash }
        : {}),
      updatedAt: Date.now(),
    });
    if (row) await this.store().update(next, ...args);
    else await this.store().create(next, ...args);
    return this.resolve(workspaceId, root, undefined, ...args);
  }

  /**
   * @description Approve the `.harness/checks.json` of the workspace folder
   * @summary Stores the hash as `approvedFileHash` only when it is the SHA-256
   * of the file of the folder of the workspace; a changed file or a hash that
   * is not its own is `409`. A wrong file cannot be approved.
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
    const row = await this.storedRow(workspaceId, ...args);
    const next = new WorkspaceChecks({
      ...(row ?? {}),
      id: workspaceId,
      setupMinutes: row?.setupMinutes ?? DEFAULT_SETUP_MINUTES,
      checks: row?.checks ?? [],
      approvedFileHash: read.hash,
      updatedAt: Date.now(),
    });
    if (row) await this.store().update(next, ...args);
    else await this.store().create(next, ...args);
    return this.resolve(workspaceId, root, undefined, ...args);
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
   * when there is nothing to run.
   * @param {ChecksView} view - the checks view of the task folder.
   * @param {string} folder - the folder of the task.
   * @param {ToolExecutionContext} context - session, signal and folders of the command.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CheckResult | undefined>} the setup result, or `undefined` when none runs.
   * @category Tasks
   */
  async setup(
    view: ChecksView,
    folder: string,
    context: ToolExecutionContext,
    ...args: MaybeContextualArg<any>
  ): Promise<CheckResult | undefined> {
    if (await this.isPersonFolder(view.workspaceId, folder)) return undefined;
    const configured = view.setup?.trim() ? view.setup : undefined;
    const command = configured ?? (await inferredSetup(folder));
    if (!command) return undefined;
    const minutes = configured ? view.setupMinutes : DEFAULT_SETUP_MINUTES;
    return this.runOne("setup", command, minutes, folder, context, ...args);
  }

  /**
   * @description Run the checks of a folder, one after the other
   * @summary Every check runs, also after a failure. Each is confined as a
   * command of the session of the context; the caches of the package managers
   * go under the temporary folder.
   * @param {string} folder - the folder of the task.
   * @param {readonly WorkspaceCheck[]} checks - the checks to run.
   * @param {ToolExecutionContext} context - session, signal and folders of the commands.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CheckResult[]>} one result for each check, in order.
   * @category Tasks
   */
  async run(
    folder: string,
    checks: readonly WorkspaceCheck[],
    context: ToolExecutionContext,
    ...args: MaybeContextualArg<any>
  ): Promise<CheckResult[]> {
    const results: CheckResult[] = [];
    for (const check of checks) {
      results.push(
        await this.runOne(check.name, check.run, check.minutes, folder, context, ...args)
      );
    }
    return results;
  }

  private async runOne(
    name: string,
    command: string,
    minutes: number,
    folder: string,
    context: ToolExecutionContext,
    ..._args: MaybeContextualArg<any>
  ): Promise<CheckResult> {
    const started = Date.now();
    const elapsed = (): number => Math.round((Date.now() - started) / 1000);
    const failed = (
      result: "fail" | "timeout",
      tail: string
    ): CheckResult => ({
      name,
      result,
      seconds: elapsed(),
      tail: tailOf(tail),
    });
    if (!this.subprocess) {
      return failed("fail", "The subprocess service is not available");
    }
    if (!bashAvailable()) {
      return failed("fail", "bash was not found");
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
      if (result.sandboxDenied) {
        return failed(
          "fail",
          `${output}\nThe sandbox refused this command.`.trim()
        );
      }
      return {
        name,
        result: result.exitCode === 0 ? "pass" : "fail",
        seconds: elapsed(),
        tail: tailOf(output),
      };
    } catch (error: unknown) {
      if (isTimeout(error)) {
        return failed("timeout", timeoutOutput(error) || messageOf(error));
      }
      const output = timeoutOutput(error);
      const detail = messageOf(error);
      return failed("fail", output ? `${output}\n${detail}` : detail);
    }
  }
}
