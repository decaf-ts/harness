/**
 * @module app/pages/workspace/WorkspacePage
 * @description Route model of the Workspace page.
 * @summary Rendered by the default lazy page through the route's `model` loader. Every part is declared with
 * `@uislot(Component)`: `main` is the page body the engine draws; the others are mounted by `PageSlotsService`
 * into the matching shell region (`top`, `actions`, `right`) or, for `left`, the middle of the menu.
 * The right region is the tabbed panel host (`DcfHarnessSidePanelTabsComponent`): importing the panel
 * registration modules exposes the files and browser entries it lists as launcher
 * cards and tabs. The panels of the plugins of `HARNESS_PLUGINS` come with `provideHarnessPlugins`.
 * The `top` slot mounts `HarnessWorkspaceTopbarHostComponent`, which projects the registered topbar
 * actions (`workspace.topbar.action`) after the new-session button. The `actions` region, between the two
 * buttons at the end of the top bar, holds the session info icon. The `footer` slot is the bottom part, hidden until
 * its button in the top bar shows it; the terminal plugin fills it (slot `workspace.dock.bottom`). The `main` slot mounts the panes component,
 * which draws one or two chats side by side. The parts share state
 * through `WorkspaceService` (lists, route and the focused pane) and the conversation of
 * each chat.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import "../../plugins/panel-stubs.registration";
import { DcfHarnessWorkspacesBottomComponent, HarnessWorkspaceTopbarHostComponent } from "@decaf-ts/harness-workspaces/ui";
import { DcfHarnessSidePanelTabsComponent } from "@decaf-ts/harness-side-panel/ui";
import { DcfHarnessWorkspacesInfoComponent, DcfHarnessWorkspacesPanesComponent } from "@decaf-ts/harness-workspaces/ui";
import { DcfHarnessWorkspacesSidebarComponent } from "@decaf-ts/harness-workspaces/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class WorkspacePage extends HarnessPageModel {
  static ngxProviders = [DcfHarnessWorkspacesPanesComponent];
  /** Shell option of this page: its side menu can be resized from the right edge. */
  static readonly shell = { resizableMenu: true } as const;

  constructor(args: ModelArg<WorkspacePage> = {}) {
    super(args);
  }

  @uislot(HarnessWorkspaceTopbarHostComponent)
  override top!: string;

  @uislot(DcfHarnessWorkspacesSidebarComponent)
  override left!: string;

  @uislot(DcfHarnessWorkspacesInfoComponent)
  override actions!: string;

  @uislot(DcfHarnessWorkspacesPanesComponent)
  override main!: string;

  @uislot(DcfHarnessWorkspacesBottomComponent)
  override footer!: string;

  @uislot(DcfHarnessSidePanelTabsComponent, "right", undefined, {
    id: "workspace.right.panel",
    label: "Panel",
    registrant: "harness-side-panel",
  })
  override right!: string;
}
