/**
 * @module harness-providers/cli/ui/services/cli.service
 * @description State, saves and requests of the tab of the CLIs.
 * @summary It is the state the list, the header and the models of the providers section read in that
 * tab. Every change is a patch: it shows at once and is sent on its own, one request per CLI at a
 * time, the newest values last. A refused one stays on screen until it is edited or retried. The
 * service outlives the screen, so leaving the tab does not lose a save.
 */
import { DOCUMENT, Injectable, computed, inject, signal } from "@angular/core";
import type { Subscription } from "rxjs";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessSettingsItemComponent, DcfHarnessSettingsSaveQueueService, withinLimit } from "@decaf-ts/harness-core/ui";
import { HARNESS_READS } from "@decaf-ts/harness-core/ui/shell";
import { READ_ITEM } from "@decaf-ts/harness/shared";
import type { ProviderUpdateRequest } from "../../../shared/contracts";
import { reasonOf, textOf } from "../../../ui/helpers/values";
import {
  refuseField,
  type ProviderFormRef,
  type ProviderSaveState,
  type ProviderStatus,
} from "../../../ui/services/providers.service";
import type { ProvidersViewProgram, ProvidersViewRow, ProvidersViewState } from "../../../ui/services/state";
import type { CliUpdateRequest, CliView } from "../../shared/contracts";
import { CLI_TIME_LIMIT } from "../../shared/models/CliProvider";
import { serversOf, serversText, variablesOf, variablesText, type CliLines } from "../helpers/fields";
import { cliHelpKey } from "../helpers/cli-help";
import { CLI_TRANSPORT } from "../transport/cli.transport";

/** The fields of the form. */
const FIELDS = ["command", "isolated", "way", "mcpServers", "environment", "timeLimit"] as const;
type Field = (typeof FIELDS)[number];

const IDLE: ProviderSaveState = { saving: false, error: "", saved: false };

/** What a field of the form holds for a CLI, as text. */
function fieldText(view: CliView, field: Field): string {
  if (field === "mcpServers") return serversText(view.mcpServers);
  if (field === "environment") return variablesText(view.environment);
  return String(view[field]);
}

/** A view with the changes not stored yet. The value of a secret variable is never kept in it. */
function overlay(view: CliView, change: CliUpdateRequest): CliView {
  const { mcpServers, environment, models, ...fields } = change;
  const left = new Map(view.models.map((model) => [model.id, model]));
  return {
    ...view,
    ...fields,
    ...(mcpServers ? { mcpServers: mcpServers.map((server) => ({ ...server, enabled: server.enabled !== false })) } : {}),
    ...(environment
      ? { environment: environment.map(({ name, value, secret }) => ({ name, ...(secret ? {} : { value }), secret: !!secret })) }
      : {}),
    ...(models
      ? {
          models: models.flatMap(({ id, enabled }) => {
            const model = left.get(id);
            return model ? [{ ...model, enabled: enabled !== false }] : [];
          }),
        }
      : {}),
  };
}

/**
 * @description State of the tab of the CLIs
 * @class DcfHarnessProvidersCliService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessProvidersCliService implements ProvidersViewState {
  readonly panelId = "dcf-harness-cli-panel";
  private readonly transport = inject(CLI_TRANSPORT);
  private readonly reads = inject(HARNESS_READS);
  private readonly translate = inject(TranslateService);
  private readonly queue = inject(DcfHarnessSettingsSaveQueueService);
  private readonly document = inject(DOCUMENT);
  private form?: ProviderFormRef;
  private readonly listening = new WeakSet<HTMLElement>();
  private selects: Subscription[] = [];
  /** CLI the form on screen was filled with. */
  private formOwner = "";
  /** What each field of the form last held: only a field that differs is sent. */
  private committed: Partial<Record<Field, string>> = {};
  /** The views as the server last answered. */
  private readonly server = new Map<string, CliView>();
  /** Changes the server refused: sent again on retry. */
  private readonly failed = new Map<string, CliUpdateRequest>();
  private readonly failures = new Map<string, string>();

  /** The CLIs, with the changes on the way. */
  readonly views = signal<readonly CliView[]>([]);
  readonly selectedId = signal("");
  /** Counts the reads that worked: what depends on the logins is read again with each. */
  readonly loaded = signal(0);
  readonly loading = signal(false);
  readonly loadError = signal("");
  readonly failure = signal("");
  readonly saves = signal<Readonly<Record<string, ProviderSaveState>>>({});
  /** A CLI has no connection test, no removal and no model window. */
  readonly tests = signal<Readonly<Record<string, null>>>({});
  readonly modelTests = signal<Readonly<Record<string, null>>>({});
  readonly removal = signal<null>(null);
  readonly editingModel = signal<{ index: number } | null>(null);

  /** The CLI on screen. */
  readonly view = computed(() => this.views().find(({ id }) => id === this.selectedId()));
  readonly entries = computed<readonly ProvidersViewRow[]>(() => this.views().map((view) => this.row(view)));
  readonly current = computed(() => this.entries().find(({ id }) => id === this.selectedId()));
  readonly save = computed(() => this.saves()[this.selectedId()] ?? IDLE);

  /** What the tab changes in the list, the header and the models. */
  readonly program: ProvidersViewProgram = {
    listLabel: "harness.ai.cli.listTitle",
    loadError: "harness.ai.cli.loadError",
    enabled: { label: "harness.ai.cli.on", help: "harness.ai.cli.help.on" },
    facts: computed(() => {
      const view = this.view();
      if (!view) return [];
      if (!view.installed) return [{ key: "harness.ai.cli.notInstalled" }];
      const { version, account, plan, signedIn, stale, reason } = view;
      return [
        version ? { key: "harness.ai.cli.installedVersion", params: { version } } : { key: "harness.ai.cli.installed" },
        !signedIn
          ? { key: "harness.ai.cli.signedOut" }
          : account
            ? { key: "harness.ai.cli.signedInAs", params: { account } }
            : { key: "harness.ai.cli.signedIn" },
        ...(plan ? [{ key: "harness.ai.cli.plan", params: { plan } }] : []),
        ...(stale && reason ? [{ key: `harness.ai.cli.${reason}` }] : []),
      ];
    }),
    command: computed(() => {
      const view = this.view();
      if (!view) return undefined;
      // The server has no command that installs: it is a text of each CLI.
      if (!view.installed)
        return { label: "harness.ai.cli.installHint", value: this.translate.instant(`harness.ai.cli.install.${view.id}`) };
      if (view.signedIn || !view.signInCommand) return undefined;
      return { label: "harness.ai.cli.signInHint", value: view.signInCommand };
    }),
    modelsHelp: "harness.ai.cli.help.models",
    modelsEmpty: "harness.ai.cli.modelsEmpty",
    fetchModels: async () => {
      const id = this.selectedId();
      await this.settled();
      const view = await this.transport.fetchModels(id);
      this.stored(view);
      return view.reason === "renewal" ? "harness.ai.cli.renewal" : "harness.ai.cli.fetched";
    },
  };

  /** Reads the CLIs again after Refresh: drops what was held of them first. */
  async refresh(): Promise<void> {
    this.reads.drop(READ_ITEM.Cli);
    await this.load();
  }

  /** Reads the CLIs; the changes not saved yet stay over what the server answers. */
  async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set("");
    try {
      const listed = await this.transport.list();
      const views = await Promise.all(listed.map(({ id }) => this.transport.get(id)));
      this.server.clear();
      views.forEach((view) => this.server.set(view.id, view));
      this.views.set(views.map((view) => this.pending(view)));
      this.loaded.update((count) => count + 1);
      // No row opens by itself; one whose CLI is gone closes.
      if (!this.view()) this.selectedId.set("");
      if (!this.queue.busy(this.queueKey(this.selectedId())) && !this.failed.has(this.selectedId())) this.fill();
    } catch (error) {
      this.loadError.set(reasonOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  /** Shows another CLI; what the form holds is committed first. */
  select(id: string): void {
    if (id === this.selectedId()) return;
    this.commitForm();
    this.selectedId.set(id);
    this.failure.set("");
    this.fill();
  }

  /** Off, lacking something (the program, its login or a model), or ready. */
  status(row: ProvidersViewRow): ProviderStatus {
    if (!row.enabled) return "off";
    const view = this.views().find(({ id }) => id === row.id);
    const ready = view?.installed && view.signedIn && row.models.some((model) => model.enabled !== false);
    return ready ? "ready" : "missing";
  }

  /**
   * @description Takes the form just drawn
   * @summary Its fields register after the form itself, so it is filled on the next turn.
   * @param {ProviderFormRef} form - the form.
   * @return {void}
   * @method
   */
  attach(form: ProviderFormRef): void {
    this.form = form;
    this.formOwner = "";
    setTimeout(() => this.fill());
  }

  /** Writes the CLI on screen in the form; with none, the form is not shown. */
  private fill(tries = 5): void {
    const view = this.view();
    const uid = this.form?.uid();
    const element = uid ? this.document.querySelector<HTMLElement>(`[id="container-${uid}"]`) : null;
    if (element) {
      element.hidden = !view;
      if (!this.listening.has(element)) {
        this.listening.add(element);
        element.addEventListener("change", () => this.commitForm());
      }
    }
    this.formOwner = "";
    this.selects.forEach((changes) => changes.unsubscribe());
    this.selects = [];
    const group = this.form?.formGroup;
    if (!view || !group) return;
    // The renderer may draw the fields after the form.
    if (FIELDS.some((field) => !group.get(field))) {
      if (tries) setTimeout(() => this.fill(tries - 1));
      return;
    }
    for (const field of FIELDS) {
      const control = group.get(field)!;
      // The rules of the model are about the stored lists, not about their text; `cliValue` and the server check them.
      control.clearValidators();
      control.clearAsyncValidators();
      this.write(field, view);
    }
    this.formOwner = view.id;
    this.applyHelp(view.id);
    // A select has no native change event: its control says it changed.
    this.selects = ["way", "isolated"].map((field) => group.get(field)!.valueChanges.subscribe(() => this.commitForm()));
  }

  /** Help of the rows that name the program of the CLI on screen; the control inside a row keeps none of its own. */
  private applyHelp(id: string, tries = 5): void {
    if (this.formOwner !== id) return;
    const rows = this.form?.session?.()?.componentRefs?.filter(
      ({ instance }) =>
        instance instanceof DcfHarnessSettingsItemComponent &&
        (instance.name() === "isolated" || instance.name() === "mcpServers")
    );
    if (!rows?.length) {
      if (tries) setTimeout(() => this.applyHelp(id, tries - 1));
      return;
    }
    for (const field of rows) {
      const name = (field.instance as DcfHarnessSettingsItemComponent).name() as "isolated" | "mcpServers";
      field.setInput("helperText", cliHelpKey(id, name));
    }
  }

  private write(field: Field, view: CliView): void {
    const text = fieldText(view, field);
    this.committed[field] = text;
    this.form?.formGroup?.get(field)?.setValue(field === "isolated" ? view.isolated : text, { emitEvent: false });
  }

  /**
   * @description Save the fields of the form that changed
   * @summary A line that is not an entry, or a time that is not whole minutes, shows on its field
   * and is not sent. The server checks the rest, and a refusal shows with a retry.
   * @return {void}
   * @method
   */
  commitForm(): void {
    const group = this.form?.formGroup;
    const id = this.formOwner;
    if (!group || !id) return;
    const patch: Record<string, unknown> = {};
    for (const field of FIELDS) {
      const control = group.get(field)!;
      const value = field === "isolated" ? String(textOf(control.value) === "true") : textOf(control.value);
      if (value === this.committed[field]) continue;
      const checked = this.cliValue(field, value);
      if ("problem" in checked) {
        refuseField(control, checked.problem);
        continue;
      }
      this.committed[field] = value;
      patch[field] = checked.value;
    }
    if (Object.keys(patch).length) this.change(patch as CliUpdateRequest, id);
  }

  /** The value a request carries for the text of a field, or why it is not one. */
  private cliValue(field: Field, text: string): { value: unknown } | { problem: string } {
    const lines = <T>(found: CliLines<T>, problem: string) =>
      "entries" in found ? { value: found.entries } : { problem: this.translate.instant(problem, { line: found.line }) };
    switch (field) {
      case "mcpServers":
        return lines(serversOf(text), "harness.ai.cli.mcpLine");
      case "environment":
        return lines(variablesOf(text), "harness.ai.cli.variableLine");
      case "isolated":
        return { value: text === "true" };
      case "timeLimit": {
        const minutes = Number(text);
        return Number.isInteger(minutes) && minutes >= CLI_TIME_LIMIT.min && minutes <= CLI_TIME_LIMIT.max
          ? { value: minutes }
          : { problem: this.translate.instant("harness.ai.cli.timeLimitRange", CLI_TIME_LIMIT) };
      }
      default:
        return { value: text };
    }
  }

  /** The switch of the header and the switches of the models, as the parts ask them. */
  patch({ enabled, models }: ProviderUpdateRequest): void {
    const change: CliUpdateRequest = {};
    if (enabled !== undefined) change.on = enabled;
    if (models)
      change.models = (models as Array<{ id: string; enabled?: boolean }>).map((model) => ({
        id: model.id,
        enabled: model.enabled !== false,
      }));
    this.change(change, this.selectedId());
  }

  /**
   * @description Change the settings of a CLI and save them
   * @param {CliUpdateRequest} change - the fields that change.
   * @param {string} id - the CLI.
   * @return {void}
   * @method
   */
  change(change: CliUpdateRequest, id: string): void {
    if (!this.server.has(id) || !Object.keys(change).length) return;
    this.views.update((views) => views.map((view) => (view.id === id ? overlay(view, change) : view)));
    // A newer value replaces a refused one, which is not sent with other changes.
    const refused = this.failed.get(id);
    if (refused) {
      for (const field of Object.keys(change)) delete refused[field as keyof CliUpdateRequest];
      if (!Object.keys(refused).length) this.failed.delete(id);
    }
    this.send(id, change);
  }

  /** Sends again what the server refused. */
  retry(): void {
    const id = this.selectedId();
    const change = this.failed.get(id);
    if (!change) return;
    this.failed.delete(id);
    this.send(id, change);
  }

  /** Resolves once the changes of the CLI on screen have been sent. */
  settled(): Promise<void> {
    return this.queue.settled(this.queueKey(this.selectedId()));
  }

  /** A CLI is not added, tested or removed: the parts that would ask are not drawn. */
  discardDraft(): void {}
  cancelDraft(): void {}
  async test(): Promise<void> {}
  async testModel(): Promise<void> {}
  async askRemoval(): Promise<void> {}
  async remove(): Promise<void> {}
  async created(): Promise<string | undefined> {
    return undefined;
  }

  /** The server answered a CLI after a write: it is the newest one. */
  private stored(view: CliView): void {
    this.server.set(view.id, view);
    this.views.update((views) => views.map((other) => (other.id === view.id ? this.pending(view) : other)));
  }

  /** A view as the server answered it, with the changes refused, on the way and waiting. */
  private pending(view: CliView): CliView {
    const key = this.queueKey(view.id);
    return overlay(view, {
      ...this.failed.get(view.id),
      ...this.queue.sending<CliUpdateRequest>(key),
      ...this.queue.waiting<CliUpdateRequest>(key),
    });
  }

  private row(view: CliView): ProvidersViewRow {
    return { id: view.id, label: view.label, baseUrl: "", enabled: view.on, models: view.models };
  }

  private queueKey(id: string): string {
    return `cli:${id}`;
  }

  private send(id: string, change: CliUpdateRequest): void {
    this.setSave(id, { saving: true });
    void this.queue.push(this.queueKey(id), change, (next) => this.update(id, next), {
      merge: (waiting, next) => ({ ...waiting, ...next }),
    });
  }

  private async update(id: string, change: CliUpdateRequest): Promise<void> {
    const key = this.queueKey(id);
    try {
      const saved = await withinLimit(this.transport.update(id, change));
      this.server.set(id, saved);
      const waiting = this.queue.waiting<CliUpdateRequest>(key);
      this.views.update((views) =>
        views.map((view) => (view.id === id ? overlay(saved, { ...this.failed.get(id), ...waiting }) : view))
      );
      if (waiting) return;
      // What was stored comes back as the server keeps it: the value of a secret is written no more.
      if (this.formOwner === id) {
        for (const field of FIELDS)
          if (field in change && textOf(this.form?.formGroup?.get(field)?.value) === this.committed[field])
            this.write(field, saved);
      }
      this.settle(id);
    } catch (error) {
      const waiting = this.queue.waiting<CliUpdateRequest>(key);
      const refused: CliUpdateRequest = { ...this.failed.get(id), ...change };
      // What a newer change sets replaces what was just refused.
      for (const field of Object.keys(waiting ?? {})) delete refused[field as keyof CliUpdateRequest];
      if (Object.keys(refused).length) this.failed.set(id, refused);
      this.failures.set(id, reasonOf(error));
      if (!waiting) this.settle(id);
    }
  }

  /** The notice once nothing waits: saved, or why something is still refused. */
  private settle(id: string): void {
    this.setSave(id, this.failed.has(id) ? { error: this.failures.get(id) ?? "" } : { saved: true });
  }

  private setSave(id: string, state: Partial<ProviderSaveState>): void {
    this.saves.update((saves) => ({ ...saves, [id]: { ...IDLE, ...state } }));
  }
}
