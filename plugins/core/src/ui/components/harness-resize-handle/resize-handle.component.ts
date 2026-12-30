/**
 * @module harness-core/ui/components/harness-resize-handle
 * @description Drag and keyboard resize handle shared by the resizable shell regions.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
} from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import type { ShellResizeEdge } from "./theme";
import type { IShellResizeHandleTheme } from "./theme";
import { shellResizeHandleTheme } from "./theme";

/** Keeps a size inside its bounds. */
function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * @description Focusable `role="separator"` that resizes its region by pointer drag or keyboard.
 * @summary Sits on the inner edge of a `relative` region. Dragging (pointer capture) or the arrow
 * keys change the `value` model, clamped to `min`/`max`; Home/End jump to the bounds. The sign of
 * the change follows the edge: a handle on the `end` or `bottom` edge grows its region when moved
 * right or down, one on the `start` or `top` edge when moved left or up. `commitEvent` fires once
 * per gesture (pointer up or key press) so callers can persist without writing on every move.
 * The `corner` edge (bottom-end) resizes two axes: `value` is the width (left/right arrows,
 * horizontal drag) and `crossValue` the height (up/down arrows, vertical drag), clamped to
 * `crossMin`/`crossMax`.
 *
 * @example
 * ```html
 * <ngx-decaf-harness-resize-handle edge="end" [min]="200" [max]="600" [(value)]="width" />
 * ```
 *
 * @class ShellResizeHandleComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-resize-handle",
  standalone: true,
  templateUrl: "./resize-handle.component.html",
  styleUrl: "./resize-handle.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellResizeHandleComponent {
  /** Theme slots of the handle. */
  readonly theme: IShellResizeHandleTheme = shellResizeHandleTheme;

  /** Edge of the region the handle sits on. */
  readonly edge = input<ShellResizeEdge>("end");
  /** Current size in pixels (width for start/end, height for top/bottom). */
  readonly value = model(0);
  /** Lower size bound in pixels. */
  readonly min = input(0);
  /** Upper size bound in pixels. */
  readonly max = input(Number.MAX_SAFE_INTEGER);
  /** Size change per pixel of pointer travel: 2 for a centred region, whose edge moves by half. */
  readonly scale = input(1);
  /** Shows a short soft glow on the handle itself; meant for the `start` and `end` edges. */
  readonly glow = input(false);
  /** Keyboard step in pixels. */
  readonly step = input(16);
  /** Accessible label of the separator. */
  readonly label = input("Resize");
  /** Second size in pixels (height) of the `corner` edge. */
  readonly crossValue = model(0);
  /** Lower bound of `crossValue`. */
  readonly crossMin = input(0);
  /** Upper bound of `crossValue`. */
  readonly crossMax = input(Number.MAX_SAFE_INTEGER);
  /** Emits the final size once per drag or key press. */
  readonly commitEvent = output<number>();

  /** ARIA orientation of the separator line. */
  protected readonly orientation = computed(() =>
    this.edge() === "start" || this.edge() === "end" || this.edge() === "corner"
      ? "vertical"
      : "horizontal"
  );
  /** +1 when moving right/down grows the region, -1 otherwise. */
  private readonly sign = computed(() =>
    this.edge() === "start" || this.edge() === "top" ? -1 : 1
  );
  private drag: {
    start: number;
    value: number;
    startCross: number;
    cross: number;
    pointerId: number;
  } | null = null;

  /**
   * @description Starts a drag gesture and captures the pointer.
   * @param {PointerEvent} event - Pointer down on the handle.
   * @returns {void}
   */
  protected handlePointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture?.(event.pointerId);
    this.drag = {
      start: this.axis(event),
      value: this.value(),
      startCross: event.clientY,
      cross: this.crossValue(),
      pointerId: event.pointerId,
    };
  }

  /**
   * @description Keeps the glow under the pointer and resizes while dragging.
   * @param {PointerEvent} event - Pointer move.
   * @returns {void}
   */
  protected handlePointerMove(event: PointerEvent): void {
    this.placeGlow(event);
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    const delta =
      (this.axis(event) - this.drag.start) * this.sign() * this.scale();
    this.value.set(
      clampNumber(Math.round(this.drag.value + delta), this.min(), this.max())
    );
    if (this.edge() === "corner") {
      const cross = this.drag.cross + event.clientY - this.drag.startCross;
      this.crossValue.set(
        clampNumber(Math.round(cross), this.crossMin(), this.crossMax())
      );
    }
  }

  /**
   * @description With `glow`, puts the glow at the pointer height, written on the element with no state change.
   * @param {PointerEvent} event - Pointer enter or move on the handle.
   * @returns {void}
   */
  protected placeGlow(event: PointerEvent): void {
    if (!this.glow()) return;
    const target = event.currentTarget as HTMLElement;
    const y = event.clientY - target.getBoundingClientRect().top;
    target.style.setProperty("--dcf-resize-glow-y", `${y}px`);
  }

  /**
   * @description Puts the glow back in the middle, for keyboard focus, once the pointer leaves outside a drag.
   * @param {PointerEvent} event - Pointer leave.
   * @returns {void}
   */
  protected handlePointerLeave(event: PointerEvent): void {
    if (this.drag) return;
    (event.currentTarget as HTMLElement).style.removeProperty("--dcf-resize-glow-y");
  }

  /**
   * @description Ends the drag gesture and commits the size.
   * @param {PointerEvent} event - Pointer up or cancel.
   * @returns {void}
   */
  protected handlePointerUp(event: PointerEvent): void {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    (event.currentTarget as HTMLElement).releasePointerCapture?.(
      event.pointerId
    );
    this.drag = null;
    this.commitEvent.emit(this.value());
  }

  /**
   * @description Resizes by keyboard: arrows step, Home/End jump to the bounds.
   * @param {KeyboardEvent} event - Keydown on the focused handle.
   * @returns {void}
   */
  protected handleKeydown(event: KeyboardEvent): void {
    if (
      this.edge() === "corner" &&
      (event.key === "ArrowDown" || event.key === "ArrowUp")
    ) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? this.step() : -this.step();
      this.crossValue.set(
        clampNumber(this.crossValue() + step, this.crossMin(), this.crossMax())
      );
      this.commitEvent.emit(this.value());
      return;
    }
    const vertical = this.orientation() === "vertical";
    const forward = vertical ? "ArrowRight" : "ArrowDown";
    const backward = vertical ? "ArrowLeft" : "ArrowUp";
    let next: number;
    if (event.key === forward) next = this.value() + this.step() * this.sign();
    else if (event.key === backward)
      next = this.value() - this.step() * this.sign();
    else if (event.key === "Home") next = this.min();
    else if (event.key === "End") next = this.max();
    else return;
    event.preventDefault();
    this.value.set(clampNumber(next, this.min(), this.max()));
    this.commitEvent.emit(this.value());
  }

  private axis(event: PointerEvent): number {
    return this.orientation() === "vertical" ? event.clientX : event.clientY;
  }
}
