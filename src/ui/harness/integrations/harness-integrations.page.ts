import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { HarnessInnerAriaDirective } from "../shell/harness-rail/harness-inner-aria.directive";
import { HarnessUiApi } from "../api/harness-api.service";
import { HarnessScopedCredentialsComponent } from "../projects/harness-scoped-credentials/harness-scoped-credentials.component";
import { HarnessScopedIntegrationsComponent } from "../projects/harness-scoped-integrations/harness-scoped-integrations.component";
import type { ProjectView, WorkspaceView } from "../api/types";
import type { IHarnessIntegrationsTheme } from "./theme";
import { harnessIntegrationsTheme } from "./theme";

type ProviderKind = "ticketing" | "code" | "notify";
type ConnectionState = "connected" | "notConnected";
type SyncDirection = "twoWay" | "pull" | "push";

interface IntegrationProvider {
  readonly id: string;
  readonly nameKey: string;
  readonly kind: ProviderKind;
  readonly glyph: string;
  readonly state: ConnectionState;
  readonly detailKey: string;
}

interface StatusMappingRow {
  readonly id: string;
  readonly externalKey: string;
  readonly columnKey: string;
  readonly actionKey: string;
  readonly actionTone: "none" | "run" | "pause" | "archive" | "stop";
}

interface FieldMappingRow {
  readonly id: string;
  readonly taskKey: string;
  readonly external: string;
}

interface SyncEventRow {
  readonly id: string;
  readonly directionKey: string;
  readonly tone: "pull" | "push" | "skip";
  readonly messageKey: string;
  readonly whenKey: string;
}

const PROVIDERS: readonly IntegrationProvider[] = [
  {
    id: "jira",
    nameKey: "harness.integrations.provider.jira",
    kind: "ticketing",
    glyph: "J",
    state: "connected",
    detailKey: "harness.integrations.provider.jiraSite",
  },
  {
    id: "linear",
    nameKey: "harness.integrations.provider.linear",
    kind: "ticketing",
    glyph: "L",
    state: "notConnected",
    detailKey: "harness.integrations.provider.notConnected",
  },
  {
    id: "zendesk",
    nameKey: "harness.integrations.provider.zendesk",
    kind: "ticketing",
    glyph: "Z",
    state: "notConnected",
    detailKey: "harness.integrations.provider.notConnected",
  },
  {
    id: "github",
    nameKey: "harness.integrations.provider.github",
    kind: "code",
    glyph: "GH",
    state: "connected",
    detailKey: "harness.integrations.provider.githubRepo",
  },
  {
    id: "gitlab",
    nameKey: "harness.integrations.provider.gitlab",
    kind: "code",
    glyph: "GL",
    state: "notConnected",
    detailKey: "harness.integrations.provider.notConnected",
  },
  {
    id: "slack",
    nameKey: "harness.integrations.provider.slack",
    kind: "notify",
    glyph: "S",
    state: "connected",
    detailKey: "harness.integrations.provider.slackChannel",
  },
];

const STATUS_MAPPINGS: readonly StatusMappingRow[] = [
  {
    id: "to-do",
    externalKey: "harness.integrations.status.toDo",
    columnKey: "harness.integrations.column.intake",
    actionKey: "harness.integrations.action.none",
    actionTone: "none",
  },
  {
    id: "in-progress",
    externalKey: "harness.integrations.status.inProgress",
    columnKey: "harness.integrations.column.inProgress",
    actionKey: "harness.integrations.action.run",
    actionTone: "run",
  },
  {
    id: "in-review",
    externalKey: "harness.integrations.status.inReview",
    columnKey: "harness.integrations.column.review",
    actionKey: "harness.integrations.action.pause",
    actionTone: "pause",
  },
  {
    id: "done",
    externalKey: "harness.integrations.status.done",
    columnKey: "harness.integrations.column.done",
    actionKey: "harness.integrations.action.archive",
    actionTone: "archive",
  },
  {
    id: "blocked",
    externalKey: "harness.integrations.status.blocked",
    columnKey: "harness.integrations.column.blocked",
    actionKey: "harness.integrations.action.stop",
    actionTone: "stop",
  },
];

const FIELD_MAPPINGS: readonly FieldMappingRow[] = [
  {
    id: "title",
    taskKey: "harness.integrations.field.title",
    external: "fields.summary",
  },
  {
    id: "description",
    taskKey: "harness.integrations.field.description",
    external: "fields.description",
  },
  {
    id: "priority",
    taskKey: "harness.integrations.field.priority",
    external: "fields.priority.name",
  },
  {
    id: "externalId",
    taskKey: "harness.integrations.field.externalId",
    external: "key",
  },
  {
    id: "labels",
    taskKey: "harness.integrations.field.labels",
    external: "fields.labels[]",
  },
];

const RECENT_SYNC: readonly SyncEventRow[] = [
  {
    id: "pull-1",
    directionKey: "harness.integrations.sync.pull",
    tone: "pull",
    messageKey: "harness.integrations.sync.pullRow",
    whenKey: "harness.integrations.sync.minutes2",
  },
  {
    id: "push-1",
    directionKey: "harness.integrations.sync.push",
    tone: "push",
    messageKey: "harness.integrations.sync.pushRow",
    whenKey: "harness.integrations.sync.minutes6",
  },
  {
    id: "skip-1",
    directionKey: "harness.integrations.sync.skip",
    tone: "skip",
    messageKey: "harness.integrations.sync.skipRow",
    whenKey: "harness.integrations.sync.minutes18",
  },
];

/**
 * @description Harness integrations page (`ngx-decaf-harness-integrations-page`).
 * @summary Provider list (ticketing, code, notify) plus a configuration pane
 * for the selected provider: connection, sync rules, status mapping, field
 * mapping, and recent sync. The surface is plugin-gated by the extensions
 * marketplace and the ticketing board-source plugins so it only appears while a
 * capability that can back it is enabled. Draft edits stay local to the pane;
 * secret values are never rendered.
 * @class HarnessIntegrationsPage
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-integrations-page",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
    HarnessScopedCredentialsComponent,
    HarnessScopedIntegrationsComponent,
  ],
  templateUrl: "./harness-integrations.page.html",
  styleUrl: "./harness-integrations.page.scss",
})
export class HarnessIntegrationsPage {
  /** Theme slots of the integrations page. */
  readonly theme: IHarnessIntegrationsTheme = harnessIntegrationsTheme;
  private readonly api = inject(HarnessUiApi, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly uid = `harness-integrations-page-${generateRandomValue()}`;
  /** Stable ids derived from the page uid for the search and binding controls. */
  readonly searchId = `${this.uid}-search`;
  readonly siteUrlId = `${this.uid}-site-url`;
  readonly accountId = `${this.uid}-account`;
  readonly projectKeysId = `${this.uid}-project-keys`;
  readonly jqlId = `${this.uid}-jql`;
  readonly projectSelectId = `${this.uid}-project`;
  readonly workspaceSelectId = `${this.uid}-workspace`;
  /** Search input value (mirrored for the controlled library input). */
  readonly searchTerm = signal("");

  readonly providers = PROVIDERS;
  readonly statusMappings = STATUS_MAPPINGS;
  readonly fieldMappings = FIELD_MAPPINGS;
  readonly recentSync = RECENT_SYNC;

  readonly projects = signal<ProjectView[]>([]);
  readonly workspaces = signal<WorkspaceView[]>([]);
  /** Which scope the bindings panel lists bindings for. */
  readonly bindingScope = signal<"project" | "workspace">("project");
  readonly selectedProjectId = signal<string | null>(null);
  readonly selectedWorkspaceId = signal<string | null>(null);

  readonly selectedProject = computed<ProjectView | null>(
    () =>
      this.projects().find(
        (project) => project.id === this.selectedProjectId()
      ) ?? null
  );
  readonly selectedProjectWorkspaceId = computed<string | null>(
    () => this.selectedProject()?.workspaceId ?? null
  );

  /** Select options of the project bindings scope. */
  readonly projectOptions = computed(() => [
    { value: "", text: "" },
    ...this.projects().map((project) => ({
      value: project.id,
      text: `${project.name} (${project.key})`,
    })),
  ]);

  /** Select options of the workspace bindings scope. */
  readonly workspaceOptions = computed(() => [
    { value: "", text: "" },
    ...this.workspaces().map((workspace) => ({
      value: workspace.workspaceId,
      text: workspace.title,
    })),
  ]);

  readonly syncRules = [
    {
      id: "createTasks",
      labelKey: "harness.integrations.rule.createTasks",
      descKey: "harness.integrations.rule.createTasksDesc",
    },
    {
      id: "writeStatus",
      labelKey: "harness.integrations.rule.writeStatus",
      descKey: "harness.integrations.rule.writeStatusDesc",
    },
    {
      id: "pushEvidence",
      labelKey: "harness.integrations.rule.pushEvidence",
      descKey: "harness.integrations.rule.pushEvidenceDesc",
    },
  ] as const;

  readonly selectedId = signal<string>(PROVIDERS[0].id);
  readonly selected = computed<IntegrationProvider>(
    () =>
      this.providers.find((provider) => provider.id === this.selectedId()) ??
      PROVIDERS[0]
  );

  readonly groups = computed(() => {
    const kinds: { kind: ProviderKind; labelKey: string }[] = [
      { kind: "ticketing", labelKey: "harness.integrations.group.ticketing" },
      { kind: "code", labelKey: "harness.integrations.group.code" },
      { kind: "notify", labelKey: "harness.integrations.group.notify" },
    ];
    return kinds.map((entry) => ({
      kind: entry.kind,
      labelKey: entry.labelKey,
      providers: this.providers.filter(
        (provider) => provider.kind === entry.kind
      ),
    }));
  });

  readonly drafts = signal({
    siteUrl: "https://orbit.atlassian.net",
    account: "mara@orbit.dev",
    projectKeys: "SAA, OPS",
    jql: "project in (SAA, OPS) AND status != Done",
    scope: "project" as "user" | "project",
    direction: "twoWay" as SyncDirection,
  });

  private readonly enabledRules = signal<Record<string, boolean>>({
    createTasks: true,
    writeStatus: true,
    pushEvidence: true,
  });

  constructor() {
    this.loadScopes();
  }

  /**
   * @description Load the projects and workspaces that the bindings panel can
   * scope to.
   * @summary A failure leaves the selectors empty rather than blocking the
   * provider detail pane.
   * @returns {void}
   */
  loadScopes(): void {
    const api = this.api;
    if (!api) return;
    api
      .projects()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (projects) => {
          this.projects.set(projects);
          const first = projects[0];
          if (first && !this.selectedProjectId())
            this.selectedProjectId.set(first.id);
        },
        error: () => this.projects.set([]),
      });
    api
      .workspaces()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (workspaces) => {
          this.workspaces.set(workspaces);
          const first = workspaces[0];
          if (first && !this.selectedWorkspaceId()) {
            this.selectedWorkspaceId.set(first.workspaceId);
          }
        },
        error: () => this.workspaces.set([]),
      });
  }

  /**
   * @description Switch the bindings panel between project and workspace scope.
   * @param {"project" | "workspace"} scope - the scope to display.
   * @returns {void}
   */
  setBindingScope(scope: "project" | "workspace"): void {
    this.bindingScope.set(scope);
  }

  /**
   * @description Select the project whose bindings are shown.
   * @param {string} value - the selected project id (empty clears the selection).
   * @returns {void}
   */
  selectProject(value: string): void {
    this.selectedProjectId.set(value || null);
  }

  /**
   * @description Select the workspace whose bindings are shown.
   * @param {string} value - the selected workspace id (empty clears the selection).
   * @returns {void}
   */
  selectWorkspace(value: string): void {
    this.selectedWorkspaceId.set(value || null);
  }

  select(id: string): void {
    this.selectedId.set(id);
  }

  onSearch(event: unknown): void {
    this.searchTerm.set(this.valueOf(event));
  }

  onSiteUrl(event: unknown): void {
    this.patchDraft("siteUrl", this.valueOf(event));
  }

  onAccount(event: unknown): void {
    this.patchDraft("account", this.valueOf(event));
  }

  onProjectKeys(event: unknown): void {
    this.patchDraft("projectKeys", this.valueOf(event));
  }

  onJql(event: unknown): void {
    this.patchDraft("jql", this.valueOf(event));
  }

  /**
   * @description Read a string value from a library field event detail or bare value.
   * @param {unknown} value - the event detail (`{ value }`) or bare value.
   * @returns {string} the normalized string value.
   */
  valueOf(value: unknown): string {
    const raw =
      value &&
      typeof value === "object" &&
      "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  /**
   * @description Build a stable DOM id for one sync-rule switch.
   * @param {string} id - the rule id.
   * @returns {string} the switch input id.
   */
  ruleId(id: string): string {
    return `${this.uid}-rule-${id}`;
  }

  setScope(scope: "user" | "project"): void {
    this.patchDraft("scope", scope);
  }

  setDirection(direction: SyncDirection): void {
    this.patchDraft("direction", direction);
  }

  isRuleOn(id: string): boolean {
    return this.enabledRules()[id] ?? false;
  }

  toggleRule(id: string): void {
    this.enabledRules.update((current) => ({ ...current, [id]: !current[id] }));
  }

  private patchDraft<K extends keyof ReturnType<typeof this.drafts>>(
    key: K,
    value: ReturnType<typeof this.drafts>[K]
  ): void {
    this.drafts.update((current) => ({ ...current, [key]: value }));
  }
}
