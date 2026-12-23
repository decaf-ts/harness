/**
 * @module harness-dummy/ui/components/group
 * @description The card of one group of settings, in a layout.
 * @summary What the settings page does with a model it draws by itself, for a page that is a layout: the form of the core with some
 * fields of `DummySettings`, saved on each change. There is no control here: a field is declared in the model.
 */
import { ChangeDetectionStrategy, Component, type OnInit, computed, inject, input, model, signal, viewChild } from "@angular/core";
import type { FormGroup } from "@angular/forms";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfRendererComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  getNgxToast,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsFormComponent,
  DcfHarnessSettingsSaveQueueService,
  withinLimit,
} from "@decaf-ts/harness-core/ui";
import type { HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { formatValidationError } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { DummySettings } from "../../models";
import { DUMMY_SETTINGS_TRANSPORT } from "../../transport/settings.transport";
import type { IDummyGroupTheme } from "./theme";
import { dummyGroupTheme } from "./theme";

/**
 * @description Card of a group of settings (`ngx-decaf-harness-dummy-group`)
 * @summary Only for form B; form A needs no component for the fields. A copy changes the import of the model and `new
 * DummySettings`, and places the component once for each group, with other `title` and `fields`.
 * @class DcfHarnessDummyGroupComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-dummy-group",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfHarnessSettingsCardComponent,
    DcfRendererComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./group.component.html",
  styleUrl: "./group.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessDummyGroupComponent implements OnInit, IDecafComponent {
  private readonly transport = inject(DUMMY_SETTINGS_TRANSPORT);
  private readonly queue = inject(DcfHarnessSettingsSaveQueueService);
  private readonly translate = inject(TranslateService);
  private readonly renderer = viewChild(DcfRendererComponent);

  /** Title over the card, as a translation key. */
  readonly title = input("");
  /** Names of the fields of `DummySettings` in this card. */
  readonly fields = input.required<readonly string[]>();
  /** Consumer theme override. */
  readonly theme = input<Partial<IDummyGroupTheme>>();
  protected readonly resolvedTheme = computed(() => mergeTheme<IDummyGroupTheme>(dummyGroupTheme, this.theme()));
  /** Caller-provided classes, on the card. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-dummy-group-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Shared contract; the card inside follows the palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Form of the core: one settings item for each field. */
  protected readonly form = DcfHarnessSettingsFormComponent;
  protected readonly globals = computed(() => ({ operation: "update", autosave: true, fields: this.fields() }));
  /** Drawn once: a new one after each save would drop what is being typed. */
  protected readonly model = signal<DummySettings | null>(null);
  /** Why the last load or save failed; the one of a save stays until another save is done. */
  protected readonly error = signal("");
  /** Values the server holds. */
  private saved: HarnessPluginSettings = {};
  /** One queue for each card: a save sends only the fields of the card. */
  private readonly key = computed(() => `dummy.settings.${this.fields().join()}`);

  ngOnInit(): void {
    void this.load();
  }

  /** Reads the settings again when there is no form, else sends again what was not saved. */
  protected handleRetry(): void {
    if (this.model()) this.commit();
    else void this.load();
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

  private async load(): Promise<void> {
    this.error.set("");
    try {
      // A save of a card that was just left goes first, or the old value would be read.
      await this.queue.settled(this.key());
      this.saved = await withinLimit(this.transport.load());
      this.model.set(new DummySettings(this.saved));
    } catch (error: unknown) {
      this.error.set(formatValidationError(error));
    }
  }

  /** Queues the fields that changed. An invalid one shows its error and is left out, so it holds nothing else back. */
  private commit(): void {
    const controls = (this.renderer() as unknown as { ownedSession?: { formGroup?: FormGroup } } | undefined)?.ownedSession?.formGroup
      ?.controls;
    if (!controls) return;
    // What the server will hold: the saved values, then what is being sent, then what waits.
    const known: HarnessPluginSettings = {
      ...this.saved,
      ...this.queue.sending<HarnessPluginSettings>(this.key()),
      ...this.queue.waiting<HarnessPluginSettings>(this.key()),
    };
    const changed: HarnessPluginSettings = {};
    for (const field of this.fields()) {
      const control = controls[field];
      if (control?.invalid) control.markAsTouched();
      // Compared as text: a control may hold "5" for a number.
      else if (control && String(control.value ?? "") !== String(known[field] ?? "")) changed[field] = control.value;
    }
    if (!Object.keys(changed).length && !this.error()) return;
    void this.queue.push(this.key(), changed, (values) => this.save(values), {
      merge: (waiting, next) => ({ ...waiting, ...next }),
    });
  }

  private async save(values: HarnessPluginSettings): Promise<void> {
    try {
      this.saved = await withinLimit(this.transport.save(values));
      this.error.set("");
    } catch (error: unknown) {
      this.error.set(formatValidationError(error));
      void getNgxToast().error(`${this.translate.instant("main.settingsSaveError")} ${this.error()}`);
      return;
    }
    void getNgxToast().success(this.translate.instant("main.settingsSavedToast"));
  }
}
