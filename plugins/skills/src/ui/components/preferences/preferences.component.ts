/**
 * @module harness-skills/ui/components/preferences
 * @description The form of the skill preferences, drawn from the `SkillSettings` model.
 * @summary The settings form, saved on each change. `excludedSkills` has no field: it is read again before
 * each save, so the switches of the list are never undone.
 */
import { ChangeDetectionStrategy, Component, type OnInit, inject, signal, viewChild } from "@angular/core";
import type { FormGroup } from "@angular/forms";
import {
  DcfButtonComponent,
  DcfRendererComponent,
  DcfTranslatePipe,
  Dynamic,
  getNgxToast,
} from "@decaf-ts/for-angular";
import { SkillSettings, skillPreferencesFromValues, skillSettingsValues } from "@decaf-ts/harness/shared";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsFormComponent,
  DcfHarnessSettingsSaveQueueService,
  withinLimit,
} from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import { SKILL_LIBRARY_TRANSPORT } from "../../transport/token";
import { harnessSkillsPreferencesTheme } from "./theme";

/** Key of these preferences in the save queue. */
const QUEUE_KEY = "skills.preferences";

/**
 * @description Skill preferences (`ngx-decaf-harness-skills-preferences`)
 * @class DcfHarnessSkillsPreferencesComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-skills-preferences",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfButtonComponent, DcfHarnessSettingsCardComponent, DcfRendererComponent, DcfTranslatePipe],
  templateUrl: "./preferences.component.html",
})
export class DcfHarnessSkillsPreferencesComponent implements OnInit {
  private readonly transport = inject(SKILL_LIBRARY_TRANSPORT);
  private readonly translate = inject(TranslateService);
  protected readonly theme = harnessSkillsPreferencesTheme;
  protected readonly form = DcfHarnessSettingsFormComponent;
  private readonly queue = inject(DcfHarnessSettingsSaveQueueService);
  private readonly renderer = viewChild(DcfRendererComponent);
  protected readonly globals = { operation: "update", autosave: true };
  protected readonly model = signal<SkillSettings | null>(null);
  protected readonly error = signal("");
  /** Values the server holds, as the form names them. */
  private saved: Record<string, unknown> = {};

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.error.set("");
    try {
      this.saved = { ...skillSettingsValues(await this.transport.skillPreferences()) };
      this.model.set(new SkillSettings(this.saved));
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : String(error));
    }
  }

  protected handleEvent(event: unknown): void {
    if ((event as { name?: unknown } | null)?.name === "commitEvent") this.commit();
  }

  /** Queues what the form holds, when it differs from the newest values sent or saved. */
  commit(): void {
    const group = (this.renderer() as unknown as { ownedSession?: { formGroup?: FormGroup } } | undefined)
      ?.ownedSession?.formGroup;
    // No form: the preferences could not be read, and Retry reads them again.
    if (!group) {
      if (!this.model()) void this.load();
      return;
    }
    // An invalid field shows its error and goes with its saved value, so it holds nothing else back.
    group.markAllAsTouched();
    const values = group.getRawValue() as Record<string, unknown>;
    for (const [key, control] of Object.entries(group.controls))
      if (control.invalid) values[key] = this.saved[key];
    const known = this.queue.latest<Record<string, unknown>>(QUEUE_KEY) ?? this.saved;
    if (!this.error() && Object.entries(values).every(([key, value]) => String(value ?? "") === String(known[key] ?? "")))
      return;
    void this.queue.push(QUEUE_KEY, values, (next) => this.save(next));
  }

  /** The form is not read again after a save: a new one would drop what is being typed. */
  private async save(values: Record<string, unknown>): Promise<void> {
    this.error.set("");
    try {
      await withinLimit(
        this.transport.saveSkillPreferences(
          skillPreferencesFromValues(values, await withinLimit(this.transport.skillPreferences()))
        )
      );
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : String(error));
      void getNgxToast().error(`${this.translate.instant("main.settingsSaveError")} ${this.error()}`);
      return;
    }
    this.saved = values;
    void getNgxToast().success(this.translate.instant("main.settingsSavedToast"));
  }
}
