import type { ProjectDefaults } from "@decaf-ts/harness/shared";

export type {
  ProjectApprovalMode,
  ProjectDefaults,
  ProjectDetail,
  ProjectHealth,
  ProjectHealthReason,
  ProjectLine,
  ProjectMoney,
  ProjectTaskNeed,
  ProjectTaskRow,
  ProjectsOverview,
} from "@decaf-ts/harness/shared";

/**
 * @description Who may see a project.
 * @summary `private` restricts the project to its owner, `team` to workspace
 * members, and `public` to every harness user.
 * @typedef {('private'|'team'|'public')} ProjectVisibility
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type ProjectVisibility = 'private' | 'team' | 'public';

/**
 * @description A project as rendered by the project pages.
 * @summary Combines the editable fields with visibility, the owning
 * workspace and the audit timestamps.
 * @interface ProjectView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface ProjectView {
  id: string;
  name: string;
  key: string;
  description?: string;
  billingCode?: string;
  workspaceId?: string;
  /** Every folder of the project: the main one first, then the others, none twice. */
  workspaceIds: string[];
  defaultBranch?: string;
  /** Defaults of its new conversations: default model and approval mode. */
  defaults?: ProjectDefaults;
  visibility: ProjectVisibility;
  pinned?: boolean;
  pausedAt?: number;
  archivedAt?: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * @description The project the server suggests for a folder
 * @summary `reason` is `folder` when the folder is inside a folder of the project, or is that folder; `repository` when exactly one project has a folder whose `origin` remote shares host and owner with the folder's own;
 * `default` when no other project matches (the Default project, `id: "default"`); the route answers `null` only when Default is archived or its row is missing.
 * @interface ProjectSuggestion
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface ProjectSuggestion {
  /** Id of the suggested project. */
  projectId: string;
  /** Why the project is suggested. */
  reason: 'folder' | 'repository' | 'default';
}

/**
 * @description Request body for creating a project.
 * @summary `name` and `key` are required; visibility defaults to the server
 * default when omitted.
 * @interface CreateProjectRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateProjectRequest {
  name: string;
  key: string;
  description?: string;
  billingCode?: string;
  workspaceId?: string;
  workspaceIds?: string[];
  defaultBranch?: string;
  visibility?: ProjectVisibility;
}

/**
 * @description Request body for patching a project; every field is optional.
 * @summary Absent fields keep their current value.
 * @interface UpdateProjectRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateProjectRequest {
  name?: string;
  key?: string;
  description?: string;
  billingCode?: string;
  workspaceId?: string;
  defaultBranch?: string;
  /** Whole object or `null` to take the defaults out; never merged. */
  defaults?: ProjectDefaults | null;
  visibility?: ProjectVisibility;
  pinned?: boolean;
}

/**
 * @description One recorded change of a project or a budget
 * @summary `by` is `person` or `device:<label>`, `subject` is `project` or
 * `budget`, and `before`/`after` hold only the fields that changed.
 * @interface ChangeRecordView
 * @category Harness UI
 */
export interface ChangeRecordView {
  id: string;
  at: number;
  by: string;
  subject: string;
  subjectId: string;
  action: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}
