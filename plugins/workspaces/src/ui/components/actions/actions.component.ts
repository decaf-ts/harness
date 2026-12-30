/**
 * @module harness-workspaces/ui/components/actions
 * @description Sidebar actions area.
 * @summary Renders the entries of {@link menuActions} as icon buttons in `order`: the first
 * {@link MAX_INLINE_ACTIONS} inline, the rest grouped in an overflow "..." button backed by the
 * library dropdown. In `list` display mode on an open sidebar the same actions
 * render as a vertical list of labelled rows with no overflow button; the collapsed rail always
 * falls back to icons. Route entries navigate through the Angular router; handler entries call
 * their callback. Only the Home action is seeded by the registry.
 * @class DcfHarnessWorkspacesActionsComponent
 * @memberOf module:harness-workspaces/ui/components/actions
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from "@angular/core";
import { Router } from "@angular/router";
import { TranslatePipe } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  Dynamic,
  DcfDropdownComponent,
  DcfDropdownItemComponent,
  DcfIconComponent,
  DcfTooltipDirective,
} from "@decaf-ts/for-angular";
import { HARNESS_SHORTCUTS, HarnessPreferencesService } from "@decaf-ts/harness-core/ui/common";
import type { IMenuAction } from "./actions.registry";
import { HARNESS_SHORTCUT_KEYS, menuActions } from "./actions.registry";
import type { IShellMenuActionsTheme } from "./theme";
import { shellMenuActionsTheme } from "./theme";

/** Number of actions rendered inline before the overflow menu groups the rest. */
export const MAX_INLINE_ACTIONS = 4;

/** Stable id of the overflow dropdown panel, referenced by the trigger `aria-controls`. */
const OVERFLOW_MENU_ID = "shell-menu-actions-overflow-menu";

/**
 * @description Sidebar actions area driven by {@link menuActions}.
 * @class DcfHarnessWorkspacesActionsComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-actions",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfDropdownComponent,
    DcfDropdownItemComponent,
    DcfIconComponent,
    DcfTooltipDirective,
    TranslatePipe,
  ],
  templateUrl: "./actions.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesActionsComponent {
  /** Theme slots of the actions area. */
  readonly theme: IShellMenuActionsTheme = shellMenuActionsTheme;
  /** Id of the overflow dropdown panel. */
  protected readonly overflowMenuId = OVERFLOW_MENU_ID;
  private readonly router = inject(Router);
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly shortcutLookup = inject(HARNESS_SHORTCUT_KEYS);
  /** The shortcuts registry of the application; absent in a standalone render, the lookup above holds. */
  private readonly shortcuts = inject(HARNESS_SHORTCUTS, { optional: true });

  /** Whether the sidebar renders its 64px collapsed rail. */
  readonly collapsed = input(false);

  /** Registered actions, sorted by `order`. */
  protected readonly actions = computed(() => menuActions());
  /** Whether the labelled vertical list renders (list mode outside the rail). */
  protected readonly listMode = computed(
    () =>
      this.preferences.workspace().sidebarActions === "list" && !this.collapsed(),
  );

  /**
   * @description Shortcut keys bound to an action, ready for display
   * @summary Returns no keys when the action names no shortcut, the shortcut
   * is unbound, or its binding has an issue or conflict.
   * @param {IMenuAction} action - action row.
   * @return {string[]} the display keys, possibly empty.
   */
  protected shortcutKeys(action: IMenuAction): string[] {
    if (!action.shortcut) return [];
    if (this.shortcuts) return [...this.shortcuts.keysOf(action.shortcut)];
    return [...this.shortcutLookup(action.shortcut)];
  }

  /**
   * @description Shortcut text right-aligned in one list row
   * @param {IMenuAction} action - action row.
   * @return {string} the joined keys, or an empty string.
   */
  protected shortcutText(action: IMenuAction): string {
    return this.shortcutKeys(action).join("+");
  }
  /** Actions rendered inline in the row. */
  protected readonly inlineActions = computed(() =>
    this.actions().slice(0, MAX_INLINE_ACTIONS)
  );
  /** Actions grouped in the overflow menu. */
  protected readonly overflowActions = computed(() =>
    this.actions().slice(MAX_INLINE_ACTIONS)
  );
  /** Whether the overflow menu is open. */
  protected readonly overflowOpen = signal(false);

  /**
   * @description Class list for an inline action button.
   * @returns {string} Expanded or rail button class string.
   */
  protected actionClass(): string {
    return this.collapsed() ? this.theme.actionRail : this.theme.action;
  }

  /**
   * @description Executes one action: navigates when it has a route, else calls its handler.
   * @param {IMenuAction} action - Action chosen by the user.
   * @returns {void}
   */
  protected handleAction(action: IMenuAction): void {
    this.overflowOpen.set(false);
    if (action.route) {
      void this.router.navigateByUrl(action.route);
      return;
    }
    action.handler?.();
  }

  /**
   * @description Toggles the overflow menu.
   * @returns {void}
   */
  protected handleOverflowToggle(): void {
    this.overflowOpen.update((open) => !open);
  }

  /**
   * @description Closes the overflow menu after an outside click.
   * @returns {void}
   */
  protected handleOverflowClose(): void {
    this.overflowOpen.set(false);
  }
}
