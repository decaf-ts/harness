import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  Renderer2,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { CurrencyPipe } from "@angular/common";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import { Logging } from "@decaf-ts/logging";
import {
  AgentChatComponent,
  ChatAttachmentInputComponent,
  ChatSlashCommandsComponent,
  type AgentChatMessageActionEvent,
  type AgentChatSlashCommand,
} from "@decaf-ts/for-angular/agent";
import {
  DswComposerShellComponent,
  DswSessionHeaderComponent,
  type DswSessionStatus,
} from "@decaf-ts/for-angular/agent";
import { AtFileComposerComponent } from "@decaf-ts/for-angular/files";
import type { TerminalInteractionSnapshot } from "@decaf-ts/for-angular/terminal";
import {
  HarnessDecisionsComponent,
  HarnessPlanTableComponent,
  HarnessRecoveryCardComponent,
  HarnessRewindConfirmComponent,
  type HarnessDecision,
  type HarnessPlanStep,
} from "@decaf-ts/for-angular/harness-ui";
import {
  MESSAGE_ACTION_KIND,
  type MessageActionContribution,
} from "@decaf-ts/ui-decorators/plugin";
import { HarnessError } from "../../../../core/errors";
import { HarnessApiClient } from "../../services/harness-api.client";
import type { CostTotals, HarnessSession } from "../../services/harness-api.client";
import { HarnessRecoveryService } from "../../services/harness-recovery.service";
import { HarnessApprovalAccessService } from "../../services/harness-approval-access.service";
import { HarnessApprovalCredentialPromptComponent } from "../plugins/approval-credential-prompt.component";
import { DecafSlotComponent } from "../../plugins/decaf-slot.component";
import { approvalErrorKey, asError } from "../../utils/errors";
import { planStepsFromEvents } from "./chat-plan";
import { projectSessionInvolvement } from "./session-involvement";
import { restoreSessionHistory } from "../../transport/harness-session-transcript";
import {
  ChatSkillsBarComponent,
  type HarnessSkillOption,
} from "./skills-bar/skills-bar.component";
import { HarnessSessionPanelComponent } from "./session-panel/session-panel.component";
import { HarnessChatSidebarComponent } from "./sidebar/sidebar.component";
import { HarnessWorkflowPanelComponent } from "./workflow/workflow-panel.component";
import { HarnessComposerAttachmentsComponent } from "./composer/composer-attachments.component";
import { HarnessDeliverableListComponent } from "./composer/deliverable-list.component";
import type { HarnessComposerAttachment } from "./composer/composer-attachments";
import {
  WORKSPACE_FILE_DRAG_MIME,
  parseFileDragPayload,
} from "./sidebar/workspace-path";

/**
 * @description Local-storage key prefix for the remembered explorer state.
 * @summary Scoped per workspace (`workspace.<id>`) or `general` when the
 * session has no workspace.
 * @type {string}
 */
const EXPLORER_PREFERENCE_PREFIX = "harness.chat.explorer.";
/**
 * @description Maximum draft sessions inspected when reusing an empty `/chat`
 * draft for the same scope, provider, and model.
 * @type {number}
 */
const REUSABLE_DRAFT_CANDIDATE_LIMIT = 10;

/** Host built-in slash commands that do not require a plugin dispatch. */
const BUILTIN_SLASH_COMMANDS: readonly AgentChatSlashCommand[] = [
  {
    name: "help",
    description: "Show available commands and keyboard shortcuts",
    builtin: true,
  },
  {
    name: "clear",
    description: "Clear the composer draft",
    aliases: ["reset"],
    builtin: true,
  },
  {
    name: "new",
    description: "Start a new conversation",
    builtin: true,
  },
  {
    name: "compact",
    description: "Compact the current conversation context",
    aliases: ["summarize"],
    builtin: true,
  },
  {
    name: "model",
    description: "Choose the model for this session",
    builtin: true,
  },
  {
    name: "permissions",
    description: "Review the active permission preset",
    aliases: ["permission"],
    builtin: true,
  },
  {
    name: "settings",
    description: "Open harness settings",
    builtin: true,
  },
  {
    name: "skills",
    description: "Browse the skills offered by this harness",
    builtin: true,
  },
  {
    name: "stop",
    description: "Stop the running response",
    builtin: true,
  },
];

/** One rendered plugin slash-command result. */
interface ChatCommandResult {
  name: string;
  pluginId?: string;
  status: "ok" | "error";
  result: string;
  durationMs: number;
  at: number;
}

/** A retract confirmation the page is currently asking the user to accept. */
interface PendingRewind {
  /** Id of the message being retracted in the current transcript. */
  messageId: string;
  /** Short preview of the retracted message text. */
  preview: string;
}

/**
 * @description Conversation route of the harness client
 * @summary Composes the session header, the for-angular agent chat, and the
 * composer shell. The route parameter selects the session; when no session id is
 * present the page creates a new conversation and navigates to its URL.
 * @class ChatPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-chat-page",
  templateUrl: "./chat.page.html",
  styleUrls: ["./chat.page.scss"],
  imports: [
    AgentChatComponent,
    DswSessionHeaderComponent,
    DswComposerShellComponent,
    AtFileComposerComponent,
    ChatAttachmentInputComponent,
    ChatSlashCommandsComponent,
    DecafTranslatePipe,
    AgentTranslateFallbackPipe,
    DecafSlotComponent,
    ChatSkillsBarComponent,
    HarnessSessionPanelComponent,
    HarnessChatSidebarComponent,
    HarnessWorkflowPanelComponent,
    HarnessComposerAttachmentsComponent,
    HarnessDeliverableListComponent,
    HarnessDecisionsComponent,
    HarnessPlanTableComponent,
    HarnessRecoveryCardComponent,
    HarnessRewindConfirmComponent,
    HarnessApprovalCredentialPromptComponent,
    CurrencyPipe,
  ],
  standalone: true,
})
export class ChatPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessChatPage");
  /** Shared human approval credential service gating approval decisions. */
  readonly approvalAccess = inject(HarnessApprovalAccessService);
  /**
   * @description Shared session auto-resume state
   * @summary Backs the inline recovery card. The same root service powers the
   * sidebar **Recoverable** group, so the card and the group share one fetch and
   * one live stream, and a disabled `session-auto-resume` plugin yields no card.
   * @type {HarnessRecoveryService}
   */
  readonly recovery = inject(HarnessRecoveryService);

  /**
   * @description Current session identifier
   * @summary Holds the `:sessionId` route value, or `null` while the page is
   * creating a new conversation.
   * @type {Signal<string | null>}
   */
  readonly sessionId = signal<string | null>(null);

  /**
   * @description Title of the active session
   * @summary Populated when a session row is loaded from the API; remains empty
   * for a newly created conversation.
   * @type {Signal<string>}
   */
  readonly sessionTitle = signal<string>("");

  /**
   * @description Model associated with the active session
   * @summary Populated when a session row is loaded from the API; remains empty
   * for a newly created conversation or when the server did not report a model.
   * @type {Signal<string>}
   */
  readonly sessionModel = signal<string>("");
  /**
   * @description Provider id associated with the active session
   * @summary Populated from the created or loaded session, falling back to the
   * default provider chosen for a new draft.
   * @type {Signal<string>}
   */
  readonly sessionProvider = signal<string>("");
  /**
   * @description Scope kind selected for the active session
   * @summary `"project"` or `"workspace"` binds the session through
   * `POST /sessions/:id/context`; `"none"` leaves it unscoped.
   * @type {Signal<string>}
   */
  readonly sessionScope = signal<"none" | "project" | "workspace">("none");
  /**
   * @description Project id bound to the active session, or empty.
   * @type {Signal<string>}
   */
  readonly sessionProjectId = signal<string>("");
  /**
   * @description Workspace id bound to the active session, or empty.
   * @type {Signal<string>}
   */
  readonly sessionWorkspaceId = signal<string>("");
  /**
   * @description Project choices loaded from `GET /projects` for the context
   * selectors; each entry carries `id`, `name`, and `key`.
   * @type {Signal<Array<Object>>}
   */
  readonly projectOptions = signal<Array<{ id: string; name: string; key: string }>>([]);
  /**
   * @description Workspace choices loaded from `GET /workspaces` for the
   * context selectors; each entry carries `workspaceId`, `title`, and `path`.
   * @type {Signal<Array<Object>>}
   */
  readonly workspaceOptions = signal<Array<{ workspaceId: string; title: string; path: string }>>([]);
  /**
   * @description Whether a session-context update request is in flight.
   * @type {Signal<boolean>}
   */
  readonly contextBusy = signal(false);
  /**
   * @description Last session-context update failure, or `null`.
   * @type {Signal<string | null>}
   */
  readonly contextError = signal<string | null>(null);
  /**
   * @description Provider id reported by the `providerConfigured` query
   * parameter after first-run setup, or `null`.
   * @type {Signal<string | null>}
   */
  readonly providerConfigured = signal<string | null>(null);

  /**
   * @description Reference to the child agent chat component
   * @summary Resolves after the view is created, so callers must handle an
   * `undefined` value before the chat is available.
   * @type {Signal<AgentChatComponent | undefined>}
   */
  readonly chat = viewChild(AgentChatComponent);

  /**
   * @description Session ids rendered by the agent chat
   * @summary Single-element array when a session id is set, otherwise empty so
   * the template can skip rendering the chat for an unsaved conversation.
   * @type {Signal<Array<string>>}
   */
  readonly ids = computed(() => {
    const id = this.sessionId();
    return id ? [id] : [];
  });

  /**
   * @description Session status shown in the header
   * @summary Computed as `"running"` while the agent chat reports an active
   * turn and `"idle"` otherwise.
   * @type {Signal<DswSessionStatus>}
   */
  readonly status = computed<DswSessionStatus>(() =>
    this.chat()?.running() ? "running" : "idle",
  );

  /**
   * @description Header subtitle
   * @summary Uses the session model when known and falls back to
   * `"decaf-ts agent harness"`.
   * @type {Signal<string>}
   */
  readonly subtitle = computed(() =>
    this.sessionModel() || "decaf-ts agent harness",
  );

  /**
   * @description Whether the files plugin surface is available
   * @summary `null` while the probe is in flight, `true` when
   * `GET /files/settings` resolves, and `false` when the plugin is not mounted
   * or the route is unavailable. The composer falls back to the plain DSW shell
   * when it is `false`.
   * @type {Signal<boolean | null>}
   */
  readonly filesSurface = signal<boolean | null>(null);

  /**
   * @description Skills offered by the chat skills bar
   * @summary Loaded from `GET /skills`; empty until the catalog resolves or
   * when no provider contributed skills. The bar inserts `/name ` into the
   * composer draft so a user can invoke the same skill the model can.
   * @type {Signal<HarnessSkillOption[]>}
   */
  readonly skills = signal<HarnessSkillOption[]>([]);

  /**
   * @description Pending and settled decisions for the active session
   * @summary Normalized from the session's terminal interactions (questions and
   * approvals) so the transcript can render rich, answerable decision cards.
   * @type {Signal<HarnessDecision[]>}
   */
  readonly decisions = signal<HarnessDecision[]>([]);

  /**
   * @description Whether the active session has a pending approval decision
   * @summary Used to prompt for a human approval credential before approval
   * decisions can be answered from the chat surface.
   * @type {Signal<boolean>}
   */
  readonly hasPendingApprovalDecision = computed(() =>
    this.decisions().some(
      (decision) =>
        decision.kind === "approval" && decision.status === "pending",
    ),
  );

  /**
   * @description Last approval decision error shown in the chat surface
   * @summary Carries the i18n translation key and optional server detail.
   * @type {Signal<object | null>}
   */
  readonly decisionError = signal<{ key: string; detail?: string } | null>(null);

  /**
   * @description Prioritized plan steps for the active session
   * @summary Projected from the durable `todo_write`/`todo_read` tool results in
   * the session log. Empty when the session has no plan yet; never fabricated.
   * @type {Signal<HarnessPlanStep[]>}
   */
  readonly planSteps = signal<HarnessPlanStep[]>([]);

  /**
   * @description Whether the active session involves workflows or agent teams
   * @summary Gates the graph/inspector tab and the workflow panel. Prefers the
   * normalized backend `/sessions/:id/graph` signal (treated as involved only
   * when `involved === true`) and otherwise falls back to the durable session
   * log projection; a normal conversation stays `false` and shows none of the
   * graph surfaces.
   * @type {Signal<boolean>}
   */
  readonly sessionInvolved = signal(false);

  /**
   * @description Actual cost totals for the active session
   * @summary Read from `GET /ai/cost/totals?sessionId=` only while the cost
   * plugin is enabled. Stays `null` and issues no request when the plugin is
   * disabled or its enablement probe fails; also `null` until it resolves or
   * when no cost rows exist. Shown in the composer meta strip as the real
   * session spend (not a fabricated estimate).
   * @type {Signal<CostTotals | null>}
   */
  readonly sessionCost = signal<CostTotals | null>(null);

  /**
   * @description Whether the `rewind` plugin is enabled
   * @summary Resolved from the plugin catalog once on load. `false` while the
   * probe runs, when the plugin is disabled or uninstalled, and when the probe
   * fails. The per-message retract action is absent whenever this is `false`,
   * so a disabled plugin leaves no ghost action.
   * @type {Signal<boolean>}
   */
  readonly rewindEnabled = signal<boolean>(false);

  /**
   * @description Retract action contributed to the chat message action bar
   * @summary Empty while the rewind plugin is disabled. When enabled, the
   * additive `message-action` contribution targets user messages and opens the
   * confirmation dialog before the page calls the rewind route.
   * @type {Signal<MessageActionContribution[]>}
   */
  readonly retractMessageActions = computed<MessageActionContribution[]>(() =>
    this.rewindEnabled()
      ? [
          {
            kind: MESSAGE_ACTION_KIND,
            id: "rewind",
            order: 900,
            title: "rewind.action",
            label: "Retract this message",
            description:
              "Forks the conversation before this message and archives the source session",
            data: {
              action: "retract",
              roles: ["user"],
              icon: "refresh",
              destructive: true,
              confirm: {
                title: "rewind.confirm.title",
                body: "rewind.confirm.body",
              },
            },
          },
        ]
      : [],
  );

  /** Pending retract confirmation, or `null` when the dialog is closed. */
  readonly pendingRewind = signal<PendingRewind | null>(null);

  /** Whether a rewind request is in flight. */
  readonly rewindBusy = signal<boolean>(false);

  /** Last rewind error text, or `null`. */
  readonly rewindError = signal<string | null>(null);

  /**
   * @description Slash-command catalog offered by the composer palette
   * @summary Host built-ins plus the plugin-contributed commands resolved from
   * `GET /commands`. Disabled or uninstalled plugins are already absent from the
   * server response; the client also filters on `enabled`/`available`.
   * @type {Signal<AgentChatSlashCommand[]>}
   */
  readonly slashCommands = signal<AgentChatSlashCommand[]>([
    ...BUILTIN_SLASH_COMMANDS,
  ]);

  /** Number of plugin-contributed commands in the catalog. */
  readonly pluginCommandCount = computed(
    () => this.slashCommands().filter((command) => !command.builtin).length,
  );

  /** Active slash query, or `null` when the palette is closed. */
  readonly slashQuery = signal<string | null>(null);

  /** Whether the slash palette is visible. */
  readonly slashOpen = computed(
    () => this.slashQuery() !== null && this.slashCommands().length > 0,
  );

  /** Rendered results of plugin slash-command dispatches. */
  readonly commandResults = signal<ChatCommandResult[]>([]);

  /** True while a plugin command is being dispatched. */
  readonly commandBusy = signal(false);

  /** Last plugin command dispatch error, or `null`. */
  readonly commandError = signal<string | null>(null);

  /** The rendered slash palette, used to forward composer key navigation. */
  readonly slashPalette = viewChild(ChatSlashCommandsComponent);

  readonly sidebarOpen = signal(false);

  readonly fileDropActive = signal(false);

  private readonly hostElement = inject(ElementRef<HTMLElement>);

  private destroyed = false;

  private wasRunning = false;

  constructor() {
    const host = this.hostElement;
    const renderer = inject(Renderer2);
    const destroyRef = inject(DestroyRef);
    // Angular 21's `(keydown.capture)` syntax resolves "capture" as a key name
    // through KeyEventsPlugin, so the binding never fires for real keys. A
    // native capture listener on the page host intercepts Arrow/Enter/Escape
    // before the composer textarea submits the draft, while leaving ordinary
    // typing (including the slash query) untouched.
    const removeComposerKeyListener = renderer.listen(
      host.nativeElement,
      "keydown",
      (event: KeyboardEvent) => this.onComposerKeydown(event),
      { capture: true },
    );
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      removeComposerKeyListener();
    });
    // Every session gets a new, empty chat component: load its durable history.
    effect(() => {
      const chat = this.chat();
      if (chat) untracked(() => void this.restoreHistory(chat));
    });
    // When a turn finishes, refresh the derived plan, cost, and decisions so the
    // inline plan table and composer/inspector reflect the durable log.
    effect(() => {
      const running = this.chat()?.running() ?? false;
      if (this.wasRunning && !running) {
        const id = this.sessionId();
        if (id) {
          untracked(() => {
            void this.loadPlan(id);
            void this.loadSessionCost(id);
            void this.loadDecisions(id);
          });
        }
      }
      this.wasRunning = running;
    });
    // The child conversation autoscrolls only when messages/running change. The
    // trailing projection (pending decision + plan) resolves from the durable
    // log after that, so bring it into view once it renders instead of leaving
    // the decision stranded below the fold.
    effect(() => {
      const hasTrailing = this.decisions().length > 0 || this.planSteps().length > 0;
      if (!hasTrailing) return;
      untracked(() => this.scrollTranscriptToTail());
    });
  }

  private scrollTranscriptToTail(): void {
    if (typeof window === "undefined") return;
    const scroll = (): void => {
      if (this.destroyed) return;
      const transcript = this.hostElement.nativeElement.querySelector(
        ".chat-conversation__transcript",
      ) as HTMLElement | null;
      if (transcript) transcript.scrollTop = transcript.scrollHeight;
    };
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => window.requestAnimationFrame(scroll));
    } else {
      window.setTimeout(scroll, 0);
    }
  }

  /**
   * @description Angular lifecycle hook that binds the page to the route
   * @summary Subscribes to the route parameter map; loads the named session when
   * a `sessionId` is present, otherwise creates a new session and replaces the
   * URL with its id.
   * @returns {void}
   * @method
   */
  ngOnInit(): void {
    this.providerConfigured.set(
      this.route.snapshot.queryParamMap.get("providerConfigured"),
    );
    this.route.paramMap.subscribe((params) => {
      const id = params.get("sessionId");
      if (id) {
        this.sessionId.set(id);
        this.sessionInvolved.set(false);
        void this.loadSession(id);
        void this.loadDecisions(id);
        void this.loadPlan(id);
        void this.loadSessionCost(id);
      } else {
        this.sessionId.set(null);
        this.decisions.set([]);
        this.decisionError.set(null);
        this.planSteps.set([]);
        this.sessionInvolved.set(false);
        this.sessionCost.set(null);
        void this.createSession();
      }
    });
    void this.detectFilesSurface();
    void this.detectRewindPlugin();
    void this.loadSkills();
    void this.loadCommands();
    void this.loadScopeOptions();
    void this.recovery.ensureStarted();
  }

  /**
   * @description Load project and workspace options for the context selectors.
   * @summary Both requests are independent and degrade to empty lists; a
   * failure is logged at debug level.
   * @returns {Promise<void>} resolves once both option lists settle.
   * @method
   */
  private async loadScopeOptions(): Promise<void> {
    try {
      const [workspaces, projects] = await Promise.all([
        this.api.listWorkspaces().catch(() => []),
        this.api.listProjects().catch(() => []),
      ]);
      this.workspaceOptions.set(Array.isArray(workspaces) ? workspaces : []);
      this.projectOptions.set(Array.isArray(projects) ? projects : []);
    } catch (error) {
      this.log.debug("Session scope options unavailable", { error: asError(error).message });
    }
  }

  /**
   * @description Switch the active session's context scope.
   * @summary Selecting `"project"` or `"workspace"` binds the first available
   * option immediately when one exists, otherwise only updates the selector;
   * `"none"` clears both bindings through
   * {@link applySessionContext}.
   * @param {string} value - the scope selector value (`project`, `workspace`, or none).
   * @returns {void}
   * @method
   */
  onScopeChange(value: string): void {
    if (value === "project") {
      const first = this.projectOptions()[0];
      if (first) {
        this.applySessionContext(first.id, null);
        return;
      }
      this.sessionScope.set("project");
      return;
    }
    if (value === "workspace") {
      const first = this.workspaceOptions()[0];
      if (first) {
        this.applySessionContext(null, first.workspaceId);
        return;
      }
      this.sessionScope.set("workspace");
      return;
    }
    this.applySessionContext(null, null);
  }

  /**
   * @description Bind the active session to a selected project.
   * @param {string} projectId - the selected project id; empty is ignored.
   * @returns {void}
   * @method
   */
  onProjectSelected(projectId: string): void {
    if (!projectId) return;
    this.applySessionContext(projectId, null);
  }

  /**
   * @description Bind the active session to a selected workspace.
   * @param {string} workspaceId - the selected workspace id; empty is ignored.
   * @returns {void}
   * @method
   */
  onWorkspaceSelected(workspaceId: string): void {
    if (!workspaceId) return;
    this.applySessionContext(null, workspaceId);
  }

  /**
   * @description Apply a project/workspace scope to the active session.
   * @summary Persists the scope through `POST /sessions/:id/context` when a
   * session exists, then updates the scope signals and remembered explorer
   * preference. Without a session it updates local state only.
   * @param {string|null} projectId - project id to bind, or `null`.
   * @param {string|null} workspaceId - workspace id to bind, or `null`.
   * @returns {void}
   * @method
   */
  private applySessionContext(
    projectId: string | null,
    workspaceId: string | null,
  ): void {
    const sessionId = this.sessionId();
    if (!sessionId || this.contextBusy()) {
      this.sessionScope.set(projectId ? "project" : workspaceId ? "workspace" : "none");
      this.sessionProjectId.set(projectId ?? "");
      this.sessionWorkspaceId.set(workspaceId ?? "");
      this.applyExplorerPreference(workspaceId);
      return;
    }
    this.contextBusy.set(true);
    this.contextError.set(null);
    void this.api
      .setSessionContext(sessionId, { projectId, workspaceId })
      .then(() => {
        this.sessionScope.set(
          projectId ? "project" : workspaceId ? "workspace" : "none",
        );
        this.sessionProjectId.set(projectId ?? "");
        this.sessionWorkspaceId.set(workspaceId ?? "");
        this.applyExplorerPreference(workspaceId);
      })
      .catch((error: unknown) => {
        this.contextError.set(asError(error).message);
      })
      .finally(() => this.contextBusy.set(false));
  }

  /**
   * @description Send a composer message through the agent chat
   * @summary Forwards the composed message to the child chat; the child reads the
   * attachment rail's ready items (mirrored by {@link onAttachmentsReady}) and
   * attaches them to the outgoing user message.
   * @param {string} message - the user message to send.
   * @returns {void}
   * @method
   */
  send(message: string): void {
    void this.chat()?.send(message);
  }

  /**
   * @description Mirror the attachment rail's ready items into the agent chat
   * @summary The mounted `ngx-harness-composer-attachments` rail owns upload and
   * validation; once an item is ready it is staged on the child chat so the next
   * send carries the attachment metadata into the transcript. An empty ready set
   * clears the staged attachments (for example after removing the last card).
   * @param {HarnessComposerAttachment[]} items - the rail's ready attachments.
   * @returns {void}
   * @method
   */
  onAttachmentsReady(items: HarnessComposerAttachment[]): void {
    const chat = this.chat();
    if (!chat) return;
    chat.attachments.set(
      items.map((item) => ({
        id: item.id,
        name: item.name,
        mime: item.mime,
        size: item.size,
        ...(item.url ? { url: item.url } : {}),
      })),
    );
  }

  /**
   * @description Stop the active agent turn
   * @summary Delegates cancellation to the child chat; no-op when the chat is
   * not available yet.
   * @returns {void}
   * @method
   */
  stop(): void {
    void this.chat()?.cancel();
  }

  /**
   * @description Handle a contributed message action from the chat action bar
   * @summary Only the rewind plugin's `retract` action is wired on the chat
   * page; unknown actions are ignored so a future contributor never triggers an
   * accidental navigation.
   * @param {AgentChatMessageActionEvent} event - the selected action.
   * @returns {void}
   * @method
   */
  onChatMessageAction(event: AgentChatMessageActionEvent): void {
    this.requestRewind(event);
  }

  /**
   * @description Forward files chosen in the composer attachment input
   * @summary Delegates the selected files to the child chat so it owns the
   * upload/attachment behavior.
   * @param {Array<File>} files - the files selected by the user.
   * @returns {void}
   * @method
   */
  onFilesSelected(files: File[]): void {
    this.chat()?.onFilesSelected(files);
  }

  /**
   * @description Insert a `/skill` reference into the composer draft
   * @summary Appends the skill token to the current draft, separated from any
   * existing text, then focuses the composer through the chat service so the
   * user can keep typing. No-op when the chat is not available yet.
   * @param {string} name - the skill name without the leading slash.
   * @returns {void}
   * @method
   */
  insertSkill(name: string): void {
    const chat = this.chat();
    if (!chat) return;
    const draft = chat.draft() ?? "";
    const separator = draft.length > 0 && !draft.endsWith(" ") ? " " : "";
    chat.onDraftInput(`${draft}${separator}/${name} `);
  }

  /**
   * @description Toggle the workspace explorer sidebar and remember the choice.
   * @returns {void}
   * @method
   */
  toggleSidebar(): void {
    const next = !this.sidebarOpen();
    this.sidebarOpen.set(next);
    this.rememberExplorerPreference(next);
  }

  /**
   * @description Close the workspace explorer sidebar and remember it closed.
   * @returns {void}
   * @method
   */
  closeSidebar(): void {
    this.sidebarOpen.set(false);
    this.rememberExplorerPreference(false);
  }

  /**
   * @description Build the storage key for one workspace's explorer preference.
   * @param {string|null} workspaceId - workspace id, or `null` for general.
   * @returns {string} the local-storage key.
   * @method
   */
  private explorerPreferenceKey(workspaceId: string | null): string {
    return `${EXPLORER_PREFERENCE_PREFIX}${
      workspaceId ? `workspace.${workspaceId}` : "general"
    }`;
  }

  /**
   * @description Read a remembered explorer preference from local storage.
   * @summary Returns `null` when storage is unavailable or the key is absent.
   * @param {string} key - the local-storage key.
   * @returns {string | null} the stored value, or `null`.
   * @method
   */
  private readExplorerPreference(key: string): string | null {
    try {
      if (typeof localStorage === "undefined") return null;
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  /**
   * @description Persist the explorer open/closed preference for the session's
   * workspace (or general scope).
   * @param {boolean} open - whether the explorer is open.
   * @returns {void}
   * @method
   */
  private rememberExplorerPreference(open: boolean): void {
    const key = this.explorerPreferenceKey(
      this.sessionWorkspaceId() || null,
    );
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(key, open ? "open" : "closed");
    } catch {
      // Storage may be unavailable (private mode/quota); the default still applies.
    }
  }

  /**
   * @description Apply the remembered explorer preference for a workspace.
   * @summary A workspace opens by default unless explicitly remembered closed;
   * an unscoped session opens only when remembered open.
   * @param {string|null} workspaceId - workspace id, or `null` for general.
   * @returns {void}
   * @method
   */
  private applyExplorerPreference(workspaceId: string | null): void {
    const stored = this.readExplorerPreference(
      this.explorerPreferenceKey(workspaceId),
    );
    const open = workspaceId ? stored !== "closed" : stored === "open";
    this.sidebarOpen.set(open);
  }

  /**
   * @description Append an `@path` file mention to the composer draft.
   * @summary Separates the token from non-empty existing draft text with a
   * space and forwards the combined text through the child chat's draft input.
   * No-op when the chat is not available yet.
   * @param {string} token - the mention token to insert.
   * @returns {void}
   * @method
   */
  insertFileMention(token: string): void {
    const chat = this.chat();
    if (!chat) return;
    const draft = chat.draft() ?? "";
    const separator = draft.length > 0 && !draft.endsWith(" ") ? " " : "";
    chat.onDraftInput(`${draft}${separator}${token}`);
  }

  /**
   * @description Track the composer slash query
   * @summary Opens the plugin-command palette while the user types after a `/`.
   * @param {string | null} query - the query after the slash, or `null`.
   * @returns {void}
   * @method
   */
  onSlashQuery(query: string | null): void {
    this.slashQuery.set(query);
  }

  /** Close the slash palette without running a command. */
  closeSlash(): void {
    this.slashQuery.set(null);
  }

  /**
   * @description Forward keyboard navigation from the composer to the palette
   * @summary The textarea keeps focus while the popover is open, so the page
   * intercepts the palette keys in the capture phase and drives the popover.
   * @param {KeyboardEvent} event - the composer keydown.
   * @returns {void}
   * @method
   */
  onComposerKeydown(event: KeyboardEvent): void {
    if (!this.slashOpen() || event.isComposing) return;
    const palette = this.slashPalette();
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        event.stopPropagation();
        palette?.move(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        event.stopPropagation();
        palette?.move(-1);
        break;
      case "Enter":
        if (event.shiftKey) return;
        event.preventDefault();
        event.stopPropagation();
        if (!palette || palette.filtered().length === 0) {
          this.slashQuery.set(null);
          return;
        }
        palette.selectActive();
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        this.slashQuery.set(null);
        break;
      default:
        break;
    }
  }

  /**
   * @description Run the slash command selected in the palette
   * @summary Built-ins act locally; plugin commands dispatch through
   * `POST /commands/:id/dispatch` with the active session and their trailing
   * args, then render the returned result in the conversation.
   * @param {AgentChatSlashCommand} command - the selected command.
   * @returns {void}
   * @method
   */
  onSlashSelect(command: AgentChatSlashCommand): void {
    this.slashQuery.set(null);
    if (command.builtin) {
      this.runBuiltinCommand(command.name);
      return;
    }
    void this.dispatchPluginCommand(command);
  }

  private runBuiltinCommand(name: string): void {
    const chat = this.chat();
    switch (name) {
      case "help":
        chat?.onDraftInput("");
        this.commandResults.update((results) => [
          ...results,
          {
            name: "help",
            status: "ok",
            result: `Available commands: ${this.slashCommands()
              .map((command) => `/${command.name}`)
              .join(", ")}`,
            durationMs: 0,
            at: Date.now(),
          },
        ]);
        break;
      case "clear":
        chat?.onDraftInput("");
        break;
      case "new":
        chat?.onDraftInput("");
        void this.router.navigate(["/chat"]);
        break;
      case "settings":
        chat?.onDraftInput("");
        void this.router.navigate(["/settings"]);
        break;
      case "stop":
        chat?.onDraftInput("");
        void chat?.cancel();
        break;
      default:
        chat?.onDraftInput(`/${name} `);
        break;
    }
  }

  private async dispatchPluginCommand(
    command: AgentChatSlashCommand,
  ): Promise<void> {
    const id = command.id ?? command.name;
    const args = this.slashArgs(command.name);
    this.chat()?.onDraftInput("");
    this.commandBusy.set(true);
    this.commandError.set(null);
    try {
      const result = await this.api.dispatchCommand(id, {
        ...(this.sessionId() ? { sessionId: this.sessionId() as string } : {}),
        ...(args ? { args } : {}),
      });
      this.commandResults.update((results) => [
        ...results,
        {
          name: command.name,
          pluginId: result.pluginId ?? command.pluginId,
          status: "ok",
          result: formatCommandResult(result.result),
          durationMs: result.durationMs,
          at: Date.now(),
        },
      ]);
    } catch (error) {
      const message = asError(error).message;
      this.commandError.set(message);
      this.commandResults.update((results) => [
        ...results,
        {
          name: command.name,
          pluginId: command.pluginId,
          status: "error",
          result: message,
          durationMs: 0,
          at: Date.now(),
        },
      ]);
    } finally {
      this.commandBusy.set(false);
    }
  }

  private slashArgs(name: string): string {
    const draft = this.chat()?.draft() ?? "";
    const match = /^\/([^\s/]+)(?:\s+([\s\S]*))?$/.exec(draft.trim());
    if (!match || match[1].toLowerCase() !== name.toLowerCase()) return "";
    return (match[2] ?? "").trim();
  }

  onComposerDragOver(event: DragEvent): void {
    const types = event.dataTransfer?.types ?? [];
    if (!Array.from(types).includes(WORKSPACE_FILE_DRAG_MIME)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    this.fileDropActive.set(true);
  }

  onComposerDragLeave(event: DragEvent): void {
    const related = (event as DragEvent & { relatedTarget?: EventTarget | null }).relatedTarget;
    const current = event.currentTarget as Node | null;
    if (related && current && current.contains(related as Node)) return;
    this.fileDropActive.set(false);
  }

  onComposerDrop(event: DragEvent): void {
    const raw = event.dataTransfer?.getData(WORKSPACE_FILE_DRAG_MIME) ?? "";
    if (raw.length === 0) return;
    const payload = parseFileDragPayload(raw, undefined);
    this.fileDropActive.set(false);
    if (!payload) return;
    event.preventDefault();
    this.insertFileMention(`@${payload.path} `);
  }

  private async loadSkills(): Promise<void> {
    try {
      const skills = await this.api.skills();
      this.skills.set(
        skills.map((skill) => ({
          name: skill.name,
          description: skill.description,
          source: skill.source,
        })),
      );
    } catch (error) {
      this.log.error("Failed to load the harness skill catalog", asError(error));
    }
  }

  private async loadCommands(): Promise<void> {
    try {
      const response = await this.api.listCommands();
      const commands = Array.isArray(response) ? response : [];
      const plugin = commands
        .filter((command) => command.enabled && command.available)
        .map<AgentChatSlashCommand>((command) => ({
          name: (command.id || command.label).replace(/^\//, ""),
          description: command.description || command.title,
          id: command.id,
          ...(command.pluginId ? { pluginId: command.pluginId } : {}),
        }));
      this.slashCommands.set([...BUILTIN_SLASH_COMMANDS, ...plugin]);
    } catch (error) {
      this.log.error(
        "Failed to load the plugin slash-command catalog",
        asError(error),
      );
      this.slashCommands.set([...BUILTIN_SLASH_COMMANDS]);
    }
  }

  private async detectFilesSurface(): Promise<void> {
    if (!(await this.api.isPluginEnabled("files"))) {
      this.filesSurface.set(false);
      return;
    }
    try {
      await this.api.filesSettings({ quiet: true });
      this.filesSurface.set(true);
    } catch {
      this.filesSurface.set(false);
    }
  }

  /**
   * Resolve whether the rewind plugin is enabled so the retract action is only
   * contributed while its route exists. `isPluginEnabled` already resolves
   * `false` on a failed probe, which keeps the action absent on error.
   */
  private async detectRewindPlugin(): Promise<void> {
    this.rewindEnabled.set(await this.api.isPluginEnabled("rewind"));
  }

  /** Open the retract confirmation for a selected message action. */
  private requestRewind(event: AgentChatMessageActionEvent): void {
    if (event.actionId !== "rewind") return;
    const message = (this.chat()?.messages() ?? []).find(
      (candidate) => candidate.id === event.messageId,
    );
    const text = (message?.content ?? "").trim().replace(/\s+/g, " ");
    this.rewindError.set(null);
    this.pendingRewind.set({
      messageId: event.messageId,
      preview: text.length > 200 ? `${text.slice(0, 197)}...` : text,
    });
  }

  /** Close the retract confirmation without calling the rewind route. */
  cancelRewind(): void {
    if (this.rewindBusy()) return;
    this.pendingRewind.set(null);
    this.rewindError.set(null);
  }

  /**
   * Confirm a retract: stop a running turn, resolve the durable user-message id,
   * call `POST /sessions/:id/rewind`, and open the resulting child session.
   */
  async confirmRewind(): Promise<void> {
    const pending = this.pendingRewind();
    const sessionId = this.sessionId();
    if (!pending || !sessionId || this.rewindBusy()) return;
    this.rewindBusy.set(true);
    this.rewindError.set(null);
    try {
      const chat = this.chat();
      if (chat?.running()) await chat.cancel();
      const retractedUserMessageId = await this.resolveRetractedUserMessageId(
        sessionId,
        pending.messageId,
      );
      const result = await this.api.rewindSession(sessionId, {
        retractedUserMessageId,
      });
      if (!result.childSessionId) {
        throw new HarnessError(
          "The rewind response did not include a child session id",
          "RewindError",
          502,
        );
      }
      this.pendingRewind.set(null);
      await this.router.navigate(["/chat", result.childSessionId]);
    } catch (error) {
      this.rewindError.set(asError(error).message);
    } finally {
      this.rewindBusy.set(false);
    }
  }

  /**
   * Resolve the durable `user/message` payload id the rewind route expects.
   * @summary Live SDK messages carry a client id that is not the durable event
   * id, so map the retracted message by its ordinal among transcript user
   * messages to the same ordinal in the durable log. Restored transcripts
   * already carry `event.id`; both paths converge on the payload id the fork
   * primitive matches.
   */
  private async resolveRetractedUserMessageId(
    sessionId: string,
    messageId: string,
  ): Promise<string> {
    const events = await this.api.history(sessionId);
    const userEvents = events.filter((event) => event.type === "user/message");
    const transcriptUsers = (this.chat()?.messages() ?? []).filter(
      (message) => message.role === "user",
    );
    const index = transcriptUsers.findIndex(
      (message) => message.id === messageId,
    );
    const event = index >= 0 ? userEvents[index] : undefined;
    const payloadId = event?.payload?.["id"];
    if (typeof payloadId === "string" && payloadId.length > 0) return payloadId;
    if (event) return event.id;
    const matched = userEvents.find(
      (candidate) =>
        candidate.payload?.["id"] === messageId ||
        candidate.id === messageId,
    );
    if (matched) {
      const id = matched.payload?.["id"];
      return typeof id === "string" && id.length > 0 ? id : matched.id;
    }
    return messageId;
  }

  /**
   * @description Create or reuse the session for an empty `/chat` route.
   * @summary Resolves the default provider/model (or first enabled custom
   * provider), reads optional `workspaceId`/`projectId` query scope, reuses an
   * empty active draft session with the same scope/provider/model when one
   * exists, and otherwise posts a new session. Then applies the session scope
   * and remembered explorer preference and replaces the URL with the session
   * id.
   * @returns {Promise<void>} resolves after URL navigation or logging a failure.
   * @method
   */
  private async createSession(): Promise<void> {
    try {
      let provider: string | undefined;
      let model: string | undefined;
      if (await this.api.isPluginEnabled("providers")) {
        try {
          const selection = await this.api.providerDefault();
          if (selection) {
            provider = selection.provider;
            model = selection.model;
          } else {
            const records = await this.api.listCustomProviders();
            const first = records.find(
              (record) =>
                record.enabled !== false &&
                (record.defaultModel || record.models?.[0]),
            );
            if (first) {
              provider = first.id;
              model = first.defaultModel || first.models[0];
            }
          }
        } catch (error) {
          this.log.debug("Default provider unavailable", { error: asError(error).message });
        }
      }
      if (provider) this.sessionProvider.set(provider);
      if (model) this.sessionModel.set(model);
      const queryWorkspaceId =
        this.route.snapshot.queryParamMap.get("workspaceId") || undefined;
      const queryProjectId =
        this.route.snapshot.queryParamMap.get("projectId") || undefined;
      const scope = queryWorkspaceId
        ? { workspaceId: queryWorkspaceId }
        : queryProjectId
          ? { projectId: queryProjectId }
          : {};
      if (queryWorkspaceId) this.sessionWorkspaceId.set(queryWorkspaceId);
      if (queryProjectId) this.sessionProjectId.set(queryProjectId);
      const reusable = await this.findReusableDraftSession(
        { projectId: queryProjectId, workspaceId: queryWorkspaceId },
        provider,
        model,
      );
      const session =
        reusable ??
        (await this.api.createSession({
          title: "New conversation",
          ...(provider ? { provider } : {}),
          ...(model ? { model } : {}),
          ...scope,
        }));
      this.sessionProvider.set(session.provider || provider || "");
      this.sessionModel.set(session.model || model || "");
      if (session.workspaceId) {
        this.sessionScope.set("workspace");
        this.sessionWorkspaceId.set(session.workspaceId);
        this.sessionProjectId.set("");
      } else if (session.projectId) {
        this.sessionScope.set("project");
        this.sessionProjectId.set(session.projectId);
        this.sessionWorkspaceId.set("");
      } else {
        this.sessionScope.set("none");
      }
      this.applyExplorerPreference(session.workspaceId || queryWorkspaceId || null);
      await this.router.navigate(["/chat", session.sessionId], { replaceUrl: true });
    } catch (error) {
      this.log.error("Failed to create a harness session", asError(error));
    }
  }

  /**
   * @description Find an existing empty draft session for the same context.
   * @summary Considers at most {@link REUSABLE_DRAFT_CANDIDATE_LIMIT} active
   * sessions titled `"New conversation"` with matching scope, provider, and
   * model, and returns the first whose history is empty. Unreadable history
   * skips the candidate.
   * @param {Object} scope - query scope to match (`projectId`/`workspaceId`).
   * @param {string} [provider] - provider id to match.
   * @param {string} [model] - model id to match.
   * @returns {Promise<HarnessSession | undefined>} a reusable draft, if any.
   * @method
   */
  private async findReusableDraftSession(
    scope: { projectId?: string; workspaceId?: string },
    provider?: string,
    model?: string,
  ): Promise<HarnessSession | undefined> {
    let sessions: HarnessSession[];
    try {
      sessions = await this.api.listSessions();
    } catch {
      return undefined;
    }
    if (!Array.isArray(sessions)) return undefined;
    const candidates = sessions
      .filter((session) => (session.status || "active") === "active")
      .filter((session) => session.title === "New conversation")
      .filter(
        (session) =>
          (session.workspaceId || "") === (scope.workspaceId || "") &&
          (session.projectId || "") === (scope.projectId || ""),
      )
      .filter(
        (session) =>
          (!provider || session.provider === provider) &&
          (!model || session.model === model),
      )
      .slice(0, REUSABLE_DRAFT_CANDIDATE_LIMIT);
    for (const candidate of candidates) {
      try {
        const events = await this.api.history(candidate.sessionId);
        if (!Array.isArray(events) || events.length === 0) {
          return candidate;
        }
      } catch {
        // A candidate whose history cannot be read is skipped.
      }
    }
    return undefined;
  }

  private async restoreHistory(chat: AgentChatComponent): Promise<void> {
    const sessionId = this.sessionId();
    if (!sessionId) return;
    const current = () => !this.destroyed && this.sessionId() === sessionId;
    try {
      await restoreSessionHistory(
        chat,
        () => this.api.history(sessionId),
        current,
      );
    } catch (error) {
      this.log.error(`Failed to restore harness session "${sessionId}"`, asError(error));
    }
  }

  private async loadSession(sessionId: string): Promise<void> {
    try {
      const session = await this.api.ensureSession(sessionId, "New conversation");
      this.sessionTitle.set(session.title ?? "");
      this.sessionModel.set(session.model ?? "");
      this.sessionProvider.set(session.provider ?? "");
      if (session.workspaceId) {
        this.sessionScope.set("workspace");
        this.sessionWorkspaceId.set(session.workspaceId);
        this.sessionProjectId.set("");
      } else if (session.projectId) {
        this.sessionScope.set("project");
        this.sessionProjectId.set(session.projectId);
        this.sessionWorkspaceId.set("");
      } else if (!this.sessionScope()) {
        this.sessionScope.set("none");
      }
      this.applyExplorerPreference(session.workspaceId || null);
    } catch (error) {
      this.log.error(`Failed to load harness session "${sessionId}"`, asError(error));
    }
  }

  private async loadDecisions(sessionId: string): Promise<void> {
    if (!(await this.api.isPluginEnabled("terminal"))) {
      if (this.sessionId() === sessionId) {
        this.decisions.set([]);
        this.decisionError.set(null);
      }
      return;
    }
    try {
      const response = await this.api.terminalInteractions(sessionId);
      if (this.sessionId() !== sessionId) return;
      const interactions = Array.isArray(response) ? response : [];
      this.decisions.set(
        interactions
          .map((interaction) => this.toDecision(interaction))
          .filter((decision): decision is HarnessDecision => Boolean(decision)),
      );
    } catch (error) {
      this.log.error(
        `Failed to load decisions for session "${sessionId}"`,
        asError(error),
      );
    }
  }

  private async loadSessionCost(sessionId: string): Promise<void> {
    // `/ai/cost/totals` is owned by the cost plugin, so neither the `ngOnInit`
    // paramMap load nor the turn-finished effect may request it while the plugin
    // is disabled; clear the stale signal instead. `isPluginEnabled` also
    // resolves `false` when the probe fails, which is the safe outcome here.
    if (!(await this.api.isPluginEnabled("cost"))) {
      if (this.sessionId() === sessionId) this.sessionCost.set(null);
      return;
    }
    try {
      const totals = await this.api.costTotals(sessionId);
      if (this.sessionId() !== sessionId) return;
      this.sessionCost.set(totals.calls > 0 ? totals : null);
    } catch (error) {
      this.log.error(
        `Failed to load the cost totals for session "${sessionId}"`,
        asError(error),
      );
    }
  }

  private async loadPlan(sessionId: string): Promise<void> {
    try {
      const [events, graphSignal] = await Promise.all([
        this.api.history(sessionId),
        this.api.sessionGraphSignal(sessionId).catch(() => null),
      ]);
      if (this.sessionId() !== sessionId) return;
      this.planSteps.set(planStepsFromEvents(events));
      this.sessionInvolved.set(
        graphSignal
          ? graphSignal.involved === true
          : projectSessionInvolvement(events).involved,
      );
    } catch (error) {
      this.log.error(
        `Failed to load the plan for session "${sessionId}"`,
        asError(error),
      );
    }
  }

  private toDecision(
    interaction: TerminalInteractionSnapshot,
  ): HarnessDecision | undefined {    if (interaction.kind === "approval") {
      const payload = interaction.payload as {
        toolName?: string;
        toolDescription?: string;
        reason?: string;
      };
      const answer = interaction.answer as { approved?: boolean } | undefined;
      return {
        id: interaction.id,
        kind: "approval",
        header: payload?.toolName,
        question:
          payload?.toolDescription ||
          payload?.reason ||
          `Approve ${payload?.toolName ?? "tool call"}?`,
        options: [
          {
            label: "Approve",
            consequence: "Allow the tool call to proceed.",
          },
          {
            label: "Reject",
            consequence: "Stop the tool call; the run stays resumable.",
          },
        ],
        recommendation: "Approve",
        chosen:
          answer?.approved === undefined
            ? undefined
            : answer.approved
            ? "Approve"
            : "Reject",
        status: interaction.status,
        createdAt: interaction.createdAt,
      };
    }
    const payload = interaction.payload as {
      questions?: {
        question?: string;
        header?: string;
        options?: { label: string; description?: string }[];
      }[];
    };
    const question = payload?.questions?.[0];
    if (!question?.question || !question.options?.length) return undefined;
    const answer = interaction.answer as
      | { answers?: { selected?: string[] }[] }
      | undefined;
    const selected = answer?.answers?.[0]?.selected ?? [];
    return {
      id: interaction.id,
      kind: "question",
      header: question.header,
      question: question.question,
      options: question.options.map((option) => ({
        label: option.label,
        consequence: option.description,
      })),
      chosen: selected.length ? selected.join(", ") : undefined,
      status: interaction.status,
      createdAt: interaction.createdAt,
    };
  }

  protected answerDecision(event: { id: string; option: string }): void {
    const decision = this.decisions().find((entry) => entry.id === event.id);
    if (!decision) return;
    const approval = decision.kind === "approval";
    if (approval && !this.approvalAccess.ready()) {
      this.decisionError.set({ key: "harness.approvals.auth.required" });
      return;
    }
    this.decisionError.set(null);
    const answer = approval
      ? { approved: event.option === "Approve" }
      : { answers: [{ selected: [event.option] }] };
    const credential = approval
      ? this.approvalAccess.actionCredential()
      : undefined;
    void this.api
      .answerTerminalInteraction(event.id, answer, undefined, {
        kind: decision.kind,
        ...(credential ? { credential } : {}),
      })
      .then((updated) => {
        if (approval) this.approvalAccess.consume();
        const mapped = this.toDecision(updated);
        this.decisions.update((list) =>
          list.map((entry) =>
            entry.id === event.id ? mapped ?? entry : entry,
          ),
        );
      })
      .catch((error: unknown) => {
        const key = approval ? approvalErrorKey(error) : null;
        if (approval && key) this.approvalAccess.invalidate(error);
        if (key) {
          this.decisionError.set({ key, detail: asError(error).message });
        }
        this.log.error("Failed to answer a chat decision", asError(error));
      });
  }

  protected discussDecision(id: string): void {
    const decision = this.decisions().find((entry) => entry.id === id);
    if (!decision) return;
    const chat = this.chat();
    if (!chat) return;
    const draft = chat.draft() ?? "";
    const separator = draft.length > 0 && !draft.endsWith(" ") ? " " : "";
    chat.onDraftInput(`${draft}${separator}${decision.question} `);
  }
}

/** Render a plugin command result as display text. */
function formatCommandResult(result: unknown): string {
  if (result === undefined || result === null) return "";
  if (typeof result === "string") return result;
  try {
    return JSON.stringify(result, null, 2);
  } catch {
    return String(result);
  }
}
