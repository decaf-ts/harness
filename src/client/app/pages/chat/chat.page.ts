import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import { Logging } from "@decaf-ts/logging";
import {
  AgentChatComponent,
  ChatAttachmentInputComponent,
} from "@decaf-ts/for-angular/agent";
import {
  DswComposerShellComponent,
  DswSessionHeaderComponent,
  type DswSessionStatus,
} from "@decaf-ts/for-angular/agent";
import { AtFileComposerComponent } from "@decaf-ts/for-angular/files";
import { HarnessApiClient } from "../../services/harness-api.client";
import { DecafSlotComponent } from "../../plugins/decaf-slot.component";
import { asError } from "../../utils/errors";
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
    DecafTranslatePipe,
    AgentTranslateFallbackPipe,
    DecafSlotComponent,
    ChatSkillsBarComponent,
    HarnessSessionPanelComponent,
    HarnessChatSidebarComponent,
    HarnessWorkflowPanelComponent,
    HarnessComposerAttachmentsComponent,
    HarnessDeliverableListComponent,
  ],
  standalone: true,
})
export class ChatPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessChatPage");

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

  readonly sidebarOpen = signal(false);

  readonly fileDropActive = signal(false);

  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
    // Every session gets a new, empty chat component: load its durable history.
    effect(() => {
      const chat = this.chat();
      if (chat) untracked(() => void this.restoreHistory(chat));
    });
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
    this.route.paramMap.subscribe((params) => {
      const id = params.get("sessionId");
      if (id) {
        this.sessionId.set(id);
        void this.loadSession(id);
      } else {
        this.sessionId.set(null);
        void this.createSession();
      }
    });
    void this.detectFilesSurface();
    void this.loadSkills();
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

  toggleSidebar(): void {
    this.sidebarOpen.update((value) => !value);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  insertFileMention(token: string): void {
    const chat = this.chat();
    if (!chat) return;
    const draft = chat.draft() ?? "";
    const separator = draft.length > 0 && !draft.endsWith(" ") ? " " : "";
    chat.onDraftInput(`${draft}${separator}${token}`);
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

  private async detectFilesSurface(): Promise<void> {
    try {
      await this.api.filesSettings({ quiet: true });
      this.filesSurface.set(true);
    } catch {
      this.filesSurface.set(false);
    }
  }

  private async createSession(): Promise<void> {
    try {
      const session = await this.api.createSession({ title: "New conversation" });
      await this.router.navigate(["/chat", session.sessionId], { replaceUrl: true });
    } catch (error) {
      this.log.error("Failed to create a harness session", asError(error));
    }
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
    } catch (error) {
      this.log.error(`Failed to load harness session "${sessionId}"`, asError(error));
    }
  }
}
