/**
 * @module harness-ui/modal/harness-modal/harness-modal.component
 * @description Shared harness modal. See the class JSDoc below.
 */
import { CommonModule, DOCUMENT } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  input,
  model,
  output,
  untracked,
  viewChild,
} from "@angular/core";
import type { OnInit } from "@angular/core";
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
import type { IHarnessModalTheme } from "./theme";
import { harnessModalTheme } from "./theme";

/** Controls the Tab key can reach inside the dialog. */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]';

/**
 * @description Shared harness modal (`ngx-decaf-harness-modal`).
 * @summary Frame for any dialog of the harness: the caller binds `[(open)]` and projects content.
 * The overlay is a `popover="manual"` element in the top layer, so no ancestor clips it. Opening
 * moves focus to `[data-modal-autofocus]` or to the dialog; closing returns it. The close button,
 * Escape and a mask click close the modal and emit {@link closeEvent}. With several modals open only
 * the one opened last reacts to Escape and keeps Tab inside. Every visual class comes from
 * {@link harnessModalTheme}; the host palette follows {@link NgxMediaService}.
 * @class DcfHarnessModalComponent
 * @category Harness UI
 * @example
 * ```html
 * <ngx-decaf-harness-modal [(open)]="open" [title]="'my.title' | translate">...</ngx-decaf-harness-modal>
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
export class DcfHarnessModalComponent implements IDecafComponent, OnInit {
  /** Theme slots of the modal. */
  readonly theme: IHarnessModalTheme = harnessModalTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly mediaService = inject(NgxMediaService);
  private readonly injector = inject(Injector);
  private readonly overlayRef = viewChild<ElementRef<HTMLElement>>("overlay");
  private readonly dialogRef = viewChild<ElementRef<HTMLElement>>("dialog");
  /** This modal's entry on the layer stack. */
  private readonly layer: IModalLayer = { returnFocus: null };
  /** Whether the current press started inside the dialog; its click must not close the modal. */
  private pressedInside = false;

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
  /** Whether the page behind the mask is blurred. */
  readonly backdropBlur = input(true);
  /** Shortcut scope written to `data-shortcut-modal`; unset leaves the attribute out. */
  readonly shortcutModal = input<string | undefined>(undefined);
  /** Label of the close button, used as given instead of `harness.modal.close`. */
  readonly closeLabel = input<string | undefined>(undefined);

  /**
   * Emitted once when the user closes the modal (close button, Escape, mask click). Not emitted when
   * the caller sets {@link open} to `false`.
   * @event closeEvent
   */
  readonly closeEvent = output<void>();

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
   * @description Unstack the modal and return focus to the element that had it before opening.
   * @summary Also runs when an open modal is destroyed. Safe to call when already closed.
   * @returns {void}
   * @method
   */
  private handleClosed(): void {
    this.document.removeEventListener("keydown", this.handleKeydown);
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
    if (!this.open()) return;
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
    if (!isTopModalLayer(this.layer)) return;
    if (event.key === "Tab") this.wrapFocus(event);
    if (event.key === "Escape") {
      event.preventDefault();
      this.handleClose();
    }
  };

  /**
   * @description Keep Tab focus inside the dialog.
   * @param {KeyboardEvent} event - the Tab keydown event.
   * @returns {void}
   * @method
   */
  private wrapFocus(event: KeyboardEvent): void {
    const dialog = this.dialogRef()?.nativeElement;
    if (!dialog) return;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(FOCUSABLE)
    ).filter(
      (element) => element.tabIndex >= 0 && element.getClientRects().length > 0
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
