/**
 * @module harness-providers/ui/services/providers.service
 * @description State, saves and requests of the providers settings.
 * @summary The screen shows one provider at a time, saved or still a draft. Every change is a patch:
 * it shows at once and is sent on its own, one request per provider at a time, the newest values
 * last. The service outlives the screen, so leaving the section does not lose a save. A draft is
 * created by itself once it has an address and a model.
 */
import { Injectable, computed, inject, signal } from "@angular/core";
import type { FormGroup } from "@angular/forms";
import { HarnessError } from "@decaf-ts/harness/shared";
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

/** The form on screen, given by its handler when the renderer draws it. */
export interface ProviderFormRef {
  /** Group of the form; its fields register after the form itself. */
  readonly formGroup?: FormGroup;
}

/** Longest a save may take before the queue of its provider moves on. */
const SAVE_LIMIT_MS = 30_000;

/** Fails a request the server does not answer, so that one hung save does not stop the next ones. */
function bounded<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new HarnessError(`The server did not answer in ${SAVE_LIMIT_MS / 1000} seconds.`)),
      SAVE_LIMIT_MS
    );
  });
  return Promise.race([request, limit]).finally(() => clearTimeout(timer));
}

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

/** A patch without the key, which no row on screen holds. */
function shown(patch: ProviderUpdateRequest): Partial<Row> {
  const rest = { ...patch };
  delete rest.apiKey;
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

/**
 * @description State of the providers settings
 * @class DcfHarnessProvidersService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessProvidersService {
  private readonly transport = inject(PROVIDERS_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private form?: ProviderFormRef;
  /** Provider the form on screen was filled with. */
  private formOwner = "";
  /** Key already sent from the form, so Enter and leaving the field send it once. */
  private sentKey = "";
  /** The rows as the server last answered. */
  private readonly server = new Map<string, ProviderSettingsView>();
  /** Changes not sent yet. */
  private readonly pending = new Map<string, ProviderUpdateRequest>();
  /** Changes the server refused: sent again with the next one, or on retry. */
  private readonly failed = new Map<string, ProviderUpdateRequest>();
  /** The queue of each provider being saved. */
  private readonly running = new Map<string, Promise<void>>();
  private creating = false;

  /** The saved providers, with the changes on the way. */
  readonly providers = signal<readonly ProviderSettingsView[]>([]);
  /** The provider the server cannot take yet. */
  readonly draft = signal<Row | null>(null);
  readonly selectedId = signal("");
  /** Changes when the form has to be filled again. */
  readonly formKey = signal(0);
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

  /** Takes the form just drawn. */
  attach(form: ProviderFormRef): void {
    this.form = form;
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
      const rows = await this.transport.list();
      this.server.clear();
      rows.forEach((row) => this.server.set(row.id, row));
      const before = this.current();
      this.providers.set(rows.map((row) => this.overlay(row)));
      const after = this.current();
      if (!after) this.open(this.entries()[0]?.id ?? "");
      // Changed elsewhere and nothing waits to be saved: the form is filled again, or leaving
      // the section would write the old values back.
      else if (before && !this.running.has(after.id) && !this.failed.has(after.id) &&
        (before.baseUrl !== after.baseUrl || before.protocol !== after.protocol)) this.open(after.id);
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
        defaultModel: "",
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
    if (this.creating || !this.draft()) return;
    this.draft.set(null);
    this.forget(DRAFT_PROVIDER);
    if (this.selectedId() === DRAFT_PROVIDER) this.open(this.providers()[0]?.id ?? "");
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
    // The fields register after the form: until they do, it holds nothing to save.
    const group = this.form?.formGroup?.get("baseUrl") ? this.form.formGroup : undefined;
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
        if (address !== row.baseUrl) patch.baseUrl = address;
      }
    }
    // A key goes with the address it is for, never on its own to the one before.
    const moved = !problem && address !== row.baseUrl;
    if (apiKey && !problem && (apiKey !== this.sentKey || moved)) {
      this.sentKey = apiKey;
      patch.apiKey = apiKey;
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
      this.draft.update((draft) => draft && ({ ...draft, ...change } as Row));
      void this.create();
      return;
    }
    if (!this.server.has(id)) return;
    this.replace(id, shown(change));
    this.pending.set(id, { ...this.failed.get(id), ...this.pending.get(id), ...change });
    this.failed.delete(id);
    void this.run(id);
  }

  /** Resolves once the changes of a provider have been sent. */
  async settled(id = this.selectedId()): Promise<void> {
    await this.running.get(id);
  }

  /** Sends again what the server refused. */
  retry(): void {
    const id = this.selectedId();
    if (id === DRAFT_PROVIDER) void this.create();
    else this.patch({}, id);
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
  status(provider: ProviderSettingsView): ProviderStatus {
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
    if (provider.id === DRAFT_PROVIDER) return this.discardDraft();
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
      this.forget(id);
      this.server.delete(id);
      const index = this.providers().findIndex((provider) => provider.id === id);
      this.providers.update((rows) => rows.filter((row) => row.id !== id));
      if (this.selectedId() === id)
        this.open(this.entries()[Math.max(0, index - 1)]?.id ?? "");
    } catch (error) {
      this.failure.set(reasonOf(error));
    }
  }

  private open(id: string): void {
    // The form on screen belongs to the provider before, until the next one is drawn.
    this.form = undefined;
    this.selectedId.set(id);
    this.formOwner = id;
    this.sentKey = "";
    this.editingModel.set(null);
    this.failure.set("");
    this.formKey.update((key) => key + 1);
  }

  private forget(id: string): void {
    this.pending.delete(id);
    this.failed.delete(id);
    this.saves.update((saves) =>
      Object.fromEntries(Object.entries(saves).filter(([key]) => key !== id))
    );
  }

  private overlay(row: ProviderSettingsView): ProviderSettingsView {
    return {
      ...row,
      ...shown({ ...this.failed.get(row.id), ...this.pending.get(row.id) }),
    };
  }

  private replace(id: string, change: Partial<ProviderSettingsView>): void {
    this.providers.update((rows) =>
      rows.map((row) => (row.id === id ? { ...row, ...change } : row))
    );
  }

  private setSave(id: string, state: Partial<ProviderSaveState>): void {
    this.saves.update((saves) => ({ ...saves, [id]: { ...IDLE, ...state } }));
  }

  /** Sends the waiting changes of one provider, one request at a time. */
  private run(id: string): Promise<void> {
    let queue = this.running.get(id);
    if (!queue) {
      queue = this.drain(id);
      this.running.set(id, queue);
    }
    return queue;
  }

  private async drain(id: string): Promise<void> {
    let error = "";
    this.setSave(id, { saving: true });
    for (let patch = this.pending.get(id); patch; patch = this.pending.get(id)) {
      this.pending.delete(id);
      try {
        const saved = await bounded(this.transport.update(id, patch));
        error = "";
        if (!this.server.has(id)) break;
        this.server.set(id, saved);
        this.replace(id, this.overlay(saved));
        if (patch.apiKey) this.clearKey(id, patch.apiKey);
      } catch (failure) {
        error = reasonOf(failure);
        const kept = { ...patch, ...this.pending.get(id) };
        // A newer change is waiting: it takes the refused one with it.
        if (this.pending.has(id)) this.pending.set(id, kept);
        else this.failed.set(id, kept);
      }
    }
    this.running.delete(id);
    if (this.server.has(id)) this.setSave(id, { error, saved: !error });
  }

  /** Creates the draft once it has an address and a model. */
  private async create(): Promise<void> {
    const sent = this.draft();
    if (!sent || this.creating || !sent.baseUrl || !sent.models.length) return;
    this.creating = true;
    this.setSave(DRAFT_PROVIDER, { saving: true });
    const { label, protocol, baseUrl, models, enabled, apiKey } = sent;
    try {
      const saved = await bounded(this.transport.create({
        label,
        protocol,
        baseUrl,
        models,
        enabled,
        ...(apiKey ? { apiKey } : {}),
      }));
      const now = this.draft();
      this.server.set(saved.id, saved);
      this.providers.update((rows) => [...rows, saved]);
      this.draft.set(null);
      this.forget(DRAFT_PROVIDER);
      this.setSave(saved.id, { saved: true });
      if (this.selectedId() === DRAFT_PROVIDER) {
        this.selectedId.set(saved.id);
        this.formOwner = saved.id;
        if (apiKey) this.clearKey(saved.id, apiKey);
      }
      // What changed while the request ran is an edit of the new provider.
      const later: Record<string, unknown> = {};
      for (const field of ["label", "protocol", "baseUrl", "models", "enabled", "apiKey"] as const) {
        if (now && now[field] !== sent[field]) later[field] = now[field];
      }
      if (Object.keys(later).length) this.patch(later as ProviderUpdateRequest, saved.id);
      this.creating = false;
    } catch (error) {
      this.creating = false;
      this.setSave(DRAFT_PROVIDER, { error: reasonOf(error) });
      // Changed meanwhile: the newer values may be accepted.
      if (this.draft() && this.draft() !== sent) void this.create();
    }
  }

  private clearKey(id: string, key: string): void {
    this.replace(id, { hasCredential: true });
    if (this.formOwner !== id) return;
    const control = this.form?.formGroup?.get("apiKey");
    // The library input binds the typed text on the next render: clearing before it would be undone.
    setTimeout(() => {
      if (textOf(control?.value).trim() !== key) return;
      control?.setValue("");
      this.sentKey = "";
    });
  }
}
