import "reflect-metadata";
import { Service, service } from "@decaf-ts/core";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { ProjectService } from "../project/ProjectService";
import { BoardSourceError } from "../task/errors";
import type { Task } from "../task/models";
import { TaskService } from "../task/TaskService";
import type {
  BoardColumnView,
  BoardIntakeResult,
  BoardView,
  ExternalTaskInput,
  TaskView,
} from "../task/types";
import type { EffectiveBindingResolver } from "../scoping/EffectiveBindingResolver";
import type {
  BindingScope,
  EffectiveIntegrationBinding,
} from "../scoping/models";
import "./BoardColumnService";
import type { BoardColumnService } from "./BoardColumnService";
import { BoardSourceRegistry } from "./BoardSourceRegistry";
import { placeOf } from "./columns";
import { LOCAL_BOARD_SOURCE, type BoardIntakeScope } from "./types";

/**
 * @description Scope selector accepted by scoped board intake.
 * @summary Supplies any of `organizationId`, `projectId`, or `workspaceId`.
 * A call counts as scoped only when at least one of those ids is defined;
 * otherwise the intake stays unscoped and the provider keeps its global
 * environment settings.
 * @typedef {BindingScope} BoardIntakeOptions
 * @memberOf module:harness
 */
export type BoardIntakeOptions = BindingScope;

/**
 * @description Board aggregation service.
 * @summary Combines the local task columns with every registered board source
 * and imports external items on demand. The local source always exists; Jira
 * and GitHub intakes appear only while their plugins are enabled because the
 * plugin bundle owns the registry registration.
 * @class BoardService
 * @extends Service
 * @category Board
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const board = Service.get<BoardService>("harness-board");
 * console.log((await board.view()).columns.length);
 * await board.intake("jira");
 * ```
 */
@service("harness-board")
export class BoardService extends Service {
  constructor() {
    super();
  }

  private tasks(): TaskService {
    return Service.get<TaskService>("harness-tasks");
  }

  private columns(): BoardColumnService {
    return Service.get<BoardColumnService>("harness-board-columns");
  }

  private sources(): BoardSourceRegistry {
    return Service.get<BoardSourceRegistry>("harness-board-sources");
  }

  private projects(): ProjectService {
    return Service.get<ProjectService>("harness-projects");
  }

  private effective(): EffectiveBindingResolver {
    return Service.get<EffectiveBindingResolver>("harness-effective-bindings");
  }

  /**
   * @description Build the aggregate board view.
   * @summary The columns are the visible ones of the project — the one asked,
   * else the one of the workspace, else every column — ordered by the column
   * service. Each card goes to the column {@link placeOf} answers; a card no
   * visible column holds is left out. `total` is the number of cards of the
   * column and `revision` is the revision of its scope row (`0` when the scope
   * has none), the value a change of the column sends as `expectedRevision`.
   * @param {object} [filter] - optional project, workspace and conversation scope.
   * @param {string} [filter.projectId] - restrict the board to one project.
   * @param {string} [filter.workspaceId] - restrict the board to one workspace.
   * @param {string} [filter.sessionId] - restrict the board to the main tasks of one conversation and everything below them.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardView>} columns plus the available board sources.
   */
  async view(
    filter: { projectId?: string; workspaceId?: string; sessionId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardView> {
    const projectId =
      filter.projectId ??
      (filter.workspaceId
        ? await this.projects().projectOf(
            { workspaceId: filter.workspaceId },
            ...args
          )
        : undefined);
    const definitions = await this.columns().list({ projectId }, ...args);
    const tasks = await this.tasks().list(filter, ...args);
    const views: BoardColumnView[] = definitions.map((column) => ({
      id: column.id,
      title: column.title,
      status: column.status,
      statuses: [column.status],
      origin: column.origin,
      total: 0,
      tasks: [],
      revision: column.revision ?? 0,
    }));
    const byId = new Map(views.map((column) => [column.id, column]));
    for (const task of tasks) {
      const columnId = placeOf(task, definitions);
      if (!columnId) continue;
      const column = byId.get(columnId);
      if (!column) continue;
      column.tasks.push(task);
      column.total += 1;
    }
    return {
      columns: views,
      sources: [LOCAL_BOARD_SOURCE, ...this.sources().list()],
    };
  }

  /**
   * @description Import external items from one board source.
   * @summary Pulls the provider rows and upserts them by `(source, externalId)`.
   * New rows are created with the provider's source; existing rows have their
   * description/assignee/link refreshed, and their title only when the item
   * carries one, without clobbering their local workflow status or the fields
   * the program owns. A GitHub card stored with only the issue number and the
   * same `externalUrl` as the item is the same card: its `externalId` becomes
   * the full `<owner>/<repo>#<number>` one.
   *
   * When a scoped call resolves an intake project, both upsert branches are
   * attributed: a newly imported row is stamped with that `projectId`, and an
   * existing row that has no `projectId` gains it, so a prior unscoped import
   * is reconciled into the project on the next scoped run. A row that already
   * belongs to a project keeps its assignment.
   *
   * An unscoped call leaves the provider `scope` undefined, so the provider
   * keeps its existing global environment settings. A scoped call resolves the
   * effective integration binding for the provider (most-specific scope first,
   * skipping bindings with `enabled: false`) and hands the provider a
   * {@link BoardIntakeScope} carrying that integration plus its credential
   * binding metadata. The provider builds its client from the effective
   * integration config and resolves the referenced credential secret
   * internally; the secret is never logged or returned by this method.
   * @param {string} sourceId - registered source id.
   * @param {BoardIntakeOptions} [options] - optional project/workspace scope.
   * When it defines an organization, project, or workspace id the intake is
   * scoped to the effective enabled integration binding; when empty the intake
   * stays unscoped and uses the provider's global settings.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardIntakeResult>} imported rows and a skipped count.
   * @throws {BoardSourceError} when the source is unknown, returns a non-array
   * payload, or the provider fails (including a provider-side disabled
   * integration guard).
   * @throws {ScopeError} `BINDING_NOT_FOUND` when a scoped call has no enabled
   * integration binding at any level; there is no global fallback.
   */
  async intake(
    sourceId: string,
    options: BoardIntakeOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardIntakeResult> {
    const provider = this.sources().get(sourceId);
    if (!provider) {
      throw new BoardSourceError(`Unknown board source "${sourceId}"`);
    }
    const intakeScope = await this.intakeScope(provider.provider, options, ...args);
    const scopeProjectId = intakeScope
      ? await this.intakeProjectId(intakeScope, ...args)
      : undefined;
    const items = (await this.sources().intake(
      sourceId,
      intakeScope
    )) as ExternalTaskInput[];
    if (!Array.isArray(items)) {
      throw new BoardSourceError(
        `Board source "${sourceId}" returned a non-array intake payload`
      );
    }
    const existing = (await this.tasks().list(
      { source: provider.source },
      ...args
    )) as TaskView[];
    const byExternal = new Map(
      existing
        .filter((task) => task.externalId)
        .map((task) => [task.externalId as string, task])
    );
    const imported: TaskView[] = [];
    let skipped = 0;
    for (const item of items) {
      const externalId =
        typeof item?.externalId === "string" ? item.externalId.trim() : "";
      if (!externalId) {
        skipped += 1;
        continue;
      }
      let current = byExternal.get(externalId);
      let reconciled = false;
      if (!current && provider.source === "github") {
        const url =
          typeof item.externalUrl === "string" ? item.externalUrl.trim() : "";
        if (url) {
          const legacy = existing.find(
            (task) =>
              task.source === provider.source &&
              typeof task.externalId === "string" &&
              /^\d+$/.test(task.externalId) &&
              (task.externalUrl ?? "").trim() === url
          );
          if (legacy) {
            current = legacy;
            reconciled = true;
          }
        }
      }
      if (current) {
        const attachProject =
          scopeProjectId && !current.projectId
            ? { projectId: scopeProjectId }
            : {};
        const updated = await this.tasks().update(
          current.id,
          {
            ...(item.title !== undefined && item.title !== null
              ? { title: item.title }
              : {}),
            description: item.description,
            assignee: item.assignee,
            branch: item.branch,
            ...(reconciled ? { externalId } : {}),
            ...attachProject,
          },
          ...args
        );
        byExternal.set(externalId, updated);
        imported.push(updated);
        continue;
      }
      imported.push(
        await this.tasks().create(
          {
            title: item.title,
            description: item.description,
            priority: item.priority,
            assignee: item.assignee,
            status: item.status,
            source: provider.source,
            externalId,
            externalUrl: item.externalUrl,
            branch: item.branch,
            projectId: scopeProjectId,
          },
          ...args
        )
      );
    }
    return { sourceId, imported, skipped };
  }

  /**
   * @description Resolve the effective integration binding for a provider in a
   * scope.
   * @param {string} provider - provider identifier.
   * @param {BindingScope} [scope] - project/workspace/organization selector.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<(EffectiveIntegrationBinding|undefined)>} the winning
   * binding, or `undefined` when no binding exists at any level.
   */
  async findIntegration(
    provider: string,
    scope: BindingScope = {},
    ...args: MaybeContextualArg<any>
  ): Promise<EffectiveIntegrationBinding | undefined> {
    return this.effective().findIntegration(scope, provider, ...args);
  }

  /**
   * @description Resolve the effective integration binding for a provider in a
   * scope, throwing a 404 when none exists.
   * @param {string} provider - provider identifier.
   * @param {BindingScope} [scope] - project/workspace/organization selector.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<EffectiveIntegrationBinding>} the winning binding.
   * @throws {ScopeError} `BINDING_NOT_FOUND` when no level supplies the provider.
   */
  async effectiveIntegration(
    provider: string,
    scope: BindingScope = {},
    ...args: MaybeContextualArg<any>
  ): Promise<EffectiveIntegrationBinding> {
    return this.effective().resolveIntegration(scope, provider, ...args);
  }

  /**
   * @description Resolve the project a scoped board import should attribute its
   * tasks to.
   * @summary A scope's own `projectId` wins when present. A workspace-only scope
   * falls back to the single project bound to that workspace, and returns
   * `undefined` when the workspace has zero or multiple projects, so an
   * ambiguous workspace never mis-attributes an import.
   * @param {BoardIntakeScope} scope - resolved intake scope carrying the project
   * and/or workspace selector.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<(string|undefined)>} the project id to stamp on imported
   * tasks, or `undefined` when the scope does not resolve to exactly one project.
   */
  private async intakeProjectId(
    scope: BoardIntakeScope,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const projectId = scope.projectId?.trim();
    if (projectId) return projectId;
    const workspaceId = scope.workspaceId?.trim();
    if (!workspaceId) return undefined;
    return this.projects().projectOf({ workspaceId }, ...args);
  }

  private async intakeScope(
    provider: string,
    options: BoardIntakeOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardIntakeScope | undefined> {
    const scoped =
      options.projectId !== undefined ||
      options.workspaceId !== undefined ||
      options.organizationId !== undefined;
    if (!scoped) return undefined;
    const integration = await this.effective().resolveIntegration(
      options,
      provider,
      ...args
    );
    const scope: BoardIntakeScope = {
      organizationId: options.organizationId,
      projectId: options.projectId,
      workspaceId: options.workspaceId,
      integration,
    };
    if (integration.credential) {
      scope.credential = {
        binding: integration.credential,
        effectiveScope: integration.credential.scopeType,
        sourceId: integration.credential.scopeId,
      };
    }
    return scope;
  }
}

/**
 * @description Compatibility alias exposing the persisted task row type.
 * @typedef {Task} BoardTaskRow
 */
export type BoardTaskRow = Task;
