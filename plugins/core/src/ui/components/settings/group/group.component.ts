/**
 * @module harness-core/ui/components/settings/group
 * @description The card of one group of settings, in a layout.
 * @summary What the settings page does with a model it draws by itself, for a page that is a layout: the settings form with some
 * fields of the model, saved on each change. A field is declared in the model; there is nothing to write in the plugin.
 */
import { ChangeDetectionStrategy, Component, type OnInit, computed, inject, input, model, signal } from "@angular/core";
import { FormGroup } from "@angular/forms";
import type { Model } from "@decaf-ts/decorator-validation";
import { DcfRendererComponent, Dynamic, generateRandomValue, getNgxToast } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { formatValidationError } from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import { TranslateService } from "@ngx-translate/core";
import type { HarnessPluginApi, HarnessPluginSettings } from "../../../plugin/plugin";
import { DcfHarnessSettingsSaveQueueService, withinLimit } from "../../../services/save-queue.service";
import { DcfHarnessSettingsCardComponent } from "../card/card.component";
import { DcfHarnessSettingsFormComponent } from "../form/form.component";

/**
 * @description Card of a group of settings (`ngx-decaf-harness-settings-group`)
 * @class DcfHarnessSettingsGroupComponent
 * @category Harness UI
 * @example
 * @uislot(DcfHarnessSettingsGroupComponent, {
 *   title: "x.groups.answer", settings: XSettings, fields: ["reply"],
 *   load: (api) => plugin.loadSettings(api), save: (api, values) => plugin.saveSettings(api, values),
 * })
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-group",
  standalone: true,
  imports: [DcfHarnessSettingsCardComponent, DcfRendererComponent],
  templateUrl: "./group.component.html",
  styleUrl: "./group.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsGroupComponent implements OnInit, IDecafComponent {
  private readonly queue = inject(DcfHarnessSettingsSaveQueueService);
  private readonly translate = inject(TranslateService);
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  /** Title over the card, as text or translation key. */
  readonly title = input("");
  /** Class of the settings model. */
  readonly settings = input.required<new (values: HarnessPluginSettings) => Model>();
  /** Names of the fields of the model in this card; all of them when absent. */
  readonly fields = input<readonly string[]>();
  /** Reads the settings. */
  readonly load = input.required<(api: HarnessPluginApi) => Promise<HarnessPluginSettings>>();
  /** Saves the fields that changed; answers the settings as the server has them. */
  readonly save = input.required<(api: HarnessPluginApi, values: HarnessPluginSettings) => Promise<HarnessPluginSettings>>();
  /** Caller-provided classes, on the card. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-settings-group-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Shared contract; the card inside follows the palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly formTag = DcfHarnessSettingsFormComponent;
  /** Holds the controls of the fields: the renderer puts them in the group it is given. */
  protected readonly form = new FormGroup({});
  protected readonly globals = computed(() => ({ operation: "update", autosave: true, fields: this.fields() }));
  /** Drawn once: a new one after each save would drop what is being typed. */
  protected readonly values = signal<Model | null>(null);
  /** Why the last read or save failed; the one of a save stays until another save is done. */
  protected readonly error = signal("");
  /** Values the server holds. */
  private saved: HarnessPluginSettings = {};
  /** One queue for each card, which outlives it: a save sends only the fields of the card. */
  private readonly key = computed(() => `settings.${this.settings().name}.${this.fields()?.join() ?? ""}`);

  ngOnInit(): void {
    void this.read();
  }

  /** Reads again when there is no form, else sends again what was not saved. */
  protected handleRetry(): void {
    if (this.values()) this.commit();
    else void this.read();
  }

  /**
   * A value is ready to be saved: the form says so for a text, a number and a switch. A select has no native change event that the
   * form could hear, only the event of the library.
   */
  protected handleEvent(event: unknown): void {
    const { name, event: source } = (event ?? {}) as { name?: unknown; event?: { target?: unknown } };
    const target = source?.target;
    const typed = target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type !== "checkbox");
    if (name === "commitEvent" || (name === "changeEvent" && !typed)) this.commit();
  }

  private api(): HarnessPluginApi {
    return { baseUrl: this.baseUrl, token: this.token?.() };
  }

  private async read(): Promise<void> {
    this.error.set("");
    try {
      // A save of a card that was just left goes first, or the old value would be read.
      await this.queue.settled(this.key());
      this.saved = await withinLimit(this.load()(this.api()));
      this.values.set(new (this.settings())(this.saved));
    } catch (error: unknown) {
      this.error.set(formatValidationError(error));
    }
  }

  /** Queues the fields that changed. An invalid one shows its error and is left out, so it holds nothing else back. */
  private commit(): void {
    // What the server will hold: the saved values, then what is being sent, then what waits.
    const known: HarnessPluginSettings = {
      ...this.saved,
      ...this.queue.sending<HarnessPluginSettings>(this.key()),
      ...this.queue.waiting<HarnessPluginSettings>(this.key()),
    };
    const changed: HarnessPluginSettings = {};
    for (const field of this.fields() ?? Object.keys(this.form.controls)) {
      const control = this.form.get(field);
      if (control?.invalid) control.markAsTouched();
      // Compared as text: a control may hold "5" for a number.
      else if (control && String(control.value ?? "") !== String(known[field] ?? "")) changed[field] = control.value;
    }
    if (!Object.keys(changed).length && !this.error()) return;
    void this.queue.push(this.key(), changed, (values) => this.send(values), {
      merge: (waiting, next) => ({ ...waiting, ...next }),
    });
  }

  private async send(values: HarnessPluginSettings): Promise<void> {
    try {
      this.saved = { ...this.saved, ...values, ...(await withinLimit(this.save()(this.api(), values))) };
      this.error.set("");
    } catch (error: unknown) {
      this.error.set(formatValidationError(error));
      void getNgxToast().error(`${this.translate.instant("main.settingsSaveError")} ${this.error()}`);
      return;
    }
    void getNgxToast().success(this.translate.instant("main.settingsSavedToast"));
  }
}
