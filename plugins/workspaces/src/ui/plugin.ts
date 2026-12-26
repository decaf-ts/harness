/**
 * @module harness-workspaces/ui/plugin
 * @description The workspaces plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { HarnessPlugin, registerPanelSlots } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { ConversationPanel, EnvironmentPanel } from "./panels";
import { WORKSPACE_SLOTS } from "./slots";

/**
 * @description Owner of the slots of the Workspace page
 * @summary It gives its own groups to the session info box. It has no settings section of its own: the workspace settings are a group of the general ones.
 * @class WorkspacesPlugin
 * @extends HarnessPlugin
 */
export class WorkspacesPlugin extends HarnessPlugin {
  readonly id = "workspaces";
  override readonly panels = [EnvironmentPanel, ConversationPanel];
  override readonly texts = { en, pt };

  override start(): void {
    inject(DestroyRef).onDestroy(registerPanelSlots(WORKSPACE_SLOTS));
  }
}
