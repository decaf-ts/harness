/**
 * @module app/services/shell-menu
 * @description Agnostic shell menu bridge.
 * @summary Lets any component push a list of menu items to the root shell sidebar without the
 * shell or the service knowing where they come from. `undefined` leaves the normal route-driven
 * menu in charge.
 */
import { Injectable, signal } from '@angular/core';
import type { IDcfMenuItem } from '@decaf-ts/for-angular';
import type { Signal } from '@angular/core';

/**
 * @description Holds the menu items currently pushed to the root shell sidebar.
 * @class MenuService
 * @memberOf module:app/services/menu
 */
@Injectable({ providedIn: 'root' })
export class MenuService {
  /** Pushed menu items; `undefined` falls back to the route-driven menu. */
  private readonly menuItems = signal<IDcfMenuItem[] | undefined>(undefined);

  /** Read-only view of {@link MenuService.menuItems}. */
  readonly items: Signal<IDcfMenuItem[] | undefined> = this.menuItems.asReadonly();

  /**
   * @description Pushes the given items to the shell sidebar.
   * @param {IDcfMenuItem[]} items - Menu items to display.
   * @returns {void}
   */
  set(items: IDcfMenuItem[]): void {
    this.menuItems.set(items);
  }

  /**
   * @description Restores the route-driven system menu.
   * @returns {void}
   */
  clear(): void {
    this.menuItems.set(undefined);
  }
}
