/**
 * @module harness-board/ui/services/columns.service
 * @description State of the board columns settings, shared by the layout and the rows of the screen.
 */
import { Injectable, computed, inject, signal } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { firstValueFrom } from "rxjs";
import {
  HarnessUiApi,
  TASK_STATUSES,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import type {
  BoardColumn,
  ProjectView,
} from "@decaf-ts/harness-core/ui/common";
import type { BoardSourceDescriptor } from "@decaf-ts/harness-core/ui/common";
import type { BoardColumnOption } from "../../shared/models/BoardColumnForm.js";

/** Fields of the open window. */
export interface OpenColumnForm {
  /** Set when a column is edited; absent when one is created. */
  readonly id?: string;
  /** Revision the column was read with; sent as `expectedRevision` on every change. */
  readonly revision?: number;
  readonly title: string;
  readonly status: string;
  readonly source: string;
}

/** What the form draws. */
export type ColumnValues = Pick<OpenColumnForm, "title" | "status" | "source">;

/** Problems of a save: the translation key of a field or the translated reason of a refusal. */
export interface ColumnFormErrors {
  readonly title?: string;
  readonly general?: string;
}

function statusOf(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : undefined;
}

/**
 * @description State of the board columns settings
 * @summary In the root injector, as the settings page draws the section outside the one of the plugin.
 * Every change reads the list again; a `409` reads it again and says why.
 * @class DcfHarnessBoardColumnsService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessBoardColumnsService {
  private readonly api = inject(HarnessUiApi);
  private readonly translate = inject(TranslateService);
  /** The last load: an older one still in flight changes nothing. */
  private turn = 0;

  readonly projects = signal<readonly ProjectView[]>([]);
  readonly sources = signal<readonly BoardSourceDescriptor[]>([]);
  /** Project id whose columns are shown; empty is all projects. */
  readonly scope = signal("");
  readonly rows = signal<readonly BoardColumn[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  /** Translated failure of an action on a row, shown over the list. */
  readonly actionError = signal("");
  readonly form = signal<OpenColumnForm | null>(null);
  readonly formErrors = signal<ColumnFormErrors>({});

  /** Options of the scope selector: all projects, then each project. */
  readonly scopeOptions = computed<BoardColumnOption[]>(() => [
    { value: "", text: this.translate.instant("harness.board.settings.allProjects") },
    ...this.projects().map(({ id, name }) => ({ value: id, text: name })),
  ]);

  /** Options of the status selector: the seven statuses with their names. */
  readonly statusOptions = computed<BoardColumnOption[]>(() =>
    TASK_STATUSES.map((status) => ({
      value: status,
      text: this.translate.instant(`harness.board.status.${status}`),
    }))
  );

  /** Options of the source selector: any, local, each source the server answers, and the column's own if unknown. */
  readonly sourceOptions = computed<BoardColumnOption[]>(() => {
    const options: BoardColumnOption[] = [
      { value: "", text: this.translate.instant("harness.board.settings.anySource") },
      { value: "local", text: this.translate.instant("harness.board.source.local") },
    ];
    const seen = new Set(options.map(({ value }) => value));
    for (const source of this.sources()) {
      if (seen.has(source.id)) continue;
      seen.add(source.id);
      options.push({ value: source.id, text: source.title });
    }
    const current = this.form()?.source;
    if (current && !seen.has(current)) options.push({ value: current, text: current });
    return options;
  });

  /**
   * @description First read of a visit of the section
   * @param {string} [projectId] - project picked by the address; empty is all projects.
   * @param {string | null} [editId] - column the address names, whose window opens once the rows are read.
   * @return {Promise<void>}
   */
  async start(projectId = "", editId: string | null = null): Promise<void> {
    this.scope.set(projectId);
    this.actionError.set("");
    this.form.set(null);
    this.formErrors.set({});
    await this.load();
    if (!editId) return;
    const row = this.rows().find((column) => column.id === editId);
    if (row) this.openEdit(row);
  }

  /**
   * @description Reads the projects, the sources and the columns of the selected scope
   * @param {boolean} [quiet] - keeps the rows on screen meanwhile.
   * @return {Promise<void>}
   */
  async load(quiet = false): Promise<void> {
    const turn = ++this.turn;
    if (!quiet) this.loading.set(true);
    this.failed.set(false);
    try {
      const projectId = this.scope() || undefined;
      const [projects, sources, columns] = await Promise.all([
        firstValueFrom(this.api.projects()),
        firstValueFrom(this.api.boardSources()),
        firstValueFrom(this.api.boardColumns(projectId)),
      ]);
      if (turn !== this.turn) return;
      this.projects.set(projects ?? []);
      this.sources.set(sources ?? []);
      this.rows.set(columns ?? []);
    } catch {
      if (turn === this.turn) this.failed.set(true);
    } finally {
      if (turn === this.turn) this.loading.set(false);
    }
  }

  /**
   * @description Changes the project whose columns are shown
   * @param {string} scope - project id, or empty for all projects.
   * @return {void}
   */
  setScope(scope: string): void {
    if (scope === this.scope()) return;
    this.scope.set(scope);
    this.rows.set([]);
    void this.load();
  }

  /** Opens the window with a blank new column. */
  openNew(): void {
    this.formErrors.set({});
    this.form.set({ title: "", status: TASK_STATUSES[0] ?? "backlog", source: "" });
  }

  /**
   * @description Opens the window with the fields of a column.
   * @param {BoardColumn} row - the column to edit.
   * @return {void}
   */
  openEdit(row: BoardColumn): void {
    this.formErrors.set({});
    this.form.set({
      id: row.id,
      revision: row.revision ?? 0,
      title: row.title,
      status: row.status,
      source: row.sourceId ?? "",
    });
  }

  /** Closes the window without saving. */
  closeForm(): void {
    this.form.set(null);
    this.formErrors.set({});
  }

  /**
   * @description Creates or edits the column of the open window
   * @summary A refused save keeps the window and its text and shows the reason; a `409` reads the list again.
   * @param {Partial<ColumnValues>} typed - what the form holds; what it does not draw keeps its value.
   * @return {Promise<void>}
   */
  async save(typed: Partial<ColumnValues>): Promise<void> {
    const open = this.form();
    if (!open) return;
    const values = { ...open, ...typed };
    const title = (values.title ?? "").trim();
    const source = (values.source ?? "").trim();
    const projectId = this.scope() || undefined;
    try {
      if (open.id) {
        await firstValueFrom(
          this.api.changeBoardColumn(open.id, {
            ...(projectId ? { projectId } : {}),
            title,
            source: source || null,
            expectedRevision: open.revision ?? 0,
          })
        );
      } else {
        await firstValueFrom(
          this.api.createBoardColumn({
            ...(projectId ? { projectId } : {}),
            title,
            status: (values.status || TASK_STATUSES[0]) as BoardColumn["status"],
            ...(source ? { source } : {}),
          })
        );
      }
      this.form.set(null);
      this.formErrors.set({});
      await this.load(true);
    } catch (error) {
      this.formErrors.set({ general: harnessErrorMessage(error) });
      if (statusOf(error) === 409) await this.load(true);
    }
  }

  /**
   * @description Shows or hides a column
   * @param {BoardColumn} row - the column whose visibility flips.
   * @return {Promise<void>}
   */
  async toggle(row: BoardColumn): Promise<void> {
    this.actionError.set("");
    const hidden = row.hidden !== true;
    try {
      await firstValueFrom(
        this.api.changeBoardColumn(row.id, {
          ...(this.scope() ? { projectId: this.scope() } : {}),
          hidden,
          expectedRevision: row.revision ?? 0,
        })
      );
      await this.load(true);
    } catch (error) {
      this.actionError.set(harnessErrorMessage(error));
      if (statusOf(error) === 409) await this.load(true);
    }
  }

  /**
   * @description Moves a column one place up or down among the visible ones
   * @summary Sends the whole new list of visible ids to `orderBoardColumns`.
   * @param {BoardColumn} row - the column to move.
   * @param {-1 | 1} direction - up or down.
   * @return {Promise<void>}
   */
  async move(row: BoardColumn, direction: -1 | 1): Promise<void> {
    this.actionError.set("");
    const visible = this.rows().filter((column) => column.hidden !== true);
    const index = visible.findIndex((column) => column.id === row.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= visible.length) return;
    const ids = visible.map((column) => column.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    try {
      await firstValueFrom(
        this.api.orderBoardColumns({
          ...(this.scope() ? { projectId: this.scope() } : {}),
          ids,
        })
      );
      await this.load(true);
    } catch (error) {
      this.actionError.set(harnessErrorMessage(error));
    }
  }

  /**
   * @description Deletes a column of a person or resets a base or plugin column
   * @summary A person column asks first through `confirm`; a reset needs no question.
   * @param {BoardColumn} row - the column to remove or reset.
   * @param {function(): Promise<boolean>} [confirm] - asks before deleting a person column.
   * @return {Promise<void>}
   */
  async remove(row: BoardColumn, confirm?: () => Promise<boolean>): Promise<void> {
    this.actionError.set("");
    try {
      if (row.origin === "person" && confirm && !(await confirm())) return;
      await firstValueFrom(this.api.removeBoardColumn(row.id, this.scope() || null));
      await this.load(true);
    } catch (error) {
      this.actionError.set(harnessErrorMessage(error));
      if (statusOf(error) === 409) await this.load(true);
    }
  }

  /**
   * @description Name of a project of the list, or its id when unknown.
   * @param {string} id - project id.
   * @return {string} the project name.
   */
  projectName(id: string): string {
    return this.projects().find((project) => project.id === id)?.name ?? id;
  }

  /**
   * @description Title of a source of a column, or its id when the server did not answer it.
   * @param {string} id - source id.
   * @return {string} the source title.
   */
  sourceTitle(id: string): string {
    if (id === "local") return this.translate.instant("harness.board.source.local");
    return this.sources().find((source) => source.id === id)?.title ?? id;
  }
}
