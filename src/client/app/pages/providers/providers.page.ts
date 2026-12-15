import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  signal,
} from "@angular/core";
import {
  HarnessProvidersPage,
  HarnessUiApi,
  harnessErrorMessage,
  type HarnessContributionCatalogLike,
  type HarnessProviderConnectionTestResult,
  type HarnessProviderDefault,
  type HarnessProviderRemovalResult,
  type HarnessProviderSettingsSave,
  type HarnessProviderUpdateRequest,
  type HarnessProviderView,
  type HarnessProviderWriteRequest,
} from "@decaf-ts/for-angular/harness-ui";
import { Logging } from "@decaf-ts/logging";
import { firstValueFrom } from "rxjs";
import {
  HarnessApiClient,
  type HarnessBudgetView,
} from "../../services/harness-api.client";

/**
 * @description Providers route composition
 * @summary Loads the revisioned plugin contribution catalog and hands its
 * `llmProviders` / `byKind.modelProvider` entries to the presentational
 * {@link HarnessProvidersPage}, plus the effective budget/cap view from
 * `GET /ai/budget` so the header spend chip and per-provider spend meters are
 * fed from real data. Provider settings saves and import-config requests are
 * logged until their persistence slice is wired by the owning plugin.
 * @class ProvidersPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-providers-page-host",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HarnessProvidersPage],
  template: `
    <ngx-decaf-harness-providers-page
      data-testid="providers-page"
      [catalog]="catalog()"
      [budget]="budget()"
      [providerManagement]="true"
      [providerRecords]="providerRecords()"
      [providerDefault]="providerDefault()"
      [providerTestResults]="providerTestResults()"
      [providerBusyId]="providerBusyId()"
      [providerRemoval]="providerRemoval()"
      [providerSubmitError]="providerSubmitError()"
      [providerSubmitSuccess]="providerSubmitSuccess()"
      (settingsSave)="onSettingsSave($event)"
      (importConfig)="onImportConfig()"
      (providerCreate)="createProvider($event)"
      (providerUpdate)="updateProvider($event)"
      (providerRemoveRequest)="requestRemoval($event)"
      (providerRemoveConfirm)="confirmRemoval($event)"
      (providerRemoveCancel)="cancelRemoval()"
      (providerTest)="testProvider($event)"
      (providerDefaultSet)="setDefault($event)"
    />
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
        overflow: auto;
      }
    `,
  ],
})
export class ProvidersPage implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly providersApi = inject(HarnessUiApi);
  private readonly log = Logging.for("HarnessProvidersPage");
  readonly catalog = signal<HarnessContributionCatalogLike | null>(null);
  readonly budget = signal<HarnessBudgetView | null>(null);
  /**
   * @description Provider records backing the management surface
   * @summary Holds the list returned by the harness provider API and feeds the
   * `providerRecords` input of {@link HarnessProvidersPage}. Starts empty until
   * {@link ProvidersPage.ngOnInit} loads it, and is refreshed after every
   * create, update, remove, and connection test.
   * @type {Signal<ReadonlyArray<HarnessProviderView>>}
   */
  readonly providerRecords = signal<ReadonlyArray<HarnessProviderView>>([]);
  /**
   * @description Effective default provider and model selection
   * @summary Mirrors the server-side default returned by the provider API.
   * `null` while the initial load is pending or the default cannot be read; it
   * is re-read after mutations so the surface never shows a stale default.
   * @type {Signal<HarnessProviderDefault | null>}
   */
  readonly providerDefault = signal<HarnessProviderDefault | null>(null);
  /**
   * @description Latest connection-test result per provider id
   * @summary {@link ProvidersPage.testProvider} merges each outcome under the
   * provider id. A failed call is recorded as an `ok: false` result carrying
   * the provider's base URL and the sanitized error reason, so the table can
   * show a failure row without a separate error channel.
   * @type {Signal<Record<string, HarnessProviderConnectionTestResult>>}
   */
  readonly providerTestResults = signal<
    Record<string, HarnessProviderConnectionTestResult>
  >({});
  /**
   * @description Id of the provider whose mutation is in flight
   * @summary Acts as the single-action guard for create, update, test, and
   * remove: while set, the other mutations return early. `null` when no
   * provider action is running.
   * @type {Signal<string | null>}
   */
  readonly providerBusyId = signal<string | null>(null);
  /**
   * @description Pending two-step removal preview
   * @summary Populated by {@link ProvidersPage.requestRemoval} with the
   * provider id and the sessions pinned to its models, which the surface shows
   * before deletion. It is only a preview: the provider is deleted by
   * {@link ProvidersPage.confirmRemoval} and the preview is cleared by confirm,
   * cancel, or a failed delete.
   * @type {Signal<HarnessProviderRemovalResult | null>}
   */
  readonly providerRemoval = signal<HarnessProviderRemovalResult | null>(null);
  /**
   * @description Last provider mutation error message
   * @summary Set from `harnessErrorMessage(error)` when create, update, remove,
   * or set-default fails, and cleared when a new mutation starts. The message is
   * secret-safe server text; load-time warnings stay in the log instead of this
   * signal.
   * @type {Signal<string | null>}
   */
  readonly providerSubmitError = signal<string | null>(null);
  /**
   * @description Last provider mutation success message
   * @summary Set after a provider is created or updated, cleared when the next
   * mutation starts, and forwarded to the management surface's success line.
   * @type {Signal<string | null>}
   */
  readonly providerSubmitSuccess = signal<string | null>(null);

  ngOnInit(): void {
    this.loadCatalog();
    this.loadBudget();
    void this.loadProviders();
  }

  private loadCatalog(): void {
    this.api
      .uiContributions()
      .then((catalog) => {
        if (catalog) this.catalog.set(catalog);
      })
      .catch((error: unknown) =>
        this.log.warn(
          `Provider catalog unavailable: ${harnessErrorMessage(error)}`,
        ),
      );
  }

  private loadBudget(): void {
    this.api
      .aiBudget()
      .then((budget) => this.budget.set(budget))
      .catch((error: unknown) =>
        this.log.warn(`Budget view unavailable: ${harnessErrorMessage(error)}`),
      );
  }

  private async loadProviders(): Promise<void> {
    try {
      const records = await firstValueFrom(
        this.providersApi.providerRecords(),
      );
      this.providerRecords.set(records);
    } catch (error: unknown) {
      this.log.warn(
        `Provider records unavailable: ${harnessErrorMessage(error)}`,
      );
    }
    await this.refreshDefault();
  }

  private async refreshProviders(): Promise<void> {
    try {
      const records = await firstValueFrom(this.providersApi.providerRecords());
      this.providerRecords.set(records);
    } catch (error: unknown) {
      this.log.warn(
        `Provider list refresh failed: ${harnessErrorMessage(error)}`,
      );
    }
  }

  private async refreshDefault(): Promise<void> {
    try {
      const selection = await firstValueFrom(
        this.providersApi.providerDefault(),
      );
      this.providerDefault.set(selection ?? null);
    } catch (error: unknown) {
      this.log.warn(
        `Provider default refresh failed: ${harnessErrorMessage(error)}`,
      );
    }
  }

  /**
   * @description Create a provider from the management form
   * @summary Ignores the request while another provider action is in flight,
   * then marks `request.id` busy and clears the previous submit error. On
   * success it refreshes the provider list, the default selection, and the
   * contribution catalog; on failure it stores the secret-safe error message in
   * {@link ProvidersPage.providerSubmitError}. The busy marker is always
   * cleared.
   * @param {HarnessProviderWriteRequest} request - provider definition to create.
   * @returns {void}
   * @method
   */
  createProvider(request: HarnessProviderWriteRequest): void {
    if (this.providerBusyId()) return;
    this.providerBusyId.set(request.id);
    this.providerSubmitError.set(null);
    this.providerSubmitSuccess.set(null);
    void firstValueFrom(this.providersApi.createProvider(request))
      .then(async (created) => {
        await this.refreshProviders();
        let selection = this.providerDefault();
        if (!selection) {
          try {
            selection = await firstValueFrom(
              this.providersApi.setProviderDefault({
                provider: created.id,
                model: created.defaultModel,
              }),
            );
            this.providerDefault.set(selection);
          } catch (error: unknown) {
            this.log.warn(
              `Provider default could not be set: ${harnessErrorMessage(error)}`,
            );
          }
        }
        await this.refreshDefault();
        this.loadCatalog();
        this.providerSubmitSuccess.set(
          `Provider “${created.label || created.id}” configured${
            created.hasCredential ? " with an encrypted credential" : ""
          }.`,
        );
      })
      .catch((error: unknown) => {
        this.providerSubmitError.set(harnessErrorMessage(error));
        this.log.warn(`Provider create failed: ${harnessErrorMessage(error)}`);
      })
      .finally(() => this.providerBusyId.set(null));
  }

  /**
   * @description Update an existing provider
   * @summary Same single-action guard and error handling as
   * {@link ProvidersPage.createProvider}. The intent pairs the provider id with
   * the update body; on success the provider list, default selection, and
   * contribution catalog are refreshed.
   * @param {{ id: string, body: HarnessProviderUpdateRequest }} intent - provider id and update body.
   * @returns {void}
   * @method
   */
  updateProvider(intent: {
    id: string;
    body: HarnessProviderUpdateRequest;
  }): void {
    if (this.providerBusyId()) return;
    this.providerBusyId.set(intent.id);
    this.providerSubmitError.set(null);
    this.providerSubmitSuccess.set(null);
    void firstValueFrom(
      this.providersApi.updateProvider(intent.id, intent.body),
    )
      .then(async (updated) => {
        await this.refreshProviders();
        await this.refreshDefault();
        this.loadCatalog();
        this.providerSubmitSuccess.set(
          `Provider “${updated.label || updated.id}” updated.`,
        );
      })
      .catch((error: unknown) => {
        this.providerSubmitError.set(harnessErrorMessage(error));
        this.log.warn(`Provider update failed: ${harnessErrorMessage(error)}`);
      })
      .finally(() => this.providerBusyId.set(null));
  }

  /**
   * @description Run a connection test for one provider
   * @summary Guarded like the other provider mutations. Success stores the
   * server result under the provider id; failure stores a synthesized
   * `ok: false` result (provider id, known base URL, zero latency, sanitized
   * reason) so the table shows the failed probe instead of dropping it, and
   * logs the warning.
   * @param {string} id - id of the provider to test.
   * @returns {void}
   * @method
   */
  testProvider(id: string): void {
    if (this.providerBusyId()) return;
    this.providerBusyId.set(id);
    void firstValueFrom(this.providersApi.testProvider(id))
      .then((result) => {
        this.providerTestResults.update((current) => ({
          ...current,
          [id]: result,
        }));
      })
      .catch((error: unknown) => {
        const record = this.providerRecords().find((entry) => entry.id === id);
        this.providerTestResults.update((current) => ({
          ...current,
          [id]: {
            ok: false,
            providerId: id,
            url: record?.baseUrl ?? "",
            latencyMs: 0,
            reason: harnessErrorMessage(error),
          },
        }));
        this.log.warn(`Provider test failed: ${harnessErrorMessage(error)}`);
      })
      .finally(() => this.providerBusyId.set(null));
  }

  /**
   * @description Open the two-step removal preview for a provider
   * @summary Looks up the provider record, then reads the session lists to find
   * sessions whose model belongs to the provider. It publishes that set in
   * {@link ProvidersPage.providerRemoval} so the surface can warn before
   * deletion; nothing is deleted here. If the lookup fails the preview is still
   * offered with an empty pinned-session set and the lookup warning is logged.
   * @param {string} id - id of the provider to remove.
   * @returns {void}
   * @method
   */
  requestRemoval(id: string): void {
    const record = this.providerRecords().find((entry) => entry.id === id);
    if (!record) return;
    this.providerSubmitError.set(null);
    void this.api
      .listSessions()
      .then((sessions) => {
        const models = new Set(record.models);
        const sessionsPinned = sessions
          .filter(
            (session) =>
              typeof session.model === "string" && models.has(session.model),
          )
          .map((session) => ({
            sessionId: session.sessionId,
            title: session.title || session.sessionId,
            model: session.model,
          }));
        this.providerRemoval.set({
          deleted: true,
          providerId: id,
          sessionsPinned,
        });
      })
      .catch((error: unknown) => {
        this.providerRemoval.set({
          deleted: true,
          providerId: id,
          sessionsPinned: [],
        });
        this.log.warn(
          `Pinned-session lookup failed: ${harnessErrorMessage(error)}`,
        );
      });
  }

  /**
   * @description Delete the provider after the preview is confirmed
   * @summary Guarded against concurrent provider actions. On success it clears
   * the removal preview and the provider's cached test result, refreshes the
   * provider list, default selection, and catalog, and logs the deletion. A
   * failure clears the preview and surfaces the secret-safe error through
   * {@link ProvidersPage.providerSubmitError}.
   * @param {string} id - id of the confirmed provider to delete.
   * @returns {void}
   * @method
   */
  confirmRemoval(id: string): void {
    if (this.providerBusyId()) return;
    this.providerBusyId.set(id);
    this.providerSubmitError.set(null);
    void firstValueFrom(this.providersApi.removeProvider(id))
      .then(async (result) => {
        this.providerRemoval.set(null);
        this.providerTestResults.update((current) => {
          const next = { ...current };
          delete next[id];
          return next;
        });
        await this.refreshProviders();
        await this.refreshDefault();
        this.loadCatalog();
        this.log.info(
          `Provider "${result.providerId}" removed (${result.sessionsPinned.length} pinned sessions)`,
        );
      })
      .catch((error: unknown) => {
        this.providerRemoval.set(null);
        this.providerSubmitError.set(harnessErrorMessage(error));
        this.log.warn(`Provider remove failed: ${harnessErrorMessage(error)}`);
      })
      .finally(() => this.providerBusyId.set(null));
  }

  /**
   * @description Dismiss the pending removal preview without deleting
   * @summary Clears {@link ProvidersPage.providerRemoval}; the provider and its
   * pinned sessions are left untouched.
   * @returns {void}
   * @method
   */
  cancelRemoval(): void {
    this.providerRemoval.set(null);
  }

  /**
   * @description Set the default provider and model
   * @summary Clears the previous submit error, sends the selection, and stores
   * the server-returned default in {@link ProvidersPage.providerDefault}. A
   * failure surfaces the secret-safe error through
   * {@link ProvidersPage.providerSubmitError} and leaves the current default
   * unchanged.
   * @param {{ provider: string, model: string }} intent - provider and model to make default.
   * @returns {void}
   * @method
   */
  setDefault(intent: { provider: string; model: string }): void {
    this.providerSubmitError.set(null);
    void firstValueFrom(this.providersApi.setProviderDefault(intent))
      .then((selection) => {
        this.providerDefault.set(selection);
      })
      .catch((error: unknown) => {
        this.providerSubmitError.set(harnessErrorMessage(error));
        this.log.warn(
          `Provider default update failed: ${harnessErrorMessage(error)}`,
        );
      });
  }

  onSettingsSave(save: HarnessProviderSettingsSave): void {
    this.log.info(
      `Provider settings save requested for ${save.providerId} (${Object.keys(save.values).length} fields)`,
    );
  }

  onImportConfig(): void {
    this.log.info("Provider import-config requested");
  }
}
