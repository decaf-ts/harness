/**
 * @module app/pages/workspace/WorkspacePageModel
 * @description Route model of the Workspace page.
 * @summary Rendered by the default lazy page through the route's `model` loader. The page renderer draws
 * only `main` (a `@uielement`); every shell part is declared with `@uislot(Component)`, which `PageSlotsService`
 * mounts into the matching shell region: `top` and `right` regions, and `left` as the shell menu header.
 * The parts share state through `WorkspacePageService` and the library `AgentChatService`.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop } from "@decaf-ts/ui-decorators";
import { uislot } from "../../slots/slot.decorator";
import { BROWSER_PANEL_SLOT_OPTIONS, BrowserPanelComponent } from "../../plugins/browser-panel.registration";
import { WorkspaceChatComponent } from "../../components/workspace-chat/workspace-chat.component";
import { WorkspaceInspectorComponent } from "../../components/workspace-inspector/workspace-inspector.component";
import { WorkspaceSidebarComponent } from "../../components/workspace-sidebar/workspace-sidebar.component";
import { WorkspaceTopbarComponent } from "../../components/workspace-topbar/workspace-topbar.component";
import { BasePageModel } from "../../shared/BasePageModel";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class WorkspacePageModel extends BasePageModel {
  static ngxProviders = [WorkspaceChatComponent];

  constructor(args: ModelArg<WorkspacePageModel> = {}) {
    super(args);
  }

  @uislot(WorkspaceTopbarComponent)
  override top!: string;

  @uislot(WorkspaceSidebarComponent)
  override left!: string;

  @uielement("app-workspace-chat", {})
  @uilayoutprop("full")
  override main!: string;

  @uislot(WorkspaceInspectorComponent)
  @uislot(BrowserPanelComponent, "right", undefined, BROWSER_PANEL_SLOT_OPTIONS)
  override right!: string;
}
