/**
 * @module harness-commands/ui/services/state.service
 * @description State of the custom commands settings, shared by the parts of the layout.
 */
import { Injectable, computed, inject, signal } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { USER_SCOPE, type CommandForm } from "../../shared/models/CommandForm.js";
import { validateName } from "../../shared/names.js";
import type {
  CustomCommandError,
  CustomCommandHarness,
  CustomCommandHarnessScan,
  CustomCommandImportMode,
  CustomCommandImportResult,
  CustomCommandProject,
  CustomCommandRow,
  CustomCommandScope,
  CustomCommandSource,
} from "../../shared/types.js";
import { CustomCommandsRequestError } from "../transport/client";
import { COMMANDS_TRANSPORT } from "../transport/token";

/** Fields of the form. */
export type CommandValues = Pick<CommandForm, "name" | "scope" | "description" | "argumentHint" | "prompt">;

/** The open create or edit form; `id` is set when a created command is edited. */
export type OpenForm = Required<CommandValues> & { readonly id?: string };

/** Problems of a save: translation keys of the fields, and the translated text of a refused request. */
export interface FormErrors {
  readonly name?: string;
  readonly prompt?: string;
  readonly general?: string;
}

/** The open import window. */
export interface OpenImport {
  readonly mode: CustomCommandImportMode;
  readonly scan: readonly CustomCommandHarnessScan[];
  readonly selected: ReadonlySet<string>;
  readonly open: ReadonlySet<CustomCommandHarness>;
  readonly results?: readonly CustomCommandImportResult[];
  readonly busy: boolean;
  readonly error?: string;
}

const kindOf = (scope: string): CustomCommandScope => (scope === USER_SCOPE ? "global" : "project");
const projectOf = (scope: string): string | undefined => (scope === USER_SCOPE ? undefined : scope);

/**
 * @description State of the custom commands settings
 * @summary In the root injector, as the settings page draws the section outside the one of the plugin; `start` clears
 * what the last visit left.
 * @class DcfHarnessCommandsService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessCommandsService {
  private readonly transport = inject(COMMANDS_TRANSPORT);
  private readonly translate = inject(TranslateService);
  /** The last load: an older one still in flight changes nothing. */
  private turn = 0;

  readonly projects = signal<readonly CustomCommandProject[]>([]);
  readonly scope = signal(USER_SCOPE);
  readonly rows = signal<readonly CustomCommandRow[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly search = signal("");
  readonly form = signal<OpenForm | null>(null);
  readonly formErrors = signal<FormErrors>({});
  readonly importing = signal<OpenImport | null>(null);
  /** The open preview. */
  readonly preview = signal<(CustomCommandSource & { readonly name: string }) | null>(null);
  /** Translated failure of an action on a row. */
  readonly actionError = signal("");

  /** Options of the scope selectors. */
  readonly scopeOptions = computed(() => [
    { value: USER_SCOPE, text: this.translate.instant("settings.commands.scopeUser") as string },
    ...this.projects().map(({ id, name }) => ({ value: id, text: name })),
  ]);
  /** Rows matching the search over name, description and argument hint. */
  readonly visible = computed(() => {
    const query = this.search().trim().toLowerCase();
    return this.rows().filter((row) =>
      `${row.name}\n${row.description}\n${row.argumentHint}`.toLowerCase().includes(query)
    );
  });
  /** Paths the import window offers. */
  readonly importable = computed(() =>
    (this.importing()?.scan ?? []).flatMap(({ candidates }) =>
      candidates.filter(({ importable }) => importable).map(({ path }) => path)
    )
  );

  /** A new visit of the section. */
  start(): Promise<void> {
    this.scope.set(USER_SCOPE);
    this.search.set("");
    this.rows.set([]);
    this.form.set(null);
    this.importing.set(null);
    this.preview.set(null);
    this.actionError.set("");
    return this.load();
  }

  /** Reads the workspaces and the rows of the selected scope; `quiet` keeps the rows on screen meanwhile. */
  async load(quiet = false): Promise<void> {
    const turn = ++this.turn;
    if (!quiet) this.loading.set(true);
    this.failed.set(false);
    try {
      const projects = await this.transport.projects();
      if (turn !== this.turn) return;
      this.projects.set(projects);
      const rows = await this.list();
      if (turn === this.turn) this.rows.set(rows);
    } catch {
      if (turn === this.turn) this.failed.set(true);
    } finally {
      if (turn === this.turn) this.loading.set(false);
    }
  }

  setScope(scope: string): void {
    if (!scope || scope === this.scope()) return;
    this.scope.set(scope);
    this.rows.set([]);
    void this.load();
  }

  /** Name of a scope value. */
  scopeName(scope: string): string {
    return this.scopeOptions().find(({ value }) => value === scope)?.text ?? scope;
  }

  /** Switches a command; no spinner: only the rows are replaced, so the list does not blink. */
  async toggle(row: CustomCommandRow): Promise<void> {
    const scope = this.scope();
    try {
      await this.transport.toggle({ id: row.id, enabled: !row.enabled });
      const rows = await this.list();
      if (scope === this.scope()) this.rows.set(rows);
    } catch {
      this.failed.set(true);
    }
  }

  openNew(): void {
    this.formErrors.set({});
    this.form.set({ scope: this.scope(), name: "", description: "", argumentHint: "", prompt: "" });
  }

  async openEdit(row: CustomCommandRow): Promise<void> {
    this.formErrors.set({});
    const scope = this.scope();
    try {
      this.form.set({ ...(await this.transport.get(row.id)), scope });
    } catch {
      this.failed.set(true);
    }
  }

  /**
   * @description Creates or edits the command of the open form
   * @param {Partial<CommandValues>} typed - what the form holds; what it does not draw keeps its value.
   * @return {Promise<void>} the form closes when it was saved, else `formErrors` says why.
   */
  async save(typed: Partial<CommandValues>): Promise<void> {
    const open = this.form();
    if (!open) return;
    const values = { ...open, ...typed };
    const prompt = values.prompt ?? "";
    const errors: FormErrors = {
      ...(!open.id && !validateName(values.name ?? "") ? { name: "settings.commands.errors.invalidName" } : {}),
      ...(!prompt.trim() ? { prompt: "settings.commands.errors.emptyPrompt" } : {}),
    };
    this.formErrors.set(errors);
    if (Object.keys(errors).length) return;
    const fields = {
      description: values.description ?? "",
      argumentHint: values.argumentHint ?? "",
      prompt,
    };
    try {
      if (open.id) await this.transport.update({ ...fields, id: open.id });
      else {
        const scope = values.scope || USER_SCOPE;
        await this.transport.create({
          ...fields,
          project: projectOf(scope),
          scope: kindOf(scope),
          name: values.name,
        });
      }
      this.form.set(null);
      await this.load();
    } catch (error) {
      this.formErrors.set({ general: this.messageOf(error) });
    }
  }

  /** Reads the file of a row and opens the preview. */
  async openPreview(row: CustomCommandRow): Promise<void> {
    this.actionError.set("");
    try {
      this.preview.set({ ...(await this.transport.source(row.id)), name: row.name });
    } catch (error) {
      this.actionError.set(this.messageOf(error));
    }
  }

  /** Deletes the command of a row, once the user accepted it. */
  async removeRow(row: CustomCommandRow, confirm: () => Promise<boolean>): Promise<void> {
    this.actionError.set("");
    try {
      if (!(await confirm())) return;
      await this.transport.delete(row.id);
      // The list stays, and with it the focus and the pages loaded.
      await this.load(true);
    } catch (error) {
      this.actionError.set(this.messageOf(error));
    }
  }

  /** Deletes the command of the open form, once the user accepted it. */
  async remove(confirm: () => Promise<boolean>): Promise<void> {
    const id = this.form()?.id;
    if (!id) return;
    try {
      if (!(await confirm())) return;
      await this.transport.delete(id);
      this.form.set(null);
      await this.load();
    } catch (error) {
      this.formErrors.set({ general: this.messageOf(error) });
    }
  }

  openImport(): void {
    this.importing.set({ mode: "copy", scan: [], selected: new Set(), open: new Set(), busy: false });
    void this.rescan();
  }

  patchImport(patch: Partial<OpenImport>): void {
    this.importing.update((state) => (state ? { ...state, ...patch } : state));
  }

  async rescan(): Promise<void> {
    this.patchImport({ scan: [], selected: new Set(), results: undefined, error: undefined, busy: true });
    try {
      this.patchImport({ scan: await this.transport.scan() });
    } catch (error) {
      this.patchImport({ error: this.messageOf(error) });
    } finally {
      this.patchImport({ busy: false });
    }
  }

  async runImport(): Promise<void> {
    const state = this.importing();
    if (!state || !state.selected.size || state.busy) return;
    this.patchImport({ busy: true, error: undefined });
    try {
      this.patchImport({
        results: await this.transport.import({ paths: [...state.selected], mode: state.mode }),
      });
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
    return text === key ? this.translate.instant("settings.commands.errors.operationFailed") : text;
  }

  private async list(): Promise<readonly CustomCommandRow[]> {
    const scope = this.scope();
    return (await this.transport.list(kindOf(scope), projectOf(scope))).commands;
  }

  private messageOf(error: unknown): string {
    return this.errorText(
      error instanceof CustomCommandsRequestError ? error.detail : { code: "operationFailed", params: {} }
    );
  }
}
