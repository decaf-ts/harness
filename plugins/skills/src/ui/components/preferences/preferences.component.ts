/**
 * @module harness-skills/ui/components/preferences
 * @description The form of the skill preferences, drawn from the `SkillSettings` model.
 * @summary The settings form with its Update button. `excludedSkills` has no field: it is read again before
 * each save, so the switches of the list are never undone.
 */
import { ChangeDetectionStrategy, Component, type OnInit, inject, signal } from "@angular/core";
import {
  DcfRendererComponent,
  DcfTranslatePipe,
  Dynamic,
  getNgxToast,
} from "@decaf-ts/for-angular";
import { SkillSettings, skillPreferencesFromValues, skillSettingsValues } from "@decaf-ts/harness/shared";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsFormComponent } from "@decaf-ts/harness-core/ui";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import { TranslateService } from "@ngx-translate/core";
import { SKILL_LIBRARY_TRANSPORT } from "../../transport/token";
import { harnessSkillsPreferencesTheme } from "./theme";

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
  imports: [DcfHarnessSettingsCardComponent, DcfRendererComponent, DcfTranslatePipe],
  templateUrl: "./preferences.component.html",
})
export class DcfHarnessSkillsPreferencesComponent implements OnInit {
  private readonly transport = inject(SKILL_LIBRARY_TRANSPORT);
  private readonly translate = inject(TranslateService);
  protected readonly theme = harnessSkillsPreferencesTheme;
  protected readonly form = DcfHarnessSettingsFormComponent;
  protected readonly globals = { operation: "update" };
  protected readonly model = signal<SkillSettings | null>(null);
  protected readonly error = signal("");

  protected readonly handlers = {
    [ComponentEventNames.Submit]: (_event: unknown, data?: unknown): Promise<void> =>
      this.save((data ?? {}) as Record<string, unknown>),
  };

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.model.set(new SkillSettings(skillSettingsValues(await this.transport.skillPreferences())));
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : String(error));
    }
  }

  async save(values: Record<string, unknown>): Promise<void> {
    this.error.set("");
    try {
      await this.transport.saveSkillPreferences(
        skillPreferencesFromValues(values, await this.transport.skillPreferences())
      );
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : String(error));
      void getNgxToast().error(`${this.translate.instant("main.settingsSaveError")} ${this.error()}`);
      return;
    }
    await this.load();
    void getNgxToast().success(this.translate.instant("main.settingsSavedToast"));
  }
}
