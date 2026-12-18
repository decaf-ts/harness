/**
 * @module app/pages/workspace/WorkspacePageModel
 * @description Route model of the Workspace page.
 * @summary Rendered by the default lazy page through the route's `model` loader. Every part is declared with
 * `@uislot(Component)`: `main` is the page body the engine draws; the others are mounted by `PageSlotsService`
 * into the matching shell region (`top`, `right`) or, for `left`, the shell menu header.
 * The right region is the tabbed panel host (`WorkspaceRightPanelComponent`): importing the panel
 * registration modules exposes the inspector and browser entries it lists as launcher cards and tabs.
 * The parts share state through `WorkspacePageService` and the library `AgentChatService`.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { uislot } from "../../slots/slot.decorator";
import "../../plugins/browser-panel.registration";
import "../../components/workspace-inspector/workspace-inspector.registration";
import "../../components/workspace-panel-stubs/workspace-panel-stubs.registration";
import { WorkspaceChatComponent } from "../../components/workspace-chat/workspace-chat.component";
import { WorkspaceRightPanelComponent } from "../../components/workspace-right-panel/workspace-right-panel.component";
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

  @uislot(WorkspaceChatComponent)
  override main!: string;

  @uislot(WorkspaceRightPanelComponent, "right", undefined, {
    id: "workspace.right.panel",
    order: 0,
    label: "Panel",
    registrant: "workspace-right-panel",
  })
  override right!: string;
}
