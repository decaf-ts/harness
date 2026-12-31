/**
 * @module harness-chat/ui/components/chat/host
 * @description What a page gives the chat.
 * @summary The page owns the conversation settings and what happens to each action; the chat only draws them.
 * The names and signatures are those of the service the Workspace page binds.
 */
import type { Signal } from "@angular/core";
import type { TerminalInteractionSnapshot, TerminalQuestionResult } from "@decaf-ts/for-angular/terminal";
import type { SessionTurnProjection } from "@decaf-ts/harness/shared";
import type { GoalView } from "@decaf-ts/harness/shared";
import type { HarnessFilesSettings, HarnessWorkspaceIndex } from "@decaf-ts/harness-core/ui/common";
import type { WorkspaceApprovalMode, WorkspaceComposerDraft } from "../../services/workspace-composer";
import type { AgentChatModel, AgentChatModelFavorite, AgentChatStagedAttachment } from "../../../shared/types";

/**
 * @description State and actions of the conversation one chat shows
 * @interface HarnessChatHost
 */
export interface HarnessChatHost {
  /** Open session, or `null` before the first message. */
  readonly sessionId: Signal<string | null>;
  /** Whether the open session transcript is being read; keeps the empty layout from flashing. */
  readonly transcriptLoading: Signal<boolean>;
  /** Whether the composer takes nothing now: the first message is being prepared, or its page is being left. */
  readonly composerBusy: Signal<boolean>;
  /**
   * Whether this chat takes what comes from outside it: an inserted text, a focus request, and a file pasted or
   * dropped outside every chat. Not so for a page kept behind, nor for a second chat without the focus; its
   * composer still works when used directly.
   */
  isOpen(): boolean;
  /** Whether the page's part at the end of the composer needs the whole row, as while it records. */
  readonly composerEndExpanded: Signal<boolean>;
  /** Changes when the command catalogue of another place applies, as the workspace of the page does. */
  readonly catalogScope: Signal<string | null>;
  /** Models offered by the provider catalogue. */
  readonly models: Signal<AgentChatModel[]>;
  readonly selectedModel: Signal<AgentChatModel | null>;
  /** Whether the model may be chosen: `agent` shows the one of the agent and lets no other be picked, `none` draws no selector. Absent is `choose`. */
  readonly modelSeat?: Signal<"choose" | "agent" | "none">;
  /** Text key of an empty conversation; absent is the greeting. */
  readonly emptyText?: Signal<string | null>;
  /** Reasoning effort id, or `null` for the provider default. */
  readonly selectedEffort: Signal<string | null>;
  readonly fastMode: Signal<boolean>;
  readonly autoCompact: Signal<"auto" | "200k" | "1m">;
  readonly favorites: Signal<AgentChatModelFavorite[]>;
  /** Context reading of the last run, or `null`. */
  readonly contextReading: Signal<{ used: number; window: number } | null>;
  /** Whether no provider can answer; the chat then links to the providers settings. */
  readonly noProvider: Signal<boolean>;
  /** Messages waiting for the running turn. */
  readonly queued: Signal<readonly { readonly id: string; readonly text: string }[]>;
  /** Turns of the session with their usage. */
  readonly turns: Signal<SessionTurnProjection[]>;
  /** Goal of the open conversation with its activation, or `null`. */
  readonly goal: Signal<GoalView | null>;
  readonly approvalMode: Signal<WorkspaceApprovalMode | "read-only">;
  /** Oldest pending approval of the session, or `null`. */
  readonly pendingApproval: Signal<TerminalInteractionSnapshot | null>;
  /** Oldest question of the agent waiting for an answer, or `null`. */
  readonly pendingQuestion: Signal<TerminalInteractionSnapshot | null>;
  /** Secret an answer to an approval still needs, or `null`. */
  readonly approvalSecret: Signal<"token" | "pin" | null>;
  /** Digits of the PIN asked, `0` when they are not known. */
  readonly approvalPinLength: Signal<number>;

  /** Sends one message, or queues it while a turn runs unless `interrupt`. Rejects when it is not taken. */
  sendMessage(message: string, attachments?: AgentChatStagedAttachment[], interrupt?: boolean): Promise<void>;
  /** Gives a new conversation its session before a write; `null` when there is none. */
  adoptSession(): Promise<string | null>;
  /** Gives back a text that was not taken to its conversation, open or not. */
  keepDraft(conversation: string, draft: WorkspaceComposerDraft): void;
  /**
   * Tells the page that the open conversation's composer changed by the user or by the composer itself
   * (a sent or cleared draft arrives as empty text), so its unsent text can be kept across reloads.
   * Absent on hosts that keep no draft of their own.
   */
  draftChanged?(draft: WorkspaceComposerDraft): void;
  selectModel(model: AgentChatModel): void;
  selectProvider(providerId: string): void;
  selectEffort(effort: string | null): void;
  selectFastMode(enabled: boolean): void;
  selectAutoCompact(value: "auto" | "200k" | "1m"): void;
  toggleFavorite(entry: AgentChatModelFavorite): void;
  selectApprovalMode(mode: WorkspaceApprovalMode): void;
  /** Resolves `true` when the answer was taken. */
  answerApproval(id: string, approved: boolean, reason?: string): Promise<boolean>;
  submitApprovalSecret(typed: string): void;
  /** Sends the answers of a question, or cancels it with `null`. Rejects when it is not taken. */
  answerQuestion(id: string, answer: TerminalQuestionResult | null): Promise<void>;
  rollbackToMessage(sessionId: string, messageId: string): Promise<unknown>;
  forkFromMessage(sessionId: string, messageId: string): Promise<unknown>;
  /** Replaces the active goal's objective. */
  editGoal(objective: string): Promise<void>;
  /** Pauses the active goal. */
  pauseGoal(): Promise<void>;
  /** Resumes the active goal. */
  resumeGoal(): Promise<void>;
  /** Clears the active goal. */
  clearGoal(): Promise<void>;
  refreshCommandTranscript(sessionId?: string | null): Promise<void>;
  /** Settings of the `@path` mentions, or `null` when the page offers no file search. */
  loadFileSettings(): Promise<HarnessFilesSettings | null>;
  /** Files of one session, or of the default place without an id. */
  loadFileIndex(sessionId?: string): Promise<HarnessWorkspaceIndex>;
  /** Opens the conversation in which an asked agent works; absent: the action is not drawn. */
  openTalk?(taskId: string): void;
  openProviders(): void;
}
