/**
 * @module harness-workspaces/ui/plugin
 * @description The workspaces plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { HarnessPlugin, registerPanelSlots } from "@decaf-ts/harness-core/ui/shell";
import { WORKSPACE_SLOTS } from "./slots";

/**
 * @description Owner of the slots of the Workspace page
 * @summary It has no settings section of its own: the workspace settings are a group of the general ones.
 * @class WorkspacesPlugin
 * @extends HarnessPlugin
 */
export class WorkspacesPlugin extends HarnessPlugin {
  readonly id = "workspaces";

  override start(): void {
    inject(DestroyRef).onDestroy(registerPanelSlots(WORKSPACE_SLOTS));
  }
}
