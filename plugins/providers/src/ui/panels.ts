/**
 * @module harness-providers/ui/panels
 * @description What the providers plugin adds to the application, declared with `@panel`.
 * @summary The application reads this class. The layout of the section draws components, so it is
 * imported when the section is first opened.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** The settings section: a layout the renderer draws, not the form of a model. */
@panel({ id: "providers.settings", pluginId: "providers", slot: "sidebar.settings", title: "settings.menu.providers" })
export class ProvidersSettingsPanel {
  /** Key of the label of the section, as `title` above. */
  static readonly label = "settings.menu.providers";
  static readonly layout = () => import("./layout/ProvidersLayoutModel").then((m) => m.ProvidersLayoutModel);
}
