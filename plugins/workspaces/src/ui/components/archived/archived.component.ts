/**
 * @module harness-workspaces/ui/components/archived
 * @description The Archived conversations section of the settings.
 * @summary One settings card for each workspace that has an archived conversation. Its first row is a button with the
 * name and the total, and opens its conversations: the first 10, "Show more", and from there the scroll. A search or a
 * chosen workspace shows its groups open. Each conversation has its last activity and a menu with Open, Restore and
 * Delete. What is read is of {@link DcfHarnessArchivedStore}; the title, Delete all, Refresh, the settings and the filter
 * line are in `ArchivedLayoutModel`. The rules, the routes and the delete question are those of the side menu.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  Injector,
  afterEveryRender,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfIconComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  getNgxToast,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { SESSION_NO_WORKSPACE, type ArchivedGroup } from "@decaf-ts/harness/shared";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  harnessSettingsCardsClass,
  harnessSettingsRowButtonClass,
  harnessSettingsRowTheme,
  harnessSettingsRowsClass,
  nameRefreshButton,
  nameSettingsSearch,
} from "@decaf-ts/harness-core/ui";
import { HarnessInViewDirective, harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMenuComponent, type IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import { DcfHarnessWorkspacesDeleteDialogComponent } from "../delete-dialog/delete-dialog.component";
import { ArchivedSectionHandler } from "../../handlers/archived-section.handler";
import { ARCHIVED_ALL, DcfHarnessArchivedStore, archivedRowOf } from "../../services/archived.store";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import type { IHarnessSessionRow } from "../list/harness-session-list.model";
import { workspacesArchivedTheme } from "./theme";
import type { IHarnessWorkspacesArchivedTheme } from "./theme";

/**
 * @description Archived conversations section (`ngx-decaf-harness-workspaces-archived`).
 * @class DcfHarnessWorkspacesArchivedComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-archived",
  standalone: true,
  // The delete window asks for the store of the list it belongs to: here it is the paged one.
  providers: [
    DcfHarnessArchivedStore,
    { provide: DcfHarnessWorkspacesListStore, useExisting: DcfHarnessArchivedStore },
  ],
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfIconComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    DcfHarnessMenuComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
    HarnessInViewDirective,
    DcfHarnessWorkspacesDeleteDialogComponent,
  ],
  templateUrl: "./archived.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesArchivedComponent implements IDecafComponent {
  /** Theme slots of the section. */
  readonly theme: IHarnessWorkspacesArchivedTheme = workspacesArchivedTheme;
  /** Class of the column of cards: one card for each workspace. */
  protected readonly cardsClass = harnessSettingsCardsClass;
  /** Class of the list around the rows: no line after the last. */
  protected readonly rowsClass = harnessSettingsRowsClass;
  /** Theme of a row of the list: text on the left, controls on the right. */
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;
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

  /** The groups, the rows read and the filter, which the filter line of the layout writes. */
  readonly store = inject(DcfHarnessArchivedStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly environment = inject(EnvironmentInjector);
  private readonly injector = inject(Injector);

  protected readonly rowOf = archivedRowOf;
  protected readonly menuFor = signal<string | null>(null);
  protected readonly busy = signal(false);
  /** Whether Delete all has something to delete now. */
  readonly canDeleteAll = computed(
    () => this.store.canDeleteConversations() && !this.busy() && this.store.archivedGroups().length > 0
  );
  /** Choices of the workspace filter: every workspace with an archived conversation, read or not. */
  readonly workspaceOptions = computed(() => [
    { value: ARCHIVED_ALL, text: this.translate.instant("harness.workspaces.archived.allWorkspaces") as string },
    ...this.store
      .archivedGroups()
      .map((group) => ({ value: group.workspace, text: this.nameOf(group) }))
      .sort((left, right) => left.text.localeCompare(right.text)),
  ]);

  constructor() {
    const none = signal<string | null>(null);
    this.store.connect(
      {
        workspaceId: none,
        workspaceOptions: signal([]),
        activeSessionId: none,
        searchResultLimit: signal(0),
        showOrchestration: signal(false),
        headerActions: signal(false),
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
    this.store.setRowNeighbor((sessionId) => this.store.neighborOf(sessionId));
    ArchivedSectionHandler.list.set(this);
    inject(DestroyRef).onDestroy(() => ArchivedSectionHandler.list.update((list) => (list === this ? undefined : list)));
    effect(() => ArchivedSectionHandler.deleteButton()?.disabled.set(!this.canDeleteAll()));
    effect(() => {
      const request = this.store.rowFocus();
      if (request) untracked(() => this.focusAfterRender(request.nextSessionId));
    });
    const refreshLabel = toSignal(this.translate.stream("harness.workspaces.archived.refresh"), { initialValue: "" });
    const searchLabel = toSignal(this.translate.stream("harness.workspaces.archived.search"), { initialValue: "" });
    afterEveryRender(() => {
      nameRefreshButton(this.host.nativeElement, refreshLabel());
      nameSettingsSearch(this.host.nativeElement, searchLabel());
    });
  }

  /** Name of a workspace, the text for none, or the id of one that is not registered any more. */
  protected nameOf({ workspace, title }: Pick<ArchivedGroup, "workspace" | "title">): string {
    if (workspace === SESSION_NO_WORKSPACE)
      return this.translate.instant("harness.workspaces.archived.noWorkspace") as string;
    return title ?? workspace;
  }

  /** Shows more of a group; the button leaves, so the focus goes to the last row there was. */
  protected showMore({ workspace }: ArchivedGroup): void {
    const pages = this.store.pagesOf(workspace);
    const last = pages.rows().at(-1)?.sessionId ?? null;
    pages.showMore();
    this.focusAfterRender(last);
  }

  /** Opens or closes the menu of a row. */
  protected toggleMenu(row: IHarnessSessionRow): void {
    this.menuFor.update((current) => (current === row.sessionId ? null : row.sessionId));
  }

  /** Rows of the menu of a conversation. */
  protected menuItems(): readonly IHarnessMenuItem[] {
    return [
      { id: "open", icon: "message", label: "harness.workspaces.archived.open" },
      { id: "restore", icon: "arrow-back-up", label: "harness.workspaces.archived.restore" },
      ...(this.store.canDeleteConversations()
        ? [{ id: "delete", icon: "trash", label: "harness.workspaces.archived.delete", danger: true, separatorBefore: true }]
        : []),
    ];
  }

  /** Runs the chosen row of the menu. */
  protected runMenu(row: IHarnessSessionRow, { id }: IHarnessMenuItem): void {
    this.menuFor.set(null);
    if (id === "open") this.open(row);
    else if (id === "restore") this.store.handleUnarchiveSession(row);
    else if (id === "delete") this.store.handleDeleteSession(row);
  }

  /** Opens the archived conversation in the Workspace page. */
  private open(row: IHarnessSessionRow): void {
    if (!row.workspaceId) {
      void getNgxToast().error(this.translate.instant("harness.sessionsList.session.noWorkspace"));
      return;
    }
    void this.router.navigate(["/workspace", row.workspaceId], { queryParams: { sessionId: row.sessionId } });
  }

  /** ISO form of a timestamp, for the `datetime` of the date. */
  protected isoOf(value: number): string {
    return new Date(value).toISOString();
  }

  /** Formats a timestamp. */
  protected dateOf(value: number): string {
    return new Intl.DateTimeFormat(this.translate.currentLang || undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  }

  /**
   * @description Asks, and then deletes every archived conversation of the chosen workspace
   * @summary Also the ones no page has read: the server gives their ids. The search never narrows it.
   * @return {Promise<void>} resolves when the question was refused or the conversations were deleted.
   */
  async deleteAll(): Promise<void> {
    if (!this.canDeleteAll()) return;
    this.busy.set(true);
    try {
      const workspace = this.store.workspace();
      const ids = await this.store.idsToDelete();
      if (!ids.length || !(await this.confirmed(ids.length, workspace))) return;
      const result = await this.store.deleteArchivedSessions(ids);
      const message = this.translate.instant("harness.workspaces.archived.deleteSummary", result);
      if (result.left) void getNgxToast().error(message);
      else void getNgxToast().success(message);
      this.store.refresh();
    } catch (error: unknown) {
      void getNgxToast().error(harnessErrorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  /** The kit question, with the real number and, for one workspace, its name. */
  private async confirmed(count: number, workspace: string): Promise<boolean> {
    const one = this.store.archivedGroups().find((group) => group.workspace === workspace);
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("harness.workspaces.archived.deleteConfirmTitle", { count }),
        message: this.translate.instant(
          `harness.workspaces.archived.${one ? "deleteConfirmMessageOf" : "deleteConfirmMessage"}`,
          one ? { count, name: this.nameOf(one) } : { count }
        ),
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.environment
    );
    await modal.present();
    return (await modal.onDidDismiss()).role === "confirm";
  }

  /** Gives the focus to the menu button of a row, or to the first group, only when what had it went away. */
  private focusAfterRender(sessionId: string | null): void {
    afterNextRender(
      () => {
        const active = document.activeElement;
        if (active && active !== document.body) return;
        const host = this.host.nativeElement;
        const row = [...host.querySelectorAll<HTMLElement>('[data-testid="archived-row"]')].find(
          ({ dataset }) => dataset["sessionId"] === sessionId
        );
        const target =
          row?.querySelector<HTMLElement>('[data-testid="archived-menu-button"] button') ??
          host.querySelector<HTMLElement>('[data-testid="archived-toggle"] button');
        target?.focus();
      },
      { injector: this.injector }
    );
  }
}
