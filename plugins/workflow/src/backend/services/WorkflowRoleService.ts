import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { WorkflowCatalogueService, type WorkflowCatalogue } from "./WorkflowCatalogueService.js";
import { WorkflowPreferencesService } from "./WorkflowPreferencesService.js";
import {
  asWorkflowError,
  WorkflowValidationError,
} from "../../shared/errors.js";
import {
  ROLE_MANIFEST,
  findRole,
  normalizeRoleName,
  type RoleSpec,
} from "../../shared/roles/role-manifest.js";
import {
  normalizeRoleRoutes,
  renderRoute,
  shapeUsage,
  type WorkflowRoute,
} from "../../shared/roles/route.js";
import { WorkflowRoleConfiguration } from "../../shared/models/workflow-role.model.js";

/**
 * @description One configured route with live-catalogue annotations
 * @interface WorkflowRoleRoute
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowRoleRoute extends WorkflowRoute {
  /** Served effort tokens when the live catalogue resolved the model. */
  efforts?: string[];
  /** Served default effort when the live catalogue resolved the model. */
  defaultEffort?: string;
  /** Whether the live catalogue serves the route; false means it is stale. */
  served?: boolean;
  /** Catalogue error for the named route, when discovery failed. */
  error?: string;
}

/**
 * @description Discovery record for one workflow role
 * @interface WorkflowRoleCapability
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowRoleCapability {
  role: string;
  shape: RoleSpec["shape"];
  usage: string;
  configured: boolean;
  routes: WorkflowRoleRoute[];
  issues: string[];
}

/**
 * @description Role configuration snapshot
 * @interface WorkflowRoleSnapshot
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowRoleSnapshot {
  storage: string;
  roles: WorkflowRoleCapability[];
  budget?: string;
  issues: string[];
}

/**
 * @description Role catalogue snapshot annotated with the live model catalogue
 * @interface WorkflowRoleCatalogue
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowRoleCatalogue {
  roles: WorkflowRoleCapability[];
  catalogueError?: string;
}

/**
 * @description Owner of the persisted workflow role routes
 * @summary Ports the upstream role catalog/service and `pstack-models.json`
 * store onto decaf: one {@link WorkflowRoleConfiguration} row per role, a
 * discovery contract for the model (`pstack_roles`), and a save path that
 * validates routes against the role manifest before writing. Unknown roles are
 * rejected; retired upstream roles are dropped silently on read.
 * @class WorkflowRoleService
 * @extends Service
 * @category Plugins
 * @memberOf module:harness-workflow
 * @example
 * ```typescript
 * const snapshot = await roles.snapshot();
 * await roles.save("bug-fix", [{ provider: "deepseek", model: "deepseek-chat" }]);
 * ```
 */
@service("harness-workflow-roles")
export class WorkflowRoleService extends Service {
  @service("harness-workflow-preferences")
  protected preferences!: WorkflowPreferencesService;

  @service("harness-workflow-catalogue")
  protected catalogueService!: WorkflowCatalogueService;

  private persistence?: ModelService<WorkflowRoleConfiguration>;

  constructor() {
    super();
  }

  /**
   * @description Read the role configuration snapshot
   * @summary Returns every manifest role in manifest order with its configured
   * routes (or none) and per-role issues. Persistence failures other than a
   * missing row are wrapped as workflow errors.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<WorkflowRoleSnapshot>} the snapshot.
   * @category Plugins
   */
  async snapshot(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRoleSnapshot> {
    const { log } = (await this.logCtx(args, "snapshot", true)).for(
      this.snapshot
    );
    const preferences = await this.preferences.get(...args);
    const issues: string[] = [];
    const roles: WorkflowRoleCapability[] = [];
    for (const spec of ROLE_MANIFEST) {
      const row = await this.readRow(spec.key, ...args);
      const routes = row?.routes ?? [];
      const routeIssues: string[] = [];
      if (row) {
        try {
          normalizeRoleRoutes(spec, routes);
        } catch (error: unknown) {
          routeIssues.push(
            error instanceof Error ? error.message : String(error)
          );
        }
      }
      roles.push({
        role: spec.key,
        shape: spec.shape,
        usage: shapeUsage(spec.shape),
        configured: !!row,
        routes,
        issues: routeIssues,
      });
    }
    log.debug(`Read ${roles.length} workflow role(s)`);
    return {
      storage: "harness_workflow_roles",
      roles,
      ...(preferences.budget ? { budget: preferences.budget } : {}),
      issues,
    };
  }

  /**
   * @description Read the role catalogue annotated with the live model catalogue
   * @summary Adding served efforts lets a caller change an effort without
   * guessing; a catalogue discovery failure is returned alongside the roles
   * instead of hiding them.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<WorkflowRoleCatalogue>} annotated roles plus an optional catalogue error.
   * @category Plugins
   */
  async catalogue(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRoleCatalogue> {
    const { log } = (await this.logCtx(args, "catalogue", true)).for(
      this.catalogue
    );
    const snapshot = await this.snapshot(...args);
    let catalogue: WorkflowCatalogue | undefined;
    let catalogueError: string | undefined;
    try {
      catalogue = await this.catalogueService.catalogue(undefined, ...args);
    } catch (error: unknown) {
      catalogueError = asWorkflowError(
        error,
        "Failed to read the live model catalogue"
      ).message;
    }
    const roles = snapshot.roles.map((role) => ({
      ...role,
      routes: role.routes.map((route) =>
        annotateRoute(route, catalogue)
      ),
    }));
    log.debug("Read the workflow role catalogue", {
      roles: roles.length,
      annotated: catalogue !== undefined,
    });
    return {
      roles,
      ...(catalogueError === undefined ? {} : { catalogueError }),
    };
  }

  /**
   * @description Validate and persist one role's route list
   * @summary Normalizes the role key, rejects unknown roles, validates the
   * routes against the manifest shape, then creates or updates the row and
   * returns the refreshed snapshot.
   * @param {string} role - the role key to configure.
   * @param {unknown} routes - the raw route list.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<WorkflowRoleSnapshot>} the refreshed snapshot.
   * @throws {WorkflowValidationError} when the role is unknown or the routes are invalid.
   * @category Plugins
   */
  async save(
    role: string,
    routes: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRoleSnapshot> {
    const { log } = (await this.logCtx(args, "save", true)).for(this.save);
    const spec = findRole(role);
    if (!spec) {
      throw new WorkflowValidationError(
        `Unknown workflow role "${role}"`
      );
    }
    const normalized = normalizeRoleRoutes(spec, routes);
    const existing = await this.readRow(spec.key, ...args);
    const row = new WorkflowRoleConfiguration({
      role: spec.key,
      routes: normalized,
      updatedAt: Date.now(),
    });
    if (existing) {
      await this.repo().update(row, ...args);
    } else {
      await this.repo().create(row, ...args);
    }
    log.info(`Saved workflow role "${spec.key}"`, {
      routes: normalized.length,
    });
    return this.snapshot(...args);
  }

  /**
   * @description Read the optional budget target
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<string | undefined>} the budget target, when configured.
   * @category Plugins
   */
  async budget(
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const { log } = (await this.logCtx(args, "budget", true)).for(
      this.budget
    );
    const preferences = await this.preferences.get(...args);
    log.debug("Read the workflow budget target", {
      configured: preferences.budget !== undefined,
    });
    return preferences.budget;
  }

  /**
   * @description Apply a budget target and return the refreshed snapshot
   * @param {string | null} budget - the new target; `null` clears it.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<WorkflowRoleSnapshot>} the refreshed snapshot.
   * @category Plugins
   */
  async setBudget(
    budget: string | null,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRoleSnapshot> {
    const { log } = (await this.logCtx(args, "setBudget", true)).for(
      this.setBudget
    );
    if (budget !== null && typeof budget !== "string") {
      throw new WorkflowValidationError("budget must be a string or null");
    }
    await this.preferences.update({ budget }, ...args);
    log.info("Updated the workflow budget target", {
      cleared: budget === null,
    });
    return this.snapshot(...args);
  }

  /**
   * @description Render the role catalogue as model-facing text
   * @param {WorkflowRoleCatalogue} catalogue - the catalogue to render.
   * @return {string} the compact text.
   * @category Plugins
   */
  render(catalogue: WorkflowRoleCatalogue): string {
    const lines = [
      "pstack roles. Each role lists its configured routes as provider, model, and optional reasoningEffort, plus the model's served efforts and default when known; pass provider, model, and reasoningEffort to `pstack_subagent`. Omit provider and model to inherit the parent route.",
      "",
      ...catalogue.roles.map((role) => {
        const routes = role.routes.length
          ? `; routes=${role.routes.map(renderAnnotatedRoute).join(", ")}`
          : "";
        return `- ${role.role} — shape=${role.shape}; ${role.usage}${routes}`;
      }),
    ];
    if (catalogue.catalogueError !== undefined) {
      lines.push("", `catalogue discovery failed: ${catalogue.catalogueError}`);
    }
    return lines.join("\n");
  }

  private async readRow(
    role: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowRoleConfiguration | undefined> {
    try {
      return await this.repo().read(normalizeRoleName(role), ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw asWorkflowError(
        error,
        `Failed to read the configuration for workflow role "${role}"`,
        "WorkflowRoleReadError"
      );
    }
  }

  private repo(): ModelService<WorkflowRoleConfiguration> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        WorkflowRoleConfiguration,
        ModelService<WorkflowRoleConfiguration>
      >(WorkflowRoleConfiguration);
    }
    return this.persistence;
  }
}

function annotateRoute(
  route: WorkflowRoute,
  catalogue?: WorkflowCatalogue
): WorkflowRoleRoute {
  if (route.inherit || catalogue === undefined) return { ...route };
  const provider = catalogue.providers.find(
    (entry) => entry.provider === route.provider
  );
  if (provider?.error !== undefined) {
    return { ...route, served: false, error: provider.error };
  }
  const model = provider?.models.find((entry) => entry.id === route.model);
  if (!model) {
    return { ...route, served: false };
  }
  return {
    ...route,
    served: true,
    efforts: model.efforts,
    ...(model.defaultEffort === undefined
      ? {}
      : { defaultEffort: model.defaultEffort }),
    ...(model.error === undefined ? {} : { error: model.error }),
  };
}

function renderAnnotatedRoute(route: WorkflowRoleRoute): string {
  const base = renderRoute(route);
  if (route.inherit) return base;
  const parts = [base];
  if (route.efforts !== undefined && route.efforts.length > 0) {
    parts.push(`efforts=${route.efforts.join(",")}`);
  }
  if (route.defaultEffort !== undefined) {
    parts.push(`default=${route.defaultEffort}`);
  }
  if (route.served === false) parts.push("served=no");
  if (route.error !== undefined) {
    parts.push(`error=${JSON.stringify(route.error)}`);
  }
  return parts.join(" ");
}
