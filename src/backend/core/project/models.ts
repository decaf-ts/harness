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
import type { ProjectDefaults } from "../../../shared/projects";

export type { ProjectDefaults } from "../../../shared/projects";

/**
 * @description Project visibility scope.
 * @typedef {('private'|'team'|'public')} ProjectVisibility
 */
export type ProjectVisibility = "private" | "team" | "public";

/**
 * @description Persisted project.
 * @summary A project groups the board tasks and binds a main workspace
 * (`workspaceId`), other folders (`workspaceIds`) and a default git branch.
 * `key` is the short human identifier (for example `DECAF`) used to correlate
 * external board items.
 * @class Project
 * @extends Model
 * @category Projects
 */
@table("harness_projects")
@model()
export class Project extends Model {
  constructor(data?: ModelArg<Project>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  name!: string;

  @required()
  @column()
  key!: string;

  @prop()
  description?: string;

  /** Billing code of the project, at most 60 characters; absent none. */
  @prop()
  billingCode?: string;

  /** Linked runtime workspace id, when the project has one. */
  @prop()
  @column()
  workspaceId?: string;

  /** The folders of the project other than the main one, which is `workspaceId`. */
  @prop()
  @list(() => String)
  workspaceIds?: string[];

  /** Default git branch used for this project's workspaces. */
  @prop()
  @column()
  defaultBranch?: string;

  /** Defaults of its new conversations: default model and approval mode. */
  @prop()
  defaults?: ProjectDefaults;

  /** Whether the project is pinned in the projects list. */
  @prop()
  pinned?: boolean;

  /** When the project was paused, absent while it may start work. */
  @prop()
  pausedAt?: number;

  /** When the project was archived, absent while it is in use. */
  @prop()
  archivedAt?: number;

  /** Ids of the tasks the pause stopped, kept until the resume forgets them. */
  @prop()
  @list(() => String)
  stoppedTaskIds?: string[];

  @required()
  @column()
  visibility!: ProjectVisibility;

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}

/**
 * @description Plain project projection returned by the API.
 * @interface ProjectView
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
  defaults?: ProjectDefaults;
  visibility: ProjectVisibility;
  pinned?: boolean;
  pausedAt?: number;
  archivedAt?: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * @description Why a project is suggested for a folder
 * @summary `folder` when the folder is inside a folder of the project, or is
 * that folder; `repository` when exactly one project has a folder whose
 * `origin` remote shares host and owner with the folder's own `origin`;
 * `default` when no other project matches and the end of the rule is the
 * Default project (`id: "default"`, not archived).
 * @typedef {('folder'|'repository'|'default')} ProjectSuggestionReason
 * @category Projects
 */
export type ProjectSuggestionReason = "folder" | "repository" | "default";

/**
 * @description The project suggested for a folder, as `ProjectService.suggestFor` answers it.
 * @interface ProjectSuggestion
 * @category Projects
 */
export interface ProjectSuggestion {
  /** Id of the suggested project. */
  projectId: string;
  /** Why the project is suggested. */
  reason: ProjectSuggestionReason;
}

/**
 * @description Request to create a project.
 * @interface CreateProjectRequest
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
 * @description Mutable project fields.
 * @interface UpdateProjectRequest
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
