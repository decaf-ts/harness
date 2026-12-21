/**
 * @module agent/components/chat-navigation/chat-navigation.component
 * @description Trailing-gutter chat navigation rail with mark previews.
 * @summary Renders one short horizontal mark per user message at a fixed 10 px pitch, keeps the
 * active mark highlighted from the host `activeId`, and shows a preview card with the message
 * title and the following reply preview while a mark is hovered or focused. Activation emits
 * `navigate` with the item id; scrolling and active tracking stay with the chat host.
 * @class DcfChatNavigationComponent
 * @memberOf module:agent/components/chat-navigation/chat-navigation.component
 */
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, model, output, signal } from '@angular/core';
import { DcfButtonComponent, Dynamic } from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { TranslatePipe } from '@ngx-translate/core';
import { HarnessInnerAriaDirective } from '../../../harness/shell/harness-rail/harness-inner-aria.directive';
import { chatNavigationTheme } from './theme';
import type { IChatNavigationTheme } from './theme';

/**
 * One navigable user message of a chat transcript.
 * @interface ChatNavigationItem
 */
export interface ChatNavigationItem {
  /** Stable message id the host anchors and scrolls to. */
  id: string;
  /** Normalized user message text shown as the preview title. */
  title: string;
  /** Plain text of the assistant reply following the message, or an empty string. */
  preview: string;
}

/**
 * @description Chat navigation rail of short horizontal marks in the trailing gutter
 * @summary Shows one mark per user message when at least two items exist and the chat container
 * is wide enough for a 48 px gutter; hover or focus reveals a preview card to the left of the
 * mark; activation emits `navigate` with the item id.
 * @class DcfChatNavigationComponent
 * @memberOf module:agent/components/chat-navigation/chat-navigation.component
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-chat-navigation',
  standalone: true,
  imports: [CommonModule, DcfButtonComponent, TranslatePipe, HarnessInnerAriaDirective],
  templateUrl: './chat-navigation.component.html',
  styleUrl: './chat-navigation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfChatNavigationComponent implements IDecafComponent {
  /** Tailwind class slots of the component. */
  readonly theme: IChatNavigationTheme = chatNavigationTheme;
  /** Navigable user messages in transcript order. */
  readonly items = input<ChatNavigationItem[]>([]);
  /** Id of the currently active mark, or `null`. */
  readonly activeId = input<string | null>(null);
  /** Emits the item id when a mark is activated. */
  readonly navigate = output<string>();
  readonly className = input('');
  readonly uid = input('');
  readonly locale = model('');
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);

  /** Id of the mark currently hovered. */
  readonly hoveredId = signal<string | null>(null);
  /** Id of the mark currently focused. */
  readonly focusedId = signal<string | null>(null);
  /** Effective root classes. */
  readonly elementClass = computed(() => `${this.theme.rail} ${this.className()}`.trim());

  /** Whether the preview card is shown for one mark. */
  previewVisible(id: string): boolean {
    return this.hoveredId() === id || this.focusedId() === id;
  }

  /** Marks one item hovered. */
  handleHover(id: string): void {
    this.hoveredId.set(id);
  }

  /** Clears hover when the pointer leaves the mark wrapper. */
  handleLeave(id: string): void {
    if (this.hoveredId() === id) this.hoveredId.set(null);
  }

  /** Marks one item focused. */
  handleFocus(id: string): void {
    this.focusedId.set(id);
  }

  /** Clears focus when focus leaves the mark wrapper. */
  handleBlur(id: string): void {
    if (this.focusedId() === id) this.focusedId.set(null);
  }

  /** Emits the navigation request for one item. */
  handleSelect(id: string): void {
    this.navigate.emit(id);
  }
}
