/**
 * @module harness-skills/ui/components/list
 * @description The global skills folder in Settings > Skills.
 * @summary Each skill is a settings item with a switch, a preview and a delete button. It imports the skills of
 * Claude Code, Codex CLI and OpenCode. The title, the buttons, the count and the search are in the layout model, and
 * reach this list through `SkillsSectionHandler`. Switching a skill writes `excludedSkills`; only the delete removes a folder.
 */
import { SlicePipe } from "@angular/common";
import { toSignal } from "@angular/core/rxjs-interop";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EnvironmentInjector,
  afterEveryRender,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import type { OnDestroy, OnInit } from "@angular/core";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type {
  SkillImportMode,
  SkillImportResult,
  SkillImportScan,
  SkillLibraryRow,
} from "@decaf-ts/harness/shared";
import {
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsPreviewComponent,
  DcfHarnessSettingsRowsComponent,
  focusAfterDelete,
  harnessSettingsRowButtonClass,
  harnessSettingsRowTheme,
  nameRefreshButton,
  nameSettingsSearch,
} from "@decaf-ts/harness-core/ui";
import { DcfHarnessModalComponent, HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import { SkillsSectionHandler } from "../../handlers/section.handler";
import { SKILL_LIBRARY_TRANSPORT } from "../../transport/token";
import type { IHarnessSkillsListTheme } from "./theme";
import { harnessSkillsListTheme } from "./theme";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-skills-list",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfHarnessSettingsEmptyComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfIconComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
    SlicePipe,
    DcfHarnessModalComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsPreviewComponent,
    DcfHarnessSettingsRowsComponent,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./list.component.html",
  styleUrl: "./list.component.scss",
})
export class DcfHarnessSkillsListComponent
  implements IDecafComponent, OnInit, OnDestroy
{
  readonly theme: IHarnessSkillsListTheme = harnessSkillsListTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;

  readonly className = input("");
  readonly uid = input(`dcf-harness-skills-${generateRandomValue()}`);
  readonly locale = model("");
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);
  private readonly transport = inject(SKILL_LIBRARY_TRANSPORT);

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
  readonly modeOptions = [
    { value: "copy", text: "settings.skills.mode.copy" },
    { value: "symlink", text: "settings.skills.mode.symlink" },
  ];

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
    const refresh = toSignal(this.translate.stream("settings.skills.rescan"), { initialValue: "" });
    const search = toSignal(this.translate.stream("settings.skills.searchPlaceholder"), { initialValue: "" });
    // After every render, because the heading and the search may be drawn after this list.
    afterEveryRender(() => {
      nameRefreshButton(this.host.nativeElement, refresh());
      nameSettingsSearch(this.host.nativeElement, search());
    });
  }

  ngOnInit(): void {
    SkillsSectionHandler.list.set(this);
    void this.load();
  }

  ngOnDestroy(): void {
    SkillsSectionHandler.list.update((list) => (list === this ? undefined : list));
  }

  /** Read the list. */
  async load(): Promise<void> {
    this.loading.set(true);
    await this.run(() => this.transport.skillLibrary());
    this.loading.set(false);
  }

  /** Re-copy the imported skills from their sources. */
  rescan(): Promise<void> {
    return this.run(() => this.transport.refreshSkillLibrary());
  }

  /** Remove the links whose source is gone. */
  consolidate(): Promise<void> {
    return this.run(() => this.transport.consolidateSkillLibrary());
  }

  /**
   * @description Switch one skill on or off
   * @param {SkillLibraryRow} row - the row; its `enabled` value is inverted.
   * @return {Promise<void>} resolves once the list is read again.
   */
  toggle(row: SkillLibraryRow): Promise<void> {
    return this.run(async () => {
      const preferences = await this.transport.skillPreferences();
      const excluded = new Set(preferences.excludedSkills);
      if (row.enabled) excluded.add(row.name);
      else excluded.delete(row.name);
      await this.transport.saveSkillPreferences({
        ...preferences,
        excludedSkills: [...excluded],
      });
      return this.transport.skillLibrary();
    });
  }

  /** The library confirmation of a delete; true when the user confirms. */
  protected confirmDelete = async (name: string, linked?: boolean): Promise<boolean> => {
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("settings.skills.delete"),
        message: this.translate.instant(`settings.skills.${linked ? "deleteLinkConfirm" : "deleteConfirm"}`, { name }),
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    return (await modal.onDidDismiss()).role === "confirm";
  };

  /** Delete one skill of the global folder, once the user accepted it. */
  async remove(row: SkillLibraryRow, index: number): Promise<void> {
    if (await this.confirmDelete(row.name, row.linked)) {
      await this.run(() => this.transport.deleteSkill(row.dir));
    }
    const host = this.host.nativeElement;
    focusAfterDelete(this.injector, host, "skills-delete", index, () =>
      // Drawn by the layout, outside this list.
      (host.closest(".ion-page") ?? host.ownerDocument).querySelector<HTMLElement>('input[type="search"]')
    );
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
      this.scan.set(await this.transport.scanSkillImports());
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
      const { results, rows } = await this.transport.importSkills(
        this.importMode(),
        selections
      );
      this.results.set(results);
      this.rows.set(rows);
      this.selected.set(new Set());
      this.scan.set(await this.transport.scanSkillImports());
    } catch (error) {
      this.importError.set(messageOf(error));
    } finally {
      this.importBusy.set(false);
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
