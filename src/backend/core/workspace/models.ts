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

  /**
   * Task that owns this folder, when the record is the worktree of a code
   * task. Such a record is left out of every list of workspaces.
   */
  @prop()
  taskId?: string;

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}

/**
 * @description One conversation of a delete that has not finished
 * @property {string} sessionId - the conversation being deleted.
 * @property {string} [parentSessionId] - its parent, so a delete of the parent finds it after its row left.
 * @interface DeletingSession
 * @category Workspace
 */
export interface DeletingSession {
  sessionId: string;
  parentSessionId?: string;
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

  /**
   * Conversations being deleted for good. Written before anything is removed and cleared with
   * the marks, so a delete that a stop cut goes on with exactly these; optional, as
   * {@link unreadSessionIds}.
   */
  @prop()
  @list([Object])
  deletingSessions?: DeletingSession[];

  @prop()
  defaultWorkspaceId?: string;

  @prop()
  activeWorkspaceId?: string;
}
