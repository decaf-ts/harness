/**
 * @module harness-board/ui/services/sources.service
 * @description State of the board sources settings, shared by the layout and the screen.
 */
import { Injectable, Injector, computed, inject, signal } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { firstValueFrom } from "rxjs";
import {
  HarnessUiApi,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import type {
  BoardColumn,
  BoardSourceConfig,
  BoardSourceLogRow,
  BoardSourceSettingsView,
  BoardSourceStatusAction,
  BoardSourceStatusMapRow,
  ProjectView,
} from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessNoticesService,
  HARNESS_SETTINGS_ROWS_PAGE,
} from "@decaf-ts/harness-core/ui";
import { relativeTime } from "../helpers/format";

/** Fields of the connection card, by source. */
export interface SourceConnectionValues {
  baseUrl: string;
  username: string;
  owner: string;
  repo: string;
  projectPath: string;
  teamKeys: string;
  network: boolean;
}

/** Fields of the reading rules card. */
export interface SourceRulesValues {
  projectKeys: string;
  jql: string;
  zendeskQuery: string;
  onlyLabels: string;
  direction: "pull" | "both" | "push";
  everyMinutes: string;
  createTasks: boolean;
  writeStatus: boolean;
  writeEvidence: boolean;
  writeChange: boolean;
}

/** Fields of the field mapping card. */
export interface SourceFieldValues {
  title: string;
  description: string;
  priority: string;
  labels: string;
  sprint: string;
}

/** What the screen holds for one source, saved or typed and not yet saved. */
export interface SourceDraft {
  readonly enabled: boolean;
  readonly connection: SourceConnectionValues;
  readonly rules: SourceRulesValues;
  readonly fields: SourceFieldValues;
  readonly statusMap: readonly BoardSourceStatusMapRow[];
  /** Name in the source for each board column of the write-back. */
  readonly statusBack: Readonly<Record<string, string>>;
  readonly newStatus: string;
  /** Key typed for a replace; leaves the page after the answer. */
  readonly key: string;
  readonly replaceKey: boolean;
}

/** One notice over the cards: a test or a save answer. */
export interface SourceNotice {
  readonly tone: "success" | "danger";
  readonly key: string;
  readonly params?: Record<string, unknown>;
}

/** Field of the server refusal, when the message names it. */
export interface SourceFieldError {
  readonly field: string;
  readonly control?: string;
  readonly message: string;
}

/** Field of the server refusal, when the message names it. */
function fieldErrorOf(message: string): SourceFieldError | null {
  if (/give the key first/i.test(message)) return { field: "key", message };
  const match =
    /^config field "([^"]+)"/.exec(message) ?? /^The "([^"]+)" field/.exec(message);
  if (!match) return null;
  const raw = match[1];
  if (raw.startsWith("fieldMap.")) {
    return { field: "fieldMap", control: raw.slice("fieldMap.".length), message };
  }
  if (raw.startsWith("statusMap")) return { field: "statusMap", message };
  return { field: raw, control: raw, message };
}

function statusOf(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : undefined;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);
}

/** The config the server fills for a new source. */
function defaultConfig(): BoardSourceConfig {
  return {
    everyMinutes: 0,
    direction: "pull",
    createTasks: true,
    statusMap: [],
    fieldMap: {},
    network: false,
    writeStatus: false,
    statusBack: [],
    writeEvidence: false,
    writeChange: false,
  };
}

/** The draft of one source, read from its saved line. */
function draftOf(view: BoardSourceSettingsView): SourceDraft {
  const config: BoardSourceConfig = { ...defaultConfig(), ...(view.binding?.config ?? {}) };
  const isJira = view.sourceId === "jira";
  const takesUsername = isJira || view.sourceId === "zendesk";
  const takesLabels = view.sourceId === "github" || view.sourceId === "gitlab";
  const map = config.fieldMap ?? {};
  return {
    enabled: view.binding?.enabled ?? false,
    connection: {
      baseUrl: text(config.baseUrl),
      username: takesUsername ? text(config.username) : "",
      owner: text(config.owner),
      repo: text(config.repo),
      projectPath: text(config.projectPath),
      teamKeys: (config.teamKeys ?? []).join(", "),
      network: config.network === true,
    },
    rules: {
      projectKeys: (config.projectKeys ?? []).join(", "),
      jql: text(config.jql),
      zendeskQuery: text(config.query),
      onlyLabels: takesLabels ? (config.labels ?? []).join(", ") : "",
      direction: config.direction ?? "pull",
      everyMinutes: text(config.everyMinutes ?? 0),
      createTasks: config.createTasks !== false,
      writeStatus: config.writeStatus === true,
      writeEvidence: config.writeEvidence === true,
      writeChange: config.writeChange === true,
    },
    fields: {
      title: text(map.title),
      description: text(map.description),
      priority: text(map.priority),
      labels: text(map.labels),
      sprint: text(map.sprint),
    },
    statusMap: (config.statusMap ?? []).map((row) => ({ ...row })),
    statusBack: Object.fromEntries(
      (config.statusBack ?? []).map((row) => [row.columnId, row.to])
    ),
    newStatus: "",
    key: "",
    replaceKey: false,
  };
}

/** Keys of the project keys field, separated by commas. */
function projectKeysOf(value: string): string[] {
  return value
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean);
}

/** Team keys of the Linear field, separated by commas. */
function teamKeysOf(value: string): string[] {
  return value
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean);
}

/** Host of an address, for the line of a source in the list. */
function hostOf(value: string | undefined): string {
  if (!value?.trim()) return "";
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    return url.hostname;
  } catch {
    return value.trim();
  }
}

/** A text of a map: trimmed, or absent when blank. */
function put(target: Record<string, unknown>, key: string, value: string): void {
  const trimmed = value.trim();
  if (trimmed) target[key] = trimmed;
  else delete target[key];
}

/** The whole config the draft stands for, over the config that was read. */
function configOf(view: BoardSourceSettingsView, draft: SourceDraft): BoardSourceConfig {
  const saved: BoardSourceConfig = view.binding?.config ?? defaultConfig();
  const config: Record<string, unknown> = {};
  if (view.sourceId === "jira") {
    put(config, "baseUrl", draft.connection.baseUrl);
    put(config, "username", draft.connection.username);
    const keys = projectKeysOf(draft.rules.projectKeys);
    if (keys.length) config["projectKeys"] = keys;
    else delete config["projectKeys"];
    put(config, "jql", draft.rules.jql);
    const fields: Record<string, string> = {};
    for (const field of ["title", "description", "priority", "labels", "sprint"] as const) {
      const value = draft.fields[field].trim();
      if (value) fields[field] = value;
    }
    config["fieldMap"] = fields;
    config["network"] = draft.connection.network === true;
  } else if (view.sourceId === "github") {
    put(config, "baseUrl", draft.connection.baseUrl);
    put(config, "owner", draft.connection.owner);
    put(config, "repo", draft.connection.repo);
    config["labels"] = labelsOf(draft.rules.onlyLabels);
    if (saved.state !== undefined) config["state"] = saved.state;
    config["network"] = draft.connection.network === true;
  } else if (view.sourceId === "gitlab") {
    put(config, "baseUrl", draft.connection.baseUrl);
    put(config, "projectPath", draft.connection.projectPath);
    config["labels"] = labelsOf(draft.rules.onlyLabels);
    if (saved.state !== undefined) config["state"] = saved.state;
    config["network"] = draft.connection.network === true;
  } else if (view.sourceId === "linear") {
    const keys = teamKeysOf(draft.connection.teamKeys);
    if (keys.length) config["teamKeys"] = keys;
    else delete config["teamKeys"];
  } else if (view.sourceId === "zendesk") {
    put(config, "baseUrl", draft.connection.baseUrl);
    put(config, "username", draft.connection.username);
    put(config, "query", draft.rules.zendeskQuery);
  } else {
    // A registered source the screen does not know: keep every saved field it had.
    Object.assign(config, saved);
    put(config, "baseUrl", draft.connection.baseUrl);
    config["network"] = draft.connection.network === true;
  }
  config["direction"] = draft.rules.direction;
  const minutes = Number(draft.rules.everyMinutes);
  config["everyMinutes"] = Number.isFinite(minutes) ? Math.trunc(minutes) : 0;
  config["createTasks"] = draft.rules.createTasks;
  config["writeEvidence"] = draft.rules.writeEvidence;
  config["writeChange"] = draft.rules.writeEvidence && draft.rules.writeChange;
  config["writeStatus"] = draft.rules.writeStatus;
  config["statusBack"] = Object.entries(draft.statusBack)
    .map(([columnId, to]) => ({ columnId, to: to.trim() }))
    .filter((row) => row.to.length > 0);
  config["statusMap"] = draft.statusMap.map((row) => ({ ...row }));
  return config as unknown as BoardSourceConfig;
}

/** Labels of the field of a source: trimmed, separated by commas, no empty entry. */
function labelsOf(value: string): string[] {
  return value
    .split(",")
    .map((label) => label.trim())
    .filter(Boolean);
}

/** Stable fingerprint of the saved part of a draft. */
function fingerprint(view: BoardSourceSettingsView, draft: SourceDraft): string {
  return JSON.stringify({
    enabled: draft.enabled,
    config: configOf(view, draft),
  });
}

/**
 * @description State of the board sources settings
 * @summary In the root injector, as the settings page draws the section outside the one of the plugin.
 * One read brings every source, the projects and the columns of the scope; the drafts keep what
 * was typed, tab by tab, until the save answers.
 * @class DcfHarnessBoardSourcesService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessBoardSourcesService {
  private readonly api = inject(HarnessUiApi);
  private readonly translate = inject(TranslateService);
  private readonly notices = inject(DcfHarnessNoticesService);
  /** Injector used by the handlers to bind their effects to the state. */
  readonly injector = inject(Injector);
  private readonly cleanups: (() => void)[] = [];
  /** The last load: an older one still in flight changes nothing. */
  private turn = 0;
  /** The last log read: an older one still in flight changes nothing. */
  private logTurn = 0;

  readonly projects = signal<readonly ProjectView[]>([]);
  readonly columns = signal<readonly BoardColumn[]>([]);
  /** Project id whose sources are shown; empty is all projects. */
  readonly scope = signal("");
  readonly sources = signal<readonly BoardSourceSettingsView[]>([]);
  readonly drafts = signal<Readonly<Record<string, SourceDraft>>>({});
  /** The drafts as the server answered them, to tell what changed. */
  private readonly baselines = signal<Readonly<Record<string, SourceDraft>>>({});
  /** Source whose cards are shown; empty until the read picks one. */
  readonly activeId = signal("");
  /** Search text over the list of integrations. */
  readonly search = signal("");
  /** Bumped when the forms must be drawn again from the drafts: load, source change, save. */
  readonly formEpoch = signal(0);
  readonly loading = signal(true);
  readonly failed = signal(false);
  /** Failure of the read, as the server said it (a `403` names the limited device). */
  readonly loadError = signal("");
  readonly actionError = signal("");
  /** Refusal under a field of the open source; cleared by the next edit. */
  readonly fieldError = signal<SourceFieldError | null>(null);
  readonly notice = signal<SourceNotice | null>(null);
  readonly busy = signal(false);
  readonly logRows = signal<readonly BoardSourceLogRow[]>([]);
  readonly logTotal = signal(0);
  readonly logPage = signal(0);
  readonly logLoading = signal(false);
  readonly logMoreError = signal<string | null>(null);

  /**
   * @description Registers what the page must tear down when it is left
   * @param {() => void} cleanup - called once, by {@link leave}.
   * @return {void}
   */
  onLeave(cleanup: () => void): void {
    this.cleanups.push(cleanup);
  }

  /**
   * @description Leaves the page: tears down the effects of the heading buttons
   * @return {void}
   */
  leave(): void {
    for (const cleanup of this.cleanups.splice(0).reverse()) cleanup();
  }

  /** Options of the scope selector: all projects, then each project. */
  readonly scopeOptions = computed(() => [
    { value: "", text: this.translate.instant("harness.board.settings.allProjects") },
    ...this.projects().map(({ id, name }) => ({ value: id, text: name })),
  ]);

  /** Columns of the scope that are drawn on the board. */
  readonly visibleColumns = computed(() =>
    this.columns().filter((column) => (column as { hidden?: boolean }).hidden !== true)
  );

  /** Title of a column, translated for a base column. */
  columnLabel(column: BoardColumn): string {
    if (column.origin !== "core") return column.title;
    const key = `harness.board.column.${column.id}`;
    const translated = this.translate.instant(key);
    return translated === key ? column.title : translated;
  }

  /** Options of the column select of a status map: the columns of the scope. */
  readonly columnOptions = computed(() =>
    this.columns().map((column) => ({
      value: column.id,
      text: this.columnLabel(column),
    }))
  );

  /** Options of the status select of a GitHub, GitLab or Zendesk column of the write-back. */
  readonly statusBackOptions = computed(() => {
    const none = {
      value: "",
      text: this.translate.instant("harness.board.sources.state.none"),
    };
    const source = this.activeSource()?.sourceId;
    if (source === "zendesk") {
      return [
        none,
        ...["open", "pending", "hold", "solved"].map((value) => ({
          value,
          text: this.translate.instant(`harness.board.sources.state.${value}`),
        })),
      ];
    }
    const options = [
      none,
      { value: "open", text: this.translate.instant("harness.board.sources.state.open") },
      { value: "closed", text: this.translate.instant("harness.board.sources.state.closed") },
    ];
    if (source === "github") {
      options.push({
        value: "not planned",
        text: this.translate.instant("harness.board.sources.state.notPlanned"),
      });
    }
    return options;
  });

  /** Options of the action select of a status map. */
  readonly actionOptions = computed<{ value: BoardSourceStatusAction; text: string }[]>(() =>
    (["none", "run", "stop", "archive"] as BoardSourceStatusAction[]).map((action) => ({
      value: action,
      text: this.translate.instant(`harness.board.sources.action.${action}`),
    }))
  );

  /** The sources whose name matches the search, all of them when it is empty. */
  readonly filteredSources = computed<readonly BoardSourceSettingsView[]>(() => {
    const query = this.search().trim().toLowerCase();
    if (!query) return this.sources();
    return this.sources().filter((source) => source.title.toLowerCase().includes(query));
  });

  /** The sources of the list by group, in the order Tickets, Code, Others. */
  readonly sourceGroups = computed<
    readonly {
      readonly id: "tickets" | "code" | "other";
      readonly sources: readonly BoardSourceSettingsView[];
    }[]
  >(() => {
    const filtered = this.filteredSources();
    const groups: { id: "tickets" | "code" | "other"; sources: BoardSourceSettingsView[] }[] = [];
    for (const id of ["tickets", "code", "other"] as const) {
      const rows = filtered.filter((source) => (source.group ?? "other") === id);
      if (rows.length) groups.push({ id, sources: rows });
    }
    return groups;
  });

  /** The source whose cards are open. */
  readonly activeSource = computed<BoardSourceSettingsView | null>(
    () => this.sources().find((source) => source.sourceId === this.activeId()) ?? null
  );

  /** The draft of the open source. */
  readonly draft = computed<SourceDraft | null>(() => {
    const source = this.activeSource();
    return source ? (this.drafts()[source.sourceId] ?? draftOf(source)) : null;
  });

  /** Whether the open source changed since it was read. */
  readonly dirty = computed<boolean>(() => {
    const source = this.activeSource();
    const draft = this.draft();
    if (!source || !draft || !source.on) return false;
    if (draft.key.trim()) return true;
    const saved = this.baselines()[source.sourceId] ?? draftOf(source);
    return fingerprint(source, draft) !== fingerprint(source, saved);
  });

  /** Whether the open source has a saved key, so the connection can be tested. */
  readonly canTest = computed<boolean>(() => Boolean(this.activeSource()?.binding?.keySaved));

  /** Whether a source is connected: the vault holds its key. */
  connected(source: BoardSourceSettingsView): boolean {
    return Boolean(source.binding && source.binding.keySaved);
  }

  /** The first connected source, else the first, else none. */
  private defaultSourceId(list: readonly BoardSourceSettingsView[]): string {
    return (list.find((source) => this.connected(source)) ?? list[0])?.sourceId ?? "";
  }

  /** The second line of a source in the list: its host or project, else not connected. */
  sourceHelper(source: BoardSourceSettingsView): string {
    const config = source.binding?.config;
    if (!config) return this.translate.instant("harness.board.sources.notConnectedShort");
    let value: string;
    if (source.sourceId === "gitlab") value = text(config.projectPath) || hostOf(config.baseUrl);
    else if (source.sourceId === "linear") value = (config.teamKeys ?? []).join(", ");
    else if (source.sourceId === "github") {
      const owner = text(config.owner);
      const repo = text(config.repo);
      value = owner && repo ? `${owner}/${repo}` : hostOf(config.baseUrl);
    } else value = hostOf(config.baseUrl);
    return value || this.translate.instant("harness.board.sources.notConnectedShort");
  }

  /**
   * @description First read of a visit of the section
   * @param {string} [projectId] - project picked by the address; empty is all projects.
   * @param {string} [sourceId] - source picked by the address; empty picks the first connected one.
   * @return {Promise<void>}
   */
  async start(projectId = "", sourceId = ""): Promise<void> {
    this.scope.set(projectId);
    this.search.set("");
    this.activeId.set(sourceId);
    this.actionError.set("");
    this.loadError.set("");
    this.notice.set(null);
    this.fieldError.set(null);
    await this.load();
  }

  /**
   * @description Reads the projects, the sources and the columns of the selected scope.
   * @param {boolean} [quiet] - keeps what is on screen meanwhile.
   * @return {Promise<void>}
   */
  async load(quiet = false): Promise<void> {
    const turn = ++this.turn;
    if (!quiet) this.loading.set(true);
    this.failed.set(false);
    this.loadError.set("");
    try {
      const projectId = this.scope() || undefined;
      const [projects, sources, columns] = await Promise.all([
        firstValueFrom(this.api.projects()),
        firstValueFrom(this.api.boardSourceSettings(projectId)),
        firstValueFrom(this.api.boardColumns(projectId)),
      ]);
      if (turn !== this.turn) return;
      this.projects.set(projects ?? []);
      const list = sources ?? [];
      const previousSources = new Map(this.sources().map((source) => [source.sourceId, source]));
      this.sources.set(list);
      this.columns.set(columns ?? []);
      const previousDrafts = this.drafts();
      const previousBaselines = this.baselines();
      const drafts: Record<string, SourceDraft> = {};
      for (const source of list) {
        const old = previousDrafts[source.sourceId];
        const oldBase = previousBaselines[source.sourceId];
        const oldSource = previousSources.get(source.sourceId);
        // A quiet read (a plugin turned on, a connection removed) keeps what was typed in another tab.
        const dirty = old && oldBase && oldSource && fingerprint(oldSource, old) !== fingerprint(oldSource, oldBase);
        drafts[source.sourceId] = quiet && dirty ? old : draftOf(source);
      }
      this.baselines.set(
        Object.fromEntries(list.map((source) => [source.sourceId, draftOf(source)]))
      );
      this.drafts.set(drafts);
      this.formEpoch.update((value) => value + 1);
      if (!list.some((source) => source.sourceId === this.activeId())) {
        this.activeId.set(this.defaultSourceId(list));
        this.formEpoch.update((value) => value + 1);
      }
      await this.readLog(this.activeSource()?.sourceId ?? "");
    } catch (error: unknown) {
      if (turn !== this.turn) return;
      this.failed.set(true);
      this.loadError.set(harnessErrorMessage(error));
    } finally {
      if (turn === this.turn) this.loading.set(false);
    }
  }

  /**
   * @description Changes the project whose sources are shown.
   * @param {string} scope - project id, or empty for all projects.
   * @return {void}
   */
  setScope(scope: string): void {
    if (scope === this.scope()) return;
    this.scope.set(scope);
    this.sources.set([]);
    this.drafts.set({});
    this.baselines.set({});
    this.logRows.set([]);
    this.logTotal.set(0);
    this.notice.set(null);
    this.actionError.set("");
    this.fieldError.set(null);
    void this.load();
  }

  /**
   * @description Opens the cards of another source.
   * @param {string} sourceId - id of the source.
   * @return {void}
   */
  setActiveSource(sourceId: string): void {
    if (sourceId === this.activeId()) return;
    if (!this.sources().some((source) => source.sourceId === sourceId)) return;
    this.activeId.set(sourceId);
    this.formEpoch.update((value) => value + 1);
    this.notice.set(null);
    this.actionError.set("");
    this.fieldError.set(null);
    void this.readLog(this.activeSource()?.sourceId ?? "");
  }

  /**
   * @description Keeps the text typed in the search over the list of integrations.
   * @param {string} query - the search text.
   * @return {void}
   */
  typeSearch(query: string): void {
    this.search.set(query);
  }

  /**
   * @description Replaces part of the draft of the open source.
   * @param {Partial<SourceDraft>} patch - the fields that changed.
   * @return {void}
   */
  patchDraft(patch: Partial<SourceDraft>): void {
    const source = this.activeSource();
    const draft = this.draft();
    if (!source || !draft) return;
    this.fieldError.set(null);
    this.drafts.update((all) => ({
      ...all,
      [source.sourceId]: { ...draft, ...patch },
    }));
  }

  /**
   * @description Turns the source on or off, or its plugin on while it is off.
   * @param {boolean} enabled - the new state of the switch.
   * @return {Promise<void>}
   */
  async toggleEnabled(enabled: boolean): Promise<void> {
    const source = this.activeSource();
    if (!source) return;
    this.actionError.set("");
    if (!source.on) {
      try {
        await this.notices.setPluginEnabled(
          source.plugin ?? `@decaf-ts/harness-board-${source.sourceId}`,
          true
        );
        await this.load(true);
      } catch (error: unknown) {
        this.actionError.set(harnessErrorMessage(error));
      }
      return;
    }
    this.patchDraft({ enabled });
  }

  /**
   * @description Starts a new key for the open source.
   * @return {void}
   */
  replaceKey(): void {
    this.patchDraft({ replaceKey: true, key: "" });
  }

  /**
   * @description Keeps the key typed, which leaves the page after the answer.
   * @param {string} key - the key typed.
   * @return {void}
   */
  typeKey(key: string): void {
    this.patchDraft({ key });
  }

  /**
   * @description Adds the status typed to the mapping of the open source.
   * @return {void}
   */
  addStatus(): void {
    const draft = this.draft();
    if (!draft) return;
    const from = draft.newStatus.trim();
    if (!from) return;
    if (draft.statusMap.some((row) => row.from.toLowerCase() === from.toLowerCase())) return;
    const columnId = this.columnOptions()[0]?.value ?? this.columns()[0]?.id ?? "backlog";
    this.patchDraft({
      statusMap: [...draft.statusMap, { from, columnId, action: "none" }],
      newStatus: "",
    });
  }

  /**
   * @description Changes the column or the action of one line of the status map.
   * @param {number} index - line of the mapping.
   * @param {{ columnId?: string; action?: BoardSourceStatusAction }} patch - what changed.
   * @return {void}
   */
  changeStatusRow(index: number, patch: { columnId?: string; action?: BoardSourceStatusAction }): void {
    const draft = this.draft();
    if (!draft || index < 0 || index >= draft.statusMap.length) return;
    this.patchDraft({
      statusMap: draft.statusMap.map((row, at) => (at === index ? { ...row, ...patch } : row)),
    });
  }

  /**
   * @description Takes one line out of the status map.
   * @param {number} index - line of the mapping.
   * @return {void}
   */
  removeStatusRow(index: number): void {
    const draft = this.draft();
    if (!draft) return;
    this.patchDraft({ statusMap: draft.statusMap.filter((_row, at) => at !== index) });
  }

  /**
   * @description Keeps the name in the source typed for one board column of the write-back.
   * @param {string} columnId - board column id.
   * @param {string} to - status name in the source; empty writes nothing.
   * @return {void}
   */
  typeStatusBack(columnId: string, to: string): void {
    const draft = this.draft();
    if (!draft) return;
    this.patchDraft({ statusBack: { ...draft.statusBack, [columnId]: to } });
  }

  /**
   * @description Tests the connection of the open source, without saving anything.
   * @return {Promise<void>}
   */
  async test(): Promise<void> {
    const source = this.activeSource();
    if (!source || this.busy()) return;
    this.busy.set(true);
    this.notice.set(null);
    this.actionError.set("");
    try {
      const result = await firstValueFrom(this.api.testBoardSource(source.sourceId, this.scope() || undefined));
      this.notice.set(
        result.ok
          ? { tone: "success", key: "harness.board.sources.testOk" }
          : { tone: "danger", key: "harness.board.sources.testFailed", params: { why: result.why ?? "" } }
      );
    } catch (error: unknown) {
      const why = harnessErrorMessage(error);
      if (statusOf(error) === 403) this.actionError.set(why);
      else this.notice.set({ tone: "danger", key: "harness.board.sources.testFailed", params: { why } });
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * @description Sends the whole config of the open source, with the key typed when there is one.
   * @summary A refusal keeps what was typed and says why; the key leaves the page after the answer.
   * @return {Promise<void>}
   */
  async save(): Promise<void> {
    const source = this.activeSource();
    const draft = this.draft();
    if (!source || !draft || this.busy()) return;
    this.busy.set(true);
    this.notice.set(null);
    this.actionError.set("");
    this.fieldError.set(null);
    const key = draft.key.trim();
    const projectId = this.scope() || undefined;
    const body = {
      ...(projectId ? { projectId } : {}),
      enabled: draft.enabled,
      config: configOf(source, draft),
      ...(key ? { key } : {}),
    };
    try {
      const saved = await firstValueFrom(this.api.saveBoardSource(source.sourceId, body));
      this.sources.update((all) => all.map((row) => (row.sourceId === source.sourceId ? saved : row)));
      this.baselines.update((all) => ({ ...all, [source.sourceId]: draftOf(saved) }));
      this.drafts.update((all) => ({ ...all, [source.sourceId]: draftOf(saved) }));
      this.formEpoch.update((value) => value + 1);
      this.notice.set({ tone: "success", key: "harness.board.sources.saved" });
    } catch (error: unknown) {
      const why = harnessErrorMessage(error);
      if (statusOf(error) === 403) {
        this.actionError.set(why);
      } else {
        const field = fieldErrorOf(why);
        if (field) this.fieldError.set(field);
        else this.actionError.set(why);
      }
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * @description Forgets the connection of the open source; the cards already imported stay.
   * @return {Promise<void>}
   */
  async forget(): Promise<void> {
    const source = this.activeSource();
    if (!source || this.busy()) return;
    this.busy.set(true);
    this.notice.set(null);
    this.actionError.set("");
    try {
      await firstValueFrom(this.api.forgetBoardSource(source.sourceId, this.scope() || undefined));
      await this.load(true);
    } catch (error: unknown) {
      this.actionError.set(harnessErrorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * @description Reads the first page of the log of a source.
   * @param {string} sourceId - source of the log.
   * @return {Promise<void>}
   */
  async readLog(sourceId: string): Promise<void> {
    const turn = ++this.logTurn;
    this.logRows.set([]);
    this.logTotal.set(0);
    this.logPage.set(0);
    this.logMoreError.set(null);
    if (!sourceId || !this.sources().find((source) => source.sourceId === sourceId)?.binding) return;
    this.logLoading.set(true);
    try {
      const page = await firstValueFrom(
        this.api.boardSourceLog(sourceId, {
          projectId: this.scope() || undefined,
          page: 1,
          limit: HARNESS_SETTINGS_ROWS_PAGE,
        })
      );
      if (turn !== this.logTurn) return;
      this.logRows.set(page?.rows ?? []);
      this.logTotal.set(page?.total ?? 0);
      this.logPage.set(1);
    } catch {
      if (turn === this.logTurn) this.logRows.set([]);
    } finally {
      if (turn === this.logTurn) this.logLoading.set(false);
    }
  }

  /**
   * @description Reads the next page of the log of the open source.
   * @return {Promise<void>}
   */
  async moreLog(): Promise<void> {
    const source = this.activeSource();
    if (!source || this.logLoading()) return;
    if (this.logRows().length >= this.logTotal()) return;
    const turn = this.logTurn;
    const next = this.logPage() + 1;
    this.logMoreError.set(null);
    this.logLoading.set(true);
    try {
      const page = await firstValueFrom(
        this.api.boardSourceLog(source.sourceId, {
          projectId: this.scope() || undefined,
          page: next,
          limit: HARNESS_SETTINGS_ROWS_PAGE,
        })
      );
      if (turn !== this.logTurn) return;
      const seen = new Set(this.logRows().map((row) => row.id));
      const rows = [...this.logRows(), ...(page?.rows ?? []).filter((row) => !seen.has(row.id))];
      this.logRows.set(rows);
      this.logTotal.set(page?.total ?? rows.length);
      this.logPage.set(next);
    } catch (error: unknown) {
      if (turn === this.logTurn) this.logMoreError.set(harnessErrorMessage(error));
    } finally {
      if (turn === this.logTurn) this.logLoading.set(false);
    }
  }

  /** Text of the last sync of the open source. */
  lastSyncText(): string {
    const source = this.activeSource();
    if (!source) return "";
    const last = source.last;
    if (!last) return this.translate.instant("harness.board.sources.never");
    if (!last.ok) {
      return this.translate.instant("harness.board.sources.lastFailed", { why: last.why ?? "" });
    }
    return this.translate.instant("harness.board.sources.last", {
      time: relativeTime(last.at, this.translate),
    });
  }

  /**
   * @description Name of a project of the list, or its id when unknown.
   * @param {string} id - project id.
   * @return {string} the project name.
   */
  projectName(id: string): string {
    return this.projects().find((project) => project.id === id)?.name ?? id;
  }
}
