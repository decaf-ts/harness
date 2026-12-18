/**
 * @module app/pages/workspace/WorkspacePageModel
 * @description Route model of the Workspace page.
 * @summary Rendered by the default lazy page through the route's `model` loader; `main` hosts the chat
 * conversation and `bottom` the composer, both sharing the root-provided `AgentChatService`.
 */
import { model, type ModelArg } from '@decaf-ts/decorator-validation';
import { uielement, uilayout, uilayoutprop } from '@decaf-ts/ui-decorators';
import { WorkspaceChatComponent } from '../../components/workspace-chat/workspace-chat.component';
import { WorkspaceComposerComponent } from '../../components/workspace-composer/workspace-composer.component';
import { BasePageModel } from '../../shared/BasePageModel';

@uilayout('ngx-decaf-section', true, 1)
@model()
export class WorkspacePageModel extends BasePageModel {
  static ngxProviders = [WorkspaceChatComponent, WorkspaceComposerComponent];

  constructor(args: ModelArg<WorkspacePageModel> = {}) {
    super(args);
  }

  @uielement('app-workspace-chat', {})
  @uilayoutprop('full')
  override main!: string;

  @uielement('app-workspace-composer', {})
  @uilayoutprop('full')
  override bottom!: string;
}
