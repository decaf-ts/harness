/**
 * @module harness-workspaces/ui/components/projects
 * @description The Projects section of the settings: the registered workspaces.
 * @summary Lists the registered workspaces in a settings card, each row a settings item named by the title with the
 * whole folder as help text and as its title, and the branch, conversation numbers and last activity under it, and a
 * menu with Open, New conversation, Rename, Open in, Copy path and Remove from the list. The title, the Refresh and
 * New workspace buttons and the filter line (order select, count and search) live in the `ProjectsLayoutModel`; the
 * heading opens the dialog that already exists. The numbers come from the baseline of the workspace registry
 * (`sessionIds` and `archivedSessionIds`); no route asks them row by row.
 */
import { SlicePipe } from "@angular/common";
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, EnvironmentInjector, OnInit, afterEveryRender, computed, inject, input, model, signal } from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  getNgxToast,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HarnessUiApi,
  harnessErrorMessage,
  isPluginActive,
  type WorkspaceView,
} from "@decaf-ts/harness-core/ui/common";
import { HARNESS_READS } from "@decaf-ts/harness-core/ui/shell";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsRowsComponent,
  harnessSettingsRowButtonClass,
  harnessSettingsRowTheme,
  nameRefreshButton,
  nameSettingsSearch,
} from "@decaf-ts/harness-core/ui";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMenuComponent, type IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import { OpenInAppClient, formatLaunchFailure, kindFallbackIcon, orderMenuApps } from "@decaf-ts/harness-open-in-app/ui/shell";
import type { OpenInApp } from "@decaf-ts/harness-open-in-app/shared";
import { catchError, forkJoin, of } from "rxjs";
import type { Subscription } from "rxjs";
import { DcfHarnessNewWorkspaceDialogComponent } from "../harness-new-workspace-dialog/harness-new-workspace-dialog.component";
import { clearWorkspaceDrafts } from "../../helpers/workspace-draft-state";
import { ProjectsFilterHandler } from "../../handlers/projects-filter.handler";
import { ProjectsHeadingHandler } from "../../handlers/projects-heading.handler";
import { workspacesProjectsTheme } from "./theme";
import type { IHarnessWorkspacesProjectsTheme } from "./theme";

/** Order of the list. */
type ProjectsSort = "activity" | "name";

/** Installed application offered by Open in, with its icon. */
interface IOpenInEntry {
  readonly app: OpenInApp;
  readonly icon: string;
}

/**
 * @description Projects section (`ngx-decaf-harness-workspaces-projects`).
 * @class DcfHarnessWorkspacesProjectsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-projects",
  standalone: true,
  imports: [
    SlicePipe,
    DcfButtonComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfTranslatePipe,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsRowsComponent,
    DcfHarnessModalComponent,
    DcfHarnessMenuComponent,
    DcfHarnessNewWorkspaceDialogComponent,
  ],
  templateUrl: "./projects.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesProjectsComponent implements IDecafComponent, OnInit {
  /** Theme slots of the section. */
  readonly theme: IHarnessWorkspacesProjectsTheme = workspacesProjectsTheme;
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-workspaces-projects-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette. */
  readonly enableDarkMode = input(true);

  protected readonly workspaces = signal<WorkspaceView[]>([]);
  protected readonly archivedIds = signal<ReadonlySet<string>>(new Set());
  protected readonly branches = signal<Readonly<Record<string, string | null>>>({});
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Search term over name or folder; written by the filter line of the layout. */
  readonly search = signal("");
  /** Order of the list; written by the order select of the filter line. */
  readonly sort = signal<ProjectsSort>("activity");
  protected readonly menuFor = signal<string | null>(null);
  protected readonly openInApps = signal<readonly IOpenInEntry[]>([]);
  protected readonly createOpen = signal(false);
  protected readonly renameFor = signal<WorkspaceView | null>(null);
  protected readonly renameOpen = signal(false);
  protected readonly renameValue = signal("");
  protected readonly renameError = signal<string | null>(null);
  protected readonly renameBusy = signal(false);
  /** Theme of a row of the list: text on the left, controls on the right. */
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;

  /** Options of the order select, with their translation keys. */
  readonly sortOptions = [
    { value: "activity", text: "harness.workspaces.projects.sortActivity" },
    { value: "name", text: "harness.workspaces.projects.sortName" },
  ];

  /** Workspaces in their order, filtered by the search. */
  readonly visible = computed<WorkspaceView[]>(() => {
    const term = this.search().trim().toLowerCase();
    const list = this.workspaces().filter(
      (ws) => !term || `${ws.title} ${ws.path}`.toLowerCase().includes(term)
    );
    const sort = this.sort();
    return [...list].sort((left, right) => {
      if (sort === "name") return left.title.localeCompare(right.title);
      const delta = this.timeOf(right.updatedAt) - this.timeOf(left.updatedAt);
      return delta !== 0 ? delta : left.title.localeCompare(right.title);
    });
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly api = inject(HarnessUiApi);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly apiBase = inject(HARNESS_UI_API_BASE, { optional: true }) ?? "";
  private readonly apiToken = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly reads = inject(HARNESS_READS);
  private openInClient: OpenInAppClient | null = null;
  private openInLoaded = false;
  private loadingSubscription?: Subscription;

  constructor() {
    ProjectsHeadingHandler.state = this;
    ProjectsFilterHandler.list.set(this);
    // The refresh button and the search field are drawn by the layout, outside this card: the library
    // icon translates no label and the input takes no accessible name from the model, so both are
    // named here, in the language of the moment.
    const refreshLabel = toSignal(this.translate.stream("harness.workspaces.projects.refresh"), { initialValue: "" });
    const searchLabel = toSignal(this.translate.stream("harness.workspaces.projects.search"), { initialValue: "" });
    afterEveryRender(() => {
      nameRefreshButton(this.host.nativeElement, refreshLabel());
      nameSettingsSearch(this.host.nativeElement, searchLabel());
    });
    this.destroyRef.onDestroy(() => {
      if (ProjectsHeadingHandler.state === this) ProjectsHeadingHandler.state = undefined;
      ProjectsFilterHandler.list.update((list) => (list === this ? undefined : list));
      this.loadingSubscription?.unsubscribe();
    });
  }

  /** Loads the workspaces when the section opens. */
  ngOnInit(): void {
    this.load();
  }

  /** Opens the New workspace dialog that already exists. */
  openCreate(): void {
    this.createOpen.set(true);
  }

  /** Reloads the list after a workspace was created. */
  protected onCreated(): void {
    this.load();
  }

  /** Reads the registered workspaces and their marks in one call. */
  load(): void {
    this.loadingSubscription?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.loadingSubscription = this.api
      .workspaceBaseline()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (baseline) => {
          const items = Array.isArray(baseline?.items) ? baseline.items : [];
          this.workspaces.set(items);
          this.archivedIds.set(
            new Set((baseline?.archivedSessionIds ?? []).filter((id): id is string => typeof id === "string"))
          );
          this.loading.set(false);
          this.loadBranches(items);
          this.loadOpenInApps();
        },
        error: (error: unknown) => {
          this.error.set(harnessErrorMessage(error));
          this.loading.set(false);
        },
      });
  }

  /** Reads the branch of each workspace once; a failed read leaves it out. */
  private loadBranches(items: readonly WorkspaceView[]): void {
    if (typeof this.api.workspaceBranch !== "function" || items.length === 0) return;
    forkJoin(
      items.map((workspace) =>
        this.api.workspaceBranch(workspace.workspaceId).pipe(
          catchError(() => of({ branch: null }))
        )
      )
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((answers) => {
        const branches: Record<string, string | null> = {};
        items.forEach((workspace, index) => {
          branches[workspace.workspaceId] = answers[index]?.branch ?? null;
        });
        this.branches.set(branches);
      });
  }

  /** Reads the applications of this computer once, while the open-in-app plugin is on. */
  private loadOpenInApps(): void {
    if (this.openInLoaded || !isPluginActive("open-in-app")) return;
    const client = (this.openInClient ??= new OpenInAppClient(this.apiBase, { token: this.apiToken?.(), reads: this.reads }));
    void client
      .apps()
      .then(async (apps) => {
        if (!apps) return;
        const ordered = orderMenuApps(apps);
        const entries = await Promise.all(
          ordered.map(async (app) => ({
            app,
            icon: (await client.icon(app).catch(() => undefined)) ?? kindFallbackIcon(app.kind),
          }))
        );
        this.openInApps.set(entries);
        this.openInLoaded = true;
      })
      .catch(() => undefined);
  }

  /** Applies the chosen order; anything else keeps the present one. */
  setSort(value: string): void {
    if (value === "name" || value === "activity") this.sort.set(value);
  }

  /** Opens or closes the row menu. */
  protected toggleMenu(workspaceId: string): void {
    this.menuFor.update((current) => (current === workspaceId ? null : workspaceId));
  }

  /** Rows of the menu of one workspace. */
  protected menuItems(): readonly IHarnessMenuItem[] {
    const apps = this.openInApps();
    return [
      { id: "open", icon: "folder-open", label: "harness.workspaces.projects.open" },
      { id: "new", icon: "message-plus", label: "harness.workspaces.projects.newConversation" },
      { id: "rename", icon: "pencil", label: "harness.workspaces.projects.rename", separatorBefore: true },
      ...(apps.length
        ? [
            {
              id: "open-in",
              icon: "apps",
              label: "harness.workspaces.projects.openIn",
              children: apps.map(({ app, icon }) => ({
                id: `open-in:${app.id}`,
                icon,
                label: app.name,
                literal: true,
              })),
            },
          ]
        : []),
      { id: "copy", icon: "copy", label: "harness.workspaces.projects.copyPath", separatorBefore: true },
      {
        id: "remove",
        icon: "trash",
        label: "harness.workspaces.projects.remove",
        danger: true,
        separatorBefore: true,
      },
    ];
  }

  /** Runs the chosen row of a workspace menu. */
  protected runMenu(ws: WorkspaceView, item: IHarnessMenuItem): void {
    this.menuFor.set(null);
    if (item.id.startsWith("open-in:")) {
      this.launchOpenIn(ws, item.id.slice("open-in:".length));
      return;
    }
    switch (item.id) {
      case "open":
        this.openWorkspace(ws);
        break;
      case "new":
        void this.router.navigate(["/workspace", ws.workspaceId]);
        break;
      case "rename":
        this.openRename(ws);
        break;
      case "copy":
        void this.copyPath(ws);
        break;
      case "remove":
        void this.requestRemove(ws);
        break;
    }
  }

  /** Opens the workspace page at its most recent conversation, or its fresh conversation. */
  private openWorkspace(ws: WorkspaceView): void {
    const ids = ws.sessionIds ?? [];
    const archived = this.archivedIds();
    const active = ids.find((id) => !archived.has(id));
    void this.router.navigate(["/workspace", ws.workspaceId], {
      ...(active ? { queryParams: { sessionId: active } } : {}),
    });
  }

  /** Opens the folder of the workspace in one application of this computer. */
  private launchOpenIn(ws: WorkspaceView, appId: string): void {
    const entry = this.openInApps().find(({ app }) => app.id === appId);
    if (!entry) return;
    const client = this.openInClient ?? new OpenInAppClient(this.apiBase, { token: this.apiToken?.(), reads: this.reads });
    void client
      .launch(ws.workspaceId, appId)
      .then((reason) => {
        if (reason) void getNgxToast().error(formatLaunchFailure(entry.app.name, reason));
      })
      .catch((error: unknown) => {
        void getNgxToast().error(formatLaunchFailure(entry.app.name, harnessErrorMessage(error)));
      });
  }

  /** Copies the folder path of the workspace; confirms only when the copy worked. */
  private async copyPath(ws: WorkspaceView): Promise<void> {
    try {
      await navigator.clipboard.writeText(ws.path);
      void getNgxToast().success(this.translate.instant("harness.workspaces.projects.copied"));
    } catch {
      // Without clipboard access the path stays visible in the row.
    }
  }

  /** Opens the rename modal with the present title. */
  private openRename(ws: WorkspaceView): void {
    this.renameFor.set(ws);
    this.renameValue.set(ws.title);
    this.renameError.set(null);
    this.renameOpen.set(true);
  }

  /** Closes the rename modal. */
  protected closeRename(): void {
    if (this.renameBusy()) return;
    this.renameOpen.set(false);
    this.renameFor.set(null);
    this.renameError.set(null);
  }

  /** Saves the new title; a refusal stays in the modal. */
  protected submitRename(): void {
    const ws = this.renameFor();
    const title = this.renameValue().trim();
    if (!ws || this.renameBusy()) return;
    if (!title) return;
    this.renameBusy.set(true);
    this.renameError.set(null);
    this.api
      .renameWorkspace(ws.workspaceId, title)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.renameBusy.set(false);
          const kept = value?.workspace?.title ?? title;
          this.workspaces.update((list) =>
            list.map((entry) => (entry.workspaceId === ws.workspaceId ? { ...entry, title: kept } : entry))
          );
          this.renameOpen.set(false);
          this.renameFor.set(null);
        },
        error: (error: unknown) => {
          this.renameBusy.set(false);
          this.renameError.set(harnessErrorMessage(error));
        },
      });
  }

  /** Asks before removing the workspace from the list; the folder and its files stay. */
  private async requestRemove(ws: WorkspaceView): Promise<void> {
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("harness.workspaces.projects.removeTitle"),
        message: this.translate.instant("harness.workspaces.projects.removeMessage", { title: ws.title }),
        translatable: false,
        data: { uid: ws.workspaceId, item: ws.title, pk: "workspaceId" },
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    const { role } = await modal.onDidDismiss();
    if (role !== "confirm") return;
    this.api
      .deleteWorkspace(ws.workspaceId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          try {
            clearWorkspaceDrafts(localStorage, ws.workspaceId);
          } catch {
            // Storage may be unavailable.
          }
          this.workspaces.update((list) => list.filter((entry) => entry.workspaceId !== ws.workspaceId));
        },
        error: (error: unknown) => {
          void getNgxToast().error(harnessErrorMessage(error));
        },
      });
  }

  /** Numbers of conversations of a workspace: active and archived. */
  protected counts(ws: WorkspaceView): { active: number; archived: number } {
    const ids = ws.sessionIds ?? [];
    const archived = this.archivedIds();
    const archivedCount = ids.filter((id) => archived.has(id)).length;
    return { active: ids.length - archivedCount, archived: archivedCount };
  }

  /** Branch of a workspace, when it has one. */
  protected branchOf(ws: WorkspaceView): string | null {
    return this.branches()[ws.workspaceId] ?? null;
  }

  /** Formatted date of a workspace timestamp. */
  protected dateOf(value: string | number): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(this.translate.currentLang || undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  }

  private timeOf(value: string): number {
    const time = Date.parse(value);
    return Number.isNaN(time) ? 0 : time;
  }
}
