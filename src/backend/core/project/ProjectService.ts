import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessError } from "../../../shared/errors";
import { TaskError } from "../task/errors";
import type { WorkspaceRegistry } from "../workspace/WorkspaceRegistry";
import {
  Project,
  type CreateProjectRequest,
  type ProjectView,
  type ProjectVisibility,
  type UpdateProjectRequest,
} from "./models";

const VISIBILITIES: readonly ProjectVisibility[] = [
  "private",
  "team",
  "public",
];

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || !value.trim().length) {
    throw new TaskError(`${field} must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw new TaskError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

function optionalText(
  value: unknown,
  field: string,
  max: number
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new TaskError(`${field} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > max) {
    throw new TaskError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

function visibility(value: unknown): ProjectVisibility {
  if (value === undefined) return "team";
  if (
    typeof value !== "string" ||
    !VISIBILITIES.includes(value as ProjectVisibility)
  ) {
    throw new TaskError(
      `visibility must be one of ${VISIBILITIES.join(", ")}; received "${String(
        value
      )}"`
    );
  }
  return value as ProjectVisibility;
}

/**
 * @description Project domain service.
 * @summary CRUD over `harness_projects`. Project `key` is unique (case
 * insensitive) so external board sources can be correlated reliably.
 * @class ProjectService
 * @extends Service
 * @category Projects
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const projects = Service.get<ProjectService>("harness-projects");
 * const project = await projects.create({ name: "Decaf", key: "DECAF" });
 * ```
 */
@service("harness-projects")
export class ProjectService extends Service {
  private persistence?: ModelService<Project>;

  constructor() {
    super();
  }

  private repo(): ModelService<Project> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<Project, ModelService<Project>>(
        Project
      );
    }
    return this.persistence;
  }

  /**
   * @description List projects.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView[]>} projects sorted by name.
   */
  async list(...args: MaybeContextualArg<any>): Promise<ProjectView[]> {
    const rows = (await this.repo().select().execute(...args)) as Project[];
    return rows
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((row) => this.view(row));
  }

  /**
   * @description Read one project.
   * @param {string} id - project id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the project.
   * @throws {TaskError} with 404 when the project does not exist.
   */
  async get(id: string, ...args: MaybeContextualArg<any>): Promise<ProjectView> {
    return this.view(await this.row(id, ...args));
  }

  /**
   * @description Create a project.
   * @param {CreateProjectRequest} request - project fields.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the created project.
   */
  async create(
    request: CreateProjectRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    if (!request || typeof request !== "object") {
      throw new TaskError("A project create request is required");
    }
    const key = text(request.key, "key", 40).toUpperCase();
    await this.assertKeyFree(key, undefined, ...args);
    const workspaceId = optionalText(request.workspaceId, "workspaceId", 120);
    if (workspaceId) await this.assertWorkspace(workspaceId, ...args);
    const now = Date.now();
    const row = new Project({
      id: randomUUID(),
      name: text(request.name, "name", 160),
      key,
      description: optionalText(request.description, "description", 5000),
      workspaceId,
      defaultBranch: optionalText(request.defaultBranch, "defaultBranch", 240),
      visibility: visibility(request.visibility),
      createdAt: now,
      updatedAt: now,
    });
    return this.view(await this.repo().create(row, ...args));
  }

  /**
   * @description Patch a project.
   * @param {string} id - project id.
   * @param {UpdateProjectRequest} patch - fields to change.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the updated project.
   */
  async update(
    id: string,
    patch: UpdateProjectRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    const current = await this.row(id, ...args);
    const key =
      patch.key === undefined ? current.key : text(patch.key, "key", 40).toUpperCase();
    if (key !== current.key) await this.assertKeyFree(key, current.id, ...args);
    const workspaceId =
      patch.workspaceId === undefined
        ? current.workspaceId
        : optionalText(patch.workspaceId, "workspaceId", 120);
    if (workspaceId && workspaceId !== current.workspaceId) {
      await this.assertWorkspace(workspaceId, ...args);
    }
    const next = new Project({
      ...current,
      name:
        patch.name === undefined
          ? current.name
          : text(patch.name, "name", 160),
      key,
      description:
        patch.description === undefined
          ? current.description
          : optionalText(patch.description, "description", 5000),
      workspaceId,
      defaultBranch:
        patch.defaultBranch === undefined
          ? current.defaultBranch
          : optionalText(patch.defaultBranch, "defaultBranch", 240),
      visibility:
        patch.visibility === undefined
          ? current.visibility
          : visibility(patch.visibility),
      updatedAt: Date.now(),
    });
    return this.view(await this.repo().update(next, ...args));
  }

  /**
   * @description Delete a project.
   * @summary Resolves the project first (404 when absent) and removes the stored
   * row, returning its id and a deletion confirmation.
   * @param {string} id - project id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ id: string, deleted: true }>} the deleted project id and confirmation flag.
   * @throws {TaskError} with 404 when the project does not exist.
   */
  async delete(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ id: string; deleted: true }> {
    const current = await this.row(id, ...args);
    await this.repo().delete(current.id, ...args);
    return { id: current.id, deleted: true };
  }

  /**
   * @description Assign (or reassign) the project's workspace.
   * @summary Validates that the workspace exists. When the project already has
   * a different workspace the assignment fails with a 409 conflict unless
   * `reassign` is true, so a stray call cannot silently move a project.
   * @param {string} id - project id.
   * @param {string} workspaceId - target workspace id.
   * @param {object} [options] - assignment options.
   * @param {boolean} [options.reassign] - allow moving an already-assigned project.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the updated project.
   * @throws {TaskError} with 404 when the workspace does not exist; with 409
   * when the project is already assigned and `reassign` is not `true`.
   */
  async assignWorkspace(
    id: string,
    workspaceId: string,
    options: { reassign?: boolean } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    const current = await this.row(id, ...args);
    const target = text(workspaceId, "workspaceId", 120);
    if (current.workspaceId === target) return this.view(current);
    if (current.workspaceId && !options?.reassign) {
      throw new TaskError(
        `Project "${current.name}" is already assigned to workspace "${current.workspaceId}"; pass reassign=true to move it`,
        409
      );
    }
    await this.assertWorkspace(target, ...args);
    const next = new Project({
      ...current,
      workspaceId: target,
      updatedAt: Date.now(),
    });
    return this.view(await this.repo().update(next, ...args));
  }

  /**
   * @description Clear the project's workspace assignment.
   * @summary Persists the cleared assignment through a repository override
   * (`override({ mergeForUpdate: false })`), so the merge is disabled at the
   * repository level and `workspaceId` is durably removed rather than merged
   * back from the stored row. Re-running it on an unassigned project is a no-op.
   * @param {string} id - project id.
   * @param {string} [expectedWorkspaceId] - only clear when the project is
   * currently assigned to this workspace.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the updated project.
   * @throws {TaskError} with 404 when the project does not exist; with 409 when
   * `expectedWorkspaceId` does not match the current assignment.
   */
  async clearWorkspace(
    id: string,
    expectedWorkspaceId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    const current = await this.row(id, ...args);
    if (!current.workspaceId) return this.view(current);
    if (expectedWorkspaceId && current.workspaceId !== expectedWorkspaceId) {
      throw new TaskError(
        `Project "${current.name}" is assigned to workspace "${current.workspaceId}", not "${expectedWorkspaceId}"`,
        409
      );
    }
    const next = new Project({
      ...current,
      workspaceId: undefined,
      updatedAt: Date.now(),
    });
    const repository = this.repo().repo.override({ mergeForUpdate: false });
    return this.view(await repository.update(next, ...args));
  }

  /**
   * @description Reverse lookup: projects assigned to one workspace.
   * @param {string} workspaceId - workspace id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView[]>} projects assigned to the workspace.
   * @throws {TaskError} with 404 when the workspace does not exist.
   */
  async listByWorkspace(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView[]> {
    const target = text(workspaceId, "workspaceId", 120);
    await this.assertWorkspace(target, ...args);
    const rows = (await this.repo().select().execute(...args)) as Project[];
    return rows
      .filter((row) => row.workspaceId === target)
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((row) => this.view(row));
  }

  private workspaces(): WorkspaceRegistry {
    return Service.get<WorkspaceRegistry>("harness-workspace-registry");
  }

  private async assertWorkspace(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const workspace = await this.workspaces().get(workspaceId, ...args);
    if (!workspace) {
      throw new TaskError(
        `Workspace "${workspaceId}" was not found`,
        404
      );
    }
  }

  private async assertKeyFree(
    key: string,
    ignoreId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const rows = (await this.repo().select().execute(...args)) as Project[];
    const clash = rows.find(
      (row) => row.key.toUpperCase() === key && row.id !== ignoreId
    );
    if (clash) {
      throw new TaskError(
        `Project key "${key}" is already used by "${clash.name}"`,
        409
      );
    }
  }

  private async row(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Project> {
    const key = optionalText(id, "projectId", 120);
    if (!key) throw new TaskError("A project id is required", 404);
    try {
      return await this.repo().read(key, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new TaskError(`Project "${key}" was not found`, 404);
      }
      throw error instanceof HarnessError ? error : new TaskError(error);
    }
  }

  private view(row: Project): ProjectView {
    return {
      id: row.id,
      name: row.name,
      key: row.key,
      description: row.description,
      workspaceId: row.workspaceId,
      defaultBranch: row.defaultBranch,
      visibility: row.visibility,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
