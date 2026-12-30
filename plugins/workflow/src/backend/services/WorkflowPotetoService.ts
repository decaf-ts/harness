import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { withWorkflowContext } from "../../shared/context";
import type {
  WorkflowPromptService,
  WorkflowSessionLog,
} from "../../shared/contracts";
import {
  asWorkflowError,
  WorkflowValidationError,
} from "../../shared/errors";
import { WorkflowPotetoMode } from "../../shared/models/WorkflowPotetoMode";
import { WorkflowPreferencesService } from "./WorkflowPreferencesService";

/**
 * @description Name of the prompt section carrying the poteto workflow
 * @const POTETO_PROMPT_SECTION
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const POTETO_PROMPT_SECTION = "workflow:poteto-mode";

/**
 * @description Durable session event recording a poteto switch
 * @const POTETO_MODE_EVENT
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const POTETO_MODE_EVENT = "workflow/poteto/mode";

/**
 * @description Current poteto state for one session
 * @interface WorkflowPotetoStatus
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowPotetoStatus {
  enabled: boolean;
  source: "session" | "default";
}

/**
 * @description Session-scoped poteto workflow switch
 * @summary Ports the upstream `pstack-poteto-toggle` settings surface. The
 * global default lives in {@link WorkflowPreferences}; an explicit per-session
 * choice is recorded as a durable `workflow/poteto/mode` event and cached live.
 * When a session has poteto enabled, a system-prompt section injects the
 * bundled `poteto-mode` skill body for that session only.
 * @class WorkflowPotetoService
 * @extends Service
 * @category Plugins
 * @memberOf module:harness-workflow
 */
@service("harness-workflow-poteto")
export class WorkflowPotetoService extends Service {
  @service("harness-workflow-preferences")
  protected preferences!: WorkflowPreferencesService;

  @service("harness-sessions")
  protected sessions!: WorkflowSessionLog;

  @service("harness-prompts")
  protected prompts!: WorkflowPromptService;

  private defaultEnabled = false;
  private readonly overrides = new Map<string, boolean>();
  private sectionText = "";
  private persistence?: ModelService<WorkflowPotetoMode>;

  constructor() {
    super();
  }

  /**
   * @description Load the persisted default and register the prompt section
   * @summary The section text is the bundled `poteto-mode` skill body supplied
   * by the bundle, or a short reminder when the skill is unavailable.
   * @param {string} sectionText - the poteto-mode instructions to inject.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<function(): void>} the section disposer.
   * @category Plugins
   */
  async initialize(
    sectionText: string,
    ...args: MaybeContextualArg<any>
  ): Promise<() => void> {
    const { log } = (await this.logCtx(args, "initialize", true)).for(
      this.initialize
    );
    this.sectionText =
      sectionText.trim() ||
      "Poteto workflow is active. Follow the `poteto-mode` skill strictly for every request.";
    const preferences = await this.preferences.get(
      ...args
    );
    this.defaultEnabled = preferences.potetoDefault === true;
    await this.hydrate(...args);
    const dispose = this.prompts.section(
      {
        name: POTETO_PROMPT_SECTION,
        order: 10,
        interpolate: false,
        text: (context) =>
          context?.sessionId && this.isEnabledFor(context.sessionId)
            ? this.sectionText
            : "",
      },
      ...args
    );
    log.info("Registered the poteto workflow prompt section", {
      defaultEnabled: this.defaultEnabled,
    });
    return dispose;
  }

  /**
   * @description Whether poteto is enabled for a session
   * @param {string} sessionId - the durable session id.
   * @return {boolean} true when the session runs the poteto workflow.
   * @category Plugins
   */
  isEnabledFor(sessionId?: string): boolean {
    if (!sessionId) return this.defaultEnabled;
    return this.overrides.get(sessionId) ?? this.defaultEnabled;
  }

  /**
   * @description Read the current switch and where it came from
   * @param {string} sessionId - the durable session id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {WorkflowPotetoStatus} the session state.
   * @category Plugins
   */
  status(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): WorkflowPotetoStatus {
    const { log } = this.logCtx(withWorkflowContext(args), this.status);
    const explicit = this.overrides.get(sessionId);
    const status: WorkflowPotetoStatus = {
      enabled: explicit ?? this.defaultEnabled,
      source: explicit === undefined ? "default" : "session",
    };
    log.debug(`Read poteto status for "${sessionId}"`, status);
    return status;
  }

  /**
   * @description Store an explicit switch for one session
   * @summary Records the choice in the durable session log and updates the
   * live cache. The prompt section picks it up on the next assembly.
   * @param {string} sessionId - the durable session id.
   * @param {boolean} enabled - the new state.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<WorkflowPotetoStatus>} the updated state.
   * @throws {WorkflowValidationError} when the session id is empty or the flag is not boolean.
   * @throws {SessionNotFoundError} `404` when the conversation does not exist or was deleted.
   * @category Plugins
   */
  async setEnabled(
    sessionId: string,
    enabled: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPotetoStatus> {
    const { log } = (await this.logCtx(args, "setEnabled", true)).for(
      this.setEnabled
    );
    if (!sessionId) {
      throw new WorkflowValidationError("A poteto switch requires a session id");
    }
    if (typeof enabled !== "boolean") {
      throw new WorkflowValidationError("A poteto switch requires a boolean");
    }
    const guarded = this.sessions as WorkflowSessionLog & {
      assertDeviceMayWrite?(id: string): Promise<void>;
    };
    if (typeof guarded.assertDeviceMayWrite === "function") {
      await guarded.assertDeviceMayWrite(sessionId);
    }
    await this.sessions.getSession(sessionId, ...args);
    this.overrides.set(sessionId, enabled);
    await this.persist(sessionId, enabled, ...args);
    await this.sessions.append(
      sessionId,
      POTETO_MODE_EVENT,
      { enabled },
      ...args
    );
    log.info(`Set poteto workflow for "${sessionId}"`, { enabled });
    return { enabled, source: "session" };
  }

  /**
   * @description Read the global default used by new sessions
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<WorkflowPotetoStatus>} the default state.
   * @category Plugins
   */
  async getDefault(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPotetoStatus> {
    const { log } = (await this.logCtx(args, "getDefault", true)).for(
      this.getDefault
    );
    const preferences = await this.preferences.get(
      ...args
    );
    this.defaultEnabled = preferences.potetoDefault === true;
    log.debug("Read the poteto workflow default", {
      enabled: this.defaultEnabled,
    });
    return { enabled: this.defaultEnabled, source: "default" };
  }

  /**
   * @description Store the global default used by new sessions
   * @param {boolean} enabled - the new default.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<WorkflowPotetoStatus>} the stored default.
   * @throws {WorkflowValidationError} when the flag is not boolean.
   * @category Plugins
   */
  async setDefault(
    enabled: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPotetoStatus> {
    const { log } = (await this.logCtx(args, "setDefault", true)).for(
      this.setDefault
    );
    if (typeof enabled !== "boolean") {
      throw new WorkflowValidationError("The poteto default requires a boolean");
    }
    await this.preferences.update(
      { potetoDefault: enabled },
      ...args
    );
    this.defaultEnabled = enabled;
    log.info("Updated the poteto workflow default", { enabled });
    return { enabled, source: "default" };
  }

  /**
   * @description Remove the poteto selection of a deleted conversation
   * @summary Called on `workspace/session-deleted`: clears the in-memory
   * override and deletes the durable row keyed by the conversation id. A
   * missing row is ignored.
   * @param {string} sessionId - conversation that was deleted.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context arguments.
   * @return {Promise<void>}
   * @method
   * @memberOf WorkflowPotetoService
   */
  async deleteSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    if (typeof sessionId !== "string" || sessionId.length === 0) return;
    this.overrides.delete(sessionId);
    try {
      await this.repo().delete(sessionId, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
    }
  }

  private repo(): ModelService<WorkflowPotetoMode> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        WorkflowPotetoMode,
        ModelService<WorkflowPotetoMode>
      >(WorkflowPotetoMode);
    }
    return this.persistence;
  }

  private async hydrate(...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "hydrate", true)).for(
      this.hydrate
    );
    try {
      const rows = (await this.repo()
        .select()
        .execute(...args)) as WorkflowPotetoMode[];
      this.overrides.clear();
      for (const row of rows) {
        if (typeof row?.id === "string" && row.id.length > 0) {
          this.overrides.set(row.id, row.enabled === true);
        }
      }
      log.debug("Hydrated the poteto per-session cache", {
        sessions: this.overrides.size,
      });
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return;
      log.warn("Failed to hydrate the poteto per-session cache", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async persist(
    sessionId: string,
    enabled: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    let existing: WorkflowPotetoMode | undefined;
    try {
      existing = await this.repo().read(sessionId, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) {
        throw asWorkflowError(
          error,
          `Failed to read the poteto selection for "${sessionId}"`,
          "WorkflowPotetoReadError"
        );
      }
    }
    const row = new WorkflowPotetoMode({
      id: sessionId,
      enabled,
      updatedAt: Date.now(),
    });
    if (existing) {
      await this.repo().update(row, ...args);
    } else {
      await this.repo().create(row, ...args);
    }
  }
}
