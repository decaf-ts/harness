import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import {
  Adapter,
  ModelService,
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import { Model } from "@decaf-ts/decorator-validation";
import { HarnessSecretStore } from "../credentials/secretStore";
import { scrubSensitivePatterns } from "../llm/redaction";
import { AdapterBoundModelService } from "../persistence/AdapterBoundModelService";
import { asFsStore } from "../persistence/fsStore";
import type { ProjectService } from "../project/ProjectService";
import { SchedulerLease } from "../schedule/schedulerLease";
import { DEFAULT_ORGANIZATION_ID } from "../scoping/models";
import type { CredentialBindingService } from "../scoping/CredentialBindingService";
import type { EffectiveBindingResolver } from "../scoping/EffectiveBindingResolver";
import type { IntegrationBindingService } from "../scoping/IntegrationBindingService";
import type {
  BindingScope,
  CredentialBindingView,
  EffectiveIntegrationBinding,
  IntegrationBindingView,
} from "../scoping/models";
import { BoardSourceError } from "../task/errors";
import type { TaskEvent, TaskService } from "../task/TaskService";
import type {
  BoardIntakeResult,
  ExternalTaskInput,
  TaskEvidence,
  TaskSource,
  TaskView,
} from "../task/types";
import { TASK_KINDS } from "../task/types";
import { beganToWaitForPerson } from "../../../shared/task-events";
import type { BoardColumnService } from "./BoardColumnService";
import type { BoardService } from "./BoardService";
import type { BoardSourceRegistry } from "./BoardSourceRegistry";
import { placeOf } from "./columns";
import { BoardSyncRow } from "./models";
import type { CostService } from "../cost/CostService";
import { rowsOfTree, sumCost } from "../task/cost";
import type { TaskFlowService } from "../task/TaskFlowService";
import {
  BOARD_SOURCES,
  readSourceConfig,
  sourceConfigOf,
  type BoardSourceConfig,
  type BoardSourceGroup,
} from "./sources";
import type {
  BoardIntakeScope,
  BoardSourceProvider,
} from "./types";

const MAX_ERROR_CHARS = 300;
const GIVE_KEY_FIRST = "Give the key first";
const GIVE_ADDRESS_AND_KEY_FIRST = "Give the address and the key first";

/**
 * @description One source with its binding, shown by the settings routes.
 * @interface BoardSourceSettingsView
 * @memberOf module:harness
 */
export interface BoardSourceSettingsView {
  sourceId: string;
  title: string;
  /** Group of the list of integrations the source is shown under. */
  group: BoardSourceGroup;
  /** Package of the plugin of the source, so the page can turn it on. */
  plugin?: string;
  /** The plugin of the source is on. */
  on: boolean;
  binding?: {
    id: string;
    projectId?: string;
    enabled: boolean;
    config: BoardSourceConfig;
    keySaved: boolean;
  };
  last?: { at: number; ok: boolean; why?: string };
  /** Names of status seen in the tickets of this source. */
  statuses: string[];
}

/**
 * @description Input of one source settings save.
 * @interface BoardSourceSaveInput
 * @memberOf module:harness
 */
export interface BoardSourceSaveInput {
  projectId?: string;
  enabled: boolean;
  config: unknown;
  key?: string;
}

/**
 * @description Event told when a reading creates or moves a card
 * @interface BoardTicketEvent
 * @memberOf module:harness
 */
export interface BoardTicketEvent {
  task: TaskView;
  sourceId: string;
  type: "new" | "moved";
  /** True for every ticket of the first reading of a binding. */
  first: boolean;
  from?: string;
  to?: string;
}

/**
 * @description One row written to the log of a source
 * @interface BoardSyncRecordInput
 * @memberOf module:harness
 */
export interface BoardSyncRecordInput {
  sourceId: string;
  bindingId?: string;
  direction: "pull" | "push";
  outcome: "created" | "updated" | "skipped" | "failed" | "pending" | "written";
  externalId?: string;
  taskId?: string;
  text: string;
}

/**
 * @description Addresses to bring by hand
 * @interface BoardLinksInput
 * @memberOf module:harness
 */
export interface BoardLinksInput {
  links: string[];
  workspaceId?: string;
  projectId?: string;
}

/**
 * @description Page of the log of a source
 * @interface BoardSyncLogQuery
 * @memberOf module:harness
 */
export interface BoardSyncLogQuery {
  projectId?: string;
  page: number;
  limit: number;
}

/** One binding the sync service arms for a reading. */
interface ArmedBinding {
  binding: IntegrationBindingView;
  sourceId: string;
  everyMinutes: number;
  lease?: SchedulerLease;
  timer?: ReturnType<typeof setTimeout>;
  tick?: Promise<void>;
  active: boolean;
}

const DAY_MS = 86_400_000;
const KEEP_DAYS = 30;
const DEFAULT_LOG_LIMIT = 50;
const MAX_LOG_LIMIT = 200;
const MAX_STATUSES = 60;
const NO_COLUMN_STATUS = /^No column for the status "(.*)"$/;
const RETRY_DELAYS = [60_000, 300_000, 900_000] as const;
const MAX_COMMENT_CHARS = 4000;
const MAX_REPORT_CHARS = 1500;
const MAX_PATCH_CHARS = 20_000;
const CHECK_TAIL_LINES = 20;
const MOVED_AGAIN = "The card moved again";
const SENSITIVE_FILE_ENDINGS = [".pem", ".key", ".p12"] as const;

type PushKind = "status" | "result";

interface SourceWriteContext {
  provider: BoardSourceProvider;
  integration: EffectiveIntegrationBinding;
  config: BoardSourceConfig;
  scope: BoardIntakeScope;
}

function pushKindOf(row: BoardSyncRow): PushKind | undefined {
  if (row.direction !== "push") return undefined;
  const text = row.text ?? "";
  if (text.startsWith("status: ")) return "status";
  if (text.startsWith("result: ")) return "result";
  return undefined;
}

/**
 * @description Whether a changed file must stay out of a comment
 * @summary A basename that begins with `.env`, or ends in `.pem`, `.key` or
 * `.p12`, is left out.
 * @param {string} path - path of the changed file.
 * @returns {boolean} `true` when only its name may go to the ticket.
 * @function sensitiveFile
 * @memberOf module:harness
 */
function sensitiveFile(path: string): boolean {
  const base = (path.split("/").pop() ?? path).toLowerCase();
  return (
    base.startsWith(".env") ||
    SENSITIVE_FILE_ENDINGS.some((ending) => base.endsWith(ending))
  );
}

/**
 * @description Reads the old and new paths of a `diff --git` section
 * @summary Accepts each side quoted or unquoted, as git writes it when a path
 * carries a non-ASCII character, a quote, a tab or a backslash.
 * @param {string} part - one `diff --git` section of a patch.
 * @returns {{ oldPath: string; newPath: string } | undefined} the two paths, or `undefined` when the header is not one.
 * @function diffPaths
 * @memberOf module:harness
 */
function diffPaths(
  part: string
): { oldPath: string; newPath: string } | undefined {
  const header =
    /^diff --git (?:"a\/(.*?)"|a\/(.+?)) (?:"b\/(.*?)"|b\/(.+?))(?:\n|$)/.exec(
      part
    );
  if (!header) return undefined;
  const oldPath = header[1] ?? header[2] ?? "";
  const newPath = header[3] ?? header[4] ?? "";
  if (!oldPath || !newPath) return undefined;
  return { oldPath, newPath };
}

/**
 * @description Leaves the diff of a sensitive file out of a patch
 * @summary Replaces each `diff --git` section whose old or new path is a
 * `.env*`, `.pem`, `.key` or `.p12` file by `<name> (left out)`.
 * @param {string} patch - unified diff.
 * @returns {string} the patch with those sections left out.
 * @function leaveOutSensitive
 * @memberOf module:harness
 */
function leaveOutSensitive(patch: string): string {
  if (!/^diff --git /m.test(patch)) return patch;
  return patch
    .split(/(?=^diff --git )/m)
    .map((part) => {
      if (!part.startsWith("diff --git ")) return part;
      const paths = diffPaths(part);
      if (!paths) return part;
      const name = sensitiveFile(paths.newPath)
        ? paths.newPath
        : sensitiveFile(paths.oldPath)
          ? paths.oldPath
          : undefined;
      if (!name) return part;
      return `${name} (left out)${part.endsWith("\n") ? "\n" : ""}`;
    })
    .join("");
}

/**
 * @description Prepares a patch for a comment
 * @summary Sensitive files are left out, the patch is masked by
 * `scrubSensitivePatterns` and cut at 20,000 characters at the end of a line,
 * with a line that sends the reader to the branch for the whole change.
 * @param {string} patch - unified diff.
 * @param {string} [branch] - branch that holds the change.
 * @returns {string} the patch for the comment.
 * @function patchForComment
 * @memberOf module:harness
 */
function patchForComment(patch: string, branch?: string): string {
  const cleaned = scrubSensitivePatterns(leaveOutSensitive(patch));
  if (cleaned.length <= MAX_PATCH_CHARS) return cleaned;
  const head = cleaned.slice(0, MAX_PATCH_CHARS);
  const end = head.lastIndexOf("\n");
  const cut = end > 0 ? head.slice(0, end) : head;
  return `${cut}\n... cut: the whole change is in the branch${branch ? ` ${branch}` : ""}`;
}

/**
 * @description Builds an opening fence longer than any backtick run inside
 * @param {string} language - fence language (`diff`, `text`).
 * @param {string} content - content inside the fence.
 * @returns {string} the opening fence line prefix.
 * @function fenceFor
 * @memberOf module:harness
 */
function fenceFor(language: string, content: string): string {
  let longest = 0;
  for (const match of content.matchAll(/`+/g)) {
    longest = Math.max(longest, match[0].length);
  }
  return `${"`".repeat(Math.max(3, longest + 1))}${language}`;
}

/**
 * @description Keeps the last lines of a check output
 * @param {string | undefined} text - output of the check.
 * @param {number} count - how many lines to keep.
 * @returns {string} the last lines, trimmed of trailing blank lines.
 * @function lastLines
 * @memberOf module:harness
 */
function lastLines(text: string | undefined, count: number): string {
  if (!text) return "";
  const lines = text.replace(/\r\n/g, "\n").replace(/\n+$/, "").split("\n");
  return lines.slice(-count).join("\n");
}

/**
 * @description Builds the change and checks blocks of a result comment
 * @summary Each block is a `<details>` section with a fenced code block; the
 * fence grows when the content carries backticks. The checks block keeps the
 * last row of each check name.
 * @param {TaskEvidence | undefined} evidence - checks and change of the task.
 * @param {string} [branch] - branch that holds the change.
 * @returns {string} the Markdown blocks, empty when there is nothing to add.
 * @function changeAppendix
 * @memberOf module:harness
 */
function changeAppendix(
  evidence: TaskEvidence | undefined,
  branch?: string
): string {
  if (!evidence) return "";
  const blocks: string[] = [];
  const change = evidence.change;
  if (change && (change.files?.length || change.patch)) {
    const patch = change.patch
      ? patchForComment(change.patch, branch)
      : "";
    const fence = fenceFor("diff", patch);
    blocks.push(
      `<details><summary>Change (${change.files?.length ?? 0} files)</summary>\n\n${fence}\n${patch}\n${fence}\n</details>`
    );
  }
  const latest = new Map<string, TaskEvidence["checks"][number]>();
  for (const check of evidence.checks ?? []) latest.set(check.name, check);
  if (latest.size) {
    const content = scrubSensitivePatterns(
      [...latest.values()]
        .map((check) => {
          const tail = lastLines(check.tail, CHECK_TAIL_LINES);
          return tail ? `${check.name}: ${tail}` : check.name;
        })
        .join("\n")
    );
    const fence = fenceFor("text", content);
    blocks.push(
      `<details><summary>Checks</summary>\n\n${fence}\n${content}\n${fence}\n</details>`
    );
  }
  return blocks.join("\n");
}

function armingScope(binding: IntegrationBindingView): BindingScope {
  if (binding.scopeType === "project") return { projectId: binding.scopeId };
  if (binding.scopeType === "workspace") return { workspaceId: binding.scopeId };
  return { organizationId: binding.scopeId };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function optionalProjectId(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new BoardSourceError('The "projectId" field must be a string');
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > 120) {
    throw new BoardSourceError(
      'The "projectId" field must be at most 120 characters'
    );
  }
  return trimmed;
}

/**
 * @description Owner of the settings and the talk with the ticket sources.
 * @summary Keeps the configuration of each source in its integration binding
 * and its key in the secret vault under `<SOURCE>_BOARD_<8>`, the first eight
 * hex of the sha256 of the binding id. Answers the settings of Jira, GitHub,
 * GitLab and every other registered source, saves and forgets them, and tests
 * a connection without creating anything.
 * @class BoardSyncService
 * @extends Service
 * @category Board
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const sync = Service.get<BoardSyncService>("harness-board-sync");
 * const lines = await sync.settings({ projectId });
 * ```
 */
@service("harness-board-sync")
export class BoardSyncService extends Service {
  private readonly ticketListeners = new Set<(event: BoardTicketEvent) => void>();
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly armed = new Map<string, ArmedBinding>();
  private readonly running = new Set<Promise<void>>();
  private readonly rowCaches = new Map<string, BoardSyncRow[]>();
  private readonly ownWrites = new Set<string>();
  private readonly pushTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly retryAttempts = new Map<string, number>();
  private stopTasks?: () => void;
  private rowsRepo?: ModelService<BoardSyncRow>;
  private rowsRepoAlias?: string;
  private started = false;
  private surfaceCount = 0;
  private stopRegistry?: () => void;
  private readonly timerArgs: MaybeContextualArg<any>[] = [];
  private timerQueue: Promise<void> = Promise.resolve();

  /**
   * @description Read one page of the log of a source
   * @summary Callable property that shadows the service logger of this owner;
   * see {@link readLog}.
   */
  // @ts-expect-error the callable log replaces the logger accessor of the service base
  declare log: (
    sourceId: string,
    query: BoardSyncLogQuery,
    ...args: MaybeContextualArg<any>
  ) => Promise<{ rows: BoardSyncRow[]; total: number }>;

  constructor() {
    super();
    let proto: object | null = Object.getPrototypeOf(BoardSyncService.prototype);
    let getter: (() => unknown) | undefined;
    while (proto && !getter) {
      const descriptor = Object.getOwnPropertyDescriptor(proto, "log");
      if (descriptor?.get) getter = descriptor.get;
      proto = Object.getPrototypeOf(proto);
    }
    const logger = getter?.call(this) as
      | Record<PropertyKey, unknown>
      | undefined;
    const callable = new Proxy(
      (
        sourceId: unknown,
        query: unknown,
        ...args: unknown[]
      ) => {
        if (typeof sourceId !== "string") {
          const forward = logger as
            | { log?: (...values: unknown[]) => unknown }
            | undefined;
          return forward?.log?.call(forward, sourceId, query, ...args);
        }
        return this.readLog(
          sourceId,
          query as BoardSyncLogQuery,
          ...(args as MaybeContextualArg<any>[])
        );
      },
      {
        get: (target, prop, receiver) => {
          if (Reflect.has(target, prop)) {
            return Reflect.get(target, prop, receiver);
          }
          if (!logger) return undefined;
          const value = Reflect.get(logger, prop);
          return typeof value === "function" ? value.bind(logger) : value;
        },
      }
    );
    Object.defineProperty(this, "log", {
      value: callable,
      writable: true,
      configurable: true,
    });
  }

  private sources(): BoardSourceRegistry {
    return Service.get<BoardSourceRegistry>("harness-board-sources");
  }

  private integrations(): IntegrationBindingService {
    return Service.get<IntegrationBindingService>(
      "harness-integration-bindings"
    );
  }

  private credentials(): CredentialBindingService {
    return Service.get<CredentialBindingService>(
      "harness-credential-bindings"
    );
  }

  private vault(): HarnessSecretStore {
    return Service.get<HarnessSecretStore>("harness-secret-store");
  }

  private sourceName(sourceId: string, bindingId: string): string {
    const digest = createHash("sha256")
      .update(bindingId)
      .digest("hex")
      .slice(0, 8)
      .toUpperCase();
    return `${sourceId.toUpperCase()}_BOARD_${digest}`;
  }

  private knownSource(sourceId: string): string {
    const id = typeof sourceId === "string" ? sourceId.trim() : "";
    if (!id) {
      throw new BoardSourceError("A board source id is required", 404);
    }
    if (
      BOARD_SOURCES.some((entry) => entry.id === id) ||
      this.sources().get(id)
    ) {
      return id;
    }
    throw new BoardSourceError(`Unknown board source "${id}"`, 404);
  }

  private titleOf(sourceId: string): string {
    const builtin = BOARD_SOURCES.find((entry) => entry.id === sourceId);
    if (builtin) return builtin.title;
    return this.sources().get(sourceId)?.title ?? sourceId;
  }

  private visibleSources(): Array<{
    id: string;
    title: string;
    group: BoardSourceGroup;
    plugin?: string;
  }> {
    const known: Array<{
      id: string;
      title: string;
      group: BoardSourceGroup;
      plugin?: string;
    }> = BOARD_SOURCES.map((entry) => ({
      id: entry.id,
      title: entry.title,
      group: entry.group,
      plugin: entry.plugin,
    }));
    const registered = this.sources()
      .list()
      .filter((entry) => !BOARD_SOURCES.some((builtin) => builtin.id === entry.id))
      .map((entry) => ({
        id: entry.id,
        title: entry.title,
        group: "other" as BoardSourceGroup,
      }));
    return [...known, ...registered];
  }

  private configOf(raw: unknown, sourceId?: string): BoardSourceConfig {
    return sourceConfigOf(raw, sourceId);
  }

  private async rowsOf(
    scopeType: "project" | "organization",
    scopeId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<IntegrationBindingView[]> {
    try {
      return await this.integrations().list(
        scopeType,
        scopeId,
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
    } catch {
      return [];
    }
  }

  private async viewOf(
    sourceId: string,
    title: string,
    group: BoardSourceGroup,
    plugin: string | undefined,
    binding: IntegrationBindingView | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<BoardSourceSettingsView> {
    const view: BoardSourceSettingsView = {
      sourceId,
      title,
      group,
      ...(plugin ? { plugin } : {}),
      on: Boolean(this.sources().get(sourceId)),
      statuses: [],
    };
    if (binding) {
      const name = this.sourceName(sourceId, binding.id);
      const keySaved = await this.vault()
        .exists(name)
        .catch(() => false);
      view.binding = {
        id: binding.id,
        ...(binding.scopeType === "project"
          ? { projectId: binding.scopeId }
          : {}),
        enabled: binding.enabled !== false,
        config: this.configOf(binding.config, sourceId),
        keySaved,
      };
    }
    const rows = await this.loadRowsOf(sourceId, ...args).catch(
      () => [] as BoardSyncRow[]
    );
    const newest = rows.reduce<BoardSyncRow | undefined>(
      (last, row) =>
        !last || row.createdAt > last.createdAt ? row : last,
      undefined
    );
    if (newest) {
      view.last = {
        at: newest.createdAt,
        ok: newest.outcome !== "failed",
        ...(newest.outcome === "failed" ? { why: newest.text } : {}),
      };
    }
    view.statuses = await this.statusNamesOf(sourceId, rows, ...args);
    return view;
  }

  /** Names of statuses read from the cards and from the skipped rows of a source, each once. */
  private async statusNamesOf(
    sourceId: string,
    rows: readonly BoardSyncRow[],
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    const names: string[] = [];
    const add = (value: string | undefined): void => {
      const text = (value ?? "").trim();
      if (!text.length || names.includes(text) || names.length >= MAX_STATUSES) {
        return;
      }
      names.push(text);
    };
    let source: TaskSource = sourceId as TaskSource;
    try {
      source = this.sources().get(sourceId)?.source ?? source;
    } catch {
      // The registry is absent in a minimal boot; the source id stands.
    }
    try {
      const cards = await Service.get<TaskService>("harness-tasks").list(
        { source },
        ...args
      );
      for (const card of cards) add(card.externalStatus);
    } catch {
      // No task store available; the rows alone answer the names.
    }
    for (const row of rows) {
      if (row.outcome !== "skipped") continue;
      const match = NO_COLUMN_STATUS.exec(row.text);
      if (match) add(match[1]);
    }
    return names.slice(0, MAX_STATUSES);
  }

  private rows(): ModelService<BoardSyncRow> {
    const alias = Adapter.current?.alias;
    if (!alias) {
      this.rowsRepo ??= ModelService.forModel<
        BoardSyncRow,
        ModelService<BoardSyncRow>
      >(BoardSyncRow);
      return this.rowsRepo;
    }
    if (!this.rowsRepo || this.rowsRepoAlias !== alias) {
      this.rowsRepo = new AdapterBoundModelService(
        BoardSyncRow,
        Repository.forModel<BoardSyncRow, Repo<BoardSyncRow>>(
          BoardSyncRow,
          alias
        )
      );
      this.rowsRepoAlias = alias;
    }
    return this.rowsRepo;
  }

  private async allRows(...args: MaybeContextualArg<any>): Promise<BoardSyncRow[]> {
    await asFsStore(Adapter.current)?.hydrateTable(
      Model.tableName(BoardSyncRow)
    );
    return (await this.rows().select().execute(...args)) as BoardSyncRow[];
  }

  private async loadRowsOf(
    sourceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<BoardSyncRow[]> {
    return (await this.allRows(...args)).filter(
      (row) => row.sourceId === sourceId
    );
  }

  private effective(): EffectiveBindingResolver {
    return Service.get<EffectiveBindingResolver>("harness-effective-bindings");
  }

  private board(): BoardService {
    return Service.get<BoardService>("harness-board");
  }

  private digestOf(bindingId: string): string {
    return createHash("sha256")
      .update(bindingId)
      .digest("hex")
      .slice(0, 8)
      .toUpperCase();
  }

  private serial<T>(
    sourceId: string,
    run: () => Promise<T>,
    ...args: MaybeContextualArg<any>[]
  ): Promise<T> {
    const previous = this.queues.get(sourceId) ?? Promise.resolve();
    const cached = async (): Promise<T> => {
      const cache = await this.loadRowsOf(sourceId, ...args).catch(
        () => [] as BoardSyncRow[]
      );
      this.rowCaches.set(sourceId, cache);
      try {
        return await run();
      } finally {
        this.rowCaches.delete(sourceId);
      }
    };
    const result = previous.then(cached, cached);
    this.queues.set(
      sourceId,
      result.then(
        () => undefined,
        () => undefined
      )
    );
    return result;
  }

  private async secretOf(
    sourceId: string,
    bindingId: string
  ): Promise<string | undefined> {
    if (!bindingId) return undefined;
    try {
      const name = this.sourceName(sourceId, bindingId);
      if (await this.vault().exists(name)) {
        return await this.vault().retrieve(name);
      }
    } catch {
      // A missing vault leaves the text masked by pattern only.
    }
    return undefined;
  }

  private masked(message: unknown, secret?: string): string {
    let text = message instanceof Error ? message.message : String(message ?? "");
    if (secret && secret.length) {
      text = text.split(secret).join("***");
    }
    return scrubSensitivePatterns(text).slice(0, MAX_ERROR_CHARS);
  }

  /**
   * @description Settings of every source in a scope.
   * @summary Always answers the whole list of what the program knows
   * (`BOARD_SOURCES`: `jira`, `github`, `gitlab`), also while the plugin of a
   * source is off, then any other registered source. `binding` is the project's own when a project is asked and it has
   * one, else the organization's (with no `projectId`); when no project is
   * asked, the organization's.
   * @param {{ projectId?: string }} [scope] - project whose settings are asked; absent asks the organization.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardSourceSettingsView[]>} one line per source.
   */
  async settings(
    scope: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardSourceSettingsView[]> {
    await this.logCtx(args, "settings", true);
    const projectId = optionalProjectId(scope.projectId);
    const organization = await this.rowsOf(
      "organization",
      DEFAULT_ORGANIZATION_ID,
      ...args
    );
    const project = projectId
      ? await this.rowsOf("project", projectId, ...args)
      : [];
    const lines: BoardSourceSettingsView[] = [];
    for (const source of this.visibleSources()) {
      const binding =
        project.find(
          (row) => row.provider.toLowerCase() === source.id.toLowerCase()
        ) ??
        organization.find(
          (row) => row.provider.toLowerCase() === source.id.toLowerCase()
        );
      lines.push(
        await this.viewOf(
          source.id,
          source.title,
          source.group,
          source.plugin,
          binding,
          ...args
        )
      );
    }
    return lines;
  }

  /**
   * @description Save the settings of one source in a scope.
   * @summary Checks the whole input first, then creates the integration
   * binding disabled when it is new (its id gives the name of the key), stores
   * the key in the vault under `<SOURCE>_BOARD_<8>`, creates or reuses the
   * credential binding with `secretRef:<name>`, links it and writes the
   * config, and only at the end writes `enabled`. A failure in the middle
   * leaves `enabled` as it was. `enabled: true` with no key saved refuses with
   * `400` "Give the key first".
   * @param {string} sourceId - `jira`, `github`, `gitlab` or a registered source.
   * @param {BoardSourceSaveInput} input - scope, enabled, config and optional key.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardSourceSettingsView>} the saved line.
   * @throws {BoardSourceError} `404` unknown source, `400` invalid input or a failed write (masked and cut at 300 characters).
   */
  async save(
    sourceId: string,
    input: BoardSourceSaveInput,
    ...args: MaybeContextualArg<any>
  ): Promise<BoardSourceSettingsView> {
    await this.logCtx(args, "save", true);
    const keyForMask =
      isRecord(input) && typeof input.key === "string" ? input.key.trim() : undefined;
    try {
      const id = this.knownSource(sourceId);
      if (!isRecord(input)) {
        throw new BoardSourceError("The source settings must be an object");
      }
      const projectId = optionalProjectId(input.projectId);
      if (typeof input.enabled !== "boolean") {
        throw new BoardSourceError('The "enabled" field must be true or false');
      }
      const config = readSourceConfig(input.config, id);
      let key: string | undefined;
      if (input.key !== undefined && input.key !== null) {
        if (typeof input.key !== "string") {
          throw new BoardSourceError('The "key" field must be a string');
        }
        key = input.key.trim();
        if (key.length < 1 || key.length > 4000) {
          throw new BoardSourceError(
            'The "key" field must be 1 to 4000 characters'
          );
        }
      }
      const scopeType = projectId ? "project" : "organization";
      const scopeId = projectId ?? DEFAULT_ORGANIZATION_ID;
      const rows = await this.integrations().list(
        scopeType,
        scopeId,
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      let binding = rows.find(
        (row) => row.provider.toLowerCase() === id.toLowerCase()
      );
      const existingName = binding
        ? this.sourceName(id, binding.id)
        : undefined;
      if (input.enabled && !key) {
        const saved = existingName
          ? await this.vault().exists(existingName)
          : false;
        if (!saved) {
          throw new BoardSourceError(GIVE_KEY_FIRST);
        }
      }
      if (!binding) {
        binding = await this.integrations().create(
          scopeType,
          projectId,
          {
            provider: id,
            config: {},
            enabled: false,
            organizationId: DEFAULT_ORGANIZATION_ID,
          },
          ...args
        );
      }
      const name = this.sourceName(id, binding.id);
      if (key) {
        await this.vault().store(name, key);
      }
      let credential = await this.credentialByKey(
        scopeType,
        scopeId,
        name,
        ...args
      );
      if (!credential) {
        credential = await this.credentials().create(
          scopeType,
          projectId,
          {
            key: name,
            secretRef: `secretRef:${name}`,
            description: `Board source ${id}`,
            organizationId: DEFAULT_ORGANIZATION_ID,
          },
          ...args
        );
      }
      const linked = await this.integrations().update(
        binding.id,
        { credentialBindingId: credential.id, config },
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      const saved =
        linked.enabled === input.enabled
          ? linked
          : await this.integrations().update(
              binding.id,
              { enabled: input.enabled },
              DEFAULT_ORGANIZATION_ID,
              ...args
            );
      await this.reapply(...args).catch(() => undefined);
      const meta = BOARD_SOURCES.find((entry) => entry.id === id);
      return await this.viewOf(
        id,
        this.titleOf(id),
        meta?.group ?? "other",
        meta?.plugin,
        saved,
        ...args
      );
    } catch (error: unknown) {
      if (error instanceof BoardSourceError && error.code === 404 && !keyForMask) {
        throw new BoardSourceError(this.masked(error.message), 404);
      }
      const code =
        typeof (error as { code?: unknown })?.code === "number"
          ? (error as { code: number }).code
          : 400;
      throw new BoardSourceError(
        this.masked(error, keyForMask),
        code >= 400 && code < 600 ? code : 400
      );
    }
  }

  private async credentialByKey(
    scopeType: "project" | "organization",
    scopeId: string,
    key: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CredentialBindingView | undefined> {
    try {
      const rows = await this.credentials().list(
        scopeType,
        scopeId,
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      return rows.find(
        (row) => row.key.toLowerCase() === key.toLowerCase()
      );
    } catch {
      return undefined;
    }
  }

  /**
   * @description Forget the connection of one source in a scope.
   * @summary Deletes the integration binding, the credential binding and the
   * key of the vault. The cards already imported stay.
   * @param {string} sourceId - `jira`, `github`, `gitlab` or a registered source.
   * @param {{ projectId?: string }} [scope] - project whose connection is forgotten; absent is the organization.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ removed: boolean }>} whether a binding existed.
   * @throws {BoardSourceError} `404` unknown source or a failed delete (masked and cut).
   */
  async forget(
    sourceId: string,
    scope: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<{ removed: boolean }> {
    await this.logCtx(args, "forget", true);
    const id = this.knownSource(sourceId);
    try {
      const projectId = optionalProjectId(scope.projectId);
      const scopeType = projectId ? "project" : "organization";
      const scopeId = projectId ?? DEFAULT_ORGANIZATION_ID;
      const rows = await this.integrations().list(
        scopeType,
        scopeId,
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      const binding = rows.find(
        (row) => row.provider.toLowerCase() === id.toLowerCase()
      );
      if (!binding) return { removed: false };
      const name = this.sourceName(id, binding.id);
      await this.integrations().delete(
        binding.id,
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      if (binding.credentialBindingId) {
        try {
          await this.credentials().delete(
            binding.credentialBindingId,
            DEFAULT_ORGANIZATION_ID,
            ...args
          );
        } catch {
          // The credential may already be gone; the key still goes.
        }
      } else {
        const credential = await this.credentialByKey(
          scopeType,
          scopeId,
          name,
          ...args
        );
        if (credential) {
          try {
            await this.credentials().delete(
              credential.id,
              DEFAULT_ORGANIZATION_ID,
              ...args
            );
          } catch {
            // The credential may already be gone.
          }
        }
      }
      await this.vault().delete(name);
      await this.reapply(...args).catch(() => undefined);
      return { removed: true };
    } catch (error: unknown) {
      if (error instanceof BoardSourceError && error.code === 404) {
        throw new BoardSourceError(this.masked(error.message), 404);
      }
      const code =
        typeof (error as { code?: unknown })?.code === "number"
          ? (error as { code: number }).code
          : 400;
      throw new BoardSourceError(
        this.masked(error),
        code >= 400 && code < 600 ? code : 400
      );
    }
  }

  /**
   * @description Test the connection of one source in a scope.
   * @summary Calls the provider `check` of the source with the binding of the
   * scope. No binding or no key saved answers `ok: false` with "Give the
   * address and the key first". It creates nothing, and the reason it answers
   * is masked and cut at 300 characters.
   * @param {string} sourceId - `jira`, `github`, `gitlab` or a registered source.
   * @param {{ projectId?: string }} [scope] - project whose connection is tested; absent is the organization.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ ok: boolean; why?: string }>} whether the source answered.
   * @throws {BoardSourceError} `404` unknown source.
   */
  async test(
    sourceId: string,
    scope: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<{ ok: boolean; why?: string }> {
    await this.logCtx(args, "test", true);
    const id = this.knownSource(sourceId);
    let secret: string | undefined;
    try {
      const projectId = optionalProjectId(scope.projectId);
      const organization = await this.rowsOf(
        "organization",
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      const project = projectId
        ? await this.rowsOf("project", projectId, ...args)
        : [];
      const binding =
        project.find(
          (row) => row.provider.toLowerCase() === id.toLowerCase()
        ) ??
        organization.find(
          (row) => row.provider.toLowerCase() === id.toLowerCase()
        );
      if (!binding) {
        return { ok: false, why: GIVE_ADDRESS_AND_KEY_FIRST };
      }
      const name = this.sourceName(id, binding.id);
      const keySaved = await this.vault().exists(name);
      if (!keySaved) {
        return { ok: false, why: GIVE_ADDRESS_AND_KEY_FIRST };
      }
      const provider = this.sources().get(id);
      if (!provider) {
        return { ok: false, why: "The source plugin is off" };
      }
      if (typeof provider.check !== "function") {
        return { ok: false, why: "This source cannot be tested" };
      }
      try {
        secret = await this.vault().retrieve(name);
      } catch {
        secret = undefined;
      }
      let credential: CredentialBindingView | undefined;
      if (binding.credentialBindingId) {
        try {
          credential = await this.credentials().get(
            binding.credentialBindingId,
            DEFAULT_ORGANIZATION_ID,
            ...args
          );
        } catch {
          credential = undefined;
        }
      }
      if (!credential) {
        credential = await this.credentialByKey(
          binding.scopeType === "project" ? "project" : "organization",
          binding.scopeId,
          name,
          ...args
        );
      }
      const config = this.configOf(binding.config);
      const integration: EffectiveIntegrationBinding = {
        binding: { ...binding, config: binding.config },
        effectiveScope: binding.scopeType,
        sourceId: binding.scopeId,
        ...(credential ? { credential } : {}),
      };
      const intakeScope: BoardIntakeScope = {
        organizationId: DEFAULT_ORGANIZATION_ID,
        ...(projectId ? { projectId } : {}),
        integration,
        ...(credential
          ? {
              credential: {
                binding: credential,
                effectiveScope: credential.scopeType,
                sourceId: credential.scopeId,
              },
            }
          : {}),
        config,
      };
      try {
        await provider.check(intakeScope);
        return { ok: true };
      } catch (error: unknown) {
        return { ok: false, why: this.masked(error, secret) };
      }
    } catch (error: unknown) {
      return { ok: false, why: this.masked(error, secret) };
    }
  }

  /**
   * @description Write one row of the log of a source
   * @summary Masks and cuts `text` at 300 characters. A `skipped` or `failed`
   * row is stored only when the last row of that source and external id has
   * another text, so the same reason for the same ticket is stored once.
   * @param {BoardSyncRecordInput} input - the row to write.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves when the row was written or skipped as a repeat.
   */
  async record(
    input: BoardSyncRecordInput,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const text = this.masked(input.text);
    const externalId = input.externalId;
    const cache = this.rowCaches.get(input.sourceId);
    if (input.outcome === "skipped" || input.outcome === "failed") {
      const rows = cache ?? (await this.loadRowsOf(input.sourceId, ...args));
      const key = externalId ?? "";
      const last = rows
        .filter((row) => (row.externalId ?? "") === key)
        .sort((left, right) => right.createdAt - left.createdAt)[0];
      if (last && last.text === text) return;
    }
    const row = new BoardSyncRow({
      id: randomUUID(),
      sourceId: input.sourceId,
      bindingId: input.bindingId ?? "",
      direction: input.direction,
      outcome: input.outcome,
      ...(externalId !== undefined ? { externalId } : {}),
      ...(input.taskId !== undefined ? { taskId: input.taskId } : {}),
      text,
      createdAt: Date.now(),
    });
    await this.rows().create(row, ...args);
    cache?.push(row);
  }

  private tasks(): TaskService {
    return Service.get<TaskService>("harness-tasks");
  }

  private columns(): BoardColumnService {
    return Service.get<BoardColumnService>("harness-board-columns");
  }

  private flow(): TaskFlowService | undefined {
    try {
      return Service.get<TaskFlowService>("harness-task-flow");
    } catch {
      return undefined;
    }
  }

  private cost(): CostService | undefined {
    try {
      return Service.get<CostService>("harness-cost");
    } catch {
      return undefined;
    }
  }

  private async createSyncRow(
    row: BoardSyncRow,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.rows().create(row, ...args);
    this.rowCaches.get(row.sourceId)?.push(row);
  }

  private async updateRow(
    row: BoardSyncRow,
    patch: { outcome?: BoardSyncRow["outcome"]; text?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<BoardSyncRow> {
    const next = new BoardSyncRow({
      ...row,
      ...(patch.outcome !== undefined ? { outcome: patch.outcome } : {}),
      ...(patch.text !== undefined ? { text: this.masked(patch.text) } : {}),
    });
    await this.rows().update(next, ...args);
    const cache = this.rowCaches.get(row.sourceId);
    if (cache) {
      const at = cache.findIndex((entry) => entry.id === row.id);
      if (at >= 0) cache[at] = next;
    }
    return next;
  }

  /**
   * @description Mark a card as being written by a reading of its source
   * @summary The task listener passes over the events of the ids marked until
   * {@link unmarkSyncing}, so an imported card and a change made by the
   * reading itself write nothing back to the ticket.
   * @param {string} taskId - the card being written.
   * @returns {void}
   */
  markSyncing(taskId: string): void {
    if (taskId) this.ownWrites.add(taskId);
  }

  /**
   * @description Stop passing over the events of a card written by a reading
   * @param {string} taskId - the card that was being written.
   * @returns {void}
   */
  unmarkSyncing(taskId: string): void {
    if (taskId) this.ownWrites.delete(taskId);
  }

  private async sourceContextFor(
    task: TaskView,
    sourceId: string
  ): Promise<SourceWriteContext | undefined> {
    let provider: BoardSourceProvider | undefined;
    try {
      provider = this.sources().get(sourceId);
    } catch {
      provider = undefined;
    }
    if (!provider) return undefined;
    const selector = task.projectId
      ? { projectId: task.projectId }
      : { organizationId: DEFAULT_ORGANIZATION_ID };
    let integration: EffectiveIntegrationBinding | undefined;
    try {
      integration = await this.effective().findIntegration(
        selector,
        provider.provider
      );
    } catch {
      integration = undefined;
    }
    if (!integration || integration.binding.enabled === false) return undefined;
    const config = sourceConfigOf(integration.binding.config, sourceId);
    const scope: BoardIntakeScope = {
      organizationId: integration.binding.organizationId,
      ...(task.projectId ? { projectId: task.projectId } : {}),
      ...(task.workspaceId ? { workspaceId: task.workspaceId } : {}),
      integration,
      config,
      ...(integration.credential
        ? {
            credential: {
              binding: integration.credential,
              effectiveScope: integration.credential.scopeType,
              sourceId: integration.credential.scopeId,
            },
          }
        : {}),
    };
    return { provider, integration, config, scope };
  }

  private onTaskEvent(event: TaskEvent): void {
    if (!this.started || this.surfaceCount === 0) return;
    const task = event.task;
    if (!task || this.ownWrites.has(task.id)) return;
    if (event.type === "created") return;
    const sourceId = (task.source ?? "").trim();
    if (!sourceId || sourceId === "local") return;
    const evidence =
      task.status === "in_review"
        ? beganToWaitForPerson(event)
        : task.status === "done" &&
          event.from !== undefined &&
          event.from.status !== "done";
    if (event.type !== "moved" && !evidence) return;
    try {
      if (!this.sources().get(sourceId)) return;
    } catch {
      return;
    }
    void this.handleTaskEvent(sourceId, event, evidence).catch(() => undefined);
  }

  private handleTaskEvent(
    sourceId: string,
    event: TaskEvent,
    evidence: boolean
  ): Promise<void> {
    return this.serial(sourceId, async () => {
      if (!this.started || this.surfaceCount === 0) return;
      const task = event.task;
      if (this.ownWrites.has(task.id)) return;
      if (!task.externalId) return;
      const ctx = await this.sourceContextFor(task, sourceId);
      if (!ctx) return;
      if (ctx.config.direction !== "both" && ctx.config.direction !== "push") {
        return;
      }
      let queued = false;
      if (ctx.config.writeStatus && event.type === "moved") {
        queued = (await this.queueStatusPush(task, sourceId, ctx)) || queued;
      }
      if (ctx.config.writeEvidence && evidence) {
        queued = (await this.queueEvidencePush(task, sourceId, ctx)) || queued;
      }
      if (queued) this.schedulePushFlush(sourceId);
    });
  }

  private async queueStatusPush(
    task: TaskView,
    sourceId: string,
    ctx: SourceWriteContext
  ): Promise<boolean> {
    const flow = this.flow();
    if (flow) {
      try {
        await flow.settled(task.id);
      } catch {
        // Reading the card below still uses its stored place.
      }
    }
    let fresh: TaskView;
    try {
      fresh = await this.tasks().get(task.id);
    } catch {
      return false;
    }
    const externalId = (fresh.externalId ?? "").trim();
    if (!externalId) return false;
    let definitions;
    try {
      definitions = await this.columns().list(
        fresh.projectId ? { projectId: fresh.projectId } : {}
      );
    } catch {
      return false;
    }
    const columnId = placeOf(fresh, definitions);
    if (!columnId) return false;
    const mapping = ctx.config.statusBack.find(
      (row) => row.columnId === columnId
    );
    const to = (mapping?.to ?? "").trim();
    if (!to) return false;
    const text = `status: ${to}`;
    const rows = await this.loadRowsOf(sourceId);
    const already = rows.some(
      (row) =>
        row.direction === "push" &&
        row.outcome === "pending" &&
        row.taskId === fresh.id &&
        row.text === text
    );
    if (already) return false;
    await this.createSyncRow(
      new BoardSyncRow({
        id: randomUUID(),
        sourceId,
        bindingId: ctx.integration.binding.id,
        direction: "push",
        outcome: "pending",
        externalId,
        taskId: fresh.id,
        text,
        createdAt: Date.now(),
      })
    );
    return true;
  }

  private async queueEvidencePush(
    task: TaskView,
    sourceId: string,
    ctx: SourceWriteContext
  ): Promise<boolean> {
    const externalId = (task.externalId ?? "").trim();
    if (!externalId) return false;
    const status = task.status;
    const runId = task.runId ?? "";
    const id = createHash("sha256")
      .update(`${sourceId}:${externalId}:${runId}:${status}`)
      .digest("hex");
    const rows = await this.loadRowsOf(sourceId);
    if (rows.some((row) => row.id === id)) return false;
    await this.createSyncRow(
      new BoardSyncRow({
        id,
        sourceId,
        bindingId: ctx.integration.binding.id,
        direction: "push",
        outcome: "pending",
        externalId,
        taskId: task.id,
        text: `result: ${status}`,
        createdAt: Date.now(),
      })
    );
    return true;
  }

  private schedulePushFlush(sourceId: string): void {
    if (this.pushTimers.has(sourceId)) return;
    const timer = setTimeout(() => {
      this.pushTimers.delete(sourceId);
      if (!this.started) return;
      void this.serial(sourceId, () => this.flushPending(sourceId)).catch(
        () => undefined
      );
    }, 0);
    this.pushTimers.set(sourceId, timer);
  }

  private async flushPending(sourceId: string): Promise<void> {
    if (!this.started || this.surfaceCount === 0) return;
    const rows = (await this.loadRowsOf(sourceId))
      .filter((row) => row.outcome === "pending" && row.direction === "push")
      .sort(
        (left, right) =>
          left.createdAt - right.createdAt ||
          (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
      );
    if (!rows.length) return;
    const groups = new Map<string, BoardSyncRow[]>();
    for (const row of rows) {
      const kind = pushKindOf(row);
      if (!kind) continue;
      const key = `${row.taskId ?? row.externalId ?? ""}:${kind}`;
      const list = groups.get(key) ?? [];
      list.push(row);
      groups.set(key, list);
    }
    const candidates: Array<{ row: BoardSyncRow; oldest: number }> = [];
    for (const list of groups.values()) {
      const newest = list[list.length - 1];
      for (const older of list.slice(0, -1)) {
        const timer = this.retryTimers.get(older.id);
        if (timer) {
          clearTimeout(timer);
          this.retryTimers.delete(older.id);
        }
        this.retryAttempts.delete(older.id);
        await this.updateRow(older, {
          outcome: "skipped",
          text: MOVED_AGAIN,
        });
      }
      candidates.push({ row: newest, oldest: list[0].createdAt });
    }
    candidates.sort(
      (left, right) =>
        left.oldest - right.oldest ||
        left.row.createdAt - right.row.createdAt
    );
    for (const { row } of candidates) {
      if (!this.started || this.surfaceCount === 0) break;
      if (this.retryTimers.has(row.id)) continue;
      await this.sendPushRow(row, sourceId);
    }
  }

  private async sendPushRow(
    row: BoardSyncRow,
    sourceId: string
  ): Promise<void> {
    const kind = pushKindOf(row);
    if (!kind) {
      await this.updateRow(row, {
        outcome: "failed",
        text: "Unknown write",
      });
      return;
    }
    let task: TaskView | undefined;
    if (row.taskId) {
      try {
        task = await this.tasks().get(row.taskId);
      } catch {
        task = undefined;
      }
    }
    if (!task) {
      await this.updateRow(row, {
        outcome: "failed",
        text: "The card is gone",
      });
      return;
    }
    const ctx = await this.sourceContextFor(task, sourceId);
    if (!ctx) {
      await this.updateRow(row, {
        outcome: "failed",
        text: "The source is off",
      });
      return;
    }
    if (ctx.config.direction !== "both" && ctx.config.direction !== "push") {
      await this.updateRow(row, {
        outcome: "skipped",
        text: "This source only reads",
      });
      return;
    }
    const externalId = (row.externalId ?? task.externalId ?? "").trim();
    if (!externalId) {
      await this.updateRow(row, {
        outcome: "failed",
        text: "The card has no ticket",
      });
      return;
    }
    const secret = await this.secretOf(
      sourceId,
      row.bindingId || ctx.integration.binding.id
    ).catch(() => undefined);
    try {
      if (kind === "status") {
        if (typeof ctx.provider.writeStatus !== "function") {
          await this.updateRow(row, {
            outcome: "failed",
            text: "This source cannot write the status",
          });
          return;
        }
        const to = row.text.slice("status: ".length).trim();
        if (!to) {
          await this.updateRow(row, {
            outcome: "failed",
            text: "No status to write",
          });
          return;
        }
        const result = await ctx.provider.writeStatus(
          externalId,
          to,
          ctx.scope
        );
        if (!result?.done) {
          await this.updateRow(row, {
            outcome: "failed",
            text: result?.why ?? "The source refused the status",
          });
          return;
        }
        await this.markExternalStatus(task.id, result.externalStatus ?? to);
        this.retryAttempts.delete(row.id);
        await this.updateRow(row, { outcome: "written" });
        return;
      }
      if (typeof ctx.provider.comment !== "function") {
        await this.updateRow(row, {
          outcome: "failed",
          text: "This source cannot comment",
        });
        return;
      }
      const status = row.text.slice("result: ".length).trim();
      const text = await this.commentFor(task, status, ctx.config);
      await ctx.provider.comment(externalId, text, ctx.scope);
      this.retryAttempts.delete(row.id);
      await this.updateRow(row, { outcome: "written" });
    } catch (error: unknown) {
      await this.failedAttempt(row, sourceId, this.masked(error, secret));
    }
  }

  private async failedAttempt(
    row: BoardSyncRow,
    sourceId: string,
    why: string
  ): Promise<void> {
    const attempts = (this.retryAttempts.get(row.id) ?? 0) + 1;
    this.retryAttempts.set(row.id, attempts);
    if (attempts <= RETRY_DELAYS.length) {
      this.scheduleRetry(row.id, sourceId, RETRY_DELAYS[attempts - 1]);
      return;
    }
    this.retryAttempts.delete(row.id);
    await this.updateRow(row, { outcome: "failed", text: why });
  }

  private scheduleRetry(
    rowId: string,
    sourceId: string,
    delay: number
  ): void {
    const existing = this.retryTimers.get(rowId);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.retryTimers.delete(rowId);
      if (!this.started) return;
      void this.serial(sourceId, () => this.flushPending(sourceId)).catch(
        () => undefined
      );
    }, delay);
    timer.unref?.();
    this.retryTimers.set(rowId, timer);
  }

  private async markExternalStatus(taskId: string, to: string): Promise<void> {
    this.ownWrites.add(taskId);
    try {
      const current = await this.tasks().get(taskId);
      if (
        (current.externalStatus ?? "").trim().toLowerCase() !==
        to.trim().toLowerCase()
      ) {
        await this.tasks().update(taskId, { externalStatus: to });
      }
    } finally {
      this.ownWrites.delete(taskId);
    }
  }

  private async commentFor(
    task: TaskView,
    status: string,
    config: BoardSourceConfig
  ): Promise<string> {
    const lines: string[] = [
      `${task.title}: ${status === "done" ? "done" : "ready for review"}`,
    ];
    let evidence: Awaited<ReturnType<TaskFlowService["evidence"]>> | undefined;
    const flow = this.flow();
    if (flow) {
      try {
        evidence = await flow.evidence(task.id);
      } catch {
        evidence = undefined;
      }
    }
    const checks = evidence?.checks ?? [];
    if (checks.length) {
      const parts = checks.map(
        (check) =>
          `${check.name} ${check.result === "pass" ? "passed" : "failed"}`
      );
      lines.push(`Checks: ${parts.join(", ")}`);
    }
    const files = evidence?.change?.files?.length
      ? evidence.change.files
      : (evidence?.finished?.files ?? []).map((file) => file.path);
    if (files.length) lines.push(`Files changed: ${files.length}`);
    const cost = await this.costLine(task.id);
    if (cost) lines.push(`Cost: ${cost}`);
    let report: string;
    try {
      const thread = await this.tasks().wholeThread(task.id);
      const last = [...thread]
        .reverse()
        .find((row) => row.kind === "report" && row.text.trim().length);
      report = (last?.text ?? "").slice(0, MAX_REPORT_CHARS);
    } catch {
      report = "";
    }
    const text = report.length
      ? `${lines.join("\n")}\n${report}`
      : lines.join("\n");
    const base = scrubSensitivePatterns(text).slice(0, MAX_COMMENT_CHARS);
    if (!config.writeEvidence || !config.writeChange) return base;
    const appendix = scrubSensitivePatterns(
      changeAppendix(evidence, task.worktree?.branch ?? task.branch)
    );
    return appendix ? `${base}\n${appendix}` : base;
  }

  private async costLine(taskId: string): Promise<string | undefined> {
    const service = this.cost();
    if (!service) return undefined;
    let rows;
    let tasks;
    try {
      rows = await service.all();
      tasks = await this.tasks().list({ kinds: TASK_KINDS });
    } catch {
      return undefined;
    }
    const line = sumCost(rowsOfTree(taskId, rows, tasks));
    if (!line.calls) return undefined;
    const amount = Number.isFinite(line.cost)
      ? Number(line.cost.toFixed(4)).toString()
      : "0";
    return `${amount} ${line.currency || "USD"}`;
  }

  private flushPendingOnStart(...args: MaybeContextualArg<any>): void {
    if (!this.started || this.surfaceCount === 0) return;
    void this.allRows(...args)
      .then((rows) => {
        if (!this.started || this.surfaceCount === 0) return;
        const sources = new Set(
          rows
            .filter(
              (row) => row.outcome === "pending" && row.direction === "push"
            )
            .map((row) => row.sourceId)
        );
        for (const sourceId of sources) {
          void this.serial(
            sourceId,
            () => this.flushPending(sourceId),
            ...args
          ).catch(() => undefined);
        }
      })
      .catch(() => undefined);
  }

  /**
   * @description Whether a reading is the first one of a binding
   * @summary True when the log of the source holds no row of the binding yet,
   * so no row of its log is older than the reading about to start. The rows a
   * reading writes are not counted for that reading: this is asked before the
   * first one is written.
   * @param {string} sourceId - registered source id.
   * @param {string} bindingId - binding of the reading; `""` for the environment.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<boolean>} `true` for the first reading of the binding.
   */
  async isFirstReading(
    sourceId: string,
    bindingId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    await this.logCtx(args, "isFirstReading", true);
    const cached = this.rowCaches.get(sourceId);
    const rows =
      cached ??
      (await this.loadRowsOf(sourceId, ...args).catch(
        () => [] as BoardSyncRow[]
      ));
    const id = bindingId ?? "";
    return !rows.some((row) => (row.bindingId ?? "") === id);
  }

  /**
   * @description Listen when a reading creates or moves a card
   * @param {function(BoardTicketEvent): void} listener - called after the card was stored.
   * @returns {function(): void} stops listening.
   */
  onTicket(listener: (event: BoardTicketEvent) => void): () => void {
    this.ticketListeners.add(listener);
    return () => {
      this.ticketListeners.delete(listener);
    };
  }

  /**
   * @description Tell the listeners of {@link onTicket} that a card was created or moved
   * @param {BoardTicketEvent} event - the card and the ticket status it carries.
   * @returns {void}
   */
  notifyTicket(event: BoardTicketEvent): void {
    for (const listener of [...this.ticketListeners]) {
      try {
        listener(event);
      } catch {
        // A listener that throws never breaks the reading.
      }
    }
  }

  /**
   * @description Read one source and import its tickets
   * @summary One reading at a time for each source, by a queue in memory. A
   * scoped call resolves the effective enabled binding of the scope; with the
   * direction `push` it answers nothing imported and writes one `skipped` row
   * "This source only writes". A failure of the source writes a `failed` row
   * masked and cut at 300 characters and answers `502` with that reason; rows
   * older than 30 days are deleted after each reading.
   * @param {string} sourceId - registered source id.
   * @param {BindingScope} [scope] - project, workspace or organization scope of the reading.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardIntakeResult>} imported cards, skipped count and the reason of each ticket left out.
   * @throws {BoardSourceError} `404` unknown source, `502` when the source fails.
   * @throws {ScopeError} when a scoped call has no enabled binding.
   */
  async sync(
    sourceId: string,
    scope: BindingScope = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardIntakeResult> {
    await this.logCtx(args, "sync", true);
    const id = this.knownSource(sourceId);
    const provider = this.sources().get(id);
    if (!provider) {
      throw new BoardSourceError(`Unknown board source "${id}"`, 404);
    }
    return this.serial(id, async () => {
      const scoped = Boolean(
        scope &&
          (scope.projectId !== undefined ||
            scope.workspaceId !== undefined ||
            scope.organizationId !== undefined)
      );
      let options: BindingScope = scope;
      let integration: EffectiveIntegrationBinding | undefined;
      if (scoped) {
        integration = await this.effective().resolveIntegration(
          scope,
          provider.provider,
          ...args
        );
      } else {
        integration = await this.effective()
          .findIntegration(
            { organizationId: DEFAULT_ORGANIZATION_ID },
            provider.provider,
            ...args
          )
          .catch(() => undefined);
        options = integration
          ? { organizationId: DEFAULT_ORGANIZATION_ID }
          : {};
      }
      let bindingId = "";
      let config = sourceConfigOf({});
      if (integration) {
        bindingId = integration.binding.id;
        config = sourceConfigOf(integration.binding.config, id);
      }
      if (config.direction === "push") {
        await this.record(
          {
            sourceId: id,
            bindingId,
            direction: "pull",
            outcome: "skipped",
            text: "This source only writes",
          },
          ...args
        );
        await this.prune(...args).catch(() => undefined);
        return { sourceId: id, imported: [], skipped: 0, refused: [] };
      }
      const secret = await this.secretOf(id, bindingId);
      try {
        const result = await this.board().intake(id, options, ...args);
        await this.prune(...args).catch(() => undefined);
        return result;
      } catch (error: unknown) {
        if (!(error instanceof BoardSourceError)) {
          await this.prune(...args).catch(() => undefined);
          throw error;
        }
        const why = this.masked(error, secret);
        await this.record(
          {
            sourceId: id,
            bindingId,
            direction: "pull",
            outcome: "failed",
            text: why,
          },
          ...args
        );
        await this.prune(...args).catch(() => undefined);
        throw new BoardSourceError(why, 502);
      }
    }, ...args);
  }

  /**
   * @description Bring tickets named by addresses
   * @summary 1 to 20 addresses; else `400`. Each address goes to the first
   * registered source whose `knows` answers true; none answers "No connected
   * source knows this address". The tickets brought by `pick` go through the
   * same item path as {@link sync}, one source at a time. An address that the
   * source does not find, or whose ticket is left out, answers with its reason.
   * @param {BoardLinksInput} input - the addresses and the scope.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ imported: TaskView[]; refused: { link: string; why: string }[] }>} cards brought and each address refused with its reason.
   * @throws {BoardSourceError} `400` when the addresses are not 1 to 20 texts.
   */
  async links(
    input: BoardLinksInput,
    ...args: MaybeContextualArg<any>
  ): Promise<{
    imported: TaskView[];
    refused: { link: string; why: string }[];
  }> {
    await this.logCtx(args, "links", true);
    if (
      !input ||
      typeof input !== "object" ||
      !Array.isArray(input.links) ||
      input.links.length < 1 ||
      input.links.length > 20
    ) {
      throw new BoardSourceError("links must be 1 to 20 addresses");
    }
    const links = input.links.map((link) => {
      if (typeof link !== "string") {
        throw new BoardSourceError("links must be 1 to 20 addresses");
      }
      const trimmed = link.trim();
      if (!trimmed.length) {
        throw new BoardSourceError("links must be 1 to 20 addresses");
      }
      return trimmed;
    });
    const options: BindingScope = {
      ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
      ...(input.workspaceId !== undefined
        ? { workspaceId: input.workspaceId }
        : {}),
    };
    const outcomes: Array<{ task?: TaskView; why?: string }> = links.map(
      () => ({})
    );
    const providers = this.sources()
      .list()
      .map((entry) => this.sources().get(entry.id))
      .filter((provider): provider is BoardSourceProvider => Boolean(provider));
    const scopes = new Map<string, BoardIntakeScope | undefined>();
    const groups = new Map<string, number[]>();
    for (let index = 0; index < links.length; index += 1) {
      let matched: string | undefined;
      for (const provider of providers) {
        if (typeof provider.knows !== "function") continue;
        if (!scopes.has(provider.id)) {
          scopes.set(
            provider.id,
            await this.intakeScopeFor(provider, options, ...args)
          );
        }
        let knows = false;
        try {
          knows = Boolean(
            provider.knows(links[index], scopes.get(provider.id))
          );
        } catch {
          // A source that cannot tell leaves the address to the next one.
        }
        if (knows) {
          matched = provider.id;
          break;
        }
      }
      if (!matched) {
        outcomes[index].why = "No connected source knows this address";
        continue;
      }
      const group = groups.get(matched) ?? [];
      group.push(index);
      groups.set(matched, group);
    }
    for (const [sourceId, indexes] of groups) {
      await this.serial(sourceId, async () => {
        const provider = this.sources().get(sourceId);
        if (!provider) {
          for (const index of indexes) {
            outcomes[index].why = "No connected source knows this address";
          }
          return;
        }
        const scope = scopes.get(sourceId);
        const secret = await this.secretOf(
          sourceId,
          scope?.integration?.binding.id ?? ""
        );
        const optionsForSource: BindingScope =
          options.projectId === undefined &&
          options.workspaceId === undefined &&
          scope?.integration
            ? { organizationId: scope.integration.binding.organizationId }
            : options;
        if (typeof provider.pick !== "function") {
          for (const index of indexes) {
            outcomes[index].why = "This source cannot bring tickets by address";
          }
          return;
        }
        let answers: Array<{ link: string; item?: ExternalTaskInput; why?: string }>;
        try {
          answers = await provider.pick(
            indexes.map((index) => links[index]),
            scope
          );
        } catch (error: unknown) {
          const why = this.masked(error, secret);
          for (const index of indexes) outcomes[index].why = why;
          return;
        }
        const byLink = new Map<string, { item?: ExternalTaskInput; why?: string }>();
        for (const answer of Array.isArray(answers) ? answers : []) {
          if (answer && typeof answer.link === "string") {
            byLink.set(answer.link.trim(), answer);
          }
        }
        const entries: Array<{ index: number; item: ExternalTaskInput }> = [];
        for (const index of indexes) {
          const answer = byLink.get(links[index]);
          if (answer?.item) entries.push({ index, item: answer.item });
          else outcomes[index].why = answer?.why ?? "Not found";
        }
        if (!entries.length) return;
        let result: BoardIntakeResult;
        try {
          result = await this.board().intakeItems(
            sourceId,
            entries.map((entry) => entry.item),
            optionsForSource,
            ...args
          );
        } catch (error: unknown) {
          const why = this.masked(error, secret);
          for (const entry of entries) outcomes[entry.index].why = why;
          return;
        }
        const importedByExternal = new Map<string, TaskView>();
        for (const task of result.imported) {
          if (task.externalId) importedByExternal.set(task.externalId, task);
        }
        const refusedByExternal = new Map<string, string>();
        for (const refusal of result.refused) {
          if (refusal.externalId) {
            refusedByExternal.set(refusal.externalId, refusal.why);
          }
        }
        for (const entry of entries) {
          const externalId = (entry.item.externalId ?? "").trim();
          const refusedWhy = externalId
            ? refusedByExternal.get(externalId)
            : result.refused[0]?.why;
          if (refusedWhy) {
            outcomes[entry.index].why = refusedWhy;
            continue;
          }
          const task = externalId
            ? importedByExternal.get(externalId)
            : undefined;
          if (task) outcomes[entry.index].task = task;
          else {
            outcomes[entry.index].why =
              result.refused[0]?.why ?? "The ticket did not enter";
          }
        }
      }, ...args);
    }
    const imported: TaskView[] = [];
    const seen = new Set<string>();
    const refused: { link: string; why: string }[] = [];
    for (let index = 0; index < links.length; index += 1) {
      const outcome = outcomes[index];
      if (outcome.task) {
        if (!seen.has(outcome.task.id)) {
          seen.add(outcome.task.id);
          imported.push(outcome.task);
        }
      } else {
        refused.push({
          link: links[index],
          why: outcome.why ?? "The ticket did not enter",
        });
      }
    }
    return { imported, refused };
  }

  private async intakeScopeFor(
    provider: BoardSourceProvider,
    scope: BindingScope,
    ...args: MaybeContextualArg<any>
  ): Promise<BoardIntakeScope | undefined> {
    let integration: EffectiveIntegrationBinding | undefined;
    try {
      integration = await this.effective().findIntegration(
        scope,
        provider.provider,
        ...args
      );
    } catch {
      integration = undefined;
    }
    if (!integration) return undefined;
    const out: BoardIntakeScope = {
      organizationId: integration.binding.organizationId,
      ...(scope.projectId !== undefined ? { projectId: scope.projectId } : {}),
      ...(scope.workspaceId !== undefined
        ? { workspaceId: scope.workspaceId }
        : {}),
      integration,
      config: sourceConfigOf(integration.binding.config, provider.id),
    };
    if (integration.credential) {
      out.credential = {
        binding: integration.credential,
        effectiveScope: integration.credential.scopeType,
        sourceId: integration.credential.scopeId,
      };
    }
    return out;
  }

  /**
   * @description Read one page of the log of a source
   * @summary Rows are the newest first. `page` is a whole number from 1 and
   * `limit` from 1 to 200; else `400`. With `projectId`, the rows of the
   * binding the scope resolves to are answered.
   * @param {string} sourceId - `jira`, `github`, `gitlab` or a registered source.
   * @param {BoardSyncLogQuery} query - project, page and limit.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ rows: BoardSyncRow[]; total: number }>} the page of rows and the total before the cut.
   * @throws {BoardSourceError} `404` unknown source, `400` invalid page or limit.
   */
  private async readLog(
    sourceId: string,
    query: BoardSyncLogQuery,
    ...args: MaybeContextualArg<any>
  ): Promise<{ rows: BoardSyncRow[]; total: number }> {
    await this.logCtx(args, "log", true);
    const id = this.knownSource(sourceId);
    const page = query?.page;
    const limit = query?.limit ?? DEFAULT_LOG_LIMIT;
    if (
      typeof page !== "number" ||
      !Number.isInteger(page) ||
      page < 1
    ) {
      throw new BoardSourceError("page must be a whole number from 1");
    }
    if (
      typeof limit !== "number" ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > MAX_LOG_LIMIT
    ) {
      throw new BoardSourceError(
        `limit must be a whole number from 1 to ${MAX_LOG_LIMIT}`
      );
    }
    let rows = await this.loadRowsOf(id, ...args);
    const projectId = optionalProjectId(query?.projectId);
    if (projectId !== undefined) {
      const organization = await this.rowsOf(
        "organization",
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      const project = await this.rowsOf("project", projectId, ...args);
      const binding =
        project.find(
          (row) => row.provider.toLowerCase() === id.toLowerCase()
        ) ??
        organization.find(
          (row) => row.provider.toLowerCase() === id.toLowerCase()
        );
      rows = rows.filter((row) => row.bindingId === (binding?.id ?? ""));
    }
    rows.sort(
      (left, right) =>
        right.createdAt - left.createdAt ||
        left.id.localeCompare(right.id)
    );
    const total = rows.length;
    const start = (page - 1) * limit;
    return { rows: rows.slice(start, start + limit), total };
  }

  private async prune(...args: MaybeContextualArg<any>): Promise<void> {
    const cutoff = Date.now() - KEEP_DAYS * DAY_MS;
    const rows = await this.allRows(...args);
    for (const row of rows) {
      if (row.createdAt >= cutoff) continue;
      try {
        await this.rows().delete(row.id, ...args);
      } catch {
        // A row already gone answers nothing.
      }
    }
  }

  /**
   * @description Hold the board surface the reading runs for
   * @summary While no holder has the surface, the timers are disarmed and
   * nothing is read by itself; held again, they are armed. A reading asked by
   * a person's route goes on regardless.
   * @returns {function(): void} releases the hold.
   */
  useSurface(): () => void {
    this.surfaceCount += 1;
    if (this.surfaceCount === 1 && this.started) {
      void this.reapply(...this.timerArgs).catch(() => undefined);
      this.flushPendingOnStart(...this.timerArgs);
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.surfaceCount = Math.max(0, this.surfaceCount - 1);
      if (this.surfaceCount === 0) {
        void this.reapply(...this.timerArgs).catch(() => undefined);
      }
    };
  }

  /**
   * @description Start the readings of every armed binding
   * @summary One timer for each enabled binding with `everyMinutes > 0` whose
   * source is registered; armed and disarmed by {@link save}, {@link forget}
   * and the registration of a source. Each armed binding keeps one lease of
   * the data folder for as long as it is armed; before each reading it takes
   * the lease, and reads nothing when another server owns it. With no file
   * store there is no lease.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments used by each reading.
   * @returns {function(): Promise<void>} stops the timers, waits for the reading that runs and releases each lease.
   */
  start(...args: MaybeContextualArg<any>): () => Promise<void> {
    this.timerArgs.splice(0, this.timerArgs.length, ...args);
    this.started = true;
    if (!this.stopRegistry) {
      try {
        this.stopRegistry = this.sources().onChange(() => {
          void this.reapply(...this.timerArgs).catch(() => undefined);
        });
      } catch {
        this.stopRegistry = undefined;
      }
    }
    if (!this.stopTasks) {
      try {
        this.stopTasks = this.tasks().onTask((event) => this.onTaskEvent(event));
      } catch {
        this.stopTasks = undefined;
      }
    }
    void this.reapply(...args).catch(() => undefined);
    this.flushPendingOnStart(...args);
    let stopped = false;
    return async () => {
      if (stopped) return;
      stopped = true;
      await this.stop(...args);
    };
  }

  private async stop(...args: MaybeContextualArg<any>): Promise<void> {
    this.started = false;
    this.stopRegistry?.();
    this.stopRegistry = undefined;
    this.stopTasks?.();
    this.stopTasks = undefined;
    for (const timer of this.pushTimers.values()) clearTimeout(timer);
    this.pushTimers.clear();
    for (const timer of this.retryTimers.values()) clearTimeout(timer);
    this.retryTimers.clear();
    this.retryAttempts.clear();
    await this.reapply(...args).catch(() => undefined);
    await this.timerQueue.catch(() => undefined);
    await Promise.allSettled([...this.running]);
  }

  private reapply(...args: MaybeContextualArg<any>): Promise<void> {
    const run = this.timerQueue.then(
      () => this.applyTimers(...args),
      () => this.applyTimers(...args)
    );
    this.timerQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private async allBindings(
    ...args: MaybeContextualArg<any>
  ): Promise<IntegrationBindingView[]> {
    const rows: IntegrationBindingView[] = [];
    rows.push(
      ...(await this.rowsOf(
        "organization",
        DEFAULT_ORGANIZATION_ID,
        ...args
      ))
    );
    try {
      const projects = await Service.get<ProjectService>(
        "harness-projects"
      ).list(...args);
      for (const project of projects) {
        rows.push(...(await this.rowsOf("project", project.id, ...args)));
      }
    } catch {
      // Without projects the organization rows still arm.
    }
    return rows;
  }

  private async applyTimers(
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!this.started || this.surfaceCount === 0) {
      await this.disarmAll();
      return;
    }
    const desired = new Map<
      string,
      { binding: IntegrationBindingView; sourceId: string; everyMinutes: number }
    >();
    for (const binding of await this.allBindings(...args)) {
      if (binding.enabled === false) continue;
      const sourceId = binding.provider.toLowerCase();
      if (!this.sources().get(sourceId)) continue;
      const config = this.configOf(binding.config);
      if (!(config.everyMinutes > 0)) continue;
      desired.set(binding.id, {
        binding,
        sourceId,
        everyMinutes: config.everyMinutes,
      });
    }
    for (const id of [...this.armed.keys()]) {
      const armed = this.armed.get(id);
      const want = desired.get(id);
      if (
        !armed ||
        !want ||
        want.everyMinutes !== armed.everyMinutes ||
        want.sourceId !== armed.sourceId
      ) {
        await this.disarm(id);
      }
    }
    for (const [id, want] of desired) {
      if (!this.armed.has(id)) this.arm(want, ...args);
    }
  }

  private arm(
    want: {
      binding: IntegrationBindingView;
      sourceId: string;
      everyMinutes: number;
    },
    ...args: MaybeContextualArg<any>
  ): void {
    const delayMs = want.everyMinutes * 60_000;
    const directory = asFsStore(Adapter.current)?.getStoragePath();
    const lease = directory
      ? new SchedulerLease(
          directory,
          Math.max(30_000, 3 * delayMs),
          `board-sync-lease-${this.digestOf(want.binding.id)}-`
        )
      : undefined;
    const armed: ArmedBinding = {
      binding: want.binding,
      sourceId: want.sourceId,
      everyMinutes: want.everyMinutes,
      lease,
      active: true,
    };
    this.armed.set(want.binding.id, armed);
    this.schedule(armed, delayMs, ...args);
  }

  private schedule(
    armed: ArmedBinding,
    delayMs: number,
    ...args: MaybeContextualArg<any>
  ): void {
    armed.timer = setTimeout(() => {
      armed.timer = undefined;
      if (!armed.active || !this.started || this.surfaceCount === 0) return;
      const tick = this.readArmed(armed, ...args);
      armed.tick = tick;
      this.running.add(tick);
      void tick.finally(() => {
        this.running.delete(tick);
        if (armed.tick === tick) armed.tick = undefined;
        if (
          armed.active &&
          this.started &&
          this.surfaceCount > 0 &&
          this.armed.get(armed.binding.id) === armed
        ) {
          this.schedule(armed, delayMs, ...args);
        }
      });
    }, delayMs);
    armed.timer.unref?.();
  }

  private async readArmed(
    armed: ArmedBinding,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      if (armed.lease && !(await armed.lease.acquire())) return;
      if (!armed.active) return;
      await this.sync(armed.sourceId, armingScope(armed.binding), ...args).catch(
        () => undefined
      );
    } catch {
      // A reading that fails leaves the next interval to try again.
    }
  }

  private async disarm(id: string): Promise<void> {
    const armed = this.armed.get(id);
    if (!armed) return;
    armed.active = false;
    if (armed.timer) clearTimeout(armed.timer);
    if (armed.tick) await armed.tick.catch(() => undefined);
    if (this.armed.get(id) !== armed) return;
    this.armed.delete(id);
    await armed.lease?.release().catch(() => undefined);
  }

  private async disarmAll(): Promise<void> {
    for (const id of [...this.armed.keys()]) {
      await this.disarm(id);
    }
  }
}
