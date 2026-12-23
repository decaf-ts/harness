/**
 * @module app/pages/workspace/WorkspacePageModel
 * @description Route model of the Workspace page.
 * @summary Rendered by the default lazy page through the route's `model` loader. Every part is declared with
 * `@uislot(Component)`: `main` is the page body the engine draws; the others are mounted by `PageSlotsService`
 * into the matching shell region (`top`, `right`) or, for `left`, the shell menu header.
 * The right region is the tabbed panel host (`HarnessRightPanelComponent`): importing the panel
 * registration modules exposes the inspector, files and browser entries it lists as launcher
 * cards and tabs. The git panels, declared with `@panel`, are listed here instead; those of the
 * plugins of `HARNESS_PLUGINS` come with `provideHarnessPlugins`.
 * The `top` slot mounts `HarnessWorkspaceTopbarHostComponent`, which projects the registered topbar
 * actions (the open-with split button) after the new-session button. The `footer` slot is the bottom part, hidden until
 * its button in the top bar shows it; the terminal plugin fills it (slot `workspace.dock.bottom`). The parts share state
 * through `WorkspaceService` and the library `AgentChatService`.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import "../../plugins/browser-panel.registration";
import "../../plugins/files-panel.registration";
import "../../plugins/open-with.registration";
import "../../plugins/inspector-panel.registration";
import "../../plugins/skill-source-panel.registration";
import "../../plugins/panel-stubs.registration";
import { GIT_PANELS } from "@decaf-ts/harness-git/ui/shell";
import { registerPluginPanels } from "@decaf-ts/harness-core/ui/shell";
import {
  DcfHarnessWorkspacesBottomComponent,
  HarnessWorkspaceChatComponent,
  HarnessRightPanelComponent,
  HarnessWorkspaceTopbarHostComponent,
} from "@harness/ui";
import { WorkspaceSidebarHostComponent } from "../../components/workspace-sidebar-host/workspace-sidebar-host.component";
import { HarnessLayoutModel, uislot } from "@harness/slots";

registerPluginPanels(GIT_PANELS);

@uilayout("ngx-decaf-section", true, 1)
@model()
export class WorkspacePageModel extends HarnessLayoutModel {
  static ngxProviders = [HarnessWorkspaceChatComponent];

  constructor(args: ModelArg<WorkspacePageModel> = {}) {
    super(args);
  }

  @uislot(HarnessWorkspaceTopbarHostComponent)
  override top!: string;

  @uislot(WorkspaceSidebarHostComponent)
  override left!: string;

  @uislot(HarnessWorkspaceChatComponent)
  override main!: string;

  @uislot(DcfHarnessWorkspacesBottomComponent)
  override footer!: string;

  @uislot(HarnessRightPanelComponent, "right", undefined, {
    id: "workspace.right.panel",
    label: "Panel",
    registrant: "harness-right-panel",
  })
  override right!: string;
}
