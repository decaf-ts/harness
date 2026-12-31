import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { ConflictError, NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessError } from "../../../shared/errors";
import type {
  ProjectApprovalMode,
  ProjectDefaults,
} from "../../../shared/projects";
import { TaskError } from "../task/errors";
import type { WorkspaceRegistry } from "../workspace/WorkspaceRegistry";
import type { WorkspaceView } from "../workspace/types";
import { mainCheckoutOf } from "./mainCheckout";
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

const APPROVAL_MODES: readonly ProjectApprovalMode[] = [
  "agent",
  "edits",
  "auto",
  "full",
];

const DEFAULT_PROJECT_ID = "default";
const DEFAULT_PROJECT_NAME = "Default";
const DEFAULT_PROJECT_KEY = "DEFAULT";

function defaultsOf(value: unknown): ProjectDefaults | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new TaskError("defaults must be an object or null");
  }
  const input = value as Record<string, unknown>;
  const provider = optionalText(input.provider, "defaults.provider", 120);
  const model = optionalText(input.model, "defaults.model", 120);
  if (model && !provider) {
    throw new TaskError("defaults.model requires defaults.provider");
  }
  const mode = input.approvalMode;
  if (mode !== undefined && mode !== null) {
    if (
      typeof mode !== "string" ||
      !APPROVAL_MODES.includes(mode as ProjectApprovalMode)
    ) {
      throw new TaskError(
        `defaults.approvalMode must be one of ${APPROVAL_MODES.join(", ")}; received "${String(
          mode
        )}"`
      );
    }
  }
  const approvalMode =
    typeof mode === "string" ? (mode as ProjectApprovalMode) : undefined;
  const result: ProjectDefaults = {
    ...(provider ? { provider } : {}),
    ...(model ? { model } : {}),
    ...(approvalMode ? { approvalMode } : {}),
  };
  return Object.keys(result).length ? result : undefined;
}

/**
 * @description Why a project starts nothing now
 * @summary Names the project and whether it is paused or archived.
 * @interface ProjectStop
 * @category Projects
 */
export interface ProjectStop {
  projectId: string;
  name: string;
  reason: "paused" | "archived";
}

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
 * insensitive) so external board sources can be correlated reliably. A project
 * has a main folder (`workspaceId`) and other folders (`workspaceIds`);
 * `holds` says whether a folder is one of the project and `projectOf` answers
 * of which project a folder is. Every change runs one at a time.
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
  private queue: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<() => void>();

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
   * @description Listen to every successful write of a project.
   * @param {function(): void} listener - called after each create, update, assignment and folder change.
   * @returns {function(): void} stops listening.
   */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // A listener that throws never breaks the write.
      }
    }
  }

  /**
   * @description Runs one change of the store at a time.
   * @param {function(): Promise<T>} run - the change to run.
   * @returns {Promise<T>} the result of the change.
   * @private
   */
  private exclusive<T>(run: () => Promise<T>): Promise<T> {
    const result = this.queue.then(run, run);
    this.queue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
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
   * @description Create the Default project when no project has the id `default`
   * @summary Runs at server start. Creates one empty project (`id: "default"`,
   * name `Default`, no folder) whose key is `DEFAULT`, or `DEFAULT-2`,
   * `DEFAULT-3`... when earlier keys are taken. A row with that id that already
   * exists (renamed or archived included) is left untouched, and a concurrent
   * creation conflict is swallowed.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the Default project.
   */
  async ensureDefault(
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    return this.exclusive(async () => {
      const existing = await this.findDefault(...args);
      if (existing) return this.view(existing);
      const rows = (await this.repo().select().execute(...args)) as Project[];
      const used = new Set(rows.map((row) => row.key.toUpperCase()));
      let key = DEFAULT_PROJECT_KEY;
      for (let suffix = 2; used.has(key); suffix += 1) {
        key = `${DEFAULT_PROJECT_KEY}-${suffix}`;
      }
      const now = Date.now();
      const row = new Project({
        id: DEFAULT_PROJECT_ID,
        name: DEFAULT_PROJECT_NAME,
        key,
        visibility: "team",
        createdAt: now,
        updatedAt: now,
      });
      try {
        const created = await this.repo().create(row, ...args);
        this.notify();
        return this.view(created);
      } catch (error: unknown) {
        if (error instanceof ConflictError) {
          const raced = await this.findDefault(...args);
          if (raced) return this.view(raced);
        }
        throw error;
      }
    });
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
   * @description Whether the folder is one of the project.
   * @param {Pick<ProjectView, "workspaceId" | "workspaceIds">} project - the project folders.
   * @param {string} workspaceId - workspace id to test.
   * @returns {boolean} true when it is the main folder or one of `workspaceIds`.
   */
  holds(
    project: Pick<ProjectView, "workspaceId" | "workspaceIds">,
    workspaceId: string
  ): boolean {
    if (!project || typeof workspaceId !== "string" || !workspaceId) {
      return false;
    }
    return (
      project.workspaceId === workspaceId ||
      (project.workspaceIds ?? []).includes(workspaceId)
    );
  }

  /**
   * @description The project of a scope.
   * @summary `projectId` when given, else the project that holds the folder:
   * exactly one gives its id, none or more than one gives `undefined`. With no
   * project holding it, a linked worktree is asked for the project of its main
   * checkout.
   * @param {{ projectId?: string; workspaceId?: string }} scope - project or folder scope.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<string | undefined>} the project id, or `undefined` when none answers.
   */
  async projectOf(
    scope: { projectId?: string; workspaceId?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const projectId = optionalText(scope?.projectId, "projectId", 120);
    if (projectId) return projectId;
    const workspaceId = optionalText(scope?.workspaceId, "workspaceId", 120);
    if (!workspaceId) return undefined;
    const rows = (await this.repo().select().execute(...args)) as Project[];
    const holders = rows.filter((row) =>
      this.holds(this.view(row), workspaceId)
    );
    if (holders.length) return holders.length === 1 ? holders[0].id : undefined;
    try {
      const workspace = await this.workspaces().get(workspaceId, ...args);
      if (!workspace?.path) return undefined;
      const main = await mainCheckoutOf(workspace.path);
      if (!main) return undefined;
      const mainWorkspace = await this.workspaces().resolveByPath(main, ...args);
      if (!mainWorkspace) return undefined;
      const matches = rows.filter((row) =>
        this.holds(this.view(row), mainWorkspace.workspaceId)
      );
      return matches.length === 1 ? matches[0].id : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * @description Create a project.
   * @summary `workspaceIds` gives the folders: each must exist (404) and none
   * may be held by another project (409). The first is the main one, unless
   * `workspaceId` names another.
   * @param {CreateProjectRequest} request - project fields.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the created project.
   * @throws {TaskError} with 400 for an invalid request, 404 for an unknown folder and 409 for a key or folder in use.
   */
  async create(
    request: CreateProjectRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    if (!request || typeof request !== "object") {
      throw new TaskError("A project create request is required");
    }
    return this.exclusive(async () => {
      const key = text(request.key, "key", 40).toUpperCase();
      await this.assertKeyFree(key, undefined, ...args);
      const main = optionalText(request.workspaceId, "workspaceId", 120);
      const requested = this.folderList(request.workspaceIds);
      const titles = new Map<string, string>();
      for (const id of requested) {
        titles.set(id, (await this.assertWorkspace(id, ...args)).title);
      }
      if (main) await this.assertWorkspace(main, ...args);
      const rows = (await this.repo().select().execute(...args)) as Project[];
      for (const folderId of requested) {
        const owner = rows.find((row) =>
          this.holds(this.view(row), folderId)
        );
        if (owner) {
          throw new TaskError(
            `The folder "${
              titles.get(folderId) ?? folderId
            }" belongs to the project "${owner.name}"`,
            409
          );
        }
      }
      const workspaceId = main ?? requested[0];
      const workspaceIds = requested.filter((id) => id !== workspaceId);
      const now = Date.now();
      const row = new Project({
        id: randomUUID(),
        name: text(request.name, "name", 160),
        key,
        description: optionalText(request.description, "description", 5000),
        billingCode: optionalText(request.billingCode, "billingCode", 60),
        workspaceId,
        workspaceIds: workspaceIds.length ? workspaceIds : undefined,
        defaultBranch: optionalText(request.defaultBranch, "defaultBranch", 240),
        visibility: visibility(request.visibility),
        createdAt: now,
        updatedAt: now,
      });
      const created = await this.repo().create(row, ...args);
      this.notify();
      return this.view(created);
    });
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
    return this.exclusive(async () => {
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
      const others = (current.workspaceIds ?? []).filter(
        (entry) => entry !== workspaceId
      );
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
        billingCode:
          patch.billingCode === undefined
            ? current.billingCode
            : optionalText(patch.billingCode, "billingCode", 60),
        workspaceId,
        workspaceIds: others.length ? others : undefined,
        defaultBranch:
          patch.defaultBranch === undefined
            ? current.defaultBranch
            : optionalText(patch.defaultBranch, "defaultBranch", 240),
        defaults:
          patch.defaults === undefined
            ? current.defaults
            : defaultsOf(patch.defaults),
        visibility:
          patch.visibility === undefined
            ? current.visibility
            : visibility(patch.visibility),
        pinned: patch.pinned === undefined ? current.pinned : Boolean(patch.pinned),
        updatedAt: Date.now(),
      });
      const updated = await this.write(next, ...args);
      this.notify();
      return this.view(updated);
    });
  }

  /**
   * @description Assign (or reassign) the project's main workspace.
   * @summary Validates that the workspace exists. When the project already has
   * a different workspace the assignment fails with a 409 conflict unless
   * `reassign` is true, so a stray call cannot silently move a project. The
   * assigned folder is taken out of `workspaceIds`.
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
    return this.exclusive(async () => {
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
      const others = (current.workspaceIds ?? []).filter(
        (entry) => entry !== target
      );
      const next = new Project({
        ...current,
        workspaceId: target,
        workspaceIds: others.length ? others : undefined,
        updatedAt: Date.now(),
      });
      const updated = await this.write(next, ...args);
      this.notify();
      return this.view(updated);
    });
  }

  /**
   * @description Clear the project's main workspace assignment.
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
    return this.exclusive(async () => {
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
      const updated = await this.write(next, ...args);
      this.notify();
      return this.view(updated);
    });
  }

  /**
   * @description Adds a folder.
   * @summary `409` naming the project that has it, unless `move`; then it
   * leaves that project after it entered this one. A folder the project
   * already has is a no-op.
   * @param {string} id - project id.
   * @param {string} workspaceId - workspace id to add.
   * @param {{ move?: boolean }} [options] - when `move` is true, the folder leaves its project.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the updated project.
   * @throws {TaskError} with 400 for a missing folder, 404 for an unknown project or folder, 409 when another project has the folder and `move` is not given.
   */
  async addWorkspace(
    id: string,
    workspaceId: string,
    options: { move?: boolean } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    return this.exclusive(async () => {
      const current = await this.row(id, ...args);
      const target = text(workspaceId, "workspaceId", 120);
      const currentView = this.view(current);
      if (this.holds(currentView, target)) return currentView;
      const workspace = await this.assertWorkspace(target, ...args);
      const rows = (await this.repo().select().execute(...args)) as Project[];
      const owner = rows.find(
        (row) =>
          row.id !== current.id && this.holds(this.view(row), target)
      );
      if (owner && !options?.move) {
        throw new TaskError(
          `The folder "${workspace.title}" belongs to the project "${owner.name}"`,
          409
        );
      }
      const main = current.workspaceId ?? target;
      const others = [
        ...(current.workspaceIds ?? []),
        ...(main === target ? [] : [target]),
      ].filter(
        (entry, index, list) =>
          entry !== main && list.indexOf(entry) === index
      );
      const next = new Project({
        ...current,
        workspaceId: main,
        workspaceIds: others.length ? others : undefined,
        updatedAt: Date.now(),
      });
      const updated = await this.write(next, ...args);
      if (owner) {
        const ownerMain =
          owner.workspaceId === target
            ? (owner.workspaceIds ?? [])[0]
            : owner.workspaceId;
        const ownerOthers = (owner.workspaceIds ?? []).filter(
          (entry) => entry !== target && entry !== ownerMain
        );
        const ownerNext = new Project({
          ...owner,
          workspaceId: ownerMain,
          workspaceIds: ownerOthers.length ? ownerOthers : undefined,
          updatedAt: Date.now(),
        });
        await this.write(ownerNext, ...args);
      }
      this.notify();
      return this.view(updated);
    });
  }

  /**
   * @description Takes a folder out.
   * @summary The main one gives its place to the next; with no other the
   * project has none. A folder the project has not is no error.
   * @param {string} id - project id.
   * @param {string} workspaceId - workspace id to remove.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the updated project.
   * @throws {TaskError} with 404 when the project does not exist.
   */
  async removeWorkspace(
    id: string,
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    return this.exclusive(async () => {
      const current = await this.row(id, ...args);
      const target = text(workspaceId, "workspaceId", 120);
      const currentView = this.view(current);
      if (!this.holds(currentView, target)) return currentView;
      const others = (current.workspaceIds ?? []).filter(
        (entry) => entry !== target
      );
      let main = current.workspaceId;
      let remaining = others;
      if (main === target) {
        main = others[0];
        remaining = others.slice(1);
      }
      const next = new Project({
        ...current,
        workspaceId: main,
        workspaceIds: remaining.length ? remaining : undefined,
        updatedAt: Date.now(),
      });
      const updated = await this.write(next, ...args);
      this.notify();
      return this.view(updated);
    });
  }

  /**
   * @description Whether the project of a scope starts nothing now
   * @summary Resolves the project of `scope` through {@link projectOf} and
   * answers its stop: archived first, then paused. `undefined` when the scope
   * has no project or the project starts work.
   * @param {{ projectId?: string; workspaceId?: string }} scope - project or folder scope.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectStop | undefined>} the stop, or `undefined` when work may start.
   */
  async stopped(
    scope: { projectId?: string; workspaceId?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectStop | undefined> {
    const projectId = await this.projectOf(scope, ...args);
    if (!projectId) return undefined;
    const row = await this.row(projectId, ...args);
    if (row.archivedAt !== undefined) {
      return { projectId: row.id, name: row.name, reason: "archived" };
    }
    if (row.pausedAt !== undefined) {
      return { projectId: row.id, name: row.name, reason: "paused" };
    }
    return undefined;
  }

  /**
   * @description The ids of every project that starts nothing now
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<Set<string>>} ids of paused and archived projects.
   */
  async stoppedIds(...args: MaybeContextualArg<any>): Promise<Set<string>> {
    const rows = (await this.repo().select().execute(...args)) as Project[];
    return new Set(
      rows
        .filter(
          (row) => row.pausedAt !== undefined || row.archivedAt !== undefined
        )
        .map((row) => row.id)
    );
  }

  /**
   * @description Store the pause of a project and the tasks it stops
   * @summary The ids are added to the ones already stored; a project paused
   * already keeps its date.
   * @param {string} id - project id.
   * @param {readonly string[]} stoppedTaskIds - ids of the tasks the pause stopped.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the paused project.
   * @throws {TaskError} with 404 when the project does not exist.
   */
  async pause(
    id: string,
    stoppedTaskIds: readonly string[],
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    return this.exclusive(async () => {
      const current = await this.row(id, ...args);
      const existing = current.stoppedTaskIds ?? [];
      const merged = [...existing];
      for (const taskId of stoppedTaskIds ?? []) {
        if (typeof taskId === "string" && taskId.length && !merged.includes(taskId)) {
          merged.push(taskId);
        }
      }
      const now = Date.now();
      const next = new Project({
        ...current,
        pausedAt: current.pausedAt ?? now,
        stoppedTaskIds: merged.length ? merged : undefined,
        updatedAt: now,
      });
      const updated = await this.write(next, ...args);
      this.notify();
      return this.view(updated);
    });
  }

  /**
   * @description Take the pause away and answer the tasks it had stopped
   * @summary The task ids stay stored until {@link forgetStopped}.
   * @param {string} id - project id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ project: ProjectView; stoppedTaskIds: string[] }>} the project and the stored task ids.
   * @throws {TaskError} with 404 when the project does not exist; with 409 when it is archived.
   */
  async resume(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ project: ProjectView; stoppedTaskIds: string[] }> {
    return this.exclusive(async () => {
      const current = await this.row(id, ...args);
      if (current.archivedAt !== undefined) {
        throw new TaskError(
          "This project is archived. Restore it first.",
          409
        );
      }
      const stoppedTaskIds = [...(current.stoppedTaskIds ?? [])];
      const next = new Project({
        ...current,
        pausedAt: undefined,
        updatedAt: Date.now(),
      });
      const updated = await this.write(next, ...args);
      this.notify();
      return { project: this.view(updated), stoppedTaskIds };
    });
  }

  /**
   * @description Forget the task ids the pause stopped
   * @param {string} id - project id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves after the write.
   */
  async forgetStopped(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.exclusive(async () => {
      const current = await this.row(id, ...args);
      if (!current.stoppedTaskIds?.length) return;
      const next = new Project({
        ...current,
        stoppedTaskIds: undefined,
        updatedAt: Date.now(),
      });
      await this.write(next, ...args);
      this.notify();
    });
  }

  /**
   * @description The task ids stored as stopped by the pause of a project
   * @param {string} id - project id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<string[]>} the stored ids, oldest first.
   */
  async stoppedTasks(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    const current = await this.row(id, ...args);
    return [...(current.stoppedTaskIds ?? [])];
  }

  /**
   * @description Archive a project
   * @summary An archived project starts nothing and leaves the list in use; the
   * date it already had is kept.
   * @param {string} id - project id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the archived project.
   * @throws {TaskError} with 404 when the project does not exist.
   */
  async archive(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    return this.exclusive(async () => {
      const current = await this.row(id, ...args);
      const next = new Project({
        ...current,
        archivedAt: current.archivedAt ?? Date.now(),
        updatedAt: Date.now(),
      });
      const updated = await this.write(next, ...args);
      this.notify();
      return this.view(updated);
    });
  }

  /**
   * @description Restore an archived project
   * @summary The pause, when the project has one, is kept.
   * @param {string} id - project id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the restored project.
   * @throws {TaskError} with 404 when the project does not exist.
   */
  async restore(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    return this.exclusive(async () => {
      const current = await this.row(id, ...args);
      if (current.archivedAt === undefined) return this.view(current);
      const next = new Project({
        ...current,
        archivedAt: undefined,
        updatedAt: Date.now(),
      });
      const updated = await this.write(next, ...args);
      this.notify();
      return this.view(updated);
    });
  }

  /**
   * @description Reverse lookup: projects that have the folder.
   * @param {string} workspaceId - workspace id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView[]>} projects with the folder.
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
      .filter((row) => this.holds(this.view(row), target))
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((row) => this.view(row));
  }

  private workspaces(): WorkspaceRegistry {
    return Service.get<WorkspaceRegistry>("harness-workspace-registry");
  }

  private async write(
    next: Project,
    ...args: MaybeContextualArg<any>
  ): Promise<Project> {
    const repository = this.repo().repo.override({ mergeForUpdate: false });
    return (await repository.update(next, ...args)) as Project;
  }

  private folderList(value: unknown): string[] {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) {
      throw new TaskError("workspaceIds must be a list of workspace ids");
    }
    const ids: string[] = [];
    for (const entry of value) {
      const id = text(entry, "workspaceId", 120);
      if (!ids.includes(id)) ids.push(id);
    }
    return ids;
  }

  private async assertWorkspace(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceView> {
    const workspace = await this.workspaces().get(workspaceId, ...args);
    if (!workspace) {
      throw new TaskError(
        `Workspace "${workspaceId}" was not found`,
        404
      );
    }
    return workspace;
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

  private async findDefault(
    ...args: MaybeContextualArg<any>
  ): Promise<Project | undefined> {
    try {
      return await this.repo().read(DEFAULT_PROJECT_ID, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error instanceof HarnessError ? error : new TaskError(error);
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
    const workspaceIds: string[] = [];
    const add = (id: string | undefined) => {
      if (typeof id === "string" && id.length && !workspaceIds.includes(id)) {
        workspaceIds.push(id);
      }
    };
    add(row.workspaceId);
    for (const id of row.workspaceIds ?? []) add(id);
    return {
      id: row.id,
      name: row.name,
      key: row.key,
      description: row.description,
      billingCode: row.billingCode,
      workspaceId: row.workspaceId,
      workspaceIds,
      defaultBranch: row.defaultBranch,
      ...(row.defaults !== undefined ? { defaults: { ...row.defaults } } : {}),
      visibility: row.visibility,
      ...(row.pinned !== undefined ? { pinned: row.pinned } : {}),
      ...(row.pausedAt !== undefined ? { pausedAt: row.pausedAt } : {}),
      ...(row.archivedAt !== undefined ? { archivedAt: row.archivedAt } : {}),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
