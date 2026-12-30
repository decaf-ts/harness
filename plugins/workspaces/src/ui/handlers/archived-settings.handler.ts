/**
 * @module harness-workspaces/ui/handlers/archived-settings.handler
 * @description How the settings of the Archived conversations section are read and saved.
 */
import { inject } from "@angular/core";
import { HarnessSettingsHandler } from "@decaf-ts/harness-core/ui";
import { HARNESS_PREFERENCES_API, HarnessPreferencesService } from "@decaf-ts/harness-core/ui/common";
import type { HarnessPluginApi, HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";

/**
 * @description Handler of the fields of `WorkspaceSettings` drawn in the Archived section
 * @summary It saves through the preferences of the application, so the menus that ask `deleteConversations` follow at once.
 * @class ArchivedSettingsHandler
 * @extends HarnessSettingsHandler
 */
export class ArchivedSettingsHandler extends HarnessSettingsHandler {
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly settings = inject(HARNESS_PREFERENCES_API);

  async load(_api: HarnessPluginApi): Promise<HarnessPluginSettings> {
    return { ...(await this.settings.workspaceSettings()) };
  }

  async save(_api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    return { ...(await this.preferences.saveWorkspace(values)) };
  }
}
