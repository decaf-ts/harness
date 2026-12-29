/**
 * @module app/services/shell-menu
 * @description Agnostic shell menu bridge.
 * @summary Lets any component push menu items, a top above them or the left part of a page to the side menu
 * without the shell or the service knowing where they come from. `undefined` leaves the normal
 * route-driven menu in charge.
 */
import { Injectable, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import type { Type } from '@angular/core';
import type { IDcfMenuItem } from '@decaf-ts/for-angular';
import type { Signal } from '@angular/core';

/**
 * @description Holds the menu items and the optional left part currently pushed to the side menu.
 * @class MenuService
 * @memberOf module:app/services/menu
 */
@Injectable({ providedIn: 'root' })
export class MenuService {
  /** Pushed menu items; `undefined` falls back to the route-driven menu. */
  private readonly menuItems = signal<IDcfMenuItem[] | undefined>(undefined);
  /** Left part of the page drawn in the middle of the menu; `null` keeps the items. */
  private readonly menuMain = signal<Type<unknown> | null>(null);
  /** Part drawn above the items, which stay; `null` draws none. */
  private readonly menuTop = signal<Type<unknown> | null>(null);
  /** Whether the page on screen lets the side menu be resized from its edge. */
  private readonly menuResizable = signal(false);
  /** Read-only view of {@link MenuService.menuItems}. */
  readonly items: Signal<IDcfMenuItem[] | undefined> = this.menuItems.asReadonly();
  /** Changes of {@link MenuService.items}, for the refresh handler of the library menu. */
  readonly itemsChange = toObservable(this.items);
  /** Read-only view of {@link MenuService.menuMain}. */
  readonly main: Signal<Type<unknown> | null> = this.menuMain.asReadonly();

  /** Read-only view of {@link MenuService.menuTop}. */
  readonly top: Signal<Type<unknown> | null> = this.menuTop.asReadonly();

  /** Read-only view of the page option that lets the side menu be resized. */
  readonly resizableMenu: Signal<boolean> = this.menuResizable.asReadonly();

  /**
   * @description Pushes the given items to the shell sidebar.
   * @param {IDcfMenuItem[]} items - Menu items to display.
   * @returns {void}
   */
  set(items: IDcfMenuItem[]): void {
    this.menuItems.set(items);
  }

  /**
   * @description Publishes a component into the middle of the menu.
   * @param {Type<unknown> | null} component - Left part of the page, or `null` to restore the items.
   * @returns {void}
   */
  setMain(component: Type<unknown> | null): void {
    this.menuMain.set(component);
  }

  /**
   * @description Publishes a component above the items of the menu.
   * @param {Type<unknown> | null} component - Top of the menu, or `null` to remove it. It takes a `collapsed` input.
   * @returns {void}
   */
  setTop(component: Type<unknown> | null): void {
    this.menuTop.set(component);
  }

  /**
   * @description Tells the shell whether the page on screen lets the side menu be resized.
   * @param {boolean} on - Whether the menu edge can be dragged.
   * @returns {void}
   */
  setResizableMenu(on: boolean): void {
    this.menuResizable.set(on);
  }

  /**
   * @description Restores the route-driven system menu.
   * @returns {void}
   */
  clear(): void {
    this.menuItems.set(undefined);
  }
}
