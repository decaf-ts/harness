import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { BadRequestError, NotFoundError } from "@decaf-ts/db-decorators";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import {
  AGENTS_SETTINGS_FIELDS,
  AGENTS_SETTINGS_LIMITS,
  AgentsSettings,
  DEFAULT_AGENTS_SETTINGS,
  agentsSettingCeiling,
  type AgentsSettingField,
} from "../shared/index.js";
import {
  AGENTIC_RUN_SERVICE_KEY,
  AGENT_PROFILE_SERVICE_KEY,
  type AgentProfileServiceLike,
  type AgenticRunServiceLike,
} from "./contracts.js";

/** A core service by key, or `undefined` when the core is not registered (a unit test of the plugin alone). */
function tryService<T>(key: string): T | undefined {
  try {
    return (Service.get<any>(key) as T | undefined) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Whether a value is a number the field accepts, inside the bounds and the ceiling of the operator. */
function accepts(field: AgentsSettingField, value: unknown): boolean {
  const limit = AGENTS_SETTINGS_LIMITS[field];
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  if (field !== "testSpend" && !Number.isInteger(value)) return false;
  return value >= limit.min && value <= agentsSettingCeiling(field);
}

/** What the field accepts, with its name first, so the page shows the refusal under it. */
function ruleOf(field: AgentsSettingField): string {
  const limit = AGENTS_SETTINGS_LIMITS[field];
  const kind = field === "testSpend" ? "a number" : "a whole number";
  return `must be ${kind} from ${limit.min} to ${agentsSettingCeiling(field)}`;
}

/**
 * @description Reads and writes the settings row of the agents plugin
 * @summary The one owner of the row: validates every field against its bounds and the
 * ceiling of the operator environment, saves it through `ModelService`, and hands the
 * saved values to the team run service (`initialize`) and the agent profile service
 * (`configureTestBenchLimits`), at the start of the plugin and after every save.
 * @class AgentsSettingsService
 * @extends Service
 * @category Plugins
 */
@service("harness-agents-settings")
export class AgentsSettingsService extends Service {
  private persistence?: ModelService<AgentsSettings>;
  private changing: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description The settings row of the plugin
   * @summary The first call creates the row with the defaults.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {Promise<AgentsSettings>} the row.
   * @method get
   */
  async get(...args: MaybeContextualArg<any>): Promise<AgentsSettings> {
    const { ctxArgs } = (await this.logCtx(args, "get", true)).for(this.get);
    return (
      (await this.read(...ctxArgs)) ??
      this.change(() => this.readOrCreate(...ctxArgs))
    );
  }

  /**
   * @description Push the stored values to the core services
   * @summary Runs at the start of the plugin: the team runs and the test bench obey the
   * saved row from the first request on, without a restart.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {Promise<AgentsSettings>} the row that was applied.
   * @method applyStored
   */
  async applyStored(
    ...args: MaybeContextualArg<any>
  ): Promise<AgentsSettings> {
    const { ctxArgs } = (
      await this.logCtx(args, "applyStored", true)
    ).for(this.applyStored);
    const current = await this.get(...ctxArgs);
    this.push(current);
    return current;
  }

  /**
   * @description Save the given fields of the settings
   * @summary Refuses `400` a field that is unknown, of another type, out of its bounds or
   * over the ceiling of the server, and stores nothing. The saved values are handed to the
   * team runs and the test bench at once.
   * @param {unknown} patch - the fields to change.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {Promise<AgentsSettings>} the row after the save.
   * @throws {BadRequestError} `400` with the name of the refused field.
   * @method update
   */
  async update(
    patch: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentsSettings> {
    const { log, ctxArgs } = (
      await this.logCtx(args, "update", true)
    ).for(this.update);
    if (!isPlainObject(patch)) {
      throw new BadRequestError("The settings must be an object");
    }
    for (const [field, value] of Object.entries(patch)) {
      if (!(AGENTS_SETTINGS_FIELDS as string[]).includes(field)) {
        throw new BadRequestError(`Unknown field "${field}"`);
      }
      if (!accepts(field as AgentsSettingField, value)) {
        throw new BadRequestError(
          `${field} ${ruleOf(field as AgentsSettingField)}`
        );
      }
    }
    const saved = await this.change(async () =>
      this.repo().update(
        new AgentsSettings({
          ...(await this.readOrCreate(...ctxArgs)),
          ...patch,
        }),
        ...ctxArgs
      )
    );
    this.push(saved);
    log.info("Updated the agents settings", { fields: Object.keys(patch) });
    return saved;
  }

  /** Hands the values to the core services that read them; absent in a plugin-only test. */
  private push(settings: AgentsSettings): void {
    const agentic = tryService<AgenticRunServiceLike>(AGENTIC_RUN_SERVICE_KEY);
    if (agentic && typeof agentic.initialize === "function") {
      agentic.initialize({
        maxDepth: settings.maxDepth,
        maxChildren: settings.maxChildren,
        maxSteps: settings.maxSteps,
        maxTokens: settings.maxTokens,
        maxOutputTokens: settings.maxOutputTokens,
      });
    }
    const profiles = tryService<AgentProfileServiceLike>(
      AGENT_PROFILE_SERVICE_KEY
    );
    if (profiles && typeof profiles.configureTestBenchLimits === "function") {
      profiles.configureTestBenchLimits({
        maxCalls: settings.testCalls,
        maxSpend: settings.testSpend,
      });
    }
  }

  /** The row, when there is one. The constructor gives the default of a field that an older row does not have. */
  private async read(
    ...ctxArgs: MaybeContextualArg<any>
  ): Promise<AgentsSettings | undefined> {
    try {
      return new AgentsSettings(
        await this.repo().read(DEFAULT_AGENTS_SETTINGS.id, ...ctxArgs)
      );
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private async readOrCreate(
    ...ctxArgs: MaybeContextualArg<any>
  ): Promise<AgentsSettings> {
    return (
      (await this.read(...ctxArgs)) ??
      this.repo().create(new AgentsSettings(), ...ctxArgs)
    );
  }

  /** Runs one change at a time: two at once would create the row twice, or lose a save. */
  private change<T>(run: () => Promise<T>): Promise<T> {
    const done = this.changing.then(run);
    this.changing = done.catch(() => undefined);
    return done;
  }

  private repo(): ModelService<AgentsSettings> {
    this.persistence ??= ModelService.forModel<
      AgentsSettings,
      ModelService<AgentsSettings>
    >(AgentsSettings);
    return this.persistence;
  }
}
