/**
 * @module harness-workspaces/ui/components/panes
 * @description Split panes of the Workspace page: one or two conversations side by side.
 * @summary Draws the chat of each pane that does not rest, always in the same place of the template, so
 * opening or closing the other never makes it again. Alone, a pane is only wrappers without a box. With two
 * the region fills the positioned page (`inset-0`) with headings and a divider; without room for two the pane
 * with the focus stays and its heading offers the other. The pointer and the keyboard give a pane the focus
 * on the capture phase.
 */
import { NgComponentOutlet, NgStyle } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { DcfButtonComponent, DcfIconComponent, Dynamic, NgxTranslateService, DcfTooltipDirective } from '@decaf-ts/for-angular';
import { DcfHarnessComposerInsertService, HARNESS_SHORTCUTS, ShellResizeHandleComponent } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessPanesService } from '../../services/panes.service';
import { DcfHarnessWorkspacesChatComponent } from '../chat/chat.component';
import { harnessWorkspacesPanesTheme } from './theme';
import type { IHarnessWorkspacesPanesTheme } from './theme';

/** Least width of one conversation pane. */
export const PANE_MIN_WIDTH = 360;
/** Least region width that shows the two panes: both, and the divider. */
export const TWO_PANES_MIN_WIDTH = PANE_MIN_WIDTH * 2 + 1;
/** On a Mac the close keys are others. */
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
/** Where the close keys belong to somebody else. */
const KEYS_BLOCKED =
  'dialog, [role="dialog"], [role="menu"], [role="listbox"], [data-terminal], .xterm, iframe, [contenteditable="true"]';

@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-workspaces-panes',
  standalone: true,
  imports: [DcfButtonComponent, DcfIconComponent, NgComponentOutlet, NgStyle, ShellResizeHandleComponent, DcfTooltipDirective],
  templateUrl: './panes.component.html',
  styleUrl: './panes.component.scss',
  host: { class: 'contents', '(document:keydown)': 'handleKeydown($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesPanesComponent {
  /** Tailwind class slots of the split view. */
  readonly theme: IHarnessWorkspacesPanesTheme = harnessWorkspacesPanesTheme;
  private readonly panes = inject(DcfHarnessPanesService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly translate = inject(NgxTranslateService);
  private readonly composerInsert = inject(DcfHarnessComposerInsertService);
  /** Registry of the shortcuts; absent in a spec: the default keys hold. */
  private readonly shortcuts = inject(HARNESS_SHORTCUTS, { optional: true });
  /** The element that holds the panes. The host has no box, so it has no width either. */
  private readonly region = viewChild.required<ElementRef<HTMLElement>>('region');

  /** Chat component drawn in each pane. */
  protected readonly chat = DcfHarnessWorkspacesChatComponent;
  /** Width of the region while two panes exist; 0 until it is measured. */
  private readonly regionWidth = signal(0);
  /** Whether two panes exist. */
  protected readonly two = computed(() => this.panes.count() === 2);
  /** The panes on screen: one at rest is not drawn. */
  protected readonly drawn = computed(() =>
    this.panes
      .paneInfos()
      .filter((pane) => pane.hasObjects)
      .map((pane) => ({
        ...pane,
        injector: this.panes.injectorAt(pane.index),
        title: this.panes.conversationAt(pane.index).activeTitle(),
      }))
  );
  /** Whether two panes exist and only one has room. */
  protected readonly narrow = computed(() => this.two() && this.drawn().length === 1);
  /** Part of the width the first pane was given; half again each time a second pane opens. */
  private readonly ratio = linkedSignal({ source: this.two, computation: () => 0.5 });
  /** Width of the two panes without the divider. */
  private readonly available = computed(() => Math.max(0, this.regionWidth() - 1));
  /** Least width of the first pane. */
  protected readonly minWidth = PANE_MIN_WIDTH;
  /** Most width of the first pane. */
  protected readonly maxWidth = computed(() => Math.max(PANE_MIN_WIDTH, this.available() - PANE_MIN_WIDTH));
  /** Width of the first pane in pixels. */
  protected readonly firstWidth = computed(() =>
    Math.min(Math.max(Math.round(this.available() * this.ratio()), PANE_MIN_WIDTH), this.maxWidth())
  );

  constructor() {
    const node = this.host.nativeElement;
    const giveFocus = (event: Event): void => {
      const pane = (event.target as Element | null)?.closest('[data-pane-index]');
      if (pane) void this.panes.focusPane(Number(pane.getAttribute('data-pane-index')));
    };
    node.addEventListener('pointerdown', giveFocus, true);
    node.addEventListener('focusin', giveFocus, true);
    let observer: ResizeObserver | undefined;
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      observer = new ResizeObserver(([entry]) => {
        const width = Math.round(entry.contentRect.width);
        // No box: one pane alone, or a page left behind.
        if (!width) return;
        this.regionWidth.set(width);
        this.panes.setRoom(width >= TWO_PANES_MIN_WIDTH);
      });
      observer.observe(this.region().nativeElement);
    });
    inject(DestroyRef).onDestroy(() => {
      node.removeEventListener('pointerdown', giveFocus, true);
      node.removeEventListener('focusin', giveFocus, true);
      observer?.disconnect();
    });
  }

  /** Text key of the tooltip of the close button, which says the keys. */
  protected closeHint(): string {
    const bound = this.shortcuts?.keysOf('workspace.closePane') ?? [];
    const keys = bound.length
      ? bound.filter((key) => key !== '+').join('+')
      : IS_MAC
        ? 'Cmd+Ctrl+W'
        : 'Ctrl+Alt+W';
    return this.translate.instant('harness.workspace.split.closeHint', { keys });
  }

  /** Translated text of one key. */
  protected text(key: string): string {
    return this.translate.instant(key);
  }

  /** Part of the width, in a hundred, of the pane at a place; the whole when it is alone. */
  protected shareOf(index: number): number {
    if (this.narrow()) return 100;
    const first = 100 * (this.available() ? this.firstWidth() / this.available() : this.ratio());
    return index === 0 ? first : 100 - first;
  }

  /** Closes the focused pane on Ctrl+Alt+W (Cmd+Ctrl+W on a Mac) while two panes exist. */
  protected handleKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || !this.two() || !this.panes.onPage()) return;
    const matched = this.shortcuts
      ? this.shortcuts.matches('workspace.closePane', event)
      : event.code === 'KeyW' && (IS_MAC ? event.metaKey && event.ctrlKey : event.ctrlKey && event.altKey);
    if (!matched || event.getModifierState?.('AltGraph')) return;
    if ((event.target as Element | null)?.closest?.(KEYS_BLOCKED)) return;
    event.preventDefault();
    void this.closePane(this.panes.focusedIndex());
  }

  /** Takes the width the divider asks for the first pane. */
  protected handleResize(value: number): void {
    if (this.available()) this.ratio.set(value / this.available());
  }

  /** Closes one pane; the composer of the other takes the keyboard, wherever it was. */
  protected async closePane(index: number): Promise<void> {
    if (await this.panes.closePane(index)) (document.activeElement as HTMLElement | null)?.blur();
  }

  /** Without room for two, brings the other pane by giving it the focus and the keyboard. */
  protected showOther(): void {
    void this.panes.focusPane(1 - this.panes.focusedIndex());
    this.composerInsert.requestFocus();
  }
}
