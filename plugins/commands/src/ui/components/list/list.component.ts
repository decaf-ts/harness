/**
 * @module harness-commands/ui/components/list
 * @description The custom commands, in Settings > Commands.
 * @summary Lists the custom command files of the user or of one workspace,
 * with a switch on each, a form for the commands created here and the import
 * from Claude Code, Codex CLI and OpenCode into the user folder. The title and the actions stay over the card,
 * which holds only the rows.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  EnvironmentInjector,
  input,
  signal,
} from "@angular/core";
import type { OnInit } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCardTitleComponent,
  DcfCheckboxComponent,
  DcfEmptyStateComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent } from "@decaf-ts/harness-core/ui";
import { DcfHarnessModalComponent } from "@harness/ui";
import { validateName } from "../../../shared/names.js";
import type {
  CustomCommandError,
  CustomCommandHarness,
  CustomCommandHarnessScan,
  CustomCommandImportMode,
  CustomCommandImportResult,
  CustomCommandProject,
  CustomCommandRow,
  CustomCommandScope,
} from "../../../shared/types.js";
import { CustomCommandsRequestError } from "../../transport/client";
import { COMMANDS_TRANSPORT } from "../../transport/token";
import type { IHarnessCommandsListTheme } from "./theme";
import { harnessCommandsListTheme } from "./theme";

/** Value of the scope selectors: the user scope, or a workspace id. */
const USER = "user";

/** The open create/edit form. */
export interface ICommandForm {
  /** Set when editing a created command. */
  readonly id?: string;
  readonly scope: string;
  readonly name: string;
  readonly description: string;
  readonly argumentHint: string;
  readonly prompt: string;
}

/** The open import dialog. */
export interface ICommandImport {
  readonly mode: CustomCommandImportMode;
  readonly scan: readonly CustomCommandHarnessScan[];
  readonly selected: ReadonlySet<string>;
  readonly open: ReadonlySet<CustomCommandHarness>;
  readonly results?: readonly CustomCommandImportResult[];
  readonly busy: boolean;
  readonly error?: string;
}

/**
 * @description List of the custom commands (`ngx-decaf-harness-commands-list`)
 * @summary Talks to the server only through {@link COMMANDS_TRANSPORT}.
 * @class DcfHarnessCommandsListComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-commands-list",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCardTitleComponent,
    DcfCheckboxComponent,
    DcfEmptyStateComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    DcfHarnessModalComponent,
    DcfHarnessSettingsCardComponent,
  ],
  templateUrl: "./list.component.html",
  styleUrl: "./list.component.scss",
})
export class DcfHarnessCommandsListComponent implements OnInit {
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly transport = inject(COMMANDS_TRANSPORT);

  /** Unique id prefix of the form controls. */
  readonly uid = input("dcf-harness-commands-list");

  readonly theme: IHarnessCommandsListTheme = harnessCommandsListTheme;
  readonly userScope = USER;
  readonly modeOptions = [
    { value: "copy", text: "settings.commands.importModeCopy" },
    { value: "symlink", text: "settings.commands.importModeSymlink" },
  ];

  readonly projects = signal<readonly CustomCommandProject[]>([]);
  readonly scope = signal(USER);
  readonly rows = signal<readonly CustomCommandRow[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly search = signal("");
  readonly form = signal<ICommandForm | null>(null);
  readonly formErrors = signal<{
    name?: string;
    prompt?: string;
    general?: string;
  }>({});
  readonly importing = signal<ICommandImport | null>(null);

  /** Options of the scope selectors. */
  readonly scopeOptions = computed(() => [
    {
      value: USER,
      text: this.translate.instant("settings.commands.scopeUser"),
    },
    ...this.projects().map((project) => ({
      value: project.id,
      text: project.name,
    })),
  ]);
  /** Rows matching the search over name, description and argument hint. */
  readonly visible = computed(() => {
    const query = this.search().trim().toLowerCase();
    return this.rows().filter((row) =>
      `${row.name}\n${row.description}\n${row.argumentHint}`
        .toLowerCase()
        .includes(query)
    );
  });
  readonly importable = computed(() =>
    (this.importing()?.scan ?? []).flatMap((harness) =>
      harness.candidates
        .filter((candidate) => candidate.importable)
        .map((candidate) => candidate.path)
    )
  );

  ngOnInit(): void {
    void this.load();
  }

  /** Reads the workspaces and the rows of the selected scope. */
  async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    const scope = this.scope();
    try {
      this.projects.set(await this.transport.projects());
      const list = await this.transport.list(
        this.kind(scope),
        this.project(scope)
      );
      if (scope === this.scope()) this.rows.set(list.commands);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  setScope(event: unknown): void {
    const scope = this.valueOf(event);
    if (!scope || scope === this.scope()) return;
    this.scope.set(scope);
    this.rows.set([]);
    void this.load();
  }

  /** Name of a scope value. */
  scopeName(scope: string): string {
    return (
      this.scopeOptions().find((option) => option.value === scope)?.text ?? scope
    );
  }

  /** Translation key of the badge telling where a row comes from. */
  originKey(row: CustomCommandRow): string {
    return row.harness
      ? `settings.commands.harness.${row.harness}`
      : `settings.commands.scope.${row.scope}`;
  }

  async toggle(row: CustomCommandRow): Promise<void> {
    // no spinner: only the rows are replaced, so the list does not blink
    const scope = this.scope();
    try {
      await this.transport.toggle({ id: row.id, enabled: !row.enabled });
      const list = await this.transport.list(
        this.kind(scope),
        this.project(scope)
      );
      if (scope === this.scope()) this.rows.set(list.commands);
    } catch {
      this.failed.set(true);
    }
  }

  openNew(): void {
    this.formErrors.set({});
    this.form.set({
      scope: this.scope(),
      name: "",
      description: "",
      argumentHint: "",
      prompt: "",
    });
  }

  async openEdit(row: CustomCommandRow): Promise<void> {
    this.formErrors.set({});
    const scope = this.scope();
    try {
      const detail = await this.transport.get(row.id);
      this.form.set({ ...detail, scope });
    } catch {
      this.failed.set(true);
    }
  }

  patchForm(patch: Partial<ICommandForm>): void {
    this.form.update((form) => (form ? { ...form, ...patch } : form));
  }

  async save(): Promise<void> {
    const form = this.form();
    if (!form) return;
    const errors = {
      ...(!form.id && !validateName(form.name)
        ? { name: "settings.commands.errors.invalidName" }
        : {}),
      ...(!form.prompt.trim()
        ? { prompt: "settings.commands.errors.emptyPrompt" }
        : {}),
    };
    this.formErrors.set(errors);
    if (Object.keys(errors).length) return;
    const fields = {
      description: form.description,
      argumentHint: form.argumentHint,
      prompt: form.prompt,
    };
    try {
      if (form.id) {
        await this.transport.update({ ...fields, id: form.id });
      } else {
        await this.transport.create({
          ...fields,
          project: this.project(form.scope),
          scope: this.kind(form.scope),
          name: form.name,
        });
      }
      this.form.set(null);
      await this.load();
    } catch (error) {
      this.formErrors.set({ general: this.messageOf(error) });
    }
  }

  /** Asks in the library dialog, then deletes the command of the open form. */
  async remove(): Promise<void> {
    const form = this.form();
    if (!form?.id) return;
    try {
      if (!(await this.confirmDelete())) return;
      await this.transport.delete(form.id);
      this.form.set(null);
      await this.load();
    } catch (error) {
      this.formErrors.set({ general: this.messageOf(error) });
    }
  }

  /** The library confirmation of a delete; true when the user confirms. */
  async confirmDelete(): Promise<boolean> {
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("settings.commands.delete"),
        message: this.translate.instant("settings.commands.deleteConfirm"),
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    return (await modal.onDidDismiss()).role === "confirm";
  }

  openImport(): void {
    this.importing.set({
      mode: "copy",
      scan: [],
      selected: new Set(),
      open: new Set(),
      busy: false,
    });
    void this.rescan();
  }

  patchImport(patch: Partial<ICommandImport>): void {
    this.importing.update((state) => (state ? { ...state, ...patch } : state));
  }

  async rescan(): Promise<void> {
    this.patchImport({
      scan: [],
      selected: new Set(),
      results: undefined,
      error: undefined,
      busy: true,
    });
    try {
      this.patchImport({ scan: await this.transport.scan() });
    } catch (error) {
      this.patchImport({ error: this.messageOf(error) });
    } finally {
      this.patchImport({ busy: false });
    }
  }

  select(path: string): void {
    const selected = new Set(this.importing()?.selected);
    if (!selected.delete(path)) selected.add(path);
    this.patchImport({ selected });
  }

  selectAll(): void {
    const all = this.importable();
    const none = this.importing()?.selected.size === all.length;
    this.patchImport({ selected: new Set(none ? [] : all) });
  }

  toggleGroup(id: CustomCommandHarness): void {
    const open = new Set(this.importing()?.open);
    if (!open.delete(id)) open.add(id);
    this.patchImport({ open });
  }

  countImportable(harness: CustomCommandHarnessScan): number {
    return harness.candidates.filter((candidate) => candidate.importable).length;
  }

  countResults(status: CustomCommandImportResult["status"]): number {
    return (this.importing()?.results ?? []).filter(
      (result) => result.status === status
    ).length;
  }

  failures(): CustomCommandImportResult[] {
    return (this.importing()?.results ?? []).filter(
      (result) => result.status === "failed"
    );
  }

  async runImport(): Promise<void> {
    const state = this.importing();
    if (!state || !state.selected.size || state.busy) return;
    this.patchImport({ busy: true, error: undefined });
    try {
      const results = await this.transport.import({
        paths: [...state.selected],
        mode: state.mode,
      });
      this.patchImport({ results });
      await this.load();
    } catch (error) {
      this.patchImport({ error: this.messageOf(error) });
    } finally {
      this.patchImport({ busy: false });
    }
  }

  /** Translated text of a server failure. */
  errorText(error: CustomCommandError): string {
    const key = `settings.commands.errors.${error.code}`;
    const text = this.translate.instant(key, error.params);
    return text === key
      ? this.translate.instant("settings.commands.errors.operationFailed")
      : text;
  }

  valueOf(event: unknown): string {
    const value =
      event && typeof event === "object" && "value" in event
        ? event.value
        : event;
    return String(value ?? "");
  }

  private messageOf(error: unknown): string {
    return this.errorText(
      error instanceof CustomCommandsRequestError
        ? error.detail
        : { code: "operationFailed", params: {} }
    );
  }

  private kind(scope: string): CustomCommandScope {
    return scope === USER ? "global" : "project";
  }

  private project(scope: string): string | undefined {
    return scope === USER ? undefined : scope;
  }
}
