/**
 * @module harness-workspaces/ui/components/archived
 * @description The Archived conversations section of the settings.
 * @summary Lists the archived conversations of every workspace in one settings card for each
 * workspace, the most recent first, with title, last activity and Open, Restore and Delete. It
 * searches by title and filters by workspace. Delete all of a card and Delete all of everything
 * ask with the kit confirmation that says how many and that it cannot be undone; deleting shows
 * only while the workspace setting allows it. A bulk delete goes through the store, which checks
 * each id is still archived right before deleting it, continues after a conflict and reports how
 * many were deleted and left. The rules, the routes and the delete question are those of the
 * side menu: the section uses {@link DcfHarnessWorkspacesListStore} and its delete dialog.
 */
import {
  ChangeDetectionStrategy,
  Component,
  EnvironmentInjector,
  OnInit,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from "@angular/core";
import { Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfSelectComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  getNgxToast,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  harnessSettingsRowTheme,
  harnessSettingsRowsClass,
} from "@decaf-ts/harness-core/ui";
import { DcfHarnessWorkspacesDeleteDialogComponent } from "../delete-dialog/delete-dialog.component";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import type { IHarnessSessionListSession } from "../list/harness-session-list.model";
import type { IHarnessSessionRow } from "../list/harness-session-list.model";
import { workspacesArchivedTheme } from "./theme";
import type { IHarnessWorkspacesArchivedTheme } from "./theme";

/** Archived conversations of one workspace. */
interface IArchivedGroup {
  readonly key: string;
  readonly workspaceId: string | null;
  readonly title: string;
  readonly rows: readonly IHarnessSessionRow[];
}

/** Milliseconds of a session timestamp. */
function millis(value: number | string): number {
  if (typeof value === "number") return value;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** One archived session as the row the store's actions take. */
function rowOf(session: IHarnessSessionListSession): IHarnessSessionRow {
  const created = millis(session.createdAt);
  const updated = millis(session.updatedAt);
  return {
    sessionId: session.sessionId,
    title: session.title || session.sessionId,
    blank: !session.title,
    createdAt: created,
    updatedAt: updated,
    workspaceId: session.workspaceId,
    pinned: false,
    archived: true,
    unread: false,
    status: "idle",
    running: false,
    waiting: false,
    depth: 0,
    forked: false,
    conversationId: session.sessionId,
  };
}

/**
 * @description Archived conversations section (`ngx-decaf-harness-workspaces-archived`).
 * @class DcfHarnessWorkspacesArchivedComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-archived",
  standalone: true,
  providers: [DcfHarnessWorkspacesListStore],
  imports: [
    DcfButtonComponent,
    DcfInputFieldComponent,
    DcfSelectComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessWorkspacesDeleteDialogComponent,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./archived.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesArchivedComponent implements IDecafComponent, OnInit {
  /** Theme slots of the section. */
  readonly theme: IHarnessWorkspacesArchivedTheme = workspacesArchivedTheme;
  /** Theme of a row of the settings list. */
  protected readonly rowTheme = harnessSettingsRowTheme;
  /** Class of the list around the rows: no line after the last. */
  protected readonly rowsClass = harnessSettingsRowsClass;
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-workspaces-archived-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette. */
  readonly enableDarkMode = input(true);

  /** Outputs the store and its delete dialog expect. */
  readonly sessionSelected = output<{ sessionId: string; workspaceId?: string }>();
  readonly newSession = output<{ workspaceId?: string }>();
  readonly workspaceSelected = output<{ workspaceId?: string }>();
  readonly orchestrationClick = output<{ workspaceId: string }>();
  readonly refreshDone = output<void>();
  readonly sessionArchived = output<{ sessionId: string }>();
  readonly sessionUnarchived = output<{ sessionId: string }>();
  readonly sessionDeleted = output<{ sessionId: string }>();

  /** State and actions of the side menu, the one owner of the delete rule. */
  protected readonly store = inject(DcfHarnessWorkspacesListStore);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);

  private readonly scopeWorkspaceId = signal<string | null>(null);
  private readonly scopeWorkspaceOptions = signal<{ workspaceId: string; label: string; path?: string }[]>([]);
  private readonly scopeActiveSessionId = signal<string | null>(null);
  private readonly scopeSearchLimit = signal(50);
  private readonly scopeOrchestration = signal(false);
  private readonly scopeHeaderActions = signal(false);

  protected readonly search = signal("");
  protected readonly workspaceFilter = signal("all");
  protected readonly limits = signal<Readonly<Record<string, number>>>({});
  protected readonly busy = signal(false);

  /** Archived sessions, mapped to rows. */
  private readonly archived = computed<{ session: IHarnessSessionListSession; row: IHarnessSessionRow }[]>(() => {
    const archived = this.store.archivedSessionIds();
    return this.store
      .sessions()
      .filter((session) => archived.has(session.sessionId))
      .map((session) => ({ session, row: rowOf(session) }));
  });

  /** Workspace choices of the filter, from every archived conversation and not the filtered cards. */
  protected readonly workspaceOptions = computed(() => {
    const workspaces = this.store.workspaces();
    const titleOf = (workspaceId: string): string => {
      if (!workspaceId) return "harness.workspaces.archived.noWorkspace";
      return workspaces.find((entry) => entry.workspaceId === workspaceId)?.title ?? workspaceId;
    };
    const keys = new Map<string, string>();
    for (const { row } of this.archived()) {
      const key = row.workspaceId ?? "";
      if (!keys.has(key)) keys.set(key, titleOf(key));
    }
    return [
      { value: "all", text: "harness.workspaces.archived.allWorkspaces" },
      ...[...keys.entries()]
        .sort((left, right) => left[1].localeCompare(right[1]))
        .map(([value, text]) => ({ value, text })),
    ];
  });

  /** Archived conversations grouped by workspace, most recently archived first. */
  protected readonly groups = computed<IArchivedGroup[]>(() => {
    const term = this.search().trim().toLowerCase();
    const filter = this.workspaceFilter();
    const workspaces = this.store.workspaces();
    const titleOf = (workspaceId: string | undefined): string => {
      if (!workspaceId) return "harness.workspaces.archived.noWorkspace";
      return workspaces.find((entry) => entry.workspaceId === workspaceId)?.title ?? workspaceId;
    };
    const groups = new Map<string, { workspaceId: string | null; title: string; entries: { row: IHarnessSessionRow }[] }>();
    for (const entry of this.archived()) {
      if (term && !entry.row.title.toLowerCase().includes(term)) continue;
      const key = entry.row.workspaceId ?? "";
      if (filter !== "all" && filter !== key) continue;
      let group = groups.get(key);
      if (!group) {
        group = { workspaceId: entry.row.workspaceId ?? null, title: titleOf(entry.row.workspaceId), entries: [] };
        groups.set(key, group);
      }
      group.entries.push({ row: entry.row });
    }
    return [...groups.entries()]
      .map(([key, group]) => ({
        key,
        workspaceId: group.workspaceId,
        title: group.title,
        rows: [...group.entries]
          .sort((left, right) => right.row.updatedAt - left.row.updatedAt)
          .map(({ row }) => row),
      }))
      .sort((left, right) => {
        const leftLatest = left.rows[0]?.updatedAt ?? 0;
        const rightLatest = right.rows[0]?.updatedAt ?? 0;
        return rightLatest - leftLatest || left.title.localeCompare(right.title);
      });
  });

  /** Every archived conversation on screen, unfiltered, for Delete all of everything. */
  protected readonly total = computed(() => this.archived().length);

  constructor() {
    this.store.connect(
      {
        workspaceId: this.scopeWorkspaceId,
        workspaceOptions: this.scopeWorkspaceOptions,
        activeSessionId: this.scopeActiveSessionId,
        searchResultLimit: this.scopeSearchLimit,
        showOrchestration: this.scopeOrchestration,
        headerActions: this.scopeHeaderActions,
        uid: this.uid,
      },
      {
        sessionSelected: this.sessionSelected,
        newSession: this.newSession,
        workspaceSelected: this.workspaceSelected,
        orchestrationClick: this.orchestrationClick,
        refreshDone: this.refreshDone,
        sessionArchived: this.sessionArchived,
        sessionUnarchived: this.sessionUnarchived,
        sessionDeleted: this.sessionDeleted,
      }
    );
  }

  /** Reads the workspaces and sessions when the section opens. */
  ngOnInit(): void {
    this.store.refresh();
  }

  /** Applies the title search. */
  protected onSearch(event: unknown): void {
    this.search.set(String((event as { value?: unknown } | null)?.value ?? ""));
  }

  /** Applies the workspace filter. */
  protected onWorkspaceFilter(event: unknown): void {
    this.workspaceFilter.set(String((event as { value?: unknown } | null)?.value ?? "all"));
  }

  /** How many rows of a card are shown. */
  protected limitOf(group: IArchivedGroup): number {
    return this.limits()[group.key] ?? 50;
  }

  /** Shows 50 more rows of a card. */
  protected showMore(group: IArchivedGroup): void {
    this.limits.update((current) => ({ ...current, [group.key]: this.limitOf(group) + 50 }));
  }

  /** Opens the archived conversation in the Workspace page. */
  protected open(row: IHarnessSessionRow): void {
    if (!row.workspaceId) {
      void getNgxToast().error(this.translate.instant("harness.sessionsList.session.noWorkspace"));
      return;
    }
    void this.router.navigate(["/workspace", row.workspaceId], { queryParams: { sessionId: row.sessionId } });
  }

  /** Restores a conversation through the store of the side menu. */
  protected restore(row: IHarnessSessionRow): void {
    this.store.handleUnarchiveSession(row);
  }

  /** Asks for good delete of one conversation through the store's question. */
  protected remove(row: IHarnessSessionRow): void {
    if (!this.store.canDeleteConversations()) return;
    this.store.handleDeleteSession(row);
  }

  /** Asks before deleting every archived conversation of a card. */
  protected async deleteGroup(group: IArchivedGroup): Promise<void> {
    await this.removeMany(group.rows, group.title);
  }

  /** Asks before deleting every archived conversation. */
  async deleteEverything(): Promise<void> {
    const rows = this.archived().map(({ row }) => row);
    await this.removeMany(rows, null);
  }

  /** Opens the general settings where deleting for good is turned on. */
  protected openSettings(): void {
    void this.router.navigateByUrl("/settings/general");
  }

  /** ISO form of a timestamp, for the `datetime` of the date. */
  protected isoOf(value: number): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
  }

  /** Formats a timestamp. */
  protected dateOf(value: number): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(this.translate.currentLang || undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  }

  /** Confirms with the kit question, then deletes each listed conversation that is still archived. */
  private async removeMany(rows: readonly IHarnessSessionRow[], workspace: string | null): Promise<void> {
    if (!rows.length || this.busy() || !this.store.canDeleteConversations()) return;
    const count = rows.length;
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("harness.workspaces.archived.deleteConfirmTitle", { count }),
        message: this.translate.instant(
          "harness.workspaces.archived.deleteConfirmMessage",
          workspace ? { count, name: workspace } : { count }
        ),
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    const { role } = await modal.onDidDismiss();
    if (role !== "confirm") return;
    this.busy.set(true);
    const result = await this.store.deleteArchivedSessions(rows.map((row) => row.sessionId));
    this.busy.set(false);
    this.store.refresh();
    if (!result.left) this.limits.set({});
    const message = this.translate.instant("harness.workspaces.archived.deleteSummary", {
      deleted: result.deleted,
      left: result.left,
    });
    if (result.left > 0) void getNgxToast().error(message);
    else void getNgxToast().success(message);
  }
}
