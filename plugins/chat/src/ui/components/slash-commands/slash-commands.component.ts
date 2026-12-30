/**
 * @module harness-chat/ui/components/slash-commands/slash-commands.component
 * @description Filterable slash-command list for the chat composer.
 */
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  model,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import {
  AngularEngineKeys,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfEmptyStateComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
  NgxMediaService,
} from '@decaf-ts/for-angular';
import { HarnessInnerAriaDirective } from '@decaf-ts/harness-core/ui/common';
import type { AgentChatSlashCommand } from '../../../shared/types';
import { filterCommandMenuRows } from './command-menu';
import type { IChatSlashCommandsTheme } from './theme';
import { chatSlashCommandsTheme } from './theme';

/** Slash-command menu for the composer: sections, glyph rows, fuzzy ranking and keys. */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-slash-commands',
  standalone: true,
  imports: [
    CommonModule,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfEmptyStateComponent,
    DcfIconComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
  ],
  templateUrl: './slash-commands.component.html',
  styleUrl: './slash-commands.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatSlashCommandsComponent implements IDecafComponent {
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Commands offered by the menu, in display order. */
  readonly commands = input<AgentChatSlashCommand[]>([]);
  /** Current query typed after the slash, with or without its leading `/`. */
  readonly query = input('');
  /** Whether the menu is open. */
  readonly open = input(true);
  /** Optional accessible name override for the command list. */
  readonly ariaLabel = input('');
  /** Caller-provided classes appended to the root theme slot. */
  readonly className = input('');
  /** Per-instance identifier for the shared component contract. */
  readonly uid = input(`dcf-chat-slash-commands-${generateRandomValue()}`);
  /** Current locale model for the shared component contract. */
  readonly locale = model('');
  /** Refreshing model for the shared component contract. */
  readonly refreshing = model(false);
  /** Whether this component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Emits the selected command. */
  // Public event name is already in use.
  readonly select = output<AgentChatSlashCommand>();
  /** Emits when the menu should close. */
  // Public event name is already in use.
  readonly close = output<void>();

  /** Consumer theme override merged one level over `chatSlashCommandsTheme`. */
  readonly theme = input<Partial<IChatSlashCommandsTheme>>();
  /** Theme slots of the menu after the consumer override. */
  protected readonly resolvedTheme = computed<IChatSlashCommandsTheme>(() =>
    mergeTheme<IChatSlashCommandsTheme>(chatSlashCommandsTheme, this.theme())
  );
  readonly elementClass = computed(
    () => `${this.resolvedTheme().root} ${this.className()}`.trim()
  );
  readonly normalizedQuery = computed(() =>
    this.query().replace(/^\//, '').trim().toLowerCase()
  );
  readonly filtered = computed<AgentChatSlashCommand[]>(() =>
    filterCommandMenuRows(this.commands(), this.query())
  );
  readonly activeIndex = linkedSignal<AgentChatSlashCommand[], number>({
    source: () => this.filtered(),
    computation: () => 0,
  });
  readonly list = viewChild<ElementRef<HTMLElement>>('list');
  /** Stable DOM id of this instance's listbox, referenced by `aria-controls`. */
  readonly listId = computed(() => `${this.uid()}-listbox`);
  readonly activeDescendant = computed(() =>
    this.filtered().length > 0 ? this.optionId(this.activeIndex()) : null
  );
  readonly emptyLabelKey = 'component.agent.slash_commands.empty';

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.elementRef,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          dark
        )
      );
    });
    effect(() => {
      const index = this.activeIndex();
      void this.filtered();
      queueMicrotask(() => this.scrollActiveIntoView(index));
    });
  }

  /** Stable DOM id for an option, derived from `uid`. */
  optionId(index: number): string {
    return `${this.uid()}-option-${index}`;
  }

  /** Localized title of a row; the client File row and legacy rows fall back to the name. */
  titleOf(command: AgentChatSlashCommand): string {
    return command.title ?? command.name;
  }

  /** `/name` alias shown when the localized title differs from the registered name. */
  aliasOf(command: AgentChatSlashCommand): string | null {
    const title = this.titleOf(command);
    return title.toLowerCase() === command.name.toLowerCase()
      ? null
      : `/${command.name}`;
  }

  /** Icon sprite glyph of a row; plugin rows without an icon keep the terminal glyph. */
  glyphOf(command: AgentChatSlashCommand): string {
    return command.glyph ?? 'terminal';
  }

  /**
   * @description Section heading translation key preceding a row, when any
   * @summary Headings render only on an empty query and when the row opens a
   * new section; a typed query drops every heading.
   * @param {number} index - row index in the filtered list.
   * @return {string | null} the translation key of the heading, or `null`.
   */
  sectionHeading(index: number): string | null {
    if (this.normalizedQuery().length > 0) return null;
    const rows = this.filtered();
    const section = rows[index]?.section;
    if (!section) return null;
    if (index > 0 && rows[index - 1]?.section === section) return null;
    return `harness.commands.section.${section}`;
  }

  /** Handles keyboard navigation while the menu is open. */
  onKeydown(event: KeyboardEvent): void {
    if (!this.open()) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.navigate(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.navigate(-1);
        break;
      case 'Home':
        event.preventDefault();
        this.setActive(0);
        break;
      case 'End':
        event.preventDefault();
        this.setActive(this.filtered().length - 1);
        break;
      case 'Enter':
        event.preventDefault();
        this.pickActive();
        break;
      case 'Tab':
        event.preventDefault();
        if (event.shiftKey) this.dismiss();
        else this.pickActive();
        break;
      case 'Escape':
        event.preventDefault();
        this.dismiss();
        break;
    }
  }

  /** Moves the highlight by a keyboard delta, wrapping at the ends. */
  navigate(delta: number): void {
    this.move(delta);
  }

  /** Accepts the highlighted row, if any. */
  pickActive(): void {
    this.selectActive();
  }

  /** Requests that the host close the menu. */
  dismiss(): void {
    this.close.emit();
  }

  /** Highlights the next or previous command, wrapping at the ends. */
  move(delta: number): void {
    const total = this.filtered().length;
    if (total === 0) return;
    this.setActive((this.activeIndex() + delta + total) % total);
  }

  /** Highlights an explicit index when it is in range. */
  setActive(index: number): void {
    if (index < 0 || index >= this.filtered().length) return;
    this.activeIndex.set(index);
  }

  /** Emits the highlighted command and closes the popover. */
  selectActive(): void {
    const command = this.filtered()[this.activeIndex()];
    if (command) this.selectCommand(command);
  }

  /** Emits a command selection and closes the popover. */
  selectCommand(command: AgentChatSlashCommand): void {
    this.select.emit(command);
    this.close.emit();
  }

  private scrollActiveIntoView(index: number): void {
    const container = this.list()?.nativeElement;
    const active = container?.querySelectorAll<HTMLElement>('[data-command-index]')[index];
    active?.scrollIntoView?.({ block: 'nearest' });
  }
}
