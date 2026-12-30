/**
 * @module harness-chat/ui/services/slash.controller
 * @description The `/` commands of the composer: the menu, the claim chip, the popup select, the feedback
 * dialog and the dispatch of a command line.
 * @summary One instance belongs to one chat component and is built in its injection context.
 */
import { modelKey } from "@decaf-ts/harness-chat/shared";
import {
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  type WritableSignal,
} from "@angular/core";
import { AGENT_COMMAND_TRANSPORT } from "../tokens/agent-chat.tokens";
import { DcfHarnessChatAttachmentInputComponent } from "../components/attachment-input/attachment-input.component";
import { DcfHarnessChatComposerComponent } from "../components/composer/composer.component";
import { DcfHarnessChatSlashCommandsComponent } from "../components/slash-commands/slash-commands.component";
import { DcfHarnessClientCommandsService } from "./harness-client-commands.service";
import { DcfHarnessCommandDirectoryService } from "./harness-command-directory.service";
import { buildCommandMenuRows, resolveMenuRow } from "../components/slash-commands/command-menu";
import { CUSTOM_COMMAND_DEFINITION_ID, resolveCommand } from "@decaf-ts/harness/shared";
import type { CommandDescriptor, CommandResult } from "@decaf-ts/harness/shared";
import { getNgxToast } from "@decaf-ts/for-angular";
import type { AgentChatSlashCommand, AgentChatStagedAttachment } from "@decaf-ts/harness-chat/shared";
import type { CommandMenuRow } from "../components/slash-commands/command-menu";
import type { HarnessCommandPopupOption } from "../components/command-popup-select/command-popup-select.component";
import type { HarnessFeedbackDraft } from "../components/feedback-dialog/feedback-dialog.component";
import { DcfHarnessComposerInsertService } from "@decaf-ts/harness-core/ui/common";
import { WORKSPACE_APPROVAL_MODES } from "./workspace-composer";
import type { WorkspaceApprovalMode } from "./workspace-composer";
import { errorMessageOf } from "../helpers/error-message";
import { AgentChatConversationGoneError } from "./AgentChatService";
import type { HarnessChatHost } from "../components/chat/host";

/** The parts of the chat the commands read and write. */
export interface SlashView {
  host(): HarnessChatHost;
  /** Id of the running chat, used before the page has a session. */
  sessionId(): string;
  readonly draft: WritableSignal<string>;
  readonly attachments: WritableSignal<AgentChatStagedAttachment[]>;
  composer(): DcfHarnessChatComposerComponent | undefined;
  slashMenu(): DcfHarnessChatSlashCommandsComponent | undefined;
  attachmentInput(): DcfHarnessChatAttachmentInputComponent | undefined;
  readonly elementRef: ElementRef<HTMLElement>;
  translateText(key: string, params?: Record<string, unknown>): string;
  showCommandError(text: string): void;
  sendChatMessage(text: string): Promise<void>;
  /** Resumes following the transcript after a command sends a chat message. */
  followLatest?(): void;
  /** Tells the host the draft changed without a composer input event, as chip removal does. */
  draftChanged?(): void;
}

/** A leading-input command claimed in the composer draft. */
interface CommandClaim {
  readonly name: string;
  readonly token: string;
  readonly title: string;
  readonly hint?: string;
  readonly attachments?: boolean;
  /** The chosen menu row, so Send runs that command and not another of its name. */
  readonly row: CommandMenuRow;
}

/** Leading `/command` token of a stored command line, or `null` when it does not start with one. */
function leadingCommandToken(text: string): string | null {
  const match = /^(\/[A-Za-z][A-Za-z0-9_-]{0,63})(?=\s|$)/u.exec(text);
  return match ? match[1] : null;
}

/** Open popup select of a `/model` or `/permission` command row. */
interface CommandPopupState {
  readonly kind: "model" | "permission" | "client";
  readonly row: CommandMenuRow;
}

/**
 * @description State and actions of the `/` commands of one chat
 * @class DcfHarnessChatSlashController
 */
export class DcfHarnessChatSlashController {
  private readonly directory = inject(DcfHarnessCommandDirectoryService);
  private readonly clientCommands = inject(DcfHarnessClientCommandsService);
  private readonly composerInsert = inject(DcfHarnessComposerInsertService);
  private readonly host = () => this.view.host();
  private readonly draft: WritableSignal<string>;
  private readonly attachments: WritableSignal<AgentChatStagedAttachment[]>;
  private readonly composer = () => this.view.composer();
  private readonly slashMenu = () => this.view.slashMenu();
  private readonly attachmentInput = () => this.view.attachmentInput();
  private readonly translateText = (key: string, params?: Record<string, unknown>) => this.view.translateText(key, params);
  private readonly showCommandError = (text: string) => this.view.showCommandError(text);
  private readonly sendChatMessage = (text: string) => this.view.sendChatMessage(text);
  private get elementRef(): ElementRef<HTMLElement> {
    return this.view.elementRef;
  }

  /** Rows of the open client popup, or the text shown instead of them. */
  readonly clientPopup = signal<{
    options: HarnessCommandPopupOption[];
    message: string;
  }>({ options: [], message: "" });
  private readonly commandTransport = inject(AGENT_COMMAND_TRANSPORT);
  private unregisterContext?: () => void;
  /** Current slash query emitted by the composer, or `null` when the draft is not a slash token. */
  readonly slashQuery = signal<string | null>(null);
  /** Whether the command menu is open (typed `/` or the `+` button). */
  readonly commandMenuOpen = signal(false);
  /** Display-ready menu rows built from the effective command catalogue. */
  readonly menuCommands = computed<CommandMenuRow[]>(() =>
    buildCommandMenuRows(
      this.directory.commands(),
      (key, params) => this.translateText(key, params),
      this.directory.skills(),
      this.clientCommands.commands()
    )
  );
  /** Listbox id the composer textarea points at while the menu is open. */
  readonly menuListId = computed(() =>
    this.commandMenuOpen() ? this.slashMenu()?.listId() ?? null : null
  );
  /** Highlighted option id the composer textarea exposes via `aria-activedescendant`. */
  readonly menuActiveDescendant = computed(() =>
    this.commandMenuOpen() ? this.slashMenu()?.activeDescendant() ?? null : null
  );
  /** Leading-input command claimed in the draft; Send dispatches its line. */
  readonly claim = signal<CommandClaim | null>(null);
  /** Open `/model` or `/permission` popup select, or `null`. */
  readonly commandPopup = signal<CommandPopupState | null>(null);
  /** Whether the session feedback dialog is open. */
  readonly feedbackOpen = signal(false);
  /** Guards one command or feedback write while it is in flight. */
  readonly commandBusy = signal(false);
  /** The command line in flight; the next one waits for it. */
  private commandTurn: Promise<void> = Promise.resolve();
  private destroyed = false;
  /** Stored command line waiting for its catalogue row before it becomes a chip. */
  private pendingClaim: { readonly fullText: string; readonly token: string } | null = null;
  /** Options of the open command popup select. */
  readonly popupOptions = computed<HarnessCommandPopupOption[]>(() => {
    const popup = this.commandPopup();
    if (!popup) return [];
    if (popup.kind === "client") return this.clientPopup().options;
    if (popup.kind === "permission") {
      const current = this.host().approvalMode();
      return WORKSPACE_APPROVAL_MODES.map((mode) => ({
        id: mode,
        label: this.translateText(`harness.workspace.approval.mode.${mode}`),
        detail: this.translateText(`harness.workspace.approval.description.${mode}`),
        active: mode === current,
      }));
    }
    const selected = this.host().selectedModel();
    return this.host().models().map((model) => ({
      id: modelKey(model),
      label: model.name,
      ...(model.provider ? { detail: model.provider } : {}),
      active: selected ? modelKey(model) === modelKey(selected) : false,
    }));
  });
  /** Accessible name of the open popup select. */
  readonly popupTitle = computed(() => {
    const row = this.commandPopup()?.row;
    return row
      ? this.translateText("harness.commands.popup.aria", { command: row.name })
      : "";
  });
  /** `/context`: moves focus to the context meter, which shows the reading. */
  registerContextCommand(): void {
    if (this.clientCommands.commands().some((entry) => entry.name === "context")) {
      return;
    }
    this.unregisterContext = this.clientCommands.register({
      name: "context",
      description: () => this.translateText("harness.commands.description.context"),
      ui: {
        kind: "action",
        run: () => {
          const meter = this.elementRef.nativeElement.querySelector<HTMLElement>(
            '[data-testid="chat-context-meter"]'
          );
          if (meter) meter.focus();
          else this.showCommandError(this.translateText("harness.commands.noContext"));
        },
      },
    });
  }
  /** Tracks the composer's slash query and opens or closes the command menu. */
  handleSlashQuery(query: string | null): void {
    const opening = query !== null && !this.commandMenuOpen();
    this.slashQuery.set(query);
    this.commandMenuOpen.set(query !== null);
    // The menu reads the command catalogue again when it opens; plugin notices refresh it while open.
    if (opening) void this.directory.refresh();
  }
  /** Moves the command menu highlight with wrap-around. */
  handleSlashNavigate(delta: number): void {
    this.slashMenu()?.navigate(delta);
  }
  /** Accepts the highlighted command menu row. */
  handleSlashPick(): void {
    this.slashMenu()?.pickActive();
  }
  /** Closes the command menu and returns focus to the composer. */
  handleSlashDismiss(): void {
    this.commandMenuOpen.set(false);
    this.composer()?.focus();
  }
  /** Closes the command menu when its own close output fires. */
  handleCommandDismiss(): void {
    this.commandMenuOpen.set(false);
  }
  /** Toggles the command menu from the composer `+` button. */
  handlePlus(): void {
    this.commandMenuOpen.update((open) => !open);
    if (this.commandMenuOpen()) void this.directory.refresh();
    this.composer()?.focus();
  }
  /**
   * @description Handles accepting one command menu row
   * @summary Closes the menu and runs the row's dispatch kind: File opens the
   * attachment picker, Model and Permission open the popup select, Plan
   * dispatches `/plan`, Goal and Feedback claim the draft (a bare Feedback
   * opens the dialog), and Compact, Export and plugin rows dispatch at once.
   * @param {AgentChatSlashCommand} command - accepted menu row.
   * @return {void}
   */
  handleCommandSelect(command: AgentChatSlashCommand): void {
    this.commandMenuOpen.set(false);
    const row = command as CommandMenuRow;
    if (row.skill === true) {
      this.applySkillPick(row);
      return;
    }
    const kind = row.kind ?? "execute";
    if (row.capability === "file" || command.name === "file") {
      this.attachmentInput()?.openPicker(new Event("click"));
      this.composer()?.focus();
      return;
    }
    if (row.client?.ui.kind === "action") {
      this.runClientAction(row);
      return;
    }
    if (kind === "popupSelect") {
      this.openCommandPopup(row);
      return;
    }
    if (row.capability === "plan") {
      void this.runPlanAction(row);
      return;
    }
    if (kind === "leadingInput") {
      if (row.capability === "feedback") {
        this.openFeedbackDialog();
        return;
      }
      this.applyClaim(row);
      return;
    }
    void this.dispatchCommandLine(`/${row.name}`, row);
  }
  /** Routes a typed slash line against the effective command catalogue. */
  async handleTypedCommand(line: string): Promise<void> {
    const trimmed = line.trim();
    const token = trimmed.slice(1).split(/\s+/)[0] ?? "";
    const args = trimmed.slice(1 + token.length).trim();
    const row = token ? this.resolveRow(token) : undefined;
    if (!row) {
      this.showCommandError(
        this.translateText("harness.commands.unknown", { name: token })
      );
      return;
    }
    if (row.skill === true) {
      await this.sendChatMessage(trimmed);
      return;
    }
    const bare = args.length === 0;
    if (row.client && bare) {
      this.handleCommandSelect(row);
      return;
    }
    if (row.capability === "feedback" && bare) {
      this.openFeedbackDialog();
      return;
    }
    if (
      (row.capability === "model" || row.capability === "permission") &&
      bare
    ) {
      this.openCommandPopup(row);
      return;
    }
    if (row.capability === "file" && bare) {
      this.attachmentInput()?.openPicker(new Event("click"));
      this.clearComposer();
      return;
    }
    await this.dispatchCommandLine(trimmed, row);
  }
  /** Resolves a typed token (exact name before alias) to its menu row. */
  private resolveRow(token: string): CommandMenuRow | undefined {
    return resolveMenuRow(
      token.toLowerCase(),
      this.menuCommands(),
      resolveCommand as (
        token: string,
        descriptors: readonly CommandDescriptor[]
      ) => CommandDescriptor | undefined,
      this.directory.commands()
    );
  }
  /** Accepts a skill row as chat text: writes `/<name> ` into the composer draft. */
  private applySkillPick(row: CommandMenuRow): void {
    const text = `/${row.name} `;
    this.draft.set(text);
    this.composer()?.setDraft(text);
    this.slashQuery.set(null);
    this.composer()?.focus();
  }
  /** Builds the claim of one leading-input row. */
  private claimOf(row: CommandMenuRow): CommandClaim {
    return {
      row,
      name: row.name,
      token: `/${row.name}`,
      title: row.title,
      ...(row.hint ? { hint: row.hint } : {}),
      ...(row.attachments === true ? { attachments: true } : {}),
    };
  }
  /** Claims a leading-input row into the draft and consumes the trigger token. */
  private applyClaim(row: CommandMenuRow): void {
    this.pendingClaim = null;
    this.claim.set(this.claimOf(row));
    this.commandMenuOpen.set(false);
    this.slashQuery.set(null);
    this.clearDraftText();
    this.composer()?.focus();
  }
  /** Releases the active claim and tells the host so the stored text drops the command token. */
  handleRemoveClaim(): void {
    this.pendingClaim = null;
    this.claim.set(null);
    this.view.draftChanged?.();
    this.composer()?.focus();
  }
  /** Drops a stored command line still waiting for its catalogue row. */
  cancelPendingClaim(): void {
    this.pendingClaim = null;
  }
  /**
   * Restores the command chip of a stored draft once its catalogue row resolves.
   * @param text - stored draft line, with or without the leading command token.
   * @param command - stored claim token; when absent, a leading `/command` is re-claimed.
   * @return {void}
   */
  restoreDraftClaim(text: string, command?: string): void {
    this.pendingClaim = null;
    if (!text) return;
    const token = command?.trimEnd() ?? leadingCommandToken(text);
    if (!token || !/^\/\S+$/u.test(token) || !text.startsWith(token)) return;
    this.pendingClaim = { fullText: text, token };
    this.tryRestorePendingClaim();
  }
  /** Applies the waiting stored command claim when the catalogue can resolve its row. */
  private tryRestorePendingClaim(): void {
    const pending = this.pendingClaim;
    if (!pending) return;
    if (this.claim() || this.draft() !== pending.fullText) {
      this.pendingClaim = null;
      return;
    }
    const row = this.resolveRow(pending.token.slice(1));
    if (!row) return;
    if ((row.kind ?? "execute") !== "leadingInput" || row.capability === "feedback") {
      this.pendingClaim = null;
      return;
    }
    this.pendingClaim = null;
    this.claim.set(this.claimOf(row));
    const rest = pending.fullText.slice(pending.token.length);
    this.draft.set(rest.startsWith(" ") ? rest.slice(1) : rest);
  }
  /** Opens the `/model` or `/permission` popup over the composer; the draft stays. */
  private openCommandPopup(row: CommandMenuRow): void {
    this.commandMenuOpen.set(false);
    this.commandPopup.set({
      kind: row.client
        ? "client"
        : row.capability === "permission"
          ? "permission"
          : "model",
      row,
    });
    if (row.client) void this.loadClientOptions(row);
  }
  /** Loads the rows of a client popup; a failure is shown in the popup. */
  private async loadClientOptions(row: CommandMenuRow): Promise<void> {
    const ui = row.client?.ui;
    if (ui?.kind !== "popupSelect") return;
    this.clientPopup.set({
      options: [],
      message: this.translateText("harness.commands.popup.loading"),
    });
    try {
      const options = await ui.options(this.clientContext());
      if (this.commandPopup()?.row !== row) return;
      this.clientPopup.set({ options: [...options], message: "" });
    } catch (error) {
      if (this.commandPopup()?.row !== row) return;
      this.clientPopup.set({ options: [], message: errorMessageOf(error) });
    }
  }
  /** Consumes the trigger token and runs a client action command. */
  private runClientAction(row: CommandMenuRow): void {
    const ui = row.client?.ui;
    if (ui?.kind !== "action") return;
    this.clearDraftText();
    ui.run(this.clientContext());
  }
  private clientContext(): { sessionId: string | null } {
    return { sessionId: this.host().sessionId() };
  }
  /** Applies the accepted popup option and keeps the draft. */
  handlePopupPick(option: HarnessCommandPopupOption): void {
    const popup = this.commandPopup();
    if (!popup) return;
    const ui = popup.row.client?.ui;
    if (ui?.kind === "popupSelect") {
      void Promise.resolve(ui.onSelect(option, this.clientContext())).catch(
        (error: unknown) => this.showCommandError(errorMessageOf(error))
      );
    } else if (popup.kind === "permission") {
      this.host().selectApprovalMode(option.id as WorkspaceApprovalMode);
    } else {
      const model = this.host().models().find((entry) => modelKey(entry) === option.id);
      if (model) this.host().selectModel(model);
    }
    this.commandPopup.set(null);
    this.composer()?.focus();
  }
  /** Closes the popup and returns focus to the composer. */
  handlePopupDismiss(): void {
    this.commandPopup.set(null);
    this.composer()?.focus();
  }
  /** Opens the feedback dialog and consumes the bare `/feedback` trigger. */
  openFeedbackDialog(): void {
    this.commandMenuOpen.set(false);
    this.slashQuery.set(null);
    this.clearDraftText();
    this.feedbackOpen.set(true);
  }
  /** Posts the dialog feedback, shows the toast and closes the dialog on success. */
  async handleFeedbackSubmit(
    feedback: HarnessFeedbackDraft
  ): Promise<void> {
    if (this.commandBusy()) return;
    this.commandBusy.set(true);
    try {
      const sessionId = await this.host().adoptSession();
      if (sessionId) this.composerInsert.adopt(sessionId);
      if (!sessionId) throw new Error("No active session");
      await this.commandTransport.recordFeedback(sessionId, feedback);
      this.feedbackOpen.set(false);
      void getNgxToast().success(
        this.translateText("harness.commands.feedback.recorded")
      );
    } catch {
      void getNgxToast().error(
        this.translateText("harness.commands.feedback.failed")
      );
    } finally {
      this.commandBusy.set(false);
    }
  }
  /** Dispatches `/plan` from its menu action, toasts the new state and refreshes the row. */
  private async runPlanAction(row: CommandMenuRow): Promise<void> {
    if (this.commandBusy()) return;
    this.commandBusy.set(true);
    try {
      const sessionId = await this.host().adoptSession();
      if (sessionId) this.composerInsert.adopt(sessionId);
      if (!sessionId) throw new Error("No active session");
      const execution = await this.commandTransport.execute(sessionId, {
        line: "/plan",
      });
      const result = execution.result;
      if (result.kind !== "success") {
        this.showCommandError(result.text);
        return;
      }
      if (result.text) void getNgxToast().success(result.text);
      await this.afterDispatchSuccess(result, row, sessionId);
      this.consumeTriggerToken();
    } catch (error) {
      this.showCommandError(errorMessageOf(error));
    } finally {
      this.commandBusy.set(false);
    }
  }
  /**
   * @description Sends one slash-command line through the command transport
   * @summary Refuses attachments unless the command declares them, adopts a
   * new conversation's session before the write and empties the composer as soon
   * as the line is taken, so what is typed meanwhile is kept. Lines run one
   * after another. A handler error or a failed request gives draft, claim and
   * attachments back when the composer is still empty. A custom command is
   * expanded and sent as a chat message instead.
   * @param {string} line - complete slash-command line.
   * @param {CommandMenuRow} [row] - resolved catalogue row, when known.
   * @return {Promise<void>}
   */
  private dispatchCommandLine(
    line: string,
    row?: CommandMenuRow
  ): Promise<void> {
    const staged = [...this.attachments()];
    const acceptsAttachments = row?.attachments === true;
    if (staged.length > 0 && !acceptsAttachments) {
      this.showCommandError(
        this.translateText("harness.commands.attachmentsUnsupported")
      );
      return Promise.resolve();
    }
    const draft = this.draft();
    const claim = this.claim();
    const kept = { text: this.lineOf(draft), attachments: staged };
    const conversation = this.view.sessionId();
    this.clearComposer();
    const restore = (gone = false): void => {
      if (gone) {
        if (this.destroyed) return;
        const current = this.claim() ? this.lineOf(this.draft()) : this.draft();
        if (!current.trim() && !this.attachments().length) {
          this.draft.set(draft);
          this.composer()?.setDraft(draft);
          this.claim.set(claim);
          this.attachments.set(staged);
          this.view.draftChanged?.();
          return;
        }
        if (kept.text && !current.includes(kept.text)) {
          const text = current ? `${current}\n\n${kept.text}` : kept.text;
          this.draft.set(text);
          this.composer()?.setDraft(text);
          this.attachments.update((list) => {
            const next = [...list];
            for (const entry of staged) {
              if (
                next.some(
                  (known) =>
                    known.id === entry.id ||
                    (!!known.file && known.file === entry.file) ||
                    (!!known.attachmentId && known.attachmentId === entry.attachmentId)
                )
              ) {
                continue;
              }
              next.push(entry);
            }
            return next;
          });
          this.view.draftChanged?.();
        }
        return;
      }
      if (this.destroyed || this.view.sessionId() !== conversation) {
        this.host().keepDraft(conversation, kept);
        return;
      }
      if (this.draft() || this.claim() || this.attachments().length) return;
      this.draft.set(draft);
      this.composer()?.setDraft(draft);
      this.claim.set(claim);
      this.attachments.set(staged);
    };
    // runCommandLine never rejects, so one failure does not stop the next line
    this.commandTurn = this.commandTurn.then(() =>
      this.runCommandLine(line, row, staged, conversation, restore)
    );
    return this.commandTurn;
  }
  /** Runs one taken command line; `restore` gives it back after a failure. */
  private async runCommandLine(
    line: string,
    row: CommandMenuRow | undefined,
    staged: AgentChatStagedAttachment[],
    conversation: string,
    restore: (gone?: boolean) => void
  ): Promise<void> {
    // a line runs, and its prompt is sent, only in the conversation where it was written
    const assertOpen = (): void => {
      if (this.view.sessionId() === conversation) return;
      throw new Error(this.translateText("harness.workspace.composer.conversationChanged"));
    };
    this.commandBusy.set(true);
    try {
      assertOpen();
      const sessionId = await this.host().adoptSession();
      assertOpen();
      if (sessionId) this.composerInsert.adopt(sessionId);
      if (!sessionId) throw new Error("No active session");
      if (
        row?.definitionId === CUSTOM_COMMAND_DEFINITION_ID &&
        this.commandTransport.expand
      ) {
        // the expanded prompt goes through the chat, so the turn streams live
        const { prompt } = await this.commandTransport.expand(sessionId, line, row.id);
        assertOpen();
        await this.host().sendMessage(prompt, staged);
        this.view.followLatest?.();
        return;
      }
      const execution = await this.commandTransport.execute(sessionId, {
        line,
        ...(staged.length > 0 ? { attachments: staged } : {}),
      });
      const result = execution.result;
      if (result.kind !== "success") {
        this.showCommandError(result.text);
        restore();
        return;
      }
      await this.afterDispatchSuccess(result, row, sessionId);
    } catch (error) {
      restore(error instanceof AgentChatConversationGoneError);
      // a refused custom command carries a code; the prose is ours
      const refused = (error as { detail?: { code: string; params?: Record<string, unknown> } })
        .detail;
      this.showCommandError(
        refused
          ? this.translateText(`settings.commands.errors.${refused.code}`, refused.params)
          : errorMessageOf(error)
      );
    } finally {
      this.commandBusy.set(false);
    }
  }
  /** Applies a settled command's side effects and appends its transcript row. */
  private async afterDispatchSuccess(
    result: CommandResult,
    row: CommandMenuRow | undefined,
    sessionId: string
  ): Promise<void> {
    if (row?.capability === "export") {
      try {
        await this.commandTransport.downloadExport(sessionId);
      } catch (error) {
        this.showCommandError(errorMessageOf(error));
      }
    }
    if (row?.capability === "model" && result.kind === "success") {
      this.applyModelResult(result.text);
    }
    await this.host().refreshCommandTranscript(sessionId);
  }
  /** Mirrors a `Model: <provider>/<model>` result into the model selector. */
  private applyModelResult(text: string | undefined): void {
    const match = /^Model:\s*([^/]+)\/(.+)$/.exec((text ?? "").trim());
    if (!match) return;
    const provider = match[1].trim();
    const modelId = match[2].trim();
    const entry = this.host()
      .models()
      .find(
        (model) => model.id === modelId && (!model.providerId || model.providerId === provider)
      );
    if (entry) this.host().selectModel(entry);
  }
  /** A draft as one text, with the command chosen for it. */
  lineOf(draft: string): string {
    const command = this.claim()?.token;
    if (!command) return draft;
    return draft ? `${command} ${draft}` : command;
  }
  /** Clears the draft, claim, attachments and trigger state after success. */
  clearComposer(): void {
    this.claim.set(null);
    this.attachments.set([]);
    this.clearDraftText();
  }
  /** Clears the draft text and any slash trigger token. */
  clearDraftText(): void {
    this.pendingClaim = null;
    this.draft.set("");
    this.composer()?.setDraft("");
    this.slashQuery.set(null);
    this.commandMenuOpen.set(false);
  }
  /** Clears a typed slash trigger token from the draft, leaving plain text intact. */
  private consumeTriggerToken(): void {
    const draft = this.draft().trim();
    if (draft.startsWith("/") && !/\s/.test(draft)) {
      this.clearDraftText();
    }
  }

  /** @param {SlashView} view - the parts of the chat the commands read and write. */
  constructor(private readonly view: SlashView) {
    this.draft = view.draft;
    this.attachments = view.attachments;
    effect(() => {
      const sessionId = this.host().sessionId() ?? this.view.sessionId() ?? null;
      // command files depend on the workspace, also before a session exists
      this.host().catalogScope();
      untracked(() => {
        void this.directory.load(sessionId);
      });
    });
    effect(() => {
      const text = this.draft();
      const rows = this.menuCommands();
      untracked(() => {
        if (this.pendingClaim && this.pendingClaim.fullText !== text) this.pendingClaim = null;
        this.tryRestorePendingClaim();
        const match = /^\/([A-Za-z][A-Za-z0-9_-]{0,63}) $/.exec(text);
        if (!match || !rows.length) return;
        const row = this.resolveRow(match[1]);
        if (!row || (row.kind ?? "execute") !== "leadingInput") return;
        this.applyClaim(row);
      });
    });
  }

  /**
   * @description Takes a composer submission that is a command
   * @summary A claimed draft dispatches its command line and a line starting with `/` routes as a typed
   * command (also while a turn runs).
   * @param {string} text - trimmed composer draft.
   * @returns {Promise<void> | null} the command in flight, or `null` when the text is a chat message.
   */
  route(text: string): Promise<void> | null {
    const claimed = this.claim();
    if (claimed) {
      // typing the chosen command again replaces the chip, not its arguments
      const typed = text === claimed.token || text.startsWith(`${claimed.token} `);
      const line = typed ? text : `/${claimed.name}${text ? ` ${text}` : ""}`;
      return this.dispatchCommandLine(line, claimed.row);
    }
    return text.startsWith("/") ? this.handleTypedCommand(text) : null;
  }

  /** Removes the client commands the controller registered. */
  destroy(): void {
    this.destroyed = true;
    this.unregisterContext?.();
  }
}
