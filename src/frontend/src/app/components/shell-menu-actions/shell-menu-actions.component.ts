/**
 * @module app/components/shell-menu-actions
 * @description Sidebar header actions area.
 * @summary Renders the entries of {@link menuActions} as icon buttons in `order`: the first
 * {@link MAX_INLINE_ACTIONS} inline, the rest grouped in an overflow "..." button backed by the
 * library dropdown. Route entries navigate through the Angular router; handler entries call
 * their callback. Only the Home action is seeded by the registry.
 * @class ShellMenuActionsComponent
 * @memberOf module:app/components/shell-menu-actions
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
  DcfDropdownComponent,
  DcfDropdownItemComponent,
  DcfIconComponent,
  DcfTooltipDirective,
} from "@decaf-ts/for-angular";
import type { IMenuAction } from "./menu-actions.registry";
import { menuActions } from "./menu-actions.registry";
import type { IShellMenuActionsTheme } from "./theme";
import { shellMenuActionsTheme } from "./theme";

/** Number of actions rendered inline before the overflow menu groups the rest. */
export const MAX_INLINE_ACTIONS = 4;

/** Stable id of the overflow dropdown panel, referenced by the trigger `aria-controls`. */
const OVERFLOW_MENU_ID = "shell-menu-actions-overflow-menu";

/**
 * @description Sidebar header actions area driven by {@link menuActions}.
 * @class ShellMenuActionsComponent
 */
@Component({
  selector: "app-shell-menu-actions",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfDropdownComponent,
    DcfDropdownItemComponent,
    DcfIconComponent,
    DcfTooltipDirective,
    TranslatePipe,
  ],
  templateUrl: "./shell-menu-actions.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellMenuActionsComponent {
  /** Theme slots of the actions area. */
  readonly theme: IShellMenuActionsTheme = shellMenuActionsTheme;
  /** Id of the overflow dropdown panel. */
  protected readonly overflowMenuId = OVERFLOW_MENU_ID;
  private readonly router = inject(Router);

  /** Whether the sidebar renders its 64px collapsed rail. */
  readonly collapsed = input(false);

  /** Registered actions, sorted by `order`. */
  protected readonly actions = computed(() => menuActions());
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
