/**
 * @module harness-core/ui/plugin/plugin
 * @description What a plugin is in the browser: one class that says what it has.
 */
import type { EnvironmentProviders, Provider } from "@angular/core";
import { Model } from "@decaf-ts/decorator-validation";
import { HarnessError, type ConnectionType } from "@decaf-ts/harness/shared";
import { failureReason, isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import type { TranslationObject } from "@ngx-translate/core";
import type { PluginPanelClass } from "./panels";
import type { HarnessPluginStatusView } from "../services/notices.service";
import type { HarnessShortcutDefinition } from "../shortcuts";

/** Where the requests of a plugin go. */
export interface HarnessPluginApi {
  readonly baseUrl: string;
  /** Bearer token, when configured. */
  readonly token?: string;
  /**
   * Reads the plugin statuses through the shared core service, when one is available. A client
   * that reads the plugin status uses it instead of asking `GET /plugins` itself.
   */
  readonly pluginStatuses?: () => Promise<readonly HarnessPluginStatusView[]>;
}

/** How the updates of a plugin travel; both optional. */
export interface HarnessPluginConnection {
  /** The type, whatever the stored setting says; without it the setting holds. */
  readonly type?: ConnectionType;
  /** A connection that no other plugin uses, for a continuous heavy flow. Default: it shares. */
  readonly own?: boolean;
}

/** What a plugin gives to the constructor of its base; a plugin with nothing special writes none. */
export interface HarnessPluginOptions {
  readonly connection?: HarnessPluginConnection;
}

/** Values of a settings form, by field. */
export type HarnessPluginSettings = Record<string, unknown>;

/** One read a plugin asks the start owner to run once the first route ended. */
export interface WarmRead {
  /** Runs the read; its answer is kept by the read cache of the page. */
  readonly load: () => Promise<unknown>;
  /** A read that must not hold the splash: it starts with the others and ends on its own. */
  readonly background?: boolean;
}

/** Group of the settings menu that holds a section, in the order of the type. */
export type SettingsGroup = "basics" | "agents" | "tools" | "data";

/**
 * @description One settings section of a plugin besides `settings` and `layout`
 * @summary Each section has its own key (`/settings/<key>`) and its own layout. It is listed whether its plugin is
 * on or off; while the plugin is off a layout that is not `drawnWhileOff` shows only its switch and `settings.off.about.<id>`.
 * @interface SettingsSection
 */
export interface SettingsSection {
  /** Key of the route `/settings/<key>`; unique among all sections. */
  readonly key: string;
  /** Translation key (or text) of the menu label and card title. */
  readonly title: string;
  /** Menu icon; the icon of the plugin when absent. */
  readonly icon?: string;
  /** Order inside its group; by name among equals. */
  readonly order?: number;
  /** Group of the menu; the `settingsGroup` of the plugin when absent. */
  readonly group?: SettingsGroup;
  /** Layout of the section, loaded when the section opens. */
  readonly layout: () => Promise<new () => Model>;
}

/**
 * @description Base of every plugin: a plugin states what it has and overrides only the exception
 * @summary `provideHarnessPlugins` turns it on and off with the plugin of the same id on the server, and the
 * settings page draws its section, on or off: the form of `settings` or the `layout`. What the plugin needs to work
 * goes in `start()`; what puts something in the page goes in `page()`, run only when the application passes `true` to
 * `provideHarnessPlugins`. A screen of the plugin that a page places by hand (`@uislot(Component)`) is declared by its
 * selector in `components`.
 * @class HarnessPlugin
 */
export abstract class HarnessPlugin {
  /** Id of the plugin manifest; also the key of its settings section and of its routes. */
  abstract readonly id: string;
  /**
   * Decorated settings model, drawn as the form of the section. The section shows when the server catalogue lists it:
   * its `@panel` gives the title and the order, and `decaf.plugin.settings` of package.json repeats them for when the plugin is off.
   */
  readonly settings?: new (...args: never[]) => Model;
  /**
   * Layout of the settings section, for a page that one form cannot draw; loaded when the section opens. Its title
   * and order come from a `@panel` on the plugin class. A plugin gives `settings` or `layout`; with both, the layout
   * is drawn and `settings` only names the fields `saveSettings` sends.
   */
  readonly layout?: () => Promise<new () => Model>;
  /** Group of the settings menu that holds this plugin's sections. No plugin in the browser goes to `tools`. */
  readonly settingsGroup: SettingsGroup = "tools";
  /** More settings sections of this plugin, each with its own key, title and layout. */
  readonly sections: readonly SettingsSection[] = [];
  /** Shortcuts owned by this plugin: listed in Settings > Keyboard shortcuts while it is on and off with it. */
  readonly shortcuts: readonly HarnessShortcutDefinition[] = [];
  /** How the updates this plugin observes (`HARNESS_UPDATES`) travel; given to the constructor. */
  readonly connection: HarnessPluginConnection;
  /** Classes with `@panel`; a slot the application does not have is ignored. */
  readonly panels: readonly PluginPanelClass[] = [];
  /**
   * Selectors of the components of this plugin that a page may place by hand with `@uislot(Component)`: while the plugin
   * is on they are created with the injector of the plugin (so they find its `providers`), and while it is off they are
   * not drawn.
   */
  readonly components: readonly string[] = [];
  /** Texts by language, under those of the application. They stay while the plugin is off. */
  readonly texts: Readonly<Record<string, TranslationObject>> = {};
  /** Providers of the injector of the plugin, which lives while the plugin is on. */
  readonly providers: readonly (Provider | EnvironmentProviders)[] = [];

  /**
   * @param {HarnessPluginOptions} [options] - `connection`: the type of its updates whatever the setting says,
   * and `own` for a connection that no other plugin uses. Without it the plugin shares, by the stored type.
   */
  constructor({ connection }: HarnessPluginOptions = {}) {
    this.connection = { own: false, ...connection };
  }

  /**
   * Runs each time the plugin is turned on, inside its injector: what the plugin needs to work (build its services, load
   * what it follows), whether or not the application lets the plugins register themselves in the page.
   */
  start(): void {}

  /**
   * Runs each time the plugin is turned on, inside its injector, after `start()`, and only when the application passes
   * `true` to `provideHarnessPlugins`: what puts something in the page (the slots it declares with `registerPanelSlots`,
   * the page the right panel follows with `registerRightPanelPage`, a menu footer action, a shortcut registered from a
   * setting). Its panels and its declared `shortcuts` are registered by `provideHarnessPlugins` under the same rule.
   */
  page(): void {}

  /**
   * @description Reads the plugin asks for once the first route ended
   * @summary Called inside the injector of the plugin only while it is on. A read with `background`
   * never holds the splash; the others do, for at most the limit of the start owner. Empty by default.
   * @returns {readonly WarmRead[]} the reads to start; their answers are kept by the read cache.
   */
  warm(): readonly WarmRead[] {
    return [];
  }

  /**
   * @description Reads the values of the settings form (`GET /<id>/settings`)
   * @param {HarnessPluginApi} api - address and token of the application.
   * @returns {Promise<HarnessPluginSettings>} the values given to the settings model.
   */
  loadSettings(api: HarnessPluginApi): Promise<HarnessPluginSettings> {
    return this.request(api, "GET");
  }

  /**
   * @description Saves the fields of the settings model (`PUT /<id>/settings`)
   * @summary The values go as the form gives them, which is text for a number: a plugin with numbers converts
   * them first.
   * @param {HarnessPluginApi} api - address and token of the application.
   * @param {HarnessPluginSettings} values - submitted form values.
   * @returns {Promise<HarnessPluginSettings>} the answer of the server; rejects with its text when it refuses.
   */
  saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    const fields = this.settings ? Model.getAttributes(this.settings as never) : [];
    return this.request(
      api,
      "PUT",
      Object.fromEntries(Object.entries(values).filter(([field]) => fields.includes(field)))
    );
  }

  /**
   * The values with each cleared field (the X of a select gives `null`) set to its default, to be saved as such
   * instead of dropped.
   */
  protected withDefaults(values: HarnessPluginSettings, defaults: HarnessPluginSettings): HarnessPluginSettings {
    return { ...values, ...Object.fromEntries(Object.entries(defaults).filter(([field]) => values[field] === null)) };
  }

  /**
   * One call of the settings route; a plugin whose route has another shape uses it in its overrides. Rejects with the
   * text of the server when it refuses or does not answer a JSON object.
   */
  protected async request(
    { baseUrl, token }: HarnessPluginApi,
    method: "GET" | "PUT",
    values?: HarnessPluginSettings
  ): Promise<HarnessPluginSettings> {
    const response = await fetch(`${baseUrl}/${this.id}/settings`, {
      method,
      headers: {
        accept: "application/json",
        ...(values && { "content-type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      ...(values && { body: JSON.stringify(values) }),
    });
    const body: unknown = await response.json().catch(() => undefined);
    if (response.ok && isPlainObject(body)) return body;
    throw new HarnessError(
      failureReason(body) ?? `The ${this.id} settings did not answer (${response.status})`,
      "PluginSettingsError",
      response.ok ? 500 : response.status
    );
  }
}
