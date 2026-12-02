import { Component, OnInit, computed, inject, signal, viewChild } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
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
    DecafSlotComponent,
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
  }

  /**
   * @description Send a composer message through the agent chat
   * @summary No-op when the child chat is not available yet.
   * @param {string} message - the user message to send.
   * @returns {void}
   * @method
   */
  send(message: string): void {
    void this.chat()?.send(message);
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

  private async detectFilesSurface(): Promise<void> {
    try {
      await this.api.filesSettings();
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
