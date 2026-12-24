import { Component, ElementRef, NgZone, computed, effect, inject, input, model, signal, untracked, viewChild } from '@angular/core';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { GenuiI18nService } from '../../services/genui-i18n';
import { DcfHarnessGenUiIconComponent } from '../icon/icon.component';
import { placePopover } from './position';
import type { PopoverPlacement } from './position';
import type { IGenuiPopoverTheme } from './theme';
import { genuiPopoverTheme } from './theme';

/** Time the pointer has to go from the trigger to the panel. */
const LEAVE_DELAY = 150;
/** The open panels of the page, the last opened at the end: Escape closes only that one. */
const opened: HTMLElement[] = [];

/**
 * @description Draws the `popover` node: a text that opens a panel with an explanation
 * @summary The panel opens by click, or by hover and keyboard focus, and closes on Escape, on a click outside and when
 * the focus goes elsewhere. It is in the top layer (Popover API), placed by {@link placePopover}: `dcfOverlayPanel` of the
 * library opens only over and under its trigger and never centred.
 * @class DcfHarnessGenUiPopoverComponent
 * @example
 * ```html
 * <ngx-decaf-harness-gen-ui-popover label="Help" content="More about it" trigger="hover" placement="right" />
 * ```
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-gen-ui-popover',
  templateUrl: './popover.component.html',
  styleUrl: './popover.component.scss',
  imports: [DcfButtonComponent, DcfHarnessGenUiIconComponent],
  standalone: true,
})
export class DcfHarnessGenUiPopoverComponent implements IDecafComponent {
  /** Theme slots (Tailwind class strings) of the popover. */
  readonly theme: IGenuiPopoverTheme = genuiPopoverTheme;
  private readonly mediaService = inject(NgxMediaService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly i18n = inject(GenuiI18nService);
  private readonly zone = inject(NgZone);

  /** @description Text of the trigger, and accessible name of the panel. */
  readonly label = input.required<string>();
  /** @description Text of the panel. */
  readonly content = input.required<string>();
  /** @description What opens the panel: `click`, or `hover`, which includes keyboard focus. */
  readonly trigger = input<'click' | 'hover' | undefined>('click');
  /** @description Side of the trigger, `top` by default; another one is taken when the panel does not fit. */
  readonly placement = input<PopoverPlacement | undefined>('top');
  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-genui-popover-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() => `${this.theme.root} ${this.className()}`.trim());
  /** Whether the panel is open; never reset by an input, so it stays open while the answer streams. */
  protected readonly open = signal(false);
  protected readonly hover = computed(() => this.trigger() === 'hover');
  protected readonly panelId = computed(() => `${this.uid()}-panel`);
  protected readonly contentId = computed(() => `${this.uid()}-content`);
  protected readonly closeLabel = computed(() => this.i18n.t('popover.close'));

  private readonly root = viewChild.required<ElementRef<HTMLElement>>('root');
  private readonly button = viewChild.required('trigger', { read: ElementRef<HTMLElement> });
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private leaving: ReturnType<typeof setTimeout> | undefined;
  /** The keyboard focus opened the panel, so the pointer leaving does not close it. */
  private byFocus = false;
  /** The focus is going back to the trigger, which must not open the panel again. */
  private returning = false;

  constructor() {
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
    effect((onCleanup) => {
      const panel = this.panel()?.nativeElement;
      if (panel) onCleanup(untracked(() => this.show(panel)));
    });
  }

  protected handleClick(): void {
    if (this.hover()) this.open.set(true);
    else if (this.open()) this.dismiss();
    else this.open.set(true);
  }

  protected handlePointerEnter(event: PointerEvent): void {
    if (!this.hover() || event.pointerType === 'touch') return;
    clearTimeout(this.leaving);
    this.open.set(true);
  }

  protected handlePointerLeave(event: PointerEvent): void {
    // A finger always leaves when it is lifted, before the click of its own tap.
    if (!this.hover() || !this.open() || event.pointerType === 'touch') return;
    clearTimeout(this.leaving);
    this.leaving = setTimeout(() => {
      if (!this.byFocus && !this.panel()?.nativeElement.contains(document.activeElement)) this.close();
    }, LEAVE_DELAY);
  }

  protected handleFocusIn(): void {
    if (!this.hover() || this.returning || this.open()) return;
    this.byFocus = true;
    this.open.set(true);
  }

  protected handleFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next && !this.root().nativeElement.contains(next)) this.close();
  }

  /** Closes the panel and gives the focus back to the trigger, unless the user has it elsewhere, as in the composer. */
  protected dismiss(): void {
    const active = document.activeElement;
    if (!active || active === document.body || this.root().nativeElement.contains(active)) {
      this.returning = true;
      this.button().nativeElement.querySelector('button')?.focus();
      this.returning = false;
    }
    this.close();
  }

  private close(): void {
    clearTimeout(this.leaving);
    this.byFocus = false;
    this.open.set(false);
  }

  /** Puts the panel over the page and listens to what closes it; returns how to undo both. */
  private show(panel: HTMLElement): () => void {
    // Without the Popover API the panel is still fixed over the page, but a parent may cut it.
    if (typeof panel.showPopover === 'function') panel.showPopover();
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || opened.at(-1) !== panel) return;
      // Only this panel closes, not the dialog around it, and the running turn goes on.
      event.preventDefault();
      event.stopPropagation();
      this.dismiss();
    };
    const handleOutside = (event: MouseEvent): void => {
      if (!event.composedPath().includes(this.root().nativeElement)) this.close();
    };
    opened.push(panel);
    document.addEventListener('keydown', handleKey, true);
    document.addEventListener('click', handleOutside, true);
    let frame = 0;
    let last = '';
    // The trigger moves with the scroll of any parent and with the text that streams above it: no event tells both.
    const follow = (): void => {
      const anchor = this.button().nativeElement.getBoundingClientRect();
      const { clientWidth: width, clientHeight: height } = document.documentElement;
      const now = [anchor.left, anchor.top, anchor.width, anchor.height, width, height, this.placement(), panel.textContent].join();
      if (now !== last) {
        last = now;
        panel.style.maxHeight = '';
        const size = { width: panel.offsetWidth, height: panel.offsetHeight };
        const place = placePopover(this.placement() ?? 'top', anchor, size, { width, height });
        panel.dataset['side'] = place.side;
        panel.style.left = `${place.left}px`;
        panel.style.top = `${place.top}px`;
        if (place.maxHeight < size.height) panel.style.maxHeight = `${place.maxHeight}px`;
      }
      frame = requestAnimationFrame(follow);
    };
    this.zone.runOutsideAngular(follow);
    if (!this.hover()) panel.focus({ preventScroll: true });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(this.leaving);
      opened.splice(opened.indexOf(panel), 1);
      document.removeEventListener('keydown', handleKey, true);
      document.removeEventListener('click', handleOutside, true);
    };
  }
}
