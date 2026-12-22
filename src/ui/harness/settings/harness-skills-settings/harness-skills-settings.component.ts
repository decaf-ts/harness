/**
 * @module ui/harness/settings/harness-skills-settings
 * @description The Skills settings section.
 * @summary Lists the global skills folder with a switch and a preview per skill,
 * imports the skills of Claude Code, Codex CLI and OpenCode, and keeps the skill
 * preferences (description limit, custom roots, watching). Switching a skill
 * writes `excludedSkills`; no folder is removed.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import type { OnInit } from "@angular/core";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfEmptyStateComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type {
  SkillImportMode,
  SkillImportResult,
  SkillImportScan,
  SkillLibraryRow,
  SkillLibraryTransport,
  SkillPreferences,
} from "@decaf-ts/harness/shared";
import { DcfHarnessModalComponent } from "../../modal/harness-modal/harness-modal.component";
import type { IHarnessSkillsSettingsTheme } from "./theme";
import { harnessSkillsSettingsTheme } from "./theme";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-skills-settings",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfEmptyStateComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfTranslatePipe,
    DcfHarnessModalComponent,
  ],
  templateUrl: "./harness-skills-settings.component.html",
  styleUrl: "./harness-skills-settings.component.scss",
})
export class DcfHarnessSkillsSettingsComponent
  implements IDecafComponent, OnInit
{
  readonly theme: IHarnessSkillsSettingsTheme = harnessSkillsSettingsTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  readonly className = input("");
  readonly uid = input(`dcf-harness-skills-${generateRandomValue()}`);
  readonly locale = model("");
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);
  /** Server calls; the settings page passes its REST client. */
  readonly transport = input.required<SkillLibraryTransport>();

  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal("");
  readonly rows = signal<SkillLibraryRow[]>([]);
  readonly search = signal("");
  readonly preview = signal<SkillLibraryRow | null>(null);

  readonly filtered = computed(() => {
    const query = this.search().trim().toLowerCase();
    return this.rows().filter((row) => row.name.toLowerCase().includes(query));
  });
  readonly missing = computed(() =>
    this.rows()
      .filter((row) => row.error === "source-missing")
      .map((row) => row.name)
      .join(", ")
  );

  readonly importOpen = signal(false);
  readonly importBusy = signal(false);
  readonly importError = signal("");
  readonly importMode = signal<SkillImportMode>("copy");
  readonly scan = signal<SkillImportScan[] | null>(null);
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly openGroups = signal<ReadonlySet<string>>(new Set());
  readonly results = signal<SkillImportResult[] | null>(null);
  readonly modes: readonly SkillImportMode[] = ["copy", "symlink"];

  readonly importable = computed(() =>
    (this.scan() ?? []).flatMap((group) =>
      group.candidates.filter((candidate) => candidate.importable)
    )
  );
  readonly noCandidates = computed(() =>
    this.scan()?.every((group) => !group.candidates.length)
  );
  readonly summary = computed(() => {
    const results = this.results();
    if (!results) return null;
    const count = (status: SkillImportResult["status"]) =>
      results.filter((result) => result.status === status).length;
    return {
      imported: count("imported"),
      skipped: count("skipped"),
      failed: count("failed"),
    };
  });
  readonly failures = computed(() =>
    (this.results() ?? []).filter((result) => result.status !== "imported")
  );

  readonly limit = signal("");
  readonly roots = signal("");
  readonly watch = signal(true);
  readonly preferencesLoaded = signal(false);
  readonly preferencesError = signal("");
  readonly preferencesSaved = signal(false);

  constructor() {
    effect(() => {
      const isDark =
        this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
  }

  ngOnInit(): void {
    void this.load();
  }

  /** Read the list and the preferences. */
  async load(): Promise<void> {
    this.loading.set(true);
    await this.run(() => this.transport().skillLibrary());
    this.loading.set(false);
    try {
      this.show(await this.transport().skillPreferences());
    } catch (error) {
      this.preferencesError.set(messageOf(error));
    }
  }

  /** Re-copy the imported skills from their sources. */
  rescan(): Promise<void> {
    return this.run(() => this.transport().refreshSkillLibrary());
  }

  /** Remove the links whose source is gone. */
  consolidate(): Promise<void> {
    return this.run(() => this.transport().consolidateSkillLibrary());
  }

  /**
   * @description Switch one skill on or off
   * @param {SkillLibraryRow} row - the row; its `enabled` value is inverted.
   * @return {Promise<void>} resolves once the list is read again.
   */
  toggle(row: SkillLibraryRow): Promise<void> {
    return this.run(async () => {
      const preferences = await this.transport().skillPreferences();
      const excluded = new Set(preferences.excludedSkills);
      if (row.enabled) excluded.add(row.name);
      else excluded.delete(row.name);
      await this.transport().saveSkillPreferences({
        ...preferences,
        excludedSkills: [...excluded],
      });
      return this.transport().skillLibrary();
    });
  }

  /** Open the import dialog with a fresh scan and every group collapsed. */
  async openImport(): Promise<void> {
    this.importOpen.set(true);
    this.importMode.set("copy");
    this.importError.set("");
    this.scan.set(null);
    this.selected.set(new Set());
    this.openGroups.set(new Set());
    this.results.set(null);
    try {
      this.scan.set(await this.transport().scanSkillImports());
    } catch (error) {
      this.importError.set(messageOf(error));
    }
  }

  /** Expand or collapse one agent group. */
  toggleGroup(id: string): void {
    const open = new Set(this.openGroups());
    if (!open.delete(id)) open.add(id);
    this.openGroups.set(open);
  }

  /** Whether every importable candidate of a group is selected. */
  groupChecked(group: SkillImportScan): boolean {
    const paths = this.importablePaths(group);
    return !!paths.length && paths.every((path) => this.selected().has(path));
  }

  /** Importable source folders of one group. */
  importablePaths(group: SkillImportScan): string[] {
    return group.candidates
      .filter((candidate) => candidate.importable)
      .map((candidate) => candidate.path);
  }

  /** Add or remove source folders from the selection. */
  select(paths: readonly string[], checked: boolean): void {
    const selected = new Set(this.selected());
    for (const path of paths) {
      if (checked) selected.add(path);
      else selected.delete(path);
    }
    this.selected.set(selected);
  }

  /** Select every importable candidate, or none. */
  selectAll(checked: boolean): void {
    this.select(
      this.importable().map((candidate) => candidate.path),
      checked
    );
  }

  /** Import the selection, then scan again. */
  async runImport(): Promise<void> {
    if (this.importBusy() || !this.selected().size) return;
    this.importBusy.set(true);
    this.importError.set("");
    const selections = (this.scan() ?? []).flatMap((group) =>
      group.candidates
        .filter((candidate) => this.selected().has(candidate.path))
        .map((candidate) => ({ path: candidate.path, harnessId: group.id }))
    );
    try {
      const { results, rows } = await this.transport().importSkills(
        this.importMode(),
        selections
      );
      this.results.set(results);
      this.rows.set(rows);
      this.selected.set(new Set());
      this.scan.set(await this.transport().scanSkillImports());
    } catch (error) {
      this.importError.set(messageOf(error));
    } finally {
      this.importBusy.set(false);
    }
  }

  /** Save the description limit, custom roots and watching; the switches are kept. */
  async savePreferences(): Promise<void> {
    this.preferencesError.set("");
    this.preferencesSaved.set(false);
    try {
      const current = await this.transport().skillPreferences();
      await this.transport().saveSkillPreferences({
        ...current,
        catalogDescriptionMaxLength: Number(this.limit()),
        customRoots: this.roots()
          .split(",")
          .map((root) => root.trim())
          .filter(Boolean),
        watch: this.watch(),
      });
      this.preferencesSaved.set(true);
    } catch (error) {
      this.preferencesError.set(messageOf(error));
    }
  }

  /** Value of an input or checkbox event. */
  valueOf(event: unknown): string {
    const value =
      event && typeof event === "object" && "value" in event
        ? event.value
        : event;
    return String(value ?? "");
  }

  private show(preferences: SkillPreferences): void {
    this.limit.set(String(preferences.catalogDescriptionMaxLength));
    this.roots.set(preferences.customRoots.join(", "));
    this.watch.set(preferences.watch);
    this.preferencesLoaded.set(true);
  }

  private async run(task: () => Promise<SkillLibraryRow[]>): Promise<void> {
    this.busy.set(true);
    this.error.set("");
    try {
      this.rows.set(await task());
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.busy.set(false);
    }
  }
}
