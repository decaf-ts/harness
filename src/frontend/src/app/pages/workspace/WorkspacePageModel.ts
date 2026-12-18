/**
 * @module app/pages/workspace/WorkspacePageModel
 * @description Route model of the Workspace page.
 * @summary Rendered by the default lazy page through the route's `model` loader. Each shell
 * position declares its part through `@slot()` / `@slotComponent()`; `PageSlotsService` mounts
 * the `top` and `right` parts into the root shell regions and publishes the `left`
 * part into the shell menu. Only `main` stays in the page content rendered by the default page.
 * The parts share state through `WorkspacePageService` and the library `AgentChatService`.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uilayout, uilayoutprop } from "@decaf-ts/ui-decorators";
import { slot, slotContribution } from "../../slots/slot.decorator";
import { browserPanelContribution } from "../../plugins/browser-panel.registration";
import { WorkspaceChatComponent } from "../../components/workspace-chat/workspace-chat.component";
import { WorkspaceInspectorComponent } from "../../components/workspace-inspector/workspace-inspector.component";
import { WorkspaceSidebarComponent } from "../../components/workspace-sidebar/workspace-sidebar.component";
import { WorkspaceTopbarComponent } from "../../components/workspace-topbar/workspace-topbar.component";
import { BasePageModel } from "../../shared/BasePageModel";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class WorkspacePageModel extends BasePageModel {
  static ngxProviders = [
    WorkspaceTopbarComponent,
    WorkspaceSidebarComponent,
    WorkspaceChatComponent,
    WorkspaceInspectorComponent,
  ];

  constructor(args: ModelArg<WorkspacePageModel> = {}) {
    super(args);
  }

  @slot()
  @uielement("app-workspace-topbar", {})
  @hidden()
  override top!: string;

  @slot()
  @uielement("app-workspace-sidebar", {})
  @hidden()
  override left!: string;

  @slot()
  @uielement("app-workspace-chat", {})
  @uilayoutprop("full")
  override main!: string;

  @slot()
  @uielement("app-workspace-inspector", {})
  @hidden()
  override right!: string;

  @slotContribution(browserPanelContribution)
  browserPanel!: string;
}
