/**
 * @module components/root-shell/right
 * @description Movable right sidebar of the root shell.
 */
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  effect,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import { DcfButtonComponent, DcfIconComponent } from "@decaf-ts/for-angular";
import { ShellRegionMenuComponent } from "../region-menu/region-menu.component";
import { ShellResizeHandleComponent } from "../resize-handle/resize-handle.component";
import type {
  ShellDockPosition,
  ShellPoint,
  ShellRegionPosition,
  ShellResizeEdge,
} from "../types";
import { clampNumber, SHELL_RIGHT_MIN_WIDTH } from "../types";
import type { IShellRightTheme } from "./theme";
import { shellRightTheme } from "./theme";

/** Placement actually rendered, after visibility, narrow drawer and expand are resolved. */
export type ShellRightPlacement =
  ShellDockPosition | "expanded" | "floating" | "drawer" | "hidden";

/** Resize edge per docked position (the inner edge, facing the center column). */
const DOCK_EDGE: Readonly<Record<ShellDockPosition, ShellResizeEdge>> = {
  right: "start",
  left: "end",
  top: "bottom",
  bottom: "top",
};

/** Keyboard step, in pixels, of the floating grip. */
const MOVE_STEP = 16;

/**
 * @description Movable right sidebar of the root shell.
 * @summary Docks to any edge (`position` model: left, right, top, bottom), expands over the
 * center column (`expanded`), or detaches to a floating window (`position = 'floating'`) dragged
 * by its top bar or moved with the arrow keys on its grip, clamped to the viewport
 * (`floatingPosition`). The region menu (`app-shell-region-menu`) and the expand button sit in
 * the top bar. Docked and not expanded, its inner edge carries a resize handle: `width` for
 * left/right, `height` for top/bottom. Floating and resizable, it carries handles on its end
 * edge (`floatingWidth`), bottom edge (`floatingHeight`) and bottom-end corner (both), clamped to
 * the minimum size and to the viewport; the floating size is kept apart from the docked size and
 * is clamped again whenever the viewport changes. At narrow widths it is the shell drawer
 * (`drawerOpen`). Every state is a model so the shell and its parent react; the host is
 * `display: contents`.
 *
 * @class ShellRightComponent
 */
@Component({
  selector: "app-shell-right",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfIconComponent,
    ShellRegionMenuComponent,
    ShellResizeHandleComponent,
  ],
  templateUrl: "./right.component.html",
  styleUrl: "./right.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellRightComponent {
  /** Theme slots of the region. */
  readonly theme: IShellRightTheme = shellRightTheme;

  /** Whether the region is open. */
  readonly visibility = model(true);
  /** Whether the region can be resized from its inner edge. */
  readonly resizable = model(true);
  /** Width in pixels of a left/right dock. */
  readonly width = model(320);
  /** Height in pixels of a top/bottom dock. */
  readonly height = model(260);
  /** Width in pixels of the floating window, apart from the docked width. */
  readonly floatingWidth = model(320);
  /** Height in pixels of the floating window, apart from the docked height. */
  readonly floatingHeight = model(260);
  /** Placement of the region. */
  readonly position = model<ShellRegionPosition>("right");
  /** Last docked position, restored when the floating window docks back. */
  readonly lastDocked = model<ShellDockPosition>("right");
  /** Top-left corner of the floating window, in viewport pixels. */
  readonly floatingPosition = model<ShellPoint>({ x: 96, y: 96 });
  /** Whether the region is expanded over the center column. */
  readonly expanded = model(false);

  /** Whether the region is available at all (gated by the shell). */
  readonly available = input(true);
  /** Whether the viewport is at the narrow (drawer) breakpoint. */
  readonly narrow = input(false);
  /** Whether the narrow drawer is open. */
  readonly drawerOpen = input(false);
  /** Element id, referenced by the shell toggle `aria-controls`. */
  readonly regionId = input("root-shell-right");
  /** Width bounds in pixels (the shell passes the max that keeps main's minWidth). */
  readonly minWidth = input(SHELL_RIGHT_MIN_WIDTH);
  readonly maxWidth = input(640);
  /** Height bounds in pixels. */
  readonly minHeight = input(120);
  readonly maxHeight = input(600);
  /** Accessible labels. */
  readonly label = input("Inspector");
  readonly resizeLabel = input("Resize");
  readonly moveLabel = input("Move panel");
  readonly expandLabel = input("Expand");
  readonly collapseLabel = input("Collapse");

  /** Placement actually rendered. */
  readonly placement = computed<ShellRightPlacement>(() => {
    if (!this.available()) return "hidden";
    if (this.narrow()) return this.drawerOpen() ? "drawer" : "hidden";
    if (!this.visibility()) return "hidden";
    const position = this.position();
    if (position === "floating") return "floating";
    return this.expanded() ? "expanded" : position;
  });

  /** Class set of the rendered placement. */
  protected readonly regionClass = computed(() => {
    const placement = this.placement();
    switch (placement) {
      case "expanded":
      case "floating":
      case "drawer":
        return this.theme[placement];
      case "hidden": {
        const position = this.position();
        const dock = position === "floating" ? this.lastDocked() : position;
        // Stays docked until the column finishes shrinking, then drops out.
        return this.narrow() ? this.theme.hidden : `${this.theme.dock[dock]} ${this.theme.hidden}`;
      }
      default:
        return this.theme.dock[placement];
    }
  });

  /** Whether the floating window shows its resize handles. */
  protected readonly floatingResizable = computed(
    () => this.resizable() && this.placement() === "floating"
  );
  /** Width bound of the floating window: it never passes the viewport's right edge. */
  protected readonly floatingMaxWidth = computed(() =>
    Math.max(this.minWidth(), this.viewportWidth() - this.floatingPosition().x)
  );
  /** Height bound of the floating window: it never passes the viewport's bottom edge. */
  protected readonly floatingMaxHeight = computed(() =>
    Math.max(
      this.minHeight(),
      this.viewportHeight() - this.floatingPosition().y
    )
  );

  /** Edge of the docked resize handle, or null when the placement is not docked or not resizable. */
  protected readonly resizeEdge = computed<ShellResizeEdge | null>(() => {
    const placement = this.placement();
    if (!this.resizable()) return null;
    return placement === "left" ||
      placement === "right" ||
      placement === "top" ||
      placement === "bottom"
      ? DOCK_EDGE[placement]
      : null;
  });

  private drag: { pointerId: number; dx: number; dy: number } | null = null;
  private readonly viewportWidth = signal(
    typeof innerWidth === "number" ? innerWidth : 1280
  );
  private readonly viewportHeight = signal(
    typeof innerHeight === "number" ? innerHeight : 800
  );

  constructor() {
    effect(() => {
      this.viewportWidth();
      this.viewportHeight();
      this.position();
      this.floatingWidth();
      this.floatingHeight();
      this.floatingPosition();
      untracked(() => this.clampFloating());
    });
  }

  /**
   * @description Tracks the viewport size that bounds the floating window.
   * @returns {void}
   */
  @HostListener("window:resize")
  protected handleViewportResize(): void {
    this.viewportWidth.set(innerWidth);
    this.viewportHeight.set(innerHeight);
  }

  /**
   * @description Expands over the center column or collapses back (docked only).
   * @returns {void}
   */
  handleToggleExpand(): void {
    if (this.position() === "floating") return;
    this.expanded.update((expanded) => !expanded);
  }

  /**
   * @description Starts dragging the floating window by its bar (not from its buttons).
   * @param {PointerEvent} event - Pointer down on the bar.
   * @returns {void}
   */
  protected handleBarPointerDown(event: PointerEvent): void {
    if (this.placement() !== "floating" || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button, [role="menu"]')) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    const { x, y } = this.floatingPosition();
    this.drag = {
      pointerId: event.pointerId,
      dx: event.clientX - x,
      dy: event.clientY - y,
    };
  }

  /**
   * @description Moves the floating window while dragging.
   * @param {PointerEvent} event - Pointer move.
   * @returns {void}
   */
  protected handleBarPointerMove(event: PointerEvent): void {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    this.moveTo(event.clientX - this.drag.dx, event.clientY - this.drag.dy);
  }

  /**
   * @description Ends the drag gesture.
   * @param {PointerEvent} event - Pointer up or cancel.
   * @returns {void}
   */
  protected handleBarPointerUp(event: PointerEvent): void {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    (event.currentTarget as HTMLElement).releasePointerCapture?.(
      event.pointerId
    );
    this.drag = null;
  }

  /**
   * @description Moves the floating window with the arrow keys on its grip.
   * @param {KeyboardEvent} event - Keydown on the grip.
   * @returns {void}
   */
  protected handleGripKeydown(event: KeyboardEvent): void {
    const step: Record<string, [number, number]> = {
      ArrowLeft: [-MOVE_STEP, 0],
      ArrowRight: [MOVE_STEP, 0],
      ArrowUp: [0, -MOVE_STEP],
      ArrowDown: [0, MOVE_STEP],
    };
    const delta = step[event.key];
    if (!delta) return;
    event.preventDefault();
    const { x, y } = this.floatingPosition();
    this.moveTo(x + delta[0], y + delta[1]);
  }

  private moveTo(x: number, y: number): void {
    this.floatingPosition.set({
      x: Math.round(clampNumber(x, 0, this.viewportWidth() - this.floatingWidth())),
      y: Math.round(clampNumber(y, 0, this.viewportHeight() - this.floatingHeight())),
    });
  }

  /** Keeps the floating window, and its corner, inside the current viewport. */
  private clampFloating(): void {
    if (this.position() !== "floating") return;
    const width = Math.round(
      clampNumber(this.floatingWidth(), this.minWidth(), Math.max(this.minWidth(), this.viewportWidth()))
    );
    const height = Math.round(
      clampNumber(this.floatingHeight(), this.minHeight(), Math.max(this.minHeight(), this.viewportHeight()))
    );
    if (width !== this.floatingWidth()) this.floatingWidth.set(width);
    if (height !== this.floatingHeight()) this.floatingHeight.set(height);
    const { x, y } = this.floatingPosition();
    const left = Math.round(
      clampNumber(x, 0, Math.max(0, this.viewportWidth() - width))
    );
    const top = Math.round(
      clampNumber(y, 0, Math.max(0, this.viewportHeight() - height))
    );
    if (left !== x || top !== y) this.floatingPosition.set({ x: left, y: top });
  }
}
