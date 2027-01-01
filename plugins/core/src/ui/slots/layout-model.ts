/**
 * @module harness-core/ui/slots/layout-model
 * @description The layout contract: the positions of a layout and the decorator that fills them.
 * @summary One decorator fills a position of a layout with a component or a model:
 * `@uislot(Component | Model, props?, options?)`, or `@uislot(Component, slot?, props?, options?)`.
 * The six positions are the properties of {@link HarnessLayoutModel}.
 * In a layout (a section a plugin gives, or a model inside it) every position is drawn in place by the
 * engine: a component becomes `@uielement(<component selector>, props)`, a model becomes
 * `@uichild(Model.name, <tag of its @uilayout>, props)`, where the props of that `@uilayout` are kept and
 * the props given here win.
 * In a routed page ({@link HarnessPageModel}) only `main` is drawn by the engine. Any other slot (by
 * default the property name) is a region of the application: the decorator only records it,
 * `PageSlotsService` is its only reader and `props` are the inputs of the mounted component. Stack several
 * on one property to fill a list slot.
 */
import { reflectComponentType, type Type } from '@angular/core';
import { Model, model } from '@decaf-ts/decorator-validation';
import { Metadata, type Constructor } from '@decaf-ts/decoration';
import { UIKeys, uichild, uielement, uilayout, type uilayoutprop } from '@decaf-ts/ui-decorators';
import { DcfHarnessPluginHostComponent } from '../components/plugin-host/plugin-host.component';

/** Registry entry fields that a list slot may need. */
export interface UiSlotOptions {
  id?: string;
  order?: number;
  label?: string;
  registrant?: string;
  /**
   * Width of a part the engine draws (`col`). A component defaults to `full`; a model has no default.
   * Not read for a region of the application.
   */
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

/**
 * Declarations recorded per model prototype, in declaration order. Keyed by the prototype rather than the
 * constructor: `@model()` returns a wrapper constructor that shares the prototype of the original class but
 * no longer keeps the original in its constructor chain.
 */
const MODEL_UI_SLOTS = new WeakMap<object, UiSlotEntry[]>();

/** Default properties for uislot decorator. */
const DEFAULT_SLOT_PROPS = { order: 0};

/**
 * @description Fills a position of a layout with a component or a model.
 * @summary A part the engine draws carries its width in its own props, not in a `@uilayoutprop` record: the
 * engine hands the record of a repeated name (`main` under `main`) to the first part of the inner model.
 * So a `@uilayoutprop` stacked on the same property has no effect on a component: use `options.layout`.
 * @param {unknown} component - Standalone Angular component class, or a model class decorated with `@uilayout`.
 * @param {string} [slot] - Slot name; defaults to the decorated property name. Read only by a routed page,
 * where a name other than `main` is a region of the application. Omit it, `props` may take its place: with
 * `options` and no `props` write `{}`, since an `undefined` second argument is this slot name.
 * @param {Record<string, unknown>} [props] - Inputs of the component, or props over those of the model's `@uilayout`.
 * @param {UiSlotOptions} [options] - Width (`layout`); for a region, the registry entry id, order, label and registrant.
 * @returns {PropertyDecorator} The property decorator.
 * @throws {Error} When the component has no selector, a region of the application receives a model, or
 * the model has no `@uilayout`.
 * @example
 * class BodyModel extends Model {
 *   @uislot(ListComponent, { part: "all" }, { layout: 1 }) left!: string;
 *   @uislot(DetailModel, { col: 3 }) main!: string;
 * }
 */
export function uislot(
  component: unknown,
  slot?: string,
  props?: Readonly<Record<string, unknown>>,
  options?: UiSlotOptions
): PropertyDecorator;
export function uislot(
  component: unknown,
  props: Readonly<Record<string, unknown>>,
  options?: UiSlotOptions
): PropertyDecorator;
export function uislot(component: unknown, ...args: unknown[]): PropertyDecorator {
  const [slot, props, options] = (typeof args[0] === 'object' ? [undefined, ...args] : args) as [
    string | undefined,
    Readonly<Record<string, unknown>> | undefined,
    UiSlotOptions | undefined,
  ];
  return (target, propertyKey) => {
    const property = String(propertyKey);
    const name = slot ?? property;
    const isModel = typeof component === 'function' && component.prototype instanceof Model;
    if (name !== 'main' && target instanceof HarnessPageModel) {
      if (isModel) throw new Error(`@uislot: no selector found for the component of "${property}"`);
      const entry: UiSlotEntry = {
        property,
        slot: name,
        component,
        ...(props ? { props } : {}),
        ...(options ?? {}),
      };
      MODEL_UI_SLOTS.set(target, [...(MODEL_UI_SLOTS.get(target) ?? []), entry]);
      return;
    }
    // Drawn in place: declare what the engine's renderer reads, record nothing for the shell.
    const width = options?.layout === undefined ? {} : { row: 1, col: options.layout };
    if (isModel) {
      const child = component as Constructor<Model>;
      const layout = Metadata.get(child, Metadata.key(UIKeys.REFLECT, UIKeys.UILAYOUT));
      if (!layout) throw new Error(`@uislot: no @uilayout found on the model of "${property}"`);
      const { tag } = Metadata.get(child, Metadata.key(UIKeys.REFLECT, UIKeys.UIMODEL));
      uichild(child.name, tag, { ...layout, ...width, ...(props ?? {}) })(target, propertyKey);
      return;
    }
    const tag = selectorOf(component);
    if (!tag) throw new Error(`@uislot: no selector found for the component of "${property}"`);
    const layout = { ...DEFAULT_SLOT_PROPS, row: 1, col: 'full', ...width };
    if (target instanceof HarnessPageModel) {
      // The body of a page: the plugin host creates the component with the injector of its plugin while that plugin
      // is on (and draws nothing while it is off), so it finds the plugin's providers without the page knowing it.
      const host = selectorOf(DcfHarnessPluginHostComponent)!;
      uielement(host, { ...layout, component, inputs: props ?? {} })(target, propertyKey);
      return;
    }
    uielement(tag, { ...layout, ...(props ?? {}) })(target, propertyKey);
  };
}

/**
 * @description Reads the `@uislot` declarations of a page model class, including its base classes.
 * @param {object} model - Model constructor.
 * @returns {readonly UiSlotEntry[]} Entries in declaration order; empty when none.
 */
export function getModelUiSlots(model: object): readonly UiSlotEntry[] {
  const chain: object[] = [];
  const start = (model as { prototype?: object }).prototype ?? model;
  for (let current: object | null = start; current && current !== Object.prototype; current = Object.getPrototypeOf(current)) {
    chain.unshift(current);
  }
  return chain.reduce<UiSlotEntry[]>((all, proto) => [...all, ...(MODEL_UI_SLOTS.get(proto) ?? [])], []);
}

/**
 * @description Base of every layout: a page of the application or a section a plugin gives.
 * @summary Declares the six positions once. A layout extends this class and overrides only the positions
 * it fills, with `@uislot(Component | Model)`; the others stay empty. A routed page extends
 * {@link HarnessPageModel} instead.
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

/**
 * @description Base of the layout of a routed page: its positions but `main` are regions of the application.
 * @class HarnessPageModel
 * @extends HarnessLayoutModel
 * @summary Its `@uilayout` gives no option of its own: every routed page declares one, which wins over it.
 */
@uilayout('ngx-decaf-section', 1)
@model()
export class HarnessPageModel extends HarnessLayoutModel {
  /** Region between the two buttons at the end of the top bar; only a page has it. */
  actions!: string;
}
