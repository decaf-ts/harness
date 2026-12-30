/**
 * @module harness-workspaces/ui/services/leave-workspace.guard
 * @description The question asked on every route out of a workspace.
 */
import { inject } from "@angular/core";
import type { CanDeactivateFn } from "@angular/router";
import { DcfHarnessPanesService } from "./panes.service";
import { mayLeaveRightPanelWorkspace } from "@decaf-ts/harness-side-panel/ui/registry";

/**
 * @description Asks before the browser Back button, a link or a page leaves the workspace
 * @summary Set on the workspace route with `runGuardsAndResolvers: "paramsChange"`, so a move
 * between two workspaces asks too. The workspace left is the one of the first pane, whichever has
 * the focus. Cancel keeps the user where they were.
 */
export const leaveWorkspaceGuard: CanDeactivateFn<unknown> = (_component, _route, _state, next) => {
  const current = inject(DcfHarnessPanesService).firstWorkspaceId();
  const target = /^\/workspace\/([^/?#]+)/.exec(next.url)?.[1];
  // Already there: the service asked before it moved.
  if (!current || (target && decodeURIComponent(target) === current)) return true;
  return mayLeaveRightPanelWorkspace();
};
