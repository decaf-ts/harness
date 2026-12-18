/**
 * @module app/components/workspace-chat/workspace-chat.component
 * @description Conversation area of the workspace page.
 * @summary Projects the shared {@link AgentChatService} transcript into the library chat conversation and
 * message components. The composer lives in the separate `bottom` slot and shares the same service.
 * @class WorkspaceChatComponent
 * @memberOf module:app/components/workspace-chat/workspace-chat.component
 */
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Dynamic } from '@decaf-ts/for-angular';
import {
  AgentChatService,
  DcfChatConversationComponent,
  DcfChatMessageComponent,
  DcfChatThinkingMessageComponent,
} from '@decaf-ts/for-angular/agent';
import { workspaceChatTheme } from './theme';
import type { IWorkspaceChatTheme } from './theme';

@Dynamic()
@Component({
  selector: 'app-workspace-chat',
  standalone: true,
  imports: [DcfChatConversationComponent, DcfChatMessageComponent, DcfChatThinkingMessageComponent],
  templateUrl: './workspace-chat.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceChatComponent {
  /** Tailwind class slots of the component. */
  protected readonly theme: IWorkspaceChatTheme = workspaceChatTheme;

  /** Shared chat state provided at the application root. */
  private readonly chat = inject(AgentChatService);

  /** Transcript messages. */
  protected readonly messages = this.chat.messages;
  /** Whether a response is running. */
  protected readonly running = this.chat.running;
  /** Last surfaced error, or `null`. */
  protected readonly error = this.chat.error;
  /** Thinking placeholder shows while no assistant message is streaming yet. */
  protected readonly showThinking = computed(
    () => this.running() && !this.messages().some((message) => message.streaming === true)
  );
}
