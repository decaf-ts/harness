/**
 * @module harness-files/ui/provide
 * @description What the chat, other plugins and the generated UI ask the files plugin.
 * @summary Provided in the application, outside the injector of the plugin, so it answers with the plugin on or off.
 */
import { type EnvironmentProviders, inject, makeEnvironmentProviders, provideAppInitializer } from "@angular/core";
import { GENUI_ENGINE_SOURCE } from "@decaf-ts/harness-genui/ui/shell";
import type { IFilesExtrasTransport } from "../shared/extras";
import { DcfHarnessFilesChatService } from "./services/chat.service";
import { FILES_TABS } from "./services/tabs";
import { WORKSPACE_FILES_CHAT } from "./transport/chat";
import { WORKSPACE_FILES_EXTRAS } from "./transport/extras.transport";
import { WORKSPACE_FILES_TABS } from "./transport/tabs";

/** The mermaid engine of the generated UI, when the extra of this plugin is installed. */
const genuiEngineSource = (extras: IFilesExtrasTransport) => ({
  async resolve(engine: string): Promise<string | null> {
    if (engine !== "mermaid") return null;
    try {
      const list = await extras.list();
      if (!list.some((extra) => extra.id === "mermaid" && extra.state === "installed")) return null;
      const blob = await extras.file("mermaid", "mermaid.min.js");
      return URL.createObjectURL(new Blob([blob], { type: "text/javascript" }));
    } catch {
      return null;
    }
  },
});

/**
 * @description Providers of the files plugin in the application
 * @returns {EnvironmentProviders} the composer chips, the file tabs and the mermaid engine of the generated UI.
 * @function provideHarnessFiles
 */
export function provideHarnessFiles(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: GENUI_ENGINE_SOURCE, useFactory: genuiEngineSource, deps: [WORKSPACE_FILES_EXTRAS] },
    // Built at start, so the chips of a session come back with no files tab open.
    provideAppInitializer(() => void inject(DcfHarnessFilesChatService)),
    { provide: WORKSPACE_FILES_CHAT, useExisting: DcfHarnessFilesChatService },
    { provide: WORKSPACE_FILES_TABS, useValue: FILES_TABS },
  ]);
}
