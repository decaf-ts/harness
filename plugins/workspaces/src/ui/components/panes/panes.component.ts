/**
 * @module harness-workspaces/ui/components/panes
 * @description Split panes of the Workspace page: one or two conversations side by side.
 * @summary Draws the focused conversation alone with `display: contents` when there is one pane,
 * or two panes with equal halves, a heading strip and a divider when there are two and the region
 * is at least 721 px wide. The pointer and keyboard focus give a pane the focus on the capture
 * phase. Below 721 px only the focused pane is drawn and its heading offers the other one.
 */
import { CommonModule, NgComponentOutlet, NgStyle } from '@angular/common';
import {
  ChangeDetectionStrategy,
  InjectionToken,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DcfTranslatePipe, Dynamic, NgxTranslateService } from '@decaf-ts/for-angular';
import { DcfButtonComponent, DcfIconComponent } from '@decaf-ts/for-angular';
import { ShellResizeHandleComponent } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessPanesService } from '../../services/panes.service';
import { DcfHarnessWorkspacesChatComponent } from '../chat/chat.component';
import { harnessWorkspacesPanesTheme } from './theme';
import type { IHarnessWorkspacesPanesTheme } from './theme';
import type { Type } from '@angular/core';

/** Component drawn for each pane; tests may replace it with a small stand-in. */
export const HARNESS_PANES_CHAT = new InjectionToken<Type<unknown>>('HARNESS_PANES_CHAT');

/** Least width of one conversation pane; 2 * 360 + 1 divider = 721 px for two. */
export const PANE_MIN_WIDTH = 360;
/** Least region width that shows the two panes. */
export const TWO_PANES_MIN_WIDTH = PANE_MIN_WIDTH * 2 + 1;

@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-workspaces-panes',
  standalone: true,
  imports: [
    CommonModule,
    NgComponentOutlet,
    NgStyle,
    DcfTranslatePipe,
    DcfButtonComponent,
    DcfIconComponent,
    ShellResizeHandleComponent,
    DcfHarnessWorkspacesChatComponent,
  ],
  templateUrl: './panes.component.html',
  styleUrl: './panes.component.scss',
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesPanesComponent implements OnInit {
  /** Tailwind class slots of the split view. */
  readonly theme: IHarnessWorkspacesPanesTheme = harnessWorkspacesPanesTheme;
  private readonly panes = inject(DcfHarnessPanesService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly translate = inject(NgxTranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Region width measured by the observer; 0 until the first measurement. */
  protected readonly regionWidth = signal(0);
  /** Part of the width the first pane takes, from 0.5 to the bounds. */
  protected readonly ratio = signal(0.5);
  /** Pane state of the service, reactive. */
  protected readonly info = computed(() => this.panes.paneInfos());
  /** Number of panes. */
  protected readonly count = computed(() => this.info().length);
  /** Whether two panes exist. */
  protected readonly two = computed(() => this.count() === 2);
  /** Focused pane index. */
  protected readonly focusedIndex = computed(() => this.panes.focusedIndex());
  /** Whether the region is too narrow for two panes. */
  protected readonly narrow = computed(
    () => this.two() && this.regionWidth() > 0 && this.regionWidth() < TWO_PANES_MIN_WIDTH
  );
  /** Whether both panes are drawn. */
  protected readonly both = computed(() => this.two() && !this.narrow());
  /** The pane drawn when the region is narrow: the focused one. */
  protected readonly singleIndex = computed(() =>
    this.both() ? -1 : this.narrow() ? this.focusedIndex() : this.count() === 1 ? 0 : this.focusedIndex()
  );
  /** Chat component type used by the outlets. */
  protected readonly chat = inject(HARNESS_PANES_CHAT, { optional: true }) ?? DcfHarnessWorkspacesChatComponent;
  /** Width available to the two panes, without the divider. */
  private readonly available = computed(() => Math.max(0, this.regionWidth() - 1));
  /** Width of the first pane in pixels. */
  protected readonly firstWidth = computed(() => {
    const available = this.available();
    if (available <= 0) return 0;
    const raw = Math.round(available * this.ratio());
    return Math.min(Math.max(raw, PANE_MIN_WIDTH), Math.max(PANE_MIN_WIDTH, available - PANE_MIN_WIDTH));
  });
  /** Minimum width of the first pane. */
  protected readonly minWidth = PANE_MIN_WIDTH;
  /** Maximum width of the first pane. */
  protected readonly maxWidth = computed(() => Math.max(PANE_MIN_WIDTH, this.available() - PANE_MIN_WIDTH));
  /** Width of the second pane in pixels. */
  protected readonly secondWidth = computed(() => Math.max(0, this.available() - this.firstWidth()));
  private observer?: ResizeObserver;
  private previousCount = 0;

  constructor() {
    this.panes.setScreen(true);
    const node = this.host.nativeElement;
    const giveFocus = (event: Event): void => {
      const target = event.target as Element | null;
      const pane = target?.closest?.('[data-pane-index]');
      if (!pane) return;
      const index = Number(pane.getAttribute('data-pane-index'));
      if (Number.isInteger(index) && index >= 0) void this.panes.focusPane(index);
    };
    node.addEventListener('pointerdown', giveFocus, true);
    node.addEventListener('focusin', giveFocus, true);
    this.destroyRef.onDestroy(() => {
      node.removeEventListener('pointerdown', giveFocus, true);
      node.removeEventListener('focusin', giveFocus, true);
      this.observer?.disconnect();
      this.panes.setScreen(false);
    });
    effect(() => {
      const count = this.count();
      if (count !== this.previousCount) {
        this.previousCount = count;
        untracked(() => this.ratio.set(0.5));
      }
    });
    effect(() => {
      const count = this.count();
      const narrow = this.narrow();
      const focus = this.focusedIndex();
      const visible = count === 1 ? [0] : narrow ? [focus] : [0, 1];
      untracked(() => {
        for (let index = 0; index < 2; index += 1) this.panes.markDrawn(index, visible.includes(index));
      });
    });
  }

  /** Starts the resize observer on the component itself, never on the window. */
  ngOnInit(): void {
    afterNextRender(() => {
      if (typeof ResizeObserver !== 'undefined') {
        this.observer = new ResizeObserver((entries) => {
          const width = entries[0]?.contentRect?.width ?? this.host.nativeElement.getBoundingClientRect().width;
          if (typeof width === 'number' && width > 0) this.regionWidth.set(width);
        });
        this.observer.observe(this.host.nativeElement);
      }
      const width = this.host.nativeElement.getBoundingClientRect().width;
      if (typeof width === 'number' && width > 0) this.regionWidth.set(width);
    }, { injector: this.injector });
  }

  /** Injector of a pane, made on first draw. */
  protected injectorAt(index: number) {
    return this.panes.injectorAt(index);
  }

  /** Conversation of a pane, made on first draw. */
  protected conversationAt(index: number) {
    this.info();
    return this.panes.conversationAt(index);
  }

  /** Title shown in the heading: the conversation title, or New session. */
  protected titleOf(index: number): string {
    const conversation = this.conversationAt(index);
    return conversation.activeTitle() || this.translate.instant('harness.workspace.sidebar.newSession');
  }

  /** Accessible name of the close button, unique by pane title. */
  protected closeLabel(index: number): string {
    return `${this.translate.instant('harness.workspace.split.close')}: ${this.titleOf(index)}`;
  }

  /** Tooltip of the close button, naming the keyboard shortcut. */
  protected closeHint(): string {
    return this.translate.instant('harness.workspace.split.closeHint');
  }

  /** Closes the focused pane on Ctrl+Alt+W (Cmd+Ctrl+W on a Mac) while two panes exist. */
  @HostListener('document:keydown', ['$event'])
  protected handleKeydown(event: KeyboardEvent): void {
    if (this.count() !== 2) return;
    if (event.code !== 'KeyW') return;
    const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
    const withCommand = isMac ? event.metaKey && event.ctrlKey : event.ctrlKey && event.altKey;
    if (!withCommand || event.getModifierState?.('AltGraph')) return;
    const target = event.target as Element | null;
    const blocked =
      'dialog, [role="dialog"], [role="menu"], [role="listbox"], [data-terminal], .xterm, iframe, [contenteditable="true"]';
    if (target?.closest?.(blocked)) return;
    event.preventDefault();
    const closing = this.focusedIndex();
    const other = closing === 0 ? 1 : 0;
    void this.panes.closePane(closing).then((closed) => {
      if (!closed) return;
      const composer = this.host.nativeElement.querySelector<HTMLElement>(
        `[data-pane-index="${other}"] [data-testid="chat-composer-input"] textarea`
      );
      composer?.focus?.();
    });
  }

  /** Ends a drag of the divider: stores the new ratio of the first pane. */
  protected handleResize(value: number): void {
    const available = this.available();
    if (available <= 0) return;
    const bounded = Math.min(Math.max(value, PANE_MIN_WIDTH), Math.max(PANE_MIN_WIDTH, available - PANE_MIN_WIDTH));
    this.ratio.set(bounded / available);
  }

  /** Closes one pane; the other keeps its instance and takes the width. */
  protected closePane(index: number): void {
    void this.panes.closePane(index);
  }

  /** In a narrow region, brings the other pane into view by giving it the focus. */
  protected showOther(): void {
    void this.panes.focusPane(this.focusedIndex() === 0 ? 1 : 0);
  }
}
