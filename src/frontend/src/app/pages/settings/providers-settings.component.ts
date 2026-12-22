/**
 * @module app/pages/settings/providers-settings.component
 * @description Host of the providers settings section for the settings page.
 * @summary Renders the presentational `HarnessProvidersPage` with the loaded catalogue, marks
 * only user-managed provider ids as settings-editable (built-in provider settings render
 * read-only because no API persists them), and handles its `settingsSave` output one save at a
 * time: a save calls `PUT /providers/:id/settings`, keeps the Save button disabled with a loader
 * while the fields stay editable, then re-reads the provider catalogue and shows a success or
 * error toast. The other page outputs (`addProvider`, `importConfig` and the provider-management
 * events) are hidden while `providerManagement` is false, so they have no subscriber here.
 * @class ProvidersSettingsComponent
 * @memberOf module:app/pages/settings/providers-settings.component
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from "@angular/core";
import { getNgxToast, Dynamic } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import type { HarnessProviderSettingsSave } from "@harness/ui";
import { HarnessProvidersPage } from "@harness/ui";
import { HarnessApiClient } from "../../services/harness-api.client";
import { withinLimit } from "../../components/settings-menu/settings-menu.component";
import { asError } from "../../utils/errors";

@Dynamic()
@Component({
  selector: "app-providers-settings",
  standalone: true,
  imports: [HarnessProvidersPage],
  templateUrl: "./providers-settings.component.html",
  host: { "[attr.aria-busy]": "saving() || null" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProvidersSettingsComponent {
  private readonly api = inject(HarnessApiClient);
  private readonly translate = inject(TranslateService);
  private readonly destroyed = signal(false);

  /** Provider catalogue inputs handed to the providers page. */
  readonly modelProviders = input<readonly unknown[]>([]);
  /** Whether to render the embedded provider management surface. */
  readonly providerManagement = input(false);
  /**
   * Ids of the user-managed providers whose settings can be saved through
   * `PUT /providers/:id/settings`; every other provider renders read-only.
   */
  readonly editableProviderIds = input<readonly string[]>([]);

  /** Whether one provider settings save is in flight. */
  readonly saving = signal(false);

  /** Catalogue re-read after a settings save; `null` until one succeeds. */
  private readonly refreshed = signal<readonly unknown[] | null>(null);

  /** Providers rendered by the page: the loaded inputs or the catalogue re-read after a save. */
  readonly providers = computed<readonly unknown[]>(
    () => this.refreshed() ?? this.modelProviders()
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.destroyed.set(true));
  }

  /**
   * @description Persist one provider settings form through the providers endpoint.
   * @summary Accepts one save at a time: a submit while {@link saving} is true is ignored. Sends
   * the emitted provider id and values to `PUT /providers/:id/settings` within the settings
   * request bound; on success re-reads the catalogue and shows a success toast, on failure shows
   * an error toast. The pending state releases in every outcome.
   * @param {HarnessProviderSettingsSave} event - Provider id and coerced settings values.
   * @returns {Promise<void>} Resolves when the request and its refresh settle.
   */
  async handleSettingsSave(event: HarnessProviderSettingsSave): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      await withinLimit(
        this.api.saveProviderSettings(event.providerId, event.values)
      );
      const providers = await this.api.aiProviders().catch(() => undefined);
      if (this.destroyed()) return;
      if (Array.isArray(providers)) {
        this.refreshed.set(providers);
      }
      void getNgxToast().success(
        this.translate.instant("main.settingsSavedToast")
      );
    } catch (error) {
      if (this.destroyed()) return;
      void getNgxToast().error(
        `${this.translate.instant("main.settingsSaveError")} ${asError(error).message}`
      );
    } finally {
      if (!this.destroyed()) this.saving.set(false);
    }
  }
}
