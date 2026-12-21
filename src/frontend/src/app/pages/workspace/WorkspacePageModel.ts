/**
 * @module app/pages/workspace/WorkspacePageModel
 * @description Route model of the Workspace page.
 * @summary Rendered by the default lazy page through the route's `model` loader. Every part is declared with
 * `@uislot(Component)`: `main` is the page body the engine draws; the others are mounted by `PageSlotsService`
 * into the matching shell region (`top`, `right`) or, for `left`, the shell menu header.
 * The right region is the tabbed panel host (`WorkspaceRightPanelComponent`): importing the panel
 * registration modules exposes the inspector and browser entries it lists as launcher cards and tabs.
 * The parts share state through `WorkspaceService` and the library `AgentChatService`.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { uislot } from "../../slots/slot.decorator";
import "../../plugins/browser-panel.registration";
import "../../components/workspace-inspector/workspace-inspector.registration";
import "../../components/workspace-panel-stubs/workspace-panel-stubs.registration";
import {
  HarnessWorkspaceChatComponent,
  HarnessWorkspaceTopbarComponent,
} from "@harness/ui";
import { WorkspaceRightPanelComponent } from "../../components/workspace-right-panel/workspace-right-panel.component";
import { WorkspaceSidebarHostComponent } from "../../components/workspace-sidebar-host/workspace-sidebar-host.component";
import { BasePageModel } from "../../shared/BasePageModel";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class WorkspacePageModel extends BasePageModel {
  static ngxProviders = [HarnessWorkspaceChatComponent];

  constructor(args: ModelArg<WorkspacePageModel> = {}) {
    super(args);
  }

  @uislot(HarnessWorkspaceTopbarComponent)
  override top!: string;

  @uislot(WorkspaceSidebarHostComponent)
  override left!: string;

  @uislot(HarnessWorkspaceChatComponent)
  override main!: string;

  @uislot(WorkspaceRightPanelComponent, "right", undefined, {
    id: "workspace.right.panel",
    label: "Panel",
    registrant: "workspace-right-panel",
  })
  override right!: string;
}
