/**
 * @module harness-chat/ui/services/workspace-composer
 * @description What the composer of the chat and the page that places it say to each other.
 */
import type { AgentChatStagedAttachment } from "@decaf-ts/harness-chat/shared";

/** Approval mode choices offered by the composer selector. */
export type WorkspaceApprovalMode = 'agent' | 'edits' | 'auto' | 'full';

/** Approval modes in display order. */
export const WORKSPACE_APPROVAL_MODES: readonly WorkspaceApprovalMode[] = ['agent', 'edits', 'auto', 'full'];

/** What is written in the composer and not sent. */
export interface WorkspaceComposerDraft {
  readonly text: string;
  readonly attachments: readonly AgentChatStagedAttachment[];
  /** Command claim token opening the text, for example `/goal`; absent for a plain draft. */
  readonly command?: string;
}

/** The composer on screen, as the page service reaches it. */
export interface WorkspaceComposer {
  /** Conversation the composer is showing; the key of its unsent draft, in memory and in storage. */
  conversation(): string;
  read(): WorkspaceComposerDraft;
  /** Puts a draft in the composer in place of what it has. */
  show(draft: WorkspaceComposerDraft): void;
  /** Whether the keyboard focus is in the composer or nowhere, so taking it disturbs nobody. */
  mayFocus(): boolean;
}
