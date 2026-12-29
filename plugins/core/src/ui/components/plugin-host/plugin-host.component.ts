/**
 * @module harness-core/ui/components/plugin-host
 * @description Host of a component a page places by hand in its body (`@uislot(Component)` in a `HarnessPageModel`).
 * @summary The host creates the component with the injector of the plugin that declares its selector while the plugin
 * is on, and draws nothing while the plugin is off; a component of no plugin is created with the injector of the page.
 * It follows each turn on and off of the plugin: the component leaves and comes back with the new injector.
 */
import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  EnvironmentInjector,
  computed,
  inject,
  input,
  type Type,
} from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import { pluginInjectorOfComponent } from "../../plugin/plugin-injectors";

/** Shape of the compiled component metadata: declared inputs are its keys. */
interface InputDef {
  readonly inputs?: Readonly<Record<string, unknown>>;
}

/** Inputs declared by a component, or `undefined` when its metadata does not say. */
function inputNamesOf(component: Type<unknown>): ReadonlySet<string> | undefined {
  const def = (component as unknown as { ɵcmp?: InputDef }).ɵcmp;
  if (!def?.inputs) return undefined;
  return new Set(Object.keys(def.inputs));
}

/** What the host draws: the component, its declared inputs and the injector that creates it. */
interface HostedComponent {
  readonly component: Type<unknown>;
  readonly inputs: Readonly<Record<string, unknown>>;
  readonly injector: EnvironmentInjector;
}

/**
 * @description Host of a component placed by hand on the body of a page (`ngx-decaf-harness-plugin-host`)
 * @summary The engine of a page draws this host in place of the component; the host asks the plugin registry for
 * the plugin that declares the component and draws it with the injector of that plugin while the plugin is on.
 * @class DcfHarnessPluginHostComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-plugin-host",
  standalone: true,
  imports: [NgComponentOutlet],
  templateUrl: "./plugin-host.component.html",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPluginHostComponent {
  /** Component the page put on its main position. */
  readonly component = input.required<Type<unknown>>();
  /** Props given to `@uislot(Component, props)`: only the inputs the component declares are set. */
  readonly inputs = input<Readonly<Record<string, unknown>>>({});
  private readonly pageInjector = inject(EnvironmentInjector);

  /** What is drawn now; `null` while the plugin that declares the component is off. */
  protected readonly hosted = computed<HostedComponent | null>(() => {
    const component = this.component();
    const injector = pluginInjectorOfComponent(component);
    if (injector === null) return null;
    const declared = inputNamesOf(component);
    const inputs = Object.fromEntries(
      Object.entries(this.inputs()).filter(([key]) => declared === undefined || declared.has(key))
    );
    return { component, inputs, injector: injector ?? this.pageInjector };
  });
}
