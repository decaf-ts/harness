/**
 * @module harness-providers/ui/services/providers.service
 * @description State, saves and requests of the providers settings.
 * @summary The screen shows one provider at a time, saved or still a draft. Every change is a patch:
 * it shows at once and is sent on its own, one request per provider at a time, the newest values
 * last. The service outlives the screen, so leaving the section does not lose a save. A draft is
 * created by itself once it has a valid address.
 */
import { DOCUMENT, Injectable, computed, inject, signal } from "@angular/core";
import type { FormGroup } from "@angular/forms";
import type { Subscription } from "rxjs";
import {
  DcfHarnessSettingsSaveQueueService,
  withinLimit,
} from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import { providerAddress, providerHostChanged } from "../../shared/address";
import type {
  ProviderConnectionTestResult,
  ProviderModelTestResult,
  ProviderPinnedSession,
  ProviderSettingsView,
  ProviderUpdateRequest,
} from "../../shared/contracts";
import { DEFAULT_CUSTOM_PROVIDER } from "../../shared/models/CustomProvider";
import type { ProviderModelRecord } from "../../shared/models/CustomProviderModel";
import { reasonOf, textOf } from "../helpers/values";
import { PROVIDERS_TRANSPORT } from "../transport/providers.transport";
import type { ProvidersViewRow, ProvidersViewState } from "./state";

/** The form on screen, given by its handler when the renderer draws it. */
export interface ProviderFormRef {
  /** Group of the form; its fields register after the form itself. */
  readonly formGroup?: FormGroup;
  /** Name the id of the form element ends with. */
  readonly uid: () => string;
  /** Session of the render: it holds the field components. */
  readonly session?: () =>
    | { readonly componentRefs?: readonly ProviderFieldRef[] }
    | undefined;
}

/** A field drawn by the renderer. */
export interface ProviderFieldRef {
  readonly instance: unknown;
  setInput(name: string, value: unknown): void;
}

/** Id of the right position of the section, which the tabs control. */
export const PANEL_ID = "dcf-harness-providers-panel";

/** Id of the draft: no stored provider can have it. */
export const DRAFT_PROVIDER = "+";

/** How a provider stands, shown by its dot. */
export type ProviderStatus = "ready" | "missing" | "off";

/** Outcome of the last save of a provider. */
export interface ProviderSaveState {
  readonly saving: boolean;
  /** Why the last save failed; empty after one that worked. */
  readonly error: string;
  /** Whether the last save worked. */
  readonly saved: boolean;
}

/** What is edited: the server view, and for a draft the key typed. */
type Row = ProviderSettingsView & { apiKey?: string };

const IDLE: ProviderSaveState = { saving: false, error: "", saved: false };

/** A patch without the key and its host, which no row on screen holds. */
function shown(patch: ProviderUpdateRequest): Partial<Row> {
  const rest = { ...patch };
  delete rest.apiKey;
  delete rest.apiKeyOrigin;
  return rest as Partial<Row>;
}

/**
 * @description Show a problem on a field until the user changes it
 * @param {import("@angular/forms").AbstractControl | null | undefined} control - the control.
 * @param {string} message - the text, already translated.
 * @return {void}
 * @function refuseField
 */
export function refuseField(
  control: ReturnType<FormGroup["get"]> | undefined,
  message: string
): void {
  // The field shows an error only once it is touched, and looks when the errors change.
  control?.markAsTouched();
  control?.setErrors({ ...control.errors, server: message });
}

/** A model as a request carries it. */
type ModelInput = NonNullable<ProviderUpdateRequest["models"]>[number];

const modelName = (model: ModelInput): string =>
  typeof model === "string" ? model : String((model as { id?: unknown }).id);

const sameModel = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * @description State of the providers settings
 * @class DcfHarnessProvidersService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessProvidersService implements ProvidersViewState {
  readonly panelId = PANEL_ID;
  private readonly transport = inject(PROVIDERS_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly queue = inject(DcfHarnessSettingsSaveQueueService);
  private form?: ProviderFormRef;
  private readonly document = inject(DOCUMENT);
  /** Form elements that already save a field when it is left. */
  private readonly listening = new WeakSet<HTMLElement>();
  private protocolChanges?: Subscription;
  /** Provider the form on screen was filled with. */
  private formOwner = "";
  /**
   * The key in the form and the address it was typed for: it is sent once, and never to another
   * host.
   */
  private typed?: { key: string; origin: string };
  /** Providers whose typed key was dropped because the address moved: their form asks again. */
  private readonly asking = new Set<string>();
  /** The rows as the server last answered. */
  private readonly server = new Map<string, ProviderSettingsView>();
  /** Changes the server refused: sent again with the next one, or on retry. */
  private readonly failed = new Map<string, ProviderUpdateRequest>();
  /** Why the last refused change of a provider was refused. */
  private readonly failures = new Map<string, string>();
  /** The creation in progress, if any. */
  private creation?: Promise<void>;
  /** The create request not answered yet: a retry waits for it instead of sending another. */
  private request?: {
    sent: Row;
    /** Providers that existed when it was sent: none of them is what it stored. */
    known: ReadonlySet<string>;
    answer: Promise<ProviderSettingsView>;
    done: boolean;
  };
  /** Providers stored for a cancelled draft, while their removal runs: no list shows them. */
  private readonly cancelled = new Set<string>();
  /** Id of the provider the last draft became. */
  private createdId?: string;
  /** Models of a refused save, by provider and model: kept on their row until edited or retried. */
  private readonly refused = new Map<string, Map<string, ModelInput>>();
  /** Order of the server writes: a list asked before one of them holds the older row. */
  private revision = 0;
  private readonly writtenAt = new Map<string, number>();

  /** The saved providers, with the changes on the way. */
  readonly providers = signal<readonly ProviderSettingsView[]>([]);
  /** The provider the server cannot take yet. */
  readonly draft = signal<Row | null>(null);
  readonly selectedId = signal("");
  readonly loading = signal(false);
  /** Why the providers could not be read. */
  readonly loadError = signal("");
  /** Why the last action other than a save failed. */
  readonly failure = signal("");
  /** Save state by provider id. */
  readonly saves = signal<Readonly<Record<string, ProviderSaveState>>>({});
  /** Connection test results by provider id; `null` while one runs. */
  readonly tests = signal<Readonly<Record<string, ProviderConnectionTestResult | null>>>({});
  /** Model test results by provider and model; `null` while one runs. */
  readonly modelTests = signal<Readonly<Record<string, ProviderModelTestResult | null>>>({});
  /** A removal waiting for its confirmation. */
  readonly removal = signal<{
    provider: ProviderSettingsView;
    sessions: readonly ProviderPinnedSession[];
  } | null>(null);
  /** The model in the window: its position, or -1 for a new one. */
  readonly editingModel = signal<{ index: number } | null>(null);

  /** The provider on screen. */
  readonly current = computed<Row | undefined>(() => {
    const id = this.selectedId();
    if (id === DRAFT_PROVIDER) return this.draft() ?? undefined;
    return this.providers().find((provider) => provider.id === id);
  });
  /** Every provider of the list, the draft last. */
  readonly entries = computed<readonly Row[]>(() => {
    const draft = this.draft();
    return draft ? [...this.providers(), draft] : this.providers();
  });
  /** Save state of the provider on screen. */
  readonly save = computed(() => this.saves()[this.selectedId()] ?? IDLE);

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

  /** The element of the form on screen. */
  private formElement(): HTMLElement | null {
    const uid = this.form?.uid();
    return uid ? this.document.querySelector<HTMLElement>(`[id="container-${uid}"]`) : null;
  }

  /** Writes the provider on screen in the form; with none, the form is not shown. */
  private fill(): void {
    const row = this.current();
    const element = this.formElement();
    if (element) {
      // With no provider there is nothing to fill; a left field saves itself.
      element.hidden = !row;
      if (!this.listening.has(element)) {
        this.listening.add(element);
        element.addEventListener("change", () => this.commitForm());
      }
    }
    this.formOwner = "";
    this.typed = undefined;
    this.protocolChanges?.unsubscribe();
    const group = this.form?.formGroup;
    if (!row || !group?.get("baseUrl")) return;
    group.reset({ protocol: row.protocol, baseUrl: row.baseUrl, apiKey: "" });
    this.formOwner = row.id;
    this.showStoredKey();
    if (this.asking.has(row.id)) this.askForKey();
    // A select has no native change event: its control says it changed.
    this.protocolChanges = group
      .get("protocol")
      ?.valueChanges.subscribe(() => this.commitForm());
  }

  /** The helper of the key field says that a key is stored: the server never gives it back. */
  private showStoredKey(tries = 5): void {
    const field = this.form
      ?.session?.()
      ?.componentRefs?.find(
        ({ instance }) => (instance as { name?: () => string }).name?.() === "apiKey"
      );
    // The renderer may draw the fields after the form.
    if (!field) {
      if (tries) setTimeout(() => this.showStoredKey(tries - 1));
      return;
    }
    const row = this.entries().find(({ id }) => id === this.formOwner);
    field.setInput("helperText", row?.hasCredential ? "harness.ai.providers.keyStored" : "");
  }

  /** Says on the key field that the key has to be typed for the new host. */
  private askForKey(): void {
    refuseField(
      this.form?.formGroup?.get("apiKey"),
      this.translate.instant("harness.ai.providers.keyForNewHost")
    );
  }

  /** Empties the key field of a provider whose key was dropped, and asks for it. */
  private dropKey(id: string): void {
    this.asking.add(id);
    if (this.formOwner !== id) return;
    this.typed = undefined;
    this.form?.formGroup?.get("apiKey")?.setValue("");
    this.askForKey();
  }

  /**
   * The one place a request with a key is built: a key goes only to the host it was typed for.
   * When a merge, a retry or a draft moved the address since, the key is dropped, and with it an
   * address the stored key does not follow.
   */
  private bound<T extends ProviderUpdateRequest>(id: string, change: T, stored?: ProviderSettingsView): T {
    if (!change.apiKey) return change;
    const target = change.baseUrl || stored?.baseUrl || "";
    const origin = change.apiKeyOrigin || target;
    if (!target || !providerHostChanged(origin, target))
      return origin ? { ...change, apiKeyOrigin: origin } : change;
    const rest = { ...change };
    delete rest.apiKey;
    delete rest.apiKeyOrigin;
    if (stored?.hasCredential && providerHostChanged(stored.baseUrl, target)) delete rest.baseUrl;
    this.dropKey(id);
    return rest;
  }

  /**
   * @description Read the providers
   * @summary The changes not saved yet stay over what the server answers.
   * @return {Promise<void>} resolves once they are read, or the error is kept.
   * @method
   */
  async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set("");
    try {
      const asked = this.revision;
      const listed = await this.transport.list();
      // A provider written since the list was asked keeps the row the write answered.
      const newer = (id: string) => (this.writtenAt.get(id) ?? 0) > asked;
      const rows = listed.flatMap((row) =>
        newer(row.id) ? (this.server.get(row.id) ?? []) : [row]
      );
      for (const [id, row] of this.server)
        if (newer(id) && !listed.some((entry) => entry.id === id)) rows.push(row);
      for (let index = rows.length - 1; index >= 0; index -= 1)
        if (this.cancelled.has(rows[index].id)) rows.splice(index, 1);
      this.server.clear();
      rows.forEach((row) => this.server.set(row.id, row));
      this.providers.set(rows.map((row) => this.overlay(row)));
      if (!this.current()) this.open(this.entries()[0]?.id ?? "");
      // Filled again unless something waits to be saved: it may have changed elsewhere.
      else if (!this.queue.busy(this.queueKey(this.selectedId())) && !this.unsaved(this.selectedId()))
        this.fill();
    } catch (error) {
      this.loadError.set(reasonOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  /** Shows another provider; what the form holds is committed first. */
  select(id: string): void {
    if (id === this.selectedId()) return;
    this.commitForm();
    this.open(id);
  }

  /** Starts a new provider, or goes back to the one started. */
  add(): void {
    if (!this.draft()) {
      this.draft.set({
        id: DRAFT_PROVIDER,
        label: this.translate.instant("harness.ai.providers.newProvider"),
        protocol: DEFAULT_CUSTOM_PROVIDER.protocol,
        baseUrl: "",
        models: [],
        enabled: DEFAULT_CUSTOM_PROVIDER.enabled,
        hasCredential: false,
        createdAt: 0,
        updatedAt: 0,
      });
    }
    this.select(DRAFT_PROVIDER);
  }

  /** Forgets a draft the server never took. */
  discardDraft(): void {
    if (this.creation || !this.draft()) return;
    this.request = undefined;
    this.asking.delete(DRAFT_PROVIDER);
    this.draft.set(null);
    this.forget(DRAFT_PROVIDER);
    if (this.selectedId() === DRAFT_PROVIDER) this.open(this.providers()[0]?.id ?? "");
  }

  /**
   * @description Cancel the new provider
   * @summary As {@link discardDraft}; and when the creation passed the time limit and the server
   * answers it later with a stored provider, that provider is removed. Leaving the screen only
   * discards, so it does not remove what the user did not cancel.
   * @return {void}
   * @method
   */
  cancelDraft(): void {
    if (this.creation) return;
    const pending = this.request;
    this.discardDraft();
    void pending?.answer.then(
      (saved) => this.removeCancelled(saved.id),
      () => undefined
    );
  }

  /** Removes a provider stored for a cancelled draft; it comes back, with the reason, if that fails. */
  private async removeCancelled(id: string): Promise<void> {
    this.cancelled.add(id);
    this.drop(id);
    try {
      await withinLimit(this.transport.remove(id));
      // A list asked while the removal ran may still hold it.
      this.writtenAt.set(id, ++this.revision);
      this.cancelled.delete(id);
    } catch (error) {
      this.cancelled.delete(id);
      await this.load();
      this.failure.set(reasonOf(error));
    }
  }

  /**
   * @description Save what the form holds and differs from the provider
   * @summary The address is settled with the rule the server uses too; a problem shows on its field
   * and holds back that field only. A stored key does not follow the address to another host: the
   * address waits until the key is typed, and both are sent together.
   * @return {void}
   * @method
   */
  commitForm(): void {
    // `formOwner` is empty until the form is filled: it holds nothing to save before that.
    const group = this.form?.formGroup;
    const row = this.entries().find(({ id }) => id === this.formOwner);
    if (!group || !row) return;
    const patch: ProviderUpdateRequest = {};
    const protocol = textOf(group.get("protocol")?.value);
    if (protocol && protocol !== row.protocol) patch.protocol = protocol;

    const key = group.get("apiKey");
    const apiKey = textOf(key?.value).trim();
    const control = group.get("baseUrl");
    const typed = textOf(control?.value).trim();
    const draft = row.id === DRAFT_PROVIDER;
    const { address, problem } = typed || !draft ? providerAddress(typed) : { address: "", problem: undefined };
    if (problem) {
      refuseField(control, this.translate.instant(`harness.ai.providers.address.${problem}`));
    } else {
      if (address !== typed) control?.setValue(address);
      const stored = this.server.get(row.id);
      if (!apiKey && stored?.hasCredential && providerHostChanged(stored.baseUrl, address!)) {
        refuseField(key, this.translate.instant("harness.ai.providers.keyForNewHost"));
      } else {
        // Back on the saved host, the key field has nothing to ask.
        if (key?.errors?.["server"]) key.updateValueAndValidity();
        if (stored && !providerHostChanged(stored.baseUrl, address!)) this.asking.delete(row.id);
        if (address !== row.baseUrl) patch.baseUrl = address;
      }
    }
    if (apiKey && !problem) {
      const fresh = this.typed?.key !== apiKey;
      if (fresh) this.typed = { key: apiKey, origin: address! };
      else this.typed!.origin ||= address!;
      // A key goes with the address it is for, one the server may not have taken yet included.
      if (fresh || address !== row.baseUrl) {
        patch.apiKey = apiKey;
        patch.apiKeyOrigin = this.typed!.origin;
        if (address && address !== this.server.get(row.id)?.baseUrl) patch.baseUrl = address;
        this.asking.delete(row.id);
      }
    }
    if (Object.keys(patch).length) this.patch(patch, row.id);
  }

  /**
   * @description Change a provider and save it
   * @param {ProviderUpdateRequest} change - the fields that change.
   * @param {string} [id] - the provider; the one on screen by default.
   * @return {void}
   * @method
   */
  patch(change: ProviderUpdateRequest, id = this.selectedId()): void {
    if (id === DRAFT_PROVIDER) {
      const draft = this.draft();
      if (draft) this.draft.set(this.bound(id, { ...draft, ...change } as Row & ProviderUpdateRequest) as Row);
      void this.create();
      return;
    }
    if (!this.server.has(id)) return;
    if (change.models) this.prune(id, change.models);
    this.replace(id, shown(change));
    this.supersede(id, change);
    this.send(id, change);
  }

  /** Whether a change of the provider is refused and waits for an edit or a retry. */
  private unsaved(id: string): boolean {
    return this.failed.has(id) || this.refused.has(id);
  }

  /** A refused model that a newer list changes or leaves out was edited or discarded. */
  private prune(id: string, models: readonly ModelInput[]): void {
    const held = this.refused.get(id);
    if (!held) return;
    for (const [name, bad] of held)
      if (!sameModel(models.find((model) => modelName(model) === name), bad)) held.delete(name);
    if (!held.size) this.refused.delete(id);
  }

  /** The list on screen: the refused models as they were typed. */
  private withRefused(id: string, models: readonly ModelInput[]): ModelInput[] {
    const held = this.refused.get(id);
    if (!held) return [...models];
    const shownList = models.map((model) => held.get(modelName(model)) ?? model);
    for (const [name, bad] of held)
      if (!models.some((model) => modelName(model) === name)) shownList.push(bad);
    return shownList;
  }

  /**
   * The list to send: a refused model does not travel with another change, or a bad reasoning
   * mapping would hold every later switch. The stored model goes in its place, none if it is new.
   */
  private withoutRefused(id: string, models: readonly ModelInput[]): ModelInput[] {
    const stored = this.server.get(id)?.models ?? [];
    return models.flatMap((model) => {
      const name = modelName(model);
      if (!sameModel(this.refused.get(id)?.get(name), model)) return [model];
      return stored.find((entry) => modelName(entry) === name) ?? [];
    });
  }

  /** Keeps what a refused request changed; the models apart, so they stay out of later lists. */
  private keepRefused(id: string, request: ProviderUpdateRequest): void {
    const rest = { ...request };
    const stored = this.server.get(id)?.models ?? [];
    const changed = (rest.models ?? []).filter(
      (model) => !stored.some((entry) => sameModel(entry, model))
    );
    if (changed.length) {
      const held = this.refused.get(id) ?? new Map<string, ModelInput>();
      for (const model of changed) held.set(modelName(model), model);
      this.refused.set(id, held);
      delete rest.models;
    }
    if (Object.keys(rest).length) this.failed.set(id, { ...this.failed.get(id), ...rest });
  }

  /**
   * A newer value replaces a refused one. What the server refused is not sent with other changes:
   * it waits for the retry, so a bad value cannot hold a rename or a switch.
   */
  private supersede(id: string, change: ProviderUpdateRequest): void {
    const refused = this.failed.get(id);
    if (!refused) return;
    const rest = { ...refused } as Record<string, unknown>;
    for (const field of Object.keys(change)) delete rest[field];
    const kept = rest as ProviderUpdateRequest;
    // The address moved: a refused key typed for the old one goes.
    if (change.baseUrl && kept.apiKey && providerHostChanged(kept.apiKeyOrigin ?? "", change.baseUrl)) {
      delete kept.apiKey;
      delete kept.apiKeyOrigin;
      this.dropKey(id);
    }
    if (Object.keys(kept).length) this.failed.set(id, kept);
    else this.failed.delete(id);
  }

  /** Resolves once the changes of a provider have been sent. */
  settled(id = this.selectedId()): Promise<void> {
    return this.queue.settled(this.queueKey(id));
  }

  private queueKey(id: string): string {
    return `provider:${id}`;
  }

  private send(id: string, patch: ProviderUpdateRequest): void {
    this.setSave(id, { saving: true });
    void this.queue.push(this.queueKey(id), patch, (next) => this.update(id, next), {
      // Every change waiting goes in one request, the newest values over the older ones.
      merge: (waiting, next) => ({ ...waiting, ...next }),
    });
  }

  private async update(id: string, patch: ProviderUpdateRequest): Promise<void> {
    const key = this.queueKey(id);
    const stored = this.server.get(id);
    if (!stored) return;
    let request = this.bound(id, patch, stored);
    if (request.models && this.refused.has(id)) {
      const models = this.withoutRefused(id, request.models);
      request = { ...request, models };
      if (JSON.stringify(models) === JSON.stringify(stored.models)) delete request.models;
    }
    if (!Object.keys(request).length) {
      this.replace(id, { baseUrl: stored.baseUrl });
      return this.settle(id);
    }
    try {
      const saved = await withinLimit(this.transport.update(id, request));
      if (!this.server.has(id)) return;
      this.wrote(saved);
      const waiting = this.queue.waiting<ProviderUpdateRequest>(key);
      this.replace(id, this.overlay(saved, false));
      if (request.apiKey) this.clearKey(id, request.apiKey);
      if (!waiting) this.settle(id);
    } catch (error) {
      if (!this.server.has(id)) return;
      this.keepRefused(id, request);
      this.failures.set(id, reasonOf(error));
      // What a newer change sets replaces what was just refused.
      const waiting = this.queue.waiting<ProviderUpdateRequest>(key);
      if (waiting) {
        if (waiting.models) this.prune(id, waiting.models);
        this.supersede(id, waiting);
      }
      else this.settle(id);
    }
  }

  /** The notice once nothing waits: saved, or why something is still refused. */
  private settle(id: string): void {
    this.setSave(id, this.unsaved(id) ? { error: this.failures.get(id) ?? "" } : { saved: true });
  }

  /** Sends again what the server refused. */
  retry(): void {
    const id = this.selectedId();
    if (id === DRAFT_PROVIDER) {
      void this.create();
      return;
    }
    if (!this.unsaved(id)) return;
    const models = this.refused.has(id) ? this.current()?.models : undefined;
    const change = { ...this.failed.get(id), ...(models ? { models } : {}) };
    this.failed.delete(id);
    this.refused.delete(id);
    this.send(id, change);
  }

  /** Asks the provider on screen for its models with its stored key. */
  async test(): Promise<void> {
    const id = this.selectedId();
    if (id === DRAFT_PROVIDER || this.tests()[id] === null) return;
    this.tests.update((tests) => ({ ...tests, [id]: null }));
    // What was just typed is tested, not what was saved before it.
    await this.settled(id);
    const result = await this.transport.test(id).catch((error: unknown) => ({
      ok: false,
      providerId: id,
      url: "",
      latencyMs: 0,
      reason: reasonOf(error),
    }));
    this.tests.update((tests) => ({ ...tests, [id]: result }));
  }

  /** Sends one minimal message to a model of the provider on screen. */
  async testModel(model: string): Promise<void> {
    const id = this.selectedId();
    const key = `${id} ${model}`;
    if (id === DRAFT_PROVIDER || this.modelTests()[key] === null) return;
    this.modelTests.update((tests) => ({ ...tests, [key]: null }));
    await this.settled(id);
    const result = await this.transport.testModel(id, model).catch((error: unknown) => ({
      ok: false,
      providerId: id,
      model,
      latencyMs: 0,
      reason: reasonOf(error),
    }));
    this.modelTests.update((tests) => ({ ...tests, [key]: result }));
  }

  /** How a provider stands: off, lacking something, or ready. */
  status(provider: ProvidersViewRow): ProviderStatus {
    if (!provider.enabled) return "off";
    const refused = [401, 403].includes(this.tests()[provider.id]?.status ?? 0);
    const lacks =
      !provider.baseUrl ||
      (refused && !provider.hasCredential) ||
      !provider.models.some((model: ProviderModelRecord) => model.enabled !== false);
    return lacks ? "missing" : "ready";
  }

  /** Reads the sessions that run on the provider and waits for the confirmation. */
  async askRemoval(): Promise<void> {
    const provider = this.current();
    if (!provider) return;
    if (provider.id === DRAFT_PROVIDER) return this.cancelDraft();
    this.failure.set("");
    try {
      const sessions = await this.transport.pinnedSessions(provider);
      this.removal.set({ provider, sessions });
    } catch (error) {
      this.failure.set(reasonOf(error));
    }
  }

  /** Removes the provider that waits for the confirmation. */
  async remove(): Promise<void> {
    const id = this.removal()?.provider.id;
    this.removal.set(null);
    if (!id) return;
    this.failure.set("");
    try {
      await this.transport.remove(id);
      this.drop(id);
    } catch (error) {
      this.failure.set(reasonOf(error));
    }
  }

  /** Takes a provider off the screen, with what waited to be saved on it. */
  private drop(id: string): void {
    this.forget(id);
    this.server.delete(id);
    this.writtenAt.set(id, ++this.revision);
    const index = this.providers().findIndex((provider) => provider.id === id);
    this.providers.update((rows) => rows.filter((row) => row.id !== id));
    if (this.selectedId() === id)
      this.open(this.entries()[Math.max(0, index - 1)]?.id ?? "");
  }

  private open(id: string): void {
    this.selectedId.set(id);
    this.editingModel.set(null);
    this.failure.set("");
    this.fill();
  }

  private forget(id: string): void {
    this.queue.drop(this.queueKey(id));
    this.failed.delete(id);
    this.failures.delete(id);
    this.refused.delete(id);
    this.saves.update((saves) =>
      Object.fromEntries(Object.entries(saves).filter(([key]) => key !== id))
    );
  }

  /**
   * The row as the server answered it, with the changes refused, on the way and waiting; without
   * the ones on the way when the answer is theirs.
   */
  private overlay(row: ProviderSettingsView, onTheWay = true): ProviderSettingsView {
    const key = this.queueKey(row.id);
    const changes = {
      ...this.failed.get(row.id),
      ...(onTheWay ? this.queue.sending<ProviderUpdateRequest>(key) : {}),
      ...this.queue.waiting<ProviderUpdateRequest>(key),
    };
    return {
      ...row,
      ...shown(changes),
      models: this.withRefused(row.id, changes.models ?? row.models) as ProviderModelRecord[],
    };
  }

  /** The server took a write: its row is the newest one. */
  private wrote(row: ProviderSettingsView): void {
    this.server.set(row.id, row);
    this.writtenAt.set(row.id, ++this.revision);
  }

  private replace(id: string, change: Partial<ProviderSettingsView>): void {
    this.providers.update((rows) =>
      rows.map((row) => (row.id === id ? { ...row, ...change } : row))
    );
  }

  private setSave(id: string, state: Partial<ProviderSaveState>): void {
    this.saves.update((saves) => ({ ...saves, [id]: { ...IDLE, ...state } }));
  }

  /** Resolves once the draft being created is stored or refused, with its id when stored. */
  async created(): Promise<string | undefined> {
    await this.creation;
    return this.createdId;
  }

  /** Creates the draft once it has a valid address; its models may come later. */
  private create(): Promise<void> {
    if (this.creation) return this.creation;
    const draft = this.draft();
    if (!draft?.baseUrl) return Promise.resolve();
    this.setSave(DRAFT_PROVIDER, { saving: true });
    this.createdId = undefined;
    this.creation = this.attempt(draft);
    return this.creation;
  }

  private async attempt(draft: Row): Promise<void> {
    try {
      if (this.request) {
        // A retry: the create that failed or still runs may have stored it already.
        const { sent, known, done } = this.request;
        const found = (await withinLimit(this.transport.list())).find(
          (row) =>
            !known.has(row.id) &&
            !this.cancelled.has(row.id) &&
            row.hasCredential === !!sent.apiKey &&
            row.label === sent.label &&
            row.baseUrl === sent.baseUrl &&
            row.protocol === sent.protocol
        );
        if (found) return this.adopt(found, sent);
        if (done) this.request = undefined;
      }
      if (!this.request) {
        const { label, protocol, baseUrl, models, enabled, apiKey } = draft;
        const request = {
          sent: draft,
          known: new Set(this.server.keys()),
          done: false,
          answer: this.transport.create({
            label,
            protocol,
            baseUrl,
            models,
            enabled,
            ...(apiKey ? { apiKey, apiKeyOrigin: (draft as ProviderUpdateRequest).apiKeyOrigin } : {}),
          }),
        };
        request.answer.finally(() => (request.done = true)).catch(() => undefined);
        this.request = request;
      }
      const { answer, sent } = this.request;
      this.adopt(await withinLimit(answer), sent);
    } catch (error) {
      // The request is kept: unanswered or lost, the next try reads the list against it.
      this.creation = undefined;
      this.setSave(DRAFT_PROVIDER, { error: reasonOf(error) });
      // Changed meanwhile: the newer values may be accepted.
      if (this.request?.done && this.draft() && this.draft() !== draft) void this.create();
    }
  }

  /** The stored provider takes the place of the draft; what changed meanwhile is saved on it. */
  private adopt(saved: ProviderSettingsView, sent: Row): void {
    const now = this.draft();
    this.request = undefined;
    this.createdId = saved.id;
    this.wrote(saved);
    this.providers.update((rows) => [...rows.filter((row) => row.id !== saved.id), saved]);
    this.draft.set(null);
    this.forget(DRAFT_PROVIDER);
    if (this.asking.delete(DRAFT_PROVIDER)) this.asking.add(saved.id);
    this.setSave(saved.id, { saved: true });
    if (this.selectedId() === DRAFT_PROVIDER) {
      this.selectedId.set(saved.id);
      this.formOwner = saved.id;
      if (sent.apiKey) this.clearKey(saved.id, sent.apiKey);
    }
    // What changed while the request ran is an edit of the new provider.
    const later: Record<string, unknown> = {};
    for (const field of ["label", "protocol", "baseUrl", "models", "enabled", "apiKey"] as const) {
      if (now && now[field] !== sent[field]) later[field] = now[field];
    }
    if (later["apiKey"]) later["apiKeyOrigin"] = (now as ProviderUpdateRequest).apiKeyOrigin;
    this.creation = undefined;
    if (Object.keys(later).length) this.patch(later as ProviderUpdateRequest, saved.id);
  }

  private clearKey(id: string, key: string): void {
    this.replace(id, { hasCredential: true });
    if (this.formOwner !== id) return;
    this.showStoredKey();
    const control = this.form?.formGroup?.get("apiKey");
    // The library input binds the typed text on the next render: clearing before it would be undone.
    setTimeout(() => {
      if (textOf(control?.value).trim() !== key) return;
      control?.setValue("");
      this.typed = undefined;
    });
  }
}
