/**
 * @module app/components/workspace-chat/workspace-chat.component
 * @description Conversation area and composer of the workspace page.
 * @summary Projects the shared {@link AgentChatService} transcript into the library chat conversation and
 * message components, and hosts the library chat composer wired to the shared chat state and the
 * {@link WorkspacePageService} send pipeline.
 * @class WorkspaceChatComponent
 * @memberOf module:app/components/workspace-chat/workspace-chat.component
 */
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Dynamic } from '@decaf-ts/for-angular';
import {
  AgentChatService,
  DcfChatConversationComponent,
  DcfChatMessageComponent,
  DcfChatThinkingMessageComponent,
} from '@harness/agent';
import { DcfChatComposerComponent, DcfChatModelSelectorComponent } from '@harness/agent';
import type { AgentChatModel } from '@harness/agent';
import { WorkspacePageService } from '../../services/workspace-page.service';
import { workspaceChatTheme } from './theme';
import type { IWorkspaceChatTheme } from './theme';

@Dynamic()
@Component({
  selector: 'app-workspace-chat',
  standalone: true,
  imports: [
    DcfChatConversationComponent,
    DcfChatMessageComponent,
    DcfChatThinkingMessageComponent,
    DcfChatComposerComponent,
    DcfChatModelSelectorComponent,
  ],
  templateUrl: './workspace-chat.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceChatComponent {
  /** Tailwind class slots of the component. */
  protected readonly theme: IWorkspaceChatTheme = workspaceChatTheme;

  /** Shared chat state provided at the application root. */
  private readonly chat = inject(AgentChatService);
  /** Shared state of the Workspace page slots. */
  private readonly page = inject(WorkspacePageService);

  /** Transcript messages. */
  protected readonly messages = this.chat.messages;
  /** Whether a response is running. */
  protected readonly running = this.chat.running;
  /** Last surfaced error, or `null`. */
  protected readonly error = this.chat.error;
  /** Models offered by the provider catalogue. */
  protected readonly models = this.page.models;
  /** Selected model. */
  protected readonly selectedModel = this.page.selectedModel;
  /** Selected reasoning effort id, or `null` for the provider default. */
  protected readonly selectedEffort = this.page.selectedEffort;
  /** Composer draft text. */
  protected readonly draft = signal('');
  /** Thinking placeholder shows while no assistant message is streaming yet. */
  protected readonly showThinking = computed(
    () => this.running() && !this.messages().some((message) => message.streaming === true)
  );

  /** Keeps the draft in sync with the textarea. */
  handleDraftChange(value: string): void {
    this.draft.set(value);
  }

  /** Sends the trimmed prompt with the curated model selection. */
  async handleSend(message: string): Promise<void> {
    await this.page.sendMessage(message);
  }

  /** Selects the model and resets the effort to the model default. */
  protected handleModelChange(model: AgentChatModel): void {
    this.page.selectModel(model);
  }

  /** Selects the reasoning effort, or `undefined` for the provider default. */
  protected handleEffortChange(effort: string | undefined): void {
    this.page.selectEffort(effort ?? null);
  }

  /** Stops the active run. */
  async handleStop(): Promise<void> {
    await this.chat.cancel();
  }
}
