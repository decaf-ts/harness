/**
 * @module harness-providers/ui/services/providers.service
 * @description State and requests shared by the form and the list of the providers settings.
 * @summary The two parts of the layout do not know each other: the list asks to edit a provider and
 * the form shows it; the form saves and the list shows the result.
 */
import { DOCUMENT, Injectable, inject, signal } from "@angular/core";
import type { FormGroup } from "@angular/forms";
import type {
  ProviderConnectionTestResult,
  ProviderDefaultView,
  ProviderPinnedSession,
  ProviderSettingsView,
  ProviderWriteRequest,
} from "../../shared/contracts";
import { DEFAULT_CUSTOM_PROVIDER } from "../../shared/models/CustomProvider";
import { reasonOf } from "../helpers/values";
import { PROVIDERS_TRANSPORT } from "../transport/providers.transport";

/** The form on screen, given by its handler when the renderer draws it. */
export interface ProviderFormRef {
  /** Group of the form; its fields register after the form itself. */
  readonly formGroup?: FormGroup;
  /** Name every id of the form starts with. */
  readonly uid: () => string;
}

/**
 * @description State of the providers settings
 * @class DcfHarnessProvidersService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessProvidersService {
  private readonly transport = inject(PROVIDERS_TRANSPORT);
  private readonly document = inject(DOCUMENT);
  private form?: ProviderFormRef;

  /** The saved providers. */
  readonly providers = signal<readonly ProviderSettingsView[]>([]);
  /** The default provider and model. */
  readonly selected = signal<ProviderDefaultView | undefined>(undefined);
  /** Results of the connection tests, by provider id. */
  readonly tests = signal<Readonly<Record<string, ProviderConnectionTestResult>>>({});
  readonly loading = signal(false);
  /** Why the providers could not be read. */
  readonly loadError = signal("");
  /** Why the last action of a row failed. */
  readonly failure = signal("");
  /** Id of the provider with a request in flight. */
  readonly busy = signal("");
  /** The provider in the form; `null` while it adds one. */
  readonly editing = signal<ProviderSettingsView | null>(null);
  /** A removal waiting for its confirmation. */
  readonly removal = signal<{
    provider: ProviderSettingsView;
    sessions: readonly ProviderPinnedSession[];
  } | null>(null);

  /** Takes the form just drawn: it is empty, so nothing is being edited. */
  attach(form: ProviderFormRef): void {
    this.form = form;
    this.editing.set(null);
  }

  /**
   * @description Read the providers and the default one
   * @return {Promise<void>} resolves once they are read, or the error is kept.
   * @method
   */
  async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set("");
    try {
      const [providers, selected] = await Promise.all([
        this.transport.list(),
        this.transport.getDefault(),
      ]);
      this.providers.set(providers);
      this.selected.set(selected);
    } catch (error) {
      this.loadError.set(reasonOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  /**
   * @description Put a provider in the form, or empty it to add one
   * @summary The key never comes back from the server: its field starts empty.
   * @param {ProviderSettingsView | null} provider - the provider to edit.
   * @param {boolean} [focus] - whether the first field to fill takes the focus.
   * @return {void}
   * @method
   */
  fill(provider: ProviderSettingsView | null, focus = true): void {
    this.editing.set(provider);
    const group = this.form?.formGroup;
    if (!group) return;
    group.reset({
      id: provider?.id ?? "",
      label: provider?.label ?? "",
      protocol: provider?.protocol ?? DEFAULT_CUSTOM_PROVIDER.protocol,
      baseUrl: provider?.baseUrl ?? "",
      apiKey: "",
      models: provider?.models ?? [],
    });
    // The id is the key of the row: it does not change once saved.
    if (provider) group.get("id")?.disable();
    else group.get("id")?.enable();
    if (!focus) return;
    const field = `#container-${this.form?.uid()} input[name="${provider ? "label" : "id"}"]`;
    setTimeout(() => this.document.querySelector<HTMLElement>(field)?.focus());
  }

  /**
   * @description Save the form and read the list again
   * @param {string} id - id typed in the form; an edit keeps the one of the row.
   * @param {Omit<ProviderWriteRequest, "id">} values - without `apiKey` the stored key stays.
   * @return {Promise<ProviderSettingsView>} the provider as saved.
   * @throws {HarnessError} with the reason of the server when it refuses.
   * @method
   */
  async save(
    id: string,
    values: Omit<ProviderWriteRequest, "id">
  ): Promise<ProviderSettingsView> {
    const editing = this.editing();
    const saved = await (editing
      ? this.transport.update(editing.id, values)
      : this.transport.create({ id, ...values }));
    this.fill(null, false);
    await this.load();
    return saved;
  }

  /** Asks the provider for its models with its stored key. */
  test({ id }: ProviderSettingsView): Promise<void> {
    return this.act(id, async () => {
      const result = await this.transport.test(id);
      this.tests.update((tests) => ({ ...tests, [id]: result }));
    });
  }

  /** Reads the sessions that run on the provider and waits for the confirmation. */
  askRemoval(provider: ProviderSettingsView): Promise<void> {
    return this.act(provider.id, async () => {
      const sessions = await this.transport.pinnedSessions(provider);
      this.removal.set({ provider, sessions });
    });
  }

  /** Removes the provider that waits for the confirmation. */
  async remove(): Promise<void> {
    const id = this.removal()?.provider.id;
    this.removal.set(null);
    if (!id) return;
    await this.act(id, async () => {
      await this.transport.remove(id);
      if (this.editing()?.id === id) this.fill(null, false);
      await this.load();
    });
  }

  /** Makes a provider and one of its models the default. */
  setDefault({ id }: ProviderSettingsView, model: string): Promise<void> {
    return this.act(id, async () => {
      this.selected.set(await this.transport.setDefault(id, model));
    });
  }

  /** Runs one request of a row at a time and keeps the reason of a failure. */
  private async act(id: string, request: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(id);
    this.failure.set("");
    try {
      await request();
    } catch (error) {
      this.failure.set(reasonOf(error));
    } finally {
      this.busy.set("");
    }
  }
}
