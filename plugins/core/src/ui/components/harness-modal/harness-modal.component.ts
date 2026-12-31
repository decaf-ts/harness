/**
 * @module harness-core/ui/components/harness-modal/harness-modal.component
 * @description Shared harness modal. See the class JSDoc below.
 */
import { CommonModule, DOCUMENT } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  TemplateRef,
  afterEveryRender,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import type {
  AfterContentChecked,
  EmbeddedViewRef,
  OnInit,
  Signal,
  WritableSignal,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { IModalLayer } from "./modal-layer-stack";
import {
  isTopModalLayer,
  pushModalLayer,
  removeModalLayer,
} from "./modal-layer-stack";
import type { IModalSize } from "./modal-resize";
import { resizeKeyDelta, resizeModal } from "./modal-resize";
import type { HarnessModalSize, IHarnessModalTheme } from "./theme";
import { harnessModalTheme } from "./theme";

/** Dialog size on screen and the space available for it, in CSS pixels. */
interface IModalBounds {
  readonly size: IModalSize;
  readonly max: IModalSize;
}

/** A resize drag in progress: its pointer, where it started and the sizes measured then. */
interface IResizeDrag {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly start: IModalSize;
  readonly max: IModalSize;
}

/** Region that becomes a Tab stop of its own when it scrolls and holds no control. */
const SCROLL_REGION = "[data-modal-scroll]";
/** Controls the Tab key can reach inside the dialog. */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]';

/**
 * @description Shared harness modal (`ngx-decaf-harness-modal`).
 * @summary Frame for any dialog of the harness: the caller binds `[(open)]` and projects the default
 * content plus `[dcfModalTitleIcon]`, `[dcfModalActions]` and `[dcfModalFooter]`. A region with no
 * projected content is not rendered. The footer row aligns its items to the end; a `div` projected in
 * `[dcfModalFooter]` with no class of its own is `contents`, so its buttons are the items of that
 * row, and a class of its own makes it arrange itself.
 * The overlay is a `popover="manual"` element in the top layer, so no ancestor clips it. Opening
 * moves focus to `[data-modal-autofocus]` or to the dialog; closing returns it. The close button,
 * Escape (unless {@link closeOnEscape} is `false`) and a mask click close the modal and emit
 * {@link closeEvent}; with {@link closeDisabled} set they leave it open. With several modals open only
 * the one opened last reacts to Escape and keeps Tab inside. An `ion-modal` presented meanwhile
 * (the library confirmation) is shown above it and gets Tab and Escape until it is dismissed. The width follows the {@link size}
 * preset; the user can maximise the dialog ({@link fullscreenToggle}) and drag it to another size
 * or resize it with the arrow keys ({@link resizable}), and both reset when it closes. Every visual class comes from
 * {@link harnessModalTheme}; the host palette follows {@link NgxMediaService}.
 * @class DcfHarnessModalComponent
 * @category Harness UI
 * @example
 * ```html
 * <ngx-decaf-harness-modal [(open)]="open" [title]="'my.title' | translate">
 *   <ngx-decaf-harness-modal-section>...</ngx-decaf-harness-modal-section>
 *   <div dcfModalFooter>...</div>
 * </ngx-decaf-harness-modal>
 * ```
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-modal",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfIconComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./harness-modal.component.html",
  styleUrl: "./harness-modal.component.scss",
})
export class DcfHarnessModalComponent
  implements IDecafComponent, OnInit, AfterContentChecked
{
  /** Theme slots of the modal. */
  readonly theme: IHarnessModalTheme = harnessModalTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly mediaService = inject(NgxMediaService);
  private readonly injector = inject(Injector);
  private readonly overlayRef = viewChild<ElementRef<HTMLElement>>("overlay");
  private readonly dialogRef = viewChild<ElementRef<HTMLElement>>("dialog");
  private readonly bodySlot = viewChild<TemplateRef<unknown>>("bodySlot");
  private readonly footerSlot = viewChild<TemplateRef<unknown>>("footerSlot");
  /** Never-attached view per slot, kept only to read which nodes the caller projected. */
  private readonly slotProbes = new Map<
    Signal<TemplateRef<unknown> | undefined>,
    EmbeddedViewRef<unknown>
  >();
  /** This modal's entry on the layer stack. */
  private readonly layer: IModalLayer = { returnFocus: null };
  /** Whether the current press started inside the dialog; its click must not close the modal. */
  private pressedInside = false;
  /** `ion-modal`s presented over this modal; while there is one, the keyboard is theirs. */
  private readonly foreignModals = new Set<EventTarget>();
  /** The resize drag in progress, or `null`. */
  private drag: IResizeDrag | null = null;

  /** Extra classes for the dialog element. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-modal-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Whether the modal is open; two-way bound by the caller. */
  readonly open = model(false);
  /** Dialog title, already translated; also the accessible name of the dialog. */
  readonly title = input("");
  /** Text under the title, already translated; empty renders nothing. */
  readonly description = input<string | undefined>(undefined);
  /** Extra classes for the title heading. */
  readonly titleClassName = input("");
  /** Extra classes for the body region. */
  readonly contentClassName = input("");
  /** Whether the default content is rendered alone in the dialog, with no chrome around it. */
  readonly headless = input(false);
  /** Width preset of the dialog. */
  readonly size = input<HarnessModalSize>("default");
  /**
   * Padding of the body, like the body size of the decaf card: `blank` lets the content reach the
   * dialog edges, with the header and footer keeping their own padding.
   */
  readonly bodySize = input<"default" | "blank">("default");
  /**
   * How tall the dialog may grow with its content: `inherit` stops at the limit that follows the
   * {@link size} preset (its width × 1.2), `auto` goes on up to the screen. Fullscreen and a resize
   * go past the limit.
   */
  readonly maxHeight = input<"inherit" | "auto">("inherit");
  /** Whether the header offers the fullscreen toggle. */
  readonly fullscreenToggle = input(false);
  /** Whether the user can resize the dialog, by dragging its handle or with the arrow keys on it. */
  readonly resizable = input(false);
  /** Whether the page behind the mask is blurred. */
  readonly backdropBlur = input(true);
  /** Shortcut scope written to `data-shortcut-modal`; unset leaves the attribute out. */
  readonly shortcutModal = input<string | undefined>(undefined);
  /** Label of the close button, used as given instead of `harness.modal.close`. */
  readonly closeLabel = input<string | undefined>(undefined);
  /**
   * Whether Escape closes the modal. Defaults to `true`; set it to `false` for a dialog that
   * Escape must leave open (the close control and a press on the mask still close it).
   */
  readonly closeOnEscape = input(true);
  /**
   * Whether the user may exit the modal (close button, Escape, mask click). Defaults to `true`;
   * `false` disables the close button and ignores Escape and a mask click, so a caller keeps the
   * dialog open while its action runs. The caller still closes it by setting {@link open} to
   * `false`.
   */
  readonly closeDisabled = input(false);

  /** Label of the fullscreen toggle while windowed, used as given instead of `harness.modal.expand`. */
  readonly expandLabel = input<string | undefined>(undefined);
  /** Label of the toggle while fullscreen, used as given instead of `harness.modal.collapse`. */
  readonly collapseLabel = input<string | undefined>(undefined);

  /**
   * Emitted once when the user closes the modal (close button, Escape, mask click). Not emitted when
   * the caller sets {@link open} to `false`.
   * @event closeEvent
   */
  readonly closeEvent = output<void>();

  /** Whether the dialog fills the viewport. */
  readonly fullscreen = signal(false);
  /** Size the user gave the dialog by drag or keyboard, or `null` for the preset. */
  readonly draggedSize = signal<IModalSize | null>(null);
  /** Whether a resize drag is in progress. */
  readonly resizing = signal(false);
  /** Whether the resize handle is rendered. */
  readonly canResize = computed(
    () =>
      this.resizable() &&
      !this.headless() &&
      !this.fullscreen() &&
      this.size() !== "full"
  );
  /** Size the user gave the dialog, in effect; `null` wherever the dialog cannot be resized. */
  readonly activeSize = computed(() =>
    this.canResize() ? this.draggedSize() : null
  );
  /** Last measured size and limits of the dialog; feeds the value of the resize handle. */
  readonly bounds = signal<IModalBounds>({
    size: this.theme.minSize,
    max: this.theme.minSize,
  });
  /** Size of the dialog now: the one the user gave it, or the measured one. */
  readonly currentSize = computed<IModalSize>(() => {
    const { size, max } = this.bounds();
    const { width, height } = this.activeSize() ?? size;
    return {
      width: Math.min(width, max.width),
      height: Math.min(height, max.height),
    };
  });
  /** {@link currentSize} in whole pixels, as the resize handle announces it. */
  readonly announcedSize = computed<IModalSize>(() => ({
    width: Math.round(this.currentSize().width),
    height: Math.round(this.currentSize().height),
  }));
  /** Smallest width a resize can reach in the available space. */
  readonly minWidth = computed(() =>
    Math.min(this.theme.minSize.width, this.bounds().max.width)
  );
  /** The one theme class string that sizes the dialog now. */
  readonly sizeClass = computed(() => {
    if (this.fullscreen()) return this.theme.fullscreen;
    return this.activeSize() ? this.theme.resized : this.theme.size[this.size()];
  });
  /** The one theme class string that limits the height of the dialog now. */
  readonly heightClass = computed(() =>
    this.maxHeight() === "auto" || this.fullscreen() || this.activeSize()
      ? this.theme.uncapped
      : this.theme.heightCap[this.size()]
  );
  /** Caller label of the fullscreen toggle in its current state. */
  readonly fullscreenLabel = computed(() =>
    this.fullscreen() ? this.collapseLabel() : this.expandLabel()
  );
  /** Translation key of the fullscreen toggle in its current state. */
  readonly fullscreenKey = computed(() =>
    this.fullscreen() ? "harness.modal.collapse" : "harness.modal.expand"
  );
  /** Uid-derived id of the description line. */
  readonly descriptionId = computed(() => `${this.uid()}-description`);
  /** Whether the caller projects default content. */
  readonly hasBody = signal(false);
  /** Whether the caller projects `[dcfModalFooter]` content. */
  readonly hasFooter = signal(false);

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
    effect(() => {
      const isOpen = this.open();
      untracked(() => (isOpen ? this.handleOpened() : this.handleClosed()));
    });
    // Without its handle a drag never receives the release (fullscreen by keyboard, a changed input).
    effect(() => {
      if (!this.canResize()) untracked(() => this.endDrag());
      else if (this.open())
        afterNextRender(() => this.measure(), { injector: this.injector });
    });
    // Projected content that changes without a check of the caller's view (a nested `@if`).
    afterEveryRender({ read: () => this.readSlots() });
    inject(DestroyRef).onDestroy(() => this.handleClosed());
  }

  /**
   * @description Clear the native `title` attribute a static `title="..."` leaves on the host.
   * @summary Without this the browser shows its tooltip over the whole modal.
   * @returns {void}
   * @method
   */
  ngOnInit(): void {
    this.host.nativeElement.removeAttribute("title");
  }

  /**
   * @description Refresh the slot presence before the modal's own view is checked.
   * @returns {void}
   * @method
   */
  ngAfterContentChecked(): void {
    this.readSlots();
  }

  /**
   * @description Update {@link hasBody} and {@link hasFooter} from the projected nodes.
   * @returns {void}
   * @method
   */
  private readSlots(): void {
    this.readSlot(this.bodySlot, this.hasBody);
    this.readSlot(this.footerSlot, this.hasFooter);
  }

  /**
   * @description Tell whether one slot received content.
   * @summary The caller marks a slot with a plain attribute, so there is no directive to query. The
   * root nodes of a view of the slot template are the projected nodes, including the ones a caller
   * `@if` adds or removes later; comments and blank text do not count.
   * @param {Signal<TemplateRef<unknown> | undefined>} slot - query of the slot template.
   * @param {WritableSignal<boolean>} present - signal that receives the result.
   * @returns {void}
   * @method
   */
  private readSlot(
    slot: Signal<TemplateRef<unknown> | undefined>,
    present: WritableSignal<boolean>
  ): void {
    const template = slot();
    if (!template) return;
    let probe = this.slotProbes.get(slot);
    if (!probe) {
      probe = template.createEmbeddedView(null);
      this.slotProbes.set(slot, probe);
    }
    present.set(
      probe.rootNodes.some(
        (node: Node) =>
          node.nodeType === Node.ELEMENT_NODE ||
          (node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim())
      )
    );
  }

  /**
   * @description Stack the modal, show it in the top layer and move focus into it.
   * @summary Runs each time {@link open} becomes `true`.
   * @returns {void}
   * @method
   */
  private handleOpened(): void {
    const active = this.document.activeElement;
    this.layer.returnFocus = active instanceof HTMLElement ? active : null;
    this.pressedInside = false;
    pushModalLayer(this.layer);
    this.document.addEventListener("keydown", this.handleKeydown);
    this.document.addEventListener("ionModalWillPresent", this.handleForeignPresent);
    this.document.addEventListener("ionModalDidDismiss", this.handleForeignDismiss);
    afterNextRender(
      () => {
        if (!this.open()) return;
        // jsdom has no Popover API: the overlay stays a fixed element there.
        this.overlayRef()?.nativeElement.showPopover?.();
        this.focusInitial();
      },
      { injector: this.injector }
    );
  }

  /**
   * @description Unstack the modal, reset its size and return focus to the element that had it.
   * @summary The next opening starts windowed and at the preset size. Also runs when an open modal is destroyed. Safe to call when already closed.
   * @returns {void}
   * @method
   */
  private handleClosed(): void {
    this.document.removeEventListener("keydown", this.handleKeydown);
    this.document.removeEventListener("ionModalWillPresent", this.handleForeignPresent);
    this.document.removeEventListener("ionModalDidDismiss", this.handleForeignDismiss);
    this.foreignModals.clear();
    this.endDrag();
    this.fullscreen.set(false);
    this.draggedSize.set(null);
    const target = removeModalLayer(this.layer);
    this.layer.returnFocus = null;
    if (target?.isConnected) target.focus();
  }

  /**
   * @description Focus the caller's autofocus target, or the dialog when there is none.
   * @summary `data-modal-autofocus` may sit on a kit host that is not focusable; its first inner
   * control is focused then.
   * @returns {void}
   * @method
   */
  private focusInitial(): void {
    const dialog = this.dialogRef()?.nativeElement;
    const marked = dialog?.querySelector<HTMLElement>("[data-modal-autofocus]");
    for (const target of [
      marked,
      marked?.querySelector<HTMLElement>(FOCUSABLE),
      dialog,
    ]) {
      target?.focus();
      if (target && this.document.activeElement === target) return;
    }
  }

  /**
   * @description Close the modal on behalf of the user.
   * @summary Sets {@link open} to `false` and emits {@link closeEvent}; no-op when already closed.
   * @returns {void}
   * @method
   */
  handleClose(): void {
    if (!this.open() || this.closeDisabled()) return;
    this.open.set(false);
    this.closeEvent.emit();
  }

  /**
   * @description Remember where a press started.
   * @param {Event} event - the pointerdown that reached the mask.
   * @returns {void}
   * @method
   */
  handleOverlayPointerdown(event: Event): void {
    this.pressedInside = event.target !== event.currentTarget;
  }

  /**
   * @description Close the modal when the mask itself is clicked.
   * @summary A press that started inside the dialog and was released over the mask (a text selection
   * or a resize drag) also produces a click on the mask; that one is ignored.
   * @param {Event} event - the click that reached the mask.
   * @returns {void}
   * @method
   */
  handleOverlayClick(event: Event): void {
    const pressedInside = this.pressedInside;
    this.pressedInside = false;
    if (!pressedInside && event.target === event.currentTarget)
      this.handleClose();
  }

  /**
   * @description Switch between fullscreen and the windowed dialog.
   * @returns {void}
   * @method
   */
  handleToggleFullscreen(): void {
    this.fullscreen.update((fullscreen) => !fullscreen);
  }

  /**
   * @description Measure the dialog and the space available for it.
   * @summary The space is the overlay without its padding. Updates {@link bounds}.
   * @returns {IModalBounds} The measured size and limits; the previous ones while closed.
   * @method
   */
  measure(): IModalBounds {
    const dialog = this.dialogRef()?.nativeElement;
    const overlay = this.overlayRef()?.nativeElement;
    if (dialog && overlay) {
      const { width, height } = dialog.getBoundingClientRect();
      const style = getComputedStyle(overlay);
      const space = (outer: number, ...paddings: string[]): number =>
        paddings.reduce(
          (left, value) => left - (parseFloat(value) || 0),
          outer
        );
      this.bounds.set({
        size: { width, height },
        max: {
          width: space(
            overlay.clientWidth,
            style.paddingLeft,
            style.paddingRight
          ),
          height: space(
            overlay.clientHeight,
            style.paddingTop,
            style.paddingBottom
          ),
        },
      });
    }
    return this.bounds();
  }

  /**
   * @description Resize the dialog with the arrow keys on its handle.
   * @summary One step per key press, a larger one with Shift, within the limits of the drag. Keys
   * with Alt, Ctrl or Meta belong to the browser; a drag in progress wins over the keyboard.
   * @param {KeyboardEvent} event - the keydown on the handle.
   * @returns {void}
   * @method
   */
  handleResizeKeydown(event: KeyboardEvent): void {
    if (this.drag || event.altKey || event.ctrlKey || event.metaKey) return;
    const { resizeStep, resizeLargeStep, minSize } = this.theme;
    const delta = resizeKeyDelta(
      event.key,
      event.shiftKey ? resizeLargeStep : resizeStep
    );
    if (!delta) return;
    event.preventDefault();
    const { max } = this.measure();
    // Not the measured size: a second key press can arrive before the first one is rendered.
    this.draggedSize.set(resizeModal(this.currentSize(), delta, minSize, max));
  }

  /**
   * @description Start a resize drag.
   * @summary Captures the pointer so the drag goes on outside the handle. Only the primary button
   * starts a drag.
   * @param {PointerEvent} event - the pointerdown on the handle.
   * @returns {void}
   * @method
   */
  handleResizeStart(event: PointerEvent): void {
    if (this.drag || event.button !== 0) return;
    event.preventDefault();
    const { size, max } = this.measure();
    this.drag = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      start: size,
      max,
    };
    this.resizing.set(true);
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  /**
   * @description Resize the dialog while its handle is dragged.
   * @param {PointerEvent} event - the pointermove on the handle.
   * @returns {void}
   * @method
   */
  handleResizeMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    this.draggedSize.set(
      resizeModal(
        drag.start,
        { width: event.clientX - drag.x, height: event.clientY - drag.y },
        this.theme.minSize,
        drag.max
      )
    );
  }

  /**
   * @description End the resize drag and keep the size it reached.
   * @param {PointerEvent} event - the pointerup or pointercancel on the handle.
   * @returns {void}
   * @method
   */
  handleResizeEnd(event: PointerEvent): void {
    if (event.pointerId === this.drag?.pointerId) this.endDrag();
  }

  /**
   * @description Forget the drag in progress, keeping the size it reached.
   * @summary Runs on release, on close and whenever {@link canResize} turns `false`.
   * @returns {void}
   * @method
   */
  private endDrag(): void {
    this.drag = null;
    this.resizing.set(false);
  }

  /**
   * @description Show an `ion-modal` above this modal when it is the topmost one.
   * @summary The overlay is in the browser top layer, which no `z-index` reaches: only another
   * popover shown later paints above it. The inline styles undo the browser's popover box.
   * @param {Event} event - the `ionModalWillPresent` of the dialog.
   * @returns {void}
   * @method
   */
  private readonly handleForeignPresent = (event: Event): void => {
    if (!isTopModalLayer(this.layer)) return;
    const element = event.target as HTMLElement;
    this.foreignModals.add(element);
    element.setAttribute("popover", "manual");
    Object.assign(element.style, {
      width: "100%",
      height: "100%",
      maxWidth: "none",
      maxHeight: "none",
      margin: "0",
      border: "0",
      padding: "0",
      background: "transparent",
    });
    element.showPopover?.();
  };

  /**
   * @description Take the keyboard back once an `ion-modal` shown above is gone.
   * @param {Event} event - the `ionModalDidDismiss` of the dialog.
   * @returns {void}
   * @method
   */
  private readonly handleForeignDismiss = (event: Event): void => {
    if (event.target) this.foreignModals.delete(event.target);
  };

  /**
   * @description Handle Escape and Tab while the modal is the topmost one.
   * @summary Listens on the document so it also works when focus is not inside the dialog. An event
   * already handled by an inner control is left alone; a handled Escape is default-prevented, so the
   * modal below does not react to the same event.
   * @param {KeyboardEvent} event - the document keydown event.
   * @returns {void}
   * @method
   */
  private readonly handleKeydown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing) return;
    if (!isTopModalLayer(this.layer) || this.foreignModals.size) return;
    if (event.key === "Tab") this.wrapFocus(event);
    if (event.key === "Escape") {
      if (!this.closeOnEscape() || this.closeDisabled()) return;
      event.preventDefault();
      this.handleClose();
    }
  };

  /**
   * @description Keep Tab focus inside the dialog.
   * @summary Browsers make a scroll region without controls a Tab stop, so a long read-only body
   * counts as one here and stays reachable by keyboard.
   * @param {KeyboardEvent} event - the Tab keydown event.
   * @returns {void}
   * @method
   */
  private wrapFocus(event: KeyboardEvent): void {
    const dialog = this.dialogRef()?.nativeElement;
    if (!dialog) return;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(`${FOCUSABLE}, ${SCROLL_REGION}`)
    ).filter(
      (element) =>
        element.getClientRects().length > 0 &&
        (element.matches(SCROLL_REGION)
          ? element.scrollHeight > element.clientHeight &&
            !element.querySelector(FOCUSABLE)
          : element.tabIndex >= 0)
    );
    const active = this.document.activeElement;
    const outside = active === dialog || !dialog.contains(active);
    const first = focusable[0] ?? dialog;
    const last = focusable[focusable.length - 1] ?? dialog;
    if (event.shiftKey && (outside || active === first)) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (active === last || !dialog.contains(active) || !focusable.length)
    ) {
      event.preventDefault();
      first.focus();
    }
  }
}
