/**
 * @module app/services/page-slots
 * @description Generic page-to-shell slot glue.
 * @summary When a routed page model enters, reads its `@slot()` / `@slotComponent()` metadata and
 * registers each bound component into the matching shell slot of the root shell (`SlotRegistry`),
 * or publishes the `left` part through {@link MenuService}. Disposes every registration when the
 * page leaves (`NavigationStart`) or the service is destroyed. No plugin or page names are known
 * here: the page model is the only source of truth.
 */
import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import type { ActivatedRouteSnapshot } from '@angular/router';
import { Model } from '@decaf-ts/decorator-validation';
import { NgxMenuService, NgxRenderingEngine } from '@decaf-ts/for-angular';
import { Metadata } from '@decaf-ts/decoration';
import { UIKeys, getUIAttributeKey } from '@decaf-ts/ui-decorators';
import { SLOT_REGISTRY } from '@harness/slots';
import type { SlotRegistration } from '@harness/slots';
import { filter } from 'rxjs';
import { getModelSlotComponents, getModelSlotContributions, getModelSlots } from '../slots/slot.decorator';
import { MenuService } from './menu.service';

/** Shell region slot key for a page model slot property, or `null` when the page owns it. */
const SHELL_REGION_OF_SLOT: Readonly<Record<string, string | null>> = {
  top: 'top',
  main: null,
  bottom: 'bottom',
  footer: 'footer',
  right: 'right',
  absolute: 'absolute',
};

/**
 * @description Glue service between page model slot declarations and the root shell regions.
 * @class PageSlotsService
 * @memberOf module:app/services/page-slots
 */
@Injectable({ providedIn: 'root' })
export class PageSlotsService {
  private readonly router = inject(Router);
  private readonly registry = inject(SLOT_REGISTRY);
  private readonly menu = inject(MenuService);
  private readonly layoutMenu = inject(NgxMenuService);
  private disposers: Array<() => void> = [];
  private activePath: string | null = null;
  /** Whether a page-owned left part currently occupies the menu header. */
  private readonly leftActive = signal(false);
  /** Menu presentation state saved before a left part forced the menu expanded and fixed. */
  private previousMenuState: { collapsed: boolean; fixed: boolean } | null = null;

  constructor() {
    // A page's left part needs the full menu width: keep the menu expanded and pinned while
    // that page is active, even across breakpoint changes or external toggles.
    effect(() => {
      if (!this.leftActive()) return;
      const fixed = this.layoutMenu.fixed();
      const collapsed = this.layoutMenu.collapsed();
      if (fixed && !collapsed) return;
      untracked(() => {
        this.layoutMenu.fixed.set(true);
        this.layoutMenu.collapsed.set(false);
      });
    });
    this.router.events
      .pipe(
        filter((event): event is NavigationStart | NavigationEnd => event instanceof NavigationStart || event instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef))
      )
      .subscribe((event) => {
        if (event instanceof NavigationStart) {
          const nextPath = event.url.split(/[?#]/)[0];
          if (this.activePath && nextPath !== this.activePath) {
            this.clear();
            this.activePath = null;
          }
          return;
        }
        this.registerActivePage();
      });
    inject(DestroyRef).onDestroy(() => this.clear());
  }

  /** Disposes every registration made for the page that is leaving. */
  private clear(): void {
    for (const dispose of this.disposers.splice(0).reverse()) {
      try {
        dispose();
      } catch {
        // A slot declaration collapsed under the register call is already gone.
      }
    }
    this.activePath = null;
  }

  /** Reads the deepest active route model and registers its declared slot components. */
  private registerActivePage(): void {
    if (this.disposers.length > 0) return;
    this.activePath = this.router.url.split(/[?#]/)[0];
    const name = this.activeModelName();
    const model = name ? (Model.get(name) as object | undefined) : undefined;
    if (!model) return;
    const slots = getModelSlots(model);
    const explicit = getModelSlotComponents(model);
    for (const [property, slot] of Object.entries(slots)) {
      // `@slotComponent` wins; otherwise the component comes from the property's `@uielement` tag,
      // resolved through the `@Dynamic()` registry (experiment: Workspace page).
      const component = explicit[property] ?? this.componentOfUiElement(model, property);
      if (!slot || typeof component !== 'function') continue;
      if (slot === 'left') {
        this.publishLeftComponent(component);
        continue;
      }
      const region = SHELL_REGION_OF_SLOT[slot];
      if (!region) continue;
      const key = `shell.${region}`;
      const dispose = this.registry.register({
        name: key,
        component,
        // The right sidebar is a `list` slot; page parts need a stable unique entry id.
        id: `page.${region}.${(component as { name?: string }).name ?? 'part'}`,
        registrant: 'page-slots',
      });
      this.disposers.push(dispose);
    }
    for (const contribution of getModelSlotContributions(model)) {
      const region = SHELL_REGION_OF_SLOT[contribution.slot];
      if (!region || typeof contribution.component !== 'function') continue;
      const dispose = this.registry.register({
        name: `shell.${region}`,
        component: contribution.component as SlotRegistration['component'],
        id: contribution.id,
        ...(contribution.order !== undefined ? { order: contribution.order } : {}),
        ...(contribution.label !== undefined ? { label: contribution.label } : {}),
        ...(contribution.registrant !== undefined ? { registrant: contribution.registrant } : {}),
      });
      this.disposers.push(dispose);
    }
  }

  /** Resolves the component registered (`@Dynamic()`) under the `@uielement` tag of a model property. */
  private componentOfUiElement(model: object, property: string): unknown {
    try {
      const element = Metadata.get(model as never, getUIAttributeKey(property, UIKeys.ELEMENT)) as { tag?: string } | undefined;
      const tag = element?.tag;
      return tag ? NgxRenderingEngine.components(tag).constructor : undefined;
    } catch {
      return undefined;
    }
  }

  /** Publishes the page's left part into the shell menu header, hiding the route-driven menu. */
  private publishLeftComponent(component: unknown): void {
    if (!this.previousMenuState) {
      this.previousMenuState = {
        collapsed: this.layoutMenu.collapsed(),
        fixed: this.layoutMenu.fixed(),
      };
    }
    this.menu.setHeader(component as Parameters<MenuService['setHeader']>[0]);
    this.layoutMenu.fixed.set(true);
    this.layoutMenu.collapsed.set(false);
    this.leftActive.set(true);
    this.disposers.push(() => {
      this.leftActive.set(false);
      this.menu.clearHeader();
      const previous = this.previousMenuState;
      this.previousMenuState = null;
      if (!previous) return;
      this.layoutMenu.collapsed.set(previous.collapsed);
      this.layoutMenu.fixed.set(previous.fixed);
    });
  }

  /** Model name resolved by the deepest active route snapshot. */
  private activeModelName(): string | undefined {
    let name: string | undefined;
    const walk = (route: ActivatedRouteSnapshot): void => {
      const value = (route.data as Record<string, unknown> | undefined)?.['modelName'];
      if (typeof value === 'string' && value.length > 0) name = value;
      for (const child of route.children) walk(child);
    };
    walk(this.router.routerState.snapshot.root);
    return name;
  }
}
