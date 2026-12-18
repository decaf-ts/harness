/**
 * @module app/services/shell-menu
 * @description Agnostic shell menu bridge.
 * @summary Lets any component push menu items or a header component to the root shell sidebar
 * without the shell or the service knowing where they come from. `undefined` leaves the normal
 * route-driven menu in charge.
 */
import { Injectable, signal } from '@angular/core';
import type { Type } from '@angular/core';
import type { IDcfMenuItem } from '@decaf-ts/for-angular';
import type { Signal } from '@angular/core';

/**
 * @description Holds the menu items and optional header component currently pushed to the root
 * shell sidebar.
 * @class MenuService
 * @memberOf module:app/services/menu
 */
@Injectable({ providedIn: 'root' })
export class MenuService {
  /** Pushed menu items; `undefined` falls back to the route-driven menu. */
  private readonly menuItems = signal<IDcfMenuItem[] | undefined>(undefined);
  /** Header component projected into the menu header area; `null` keeps the shell brand logo. */
  private readonly menuHeader = signal<Type<unknown> | null>(null);
  /** Whether the shell must suppress the rail width transition for the current frame. */
  private readonly instantLayout = signal(false);
  /** Generation token so overlapping {@link MenuService.suppressLayoutTransition} calls keep the flag until the last frame. */
  private suppressGeneration = 0;

  /** Read-only view of {@link MenuService.menuItems}. */
  readonly items: Signal<IDcfMenuItem[] | undefined> = this.menuItems.asReadonly();
  /** Read-only view of {@link MenuService.menuHeader}. */
  readonly header: Signal<Type<unknown> | null> = this.menuHeader.asReadonly();
  /** Read-only view of {@link MenuService.instantLayout}; the shell disables the rail width transition while true. */
  readonly layoutInstant: Signal<boolean> = this.instantLayout.asReadonly();

  /**
   * @description Pushes the given items to the shell sidebar.
   * @param {IDcfMenuItem[]} items - Menu items to display.
   * @returns {void}
   */
  set(items: IDcfMenuItem[]): void {
    this.menuItems.set(items);
  }

  /**
   * @description Publishes a component into the shell menu header area.
   * @param {Type<unknown> | null} component - Header component, or `null` to restore the logo.
   * @returns {void}
   */
  setHeader(component: Type<unknown> | null): void {
    this.menuHeader.set(component);
  }

  /**
   * @description Restores the brand logo in the menu header area.
   * @returns {void}
   */
  clearHeader(): void {
    this.menuHeader.set(null);
  }

  /**
   * @description Restores the route-driven system menu.
   * @returns {void}
   */
  clear(): void {
    this.menuItems.set(undefined);
  }

  /**
   * @description Suppresses the rail width transition for two animation frames so a programmatic
   * rail change (such as a page entry forcing the menu expanded and pinned) paints at its final
   * width instead of animating open.
   * @returns {void}
   */
  suppressLayoutTransition(): void {
    const generation = ++this.suppressGeneration;
    this.instantLayout.set(true);
    if (typeof requestAnimationFrame !== 'function') {
      this.instantLayout.set(false);
      return;
    }
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (generation === this.suppressGeneration) this.instantLayout.set(false);
      })
    );
  }
}
