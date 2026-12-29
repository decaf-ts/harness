/**
 * @module harness-core/ui/helpers/section-parts
 * @description What the lines over a settings list have in common: the title with its buttons, then the filter, the
 * count and the search. Commands, Skills and Hooks declare them in their layout models with these props.
 */
import { DestroyRef, type ComponentRef, type Injector, type Signal, effect } from "@angular/core";
import {
  DcfCardDescriptionComponent,
  DcfInputFieldComponent,
  DcfSelectComponent,
} from "@decaf-ts/for-angular";

const action = { type: "button", size: "small", col: "auto" } as const;

/**
 * @description Class of a button of the title line that acts on the list
 * @summary In a section with tabs it shows with the first one only, which is the list: the windows these buttons
 * open are drawn in that tab.
 */
export const harnessSettingsListActionClass =
  "in-[section:has([role=tab][aria-selected=true]:not(:first-child))]:hidden!";

/**
 * @description Props of the parts of the title line; the text, `content` or `label`, is of each section
 * @const harnessSettingsHeading
 */
export const harnessSettingsHeading = {
  title: { translatable: true, ariaLevel: "1", col: "expand" },
  secondary: { ...action, fill: "outline", className: harnessSettingsListActionClass },
  primary: { ...action, color: "primary", className: harnessSettingsListActionClass },
  // `@uielement` sets the `name` input of the icon, its glyph, to the property, which the engine needs
  // there to find the click. The nested `props` are applied after it, so `name` comes first and empty.
  // The icon translates no label: `nameRefreshButton` gives it one.
  refresh: {
    name: "",
    props: { name: "refresh" },
    button: true,
    fill: "outline",
    color: "primary",
    shape: "rounded",
    size: 16,
    className: `h-[calc(var(--dcf-control-height)-0.5rem)] dark:border-primary-300! dark:text-primary-300! ${harnessSettingsListActionClass}`,
    col: "auto",
  },
} as const;

/** What the line of the filter reads and writes. */
export interface HarnessSettingsFilter {
  /** Takes what was typed in the search. */
  search?(text: string): void;
  /** Translated text of a description, by the name of its position. */
  text?(position: string): string;
  /** The scope selector, where the section has one. */
  readonly scope?: {
    readonly options: Signal<{ value: string; text: string }[]>;
    readonly value: Signal<string>;
    pick(value: string): void;
  };
}

/** Value of an event of a library field. */
function valueOf(event: unknown): string {
  const value = event && typeof event === "object" && "value" in event ? event.value : event;
  return String(value ?? "");
}

/**
 * @description Ties a part of the filter line to the state of its section
 * @summary Called by the `render` of a handler, once for each part. A text is an input of its component, so it is
 * written through the reference the render session keeps.
 * @param {unknown} component - the part drawn.
 * @param {function(Injector): HarnessSettingsFilter} filterOf - gives the state, from the injector of the part.
 * @function bindSettingsFilter
 */
export function bindSettingsFilter(component: unknown, filterOf: (injector: Injector) => HarnessSettingsFilter): void {
  const { injector } = component as { readonly injector: Injector };
  const filter = filterOf(injector);
  const destroyRef = injector.get(DestroyRef, null);
  if (component instanceof DcfSelectComponent) {
    const scope = filter.scope;
    if (!scope) return;
    const subscription = component.changeEvent.subscribe((event) => scope.pick(valueOf(event)));
    destroyRef?.onDestroy(() => subscription.unsubscribe());
    effect(
      () => {
        component.options.set(scope.options());
        component.setValue(scope.value());
      },
      { injector }
    );
  } else if (component instanceof DcfInputFieldComponent) {
    const subscription = component.inputEvent.subscribe((event) => filter.search?.(valueOf(event)));
    destroyRef?.onDestroy(() => subscription.unsubscribe());
  } else if (component instanceof DcfCardDescriptionComponent) {
    const refs = (component.session() as unknown as { componentRefs: readonly ComponentRef<unknown>[] }).componentRefs;
    const ref = refs.find(({ instance }) => instance === component);
    effect(() => ref?.setInput("content", filter.text?.(component.name()) ?? ""), { injector });
  }
}

/**
 * @description Names the refresh button of the title line, a library icon that translates no label
 * @param {HTMLElement} host - the list of the section, on the same page.
 * @param {string} name - the translated name.
 * @function nameRefreshButton
 */
export function nameRefreshButton(host: HTMLElement, name: string): void {
  const page: ParentNode = host.closest(".ion-page") ?? host.ownerDocument;
  const button = page.querySelector('ngx-decaf-icon button use[href$="#tabler-refresh"]')?.closest("button");
  if (name) button?.setAttribute("aria-label", name);
}

/**
 * @description Names the search field over a settings list: the library input takes no accessible name from a model
 * @param {HTMLElement} host - the list of the section, on the same page.
 * @param {string} name - the translated name.
 * @function nameSettingsSearch
 */
export function nameSettingsSearch(host: HTMLElement, name: string): void {
  const page: ParentNode = host.closest(".ion-page") ?? host.ownerDocument;
  if (name) page.querySelector<HTMLInputElement>('input[type="search"]')?.setAttribute("aria-label", name);
}
