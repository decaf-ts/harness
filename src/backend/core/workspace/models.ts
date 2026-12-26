import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  list,
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";

@table("harness_workspaces")
@model()
export class WorkspaceRecord extends Model {
  constructor(data?: ModelArg<WorkspaceRecord>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  path!: string;

  @required()
  @column()
  title!: string;

  @prop()
  @list(() => String)
  sessionIds!: string[];

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}

@table("harness_workspace_registry")
@model()
export class WorkspaceRegistryState extends Model {
  constructor(data?: ModelArg<WorkspaceRegistryState>) {
    super(data);
  }

  @pk()
  id!: string;

  @prop()
  initialized!: boolean;

  @prop()
  @list(() => String)
  workspaceIds!: string[];

  @prop()
  @list(() => String)
  archivedSessionIds!: string[];

  @prop()
  @list(() => String)
  pinnedSessionIds!: string[];

  /** Sessions marked unread by a person; optional so rows stored before the field read as empty. */
  @prop()
  @list(() => String)
  unreadSessionIds?: string[];

  @prop()
  defaultWorkspaceId?: string;

  @prop()
  activeWorkspaceId?: string;
}
