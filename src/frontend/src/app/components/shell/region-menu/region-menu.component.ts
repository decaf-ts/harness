/**
 * @module components/root-shell/region-menu
 * @description Reusable placement menu of a shell region (move to, expand, detach).
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfDropdownComponent,
  DcfDropdownItemComponent,
  DcfIconComponent,
} from "@decaf-ts/for-angular";
import { HARNESS_SHORTCUTS } from "@decaf-ts/harness-core/ui/common";
import type { ShellDockPosition, ShellRegionPosition } from "../types";
import { SHELL_DOCK_POSITIONS } from "../types";
import type { IShellRegionMenuTheme } from "./theme";
import { shellRegionMenuTheme } from "./theme";

/**
 * @description Placement menu of a shell region, built on the library dropdown.
 * @summary An icon trigger (`ngx-decaf-button`) opens an `ngx-decaf-dropdown` with: "Move to"
 * (four docked positions), "Expand"/"Collapse" with its shortcut hint, and "Move to new window"
 * (detach to `floating`; while floating the entry docks back to `lastDocked`). The library
 * dropdown owns the menu keyboard pattern (arrows, Home/End, Escape closes and returns focus,
 * outside click closes). State is exposed as models so the owning region and the shell react.
 *
 * @example
 * ```html
 * <app-shell-region-menu [(position)]="position" [(expanded)]="expanded" [(lastDocked)]="lastDocked" />
 * ```
 *
 * @class ShellRegionMenuComponent
 */
@Component({
  selector: "app-shell-region-menu",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfDropdownComponent,
    DcfDropdownItemComponent,
    DcfIconComponent,
  ],
  templateUrl: "./region-menu.component.html",
  styleUrl: "./region-menu.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellRegionMenuComponent {
  /** Theme slots of the menu. */
  readonly theme: IShellRegionMenuTheme = shellRegionMenuTheme;
  /** Docked positions in menu order. */
  protected readonly docks = SHELL_DOCK_POSITIONS;
  /** Layout icon per docked position. */
  protected readonly icons: Readonly<Record<ShellDockPosition, string>> = {
    left: "layout-sidebar",
    right: "layout-sidebar-right",
    top: "layout-navbar",
    bottom: "layout-bottombar",
  };

  /** Placement of the region. */
  readonly position = model<ShellRegionPosition>("right");
  /** Last docked position, restored when a floating region docks back. */
  readonly lastDocked = model<ShellDockPosition>("right");
  /** Whether the region is expanded. */
  readonly expanded = model(false);
  /** Whether "Expand" is available (false while floating). */
  readonly canExpand = input(true);
  /** Accessible name of the trigger and the menu. */
  readonly menuLabel = input("Panel options");
  /** Caption of the position group. */
  readonly moveToLabel = input("Move to");
  /** Accessible names of the positions. */
  readonly positionLabels = input<Readonly<Record<ShellDockPosition, string>>>({
    left: "left",
    right: "right",
    top: "top",
    bottom: "bottom",
  });
  /** Suffix announced on the current position. */
  readonly currentLabel = input("current");
  /** Label of the expand entry. */
  readonly expandLabel = input("Expand");
  /** Label of the expand entry while expanded. */
  readonly collapseLabel = input("Collapse");
  /** Shortcut hint of the expand entry when the registry has no key for it. */
  readonly shortcutLabel = input("Ctrl+Shift+]");
  /** Registry of the shortcuts; absent in a standalone render: the input hint holds. */
  private readonly shortcuts = inject(HARNESS_SHORTCUTS, { optional: true });
  /** Hint of the expand entry from the current key of the action. */
  protected readonly expandHint = computed(() => {
    this.shortcuts?.rows();
    const keys = this.shortcuts?.keysOf("app.expandPanel") ?? [];
    return keys.length ? keys.filter((key) => key !== "+").join("+") : this.shortcutLabel();
  });
  /** Label of the detach entry. */
  readonly detachLabel = input("Move to new window");
  /** Label of the detach entry while floating. */
  readonly dockLabel = input("Dock panel");

  /** Whether the menu is open. */
  readonly open = signal(false);

  /**
   * @description Opens or closes the menu.
   * @returns {void}
   */
  protected handleToggle(): void {
    this.open.update((open) => !open);
  }

  /**
   * @description Docks the region to an edge.
   * @param {ShellDockPosition} dock - Target edge.
   * @returns {void}
   */
  protected handleMove(dock: ShellDockPosition): void {
    this.lastDocked.set(dock);
    this.position.set(dock);
  }

  /**
   * @description Toggles the expanded state.
   * @returns {void}
   */
  protected handleExpand(): void {
    if (this.canExpand()) this.expanded.update((expanded) => !expanded);
  }

  /**
   * @description Detaches the region to a floating window, or docks it back.
   * @returns {void}
   */
  protected handleDetach(): void {
    if (this.position() === "floating") {
      this.position.set(this.lastDocked());
      return;
    }
    this.expanded.set(false);
    this.position.set("floating");
  }
}
