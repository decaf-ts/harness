/**
 * @module for-angular/slots/layout-model
 * @description The layout contract: the positions of a layout and the decorator that fills them.
 * @summary One decorator binds a page model property to the component that a shell region mounts while
 * the page is active: `@uislot(Component, slot?, props?, options?)`. The slot defaults to the property name
 * (`top`, `left`, `right`, `bottom`, `footer`); `props` are forwarded to the component as inputs; `options`
 * carry the registry entry fields a list slot needs (`id`, `order`, `label`, `registrant`). The decorator
 * only records metadata: it never touches the engine's ui metadata, so the page renderer ignores these
 * parts and `PageSlotsService` is the only reader. Stack several on one property to fill a list slot.
 * `main` is the page body, which the engine's renderer draws: for that one position the decorator declares
 * the engine metadata itself (`@uielement(<component selector>, props)` + `@uilayoutprop`), so every part
 * of a page model is declared the same way.
 */
import { reflectComponentType, type Type } from '@angular/core';
import { Model } from '@decaf-ts/decorator-validation';
import { uielement, uilayoutprop } from '@decaf-ts/ui-decorators';

/** Registry entry fields that a list slot may need. */
export interface UiSlotOptions {
  id?: string;
  order?: number;
  label?: string;
  registrant?: string;
  /** Layout position of the page body part (`main` only); defaults to `full`. */
  layout?: Parameters<typeof uilayoutprop>[0];
}

/** One recorded `@uislot` declaration. */
export interface UiSlotEntry extends UiSlotOptions {
  /** Decorated model property. */
  property: string;
  /** Slot name (defaults to the property name). */
  slot: string;
  /** Standalone Angular component class mounted into the slot. */
  component: unknown;
  /** Inputs forwarded to the component. */
  props?: Readonly<Record<string, unknown>>;
}

/** Reads the selector of an Angular component class (the key of the `@Dynamic()` registry). */
function selectorOf(component: unknown): string | undefined {
  try {
    const selector = reflectComponentType(component as Type<unknown>)?.selector;
    if (selector) return selector;
  } catch {
    // JIT resources unresolved while the module loads: fall back to the class annotations.
  }
  const annotations = (component as Record<string, unknown>)['__annotations__'] as { selector?: string }[] | undefined;
  return annotations?.[0]?.selector;
}

/** Declarations recorded per model constructor, in declaration order. */
const MODEL_UI_SLOTS = new WeakMap<object, UiSlotEntry[]>();

/** Default properties for uislot decorator. */
const DEFAULT_SLOT_PROPS = { order: 0};

/**
 * @description Binds a page model property to the component mounted into a shell slot.
 * @param {unknown} component - Standalone Angular component class for the slot.
 * @param {string} [slot] - Slot name; defaults to the decorated property name.
 * @param {Record<string, unknown>} [props] - Inputs forwarded to the component.
 * @param {UiSlotOptions} [options] - Registry entry id, order, label and registrant.
 * @returns {PropertyDecorator} The property decorator.
 */
export function uislot(
  component: unknown,
  slot?: string,
  props?: Readonly<Record<string, unknown>>,
  options?: UiSlotOptions
): PropertyDecorator {
  return (target, propertyKey) => {
    const property = String(propertyKey);
    const name = slot ?? property;
    if (name === 'main') {
      // The page body belongs to the engine: declare what its renderer reads, record nothing for the shell.
      const tag = selectorOf(component);
      if (!tag) throw new Error(`@uislot: no selector found for the component of "${property}"`);
      uielement(tag, { ...DEFAULT_SLOT_PROPS, ...(props ?? {}) })(target, propertyKey);
      uilayoutprop(options?.layout ?? 'full')(target, propertyKey);
      return;
    }
    const owner = (target as { constructor: object }).constructor;
    const entry: UiSlotEntry = {
      property,
      slot: name,
      component,
      ...(props ? { props } : {}),
      ...(options ?? {}),
    };
    MODEL_UI_SLOTS.set(owner, [...(MODEL_UI_SLOTS.get(owner) ?? []), entry]);
  };
}

/**
 * @description Reads the `@uislot` declarations of a page model class, including its base classes.
 * @param {object} model - Model constructor.
 * @returns {readonly UiSlotEntry[]} Entries in declaration order; empty when none.
 */
export function getModelUiSlots(model: object): readonly UiSlotEntry[] {
  const chain: object[] = [];
  for (let current: object | null = model; current && current !== Function.prototype; current = Object.getPrototypeOf(current)) {
    chain.unshift(current);
  }
  return chain.reduce<UiSlotEntry[]>((all, ctor) => [...all, ...(MODEL_UI_SLOTS.get(ctor) ?? [])], []);
}

/**
 * @description Base of every layout: a page of the application or a section a plugin gives.
 * @summary Declares the shell positions once. A layout extends this class and overrides only the positions
 * it fills, with `@uislot(Component)`; the others stay empty.
 * @class HarnessLayoutModel
 * @extends Model
 */
export class HarnessLayoutModel extends Model {
  top!: string;
  left!: string;
  main!: string;
  right!: string;
  bottom!: string;
  footer!: string;
}
