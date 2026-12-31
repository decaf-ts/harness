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
  AGENTS_QUESTION_CARD_FIELD,
  AGENTS_SETTINGS_CHOICES,
  AGENTS_SETTINGS_FIELDS,
  AgentsSettings,
  DEFAULT_AGENTS_SETTINGS,
  acceptsAgentChoice,
  acceptsAgentSetting,
  acceptsAgentsSettingField,
  agentsSettingFieldRule,
  agentsSettingRule,
  effectiveAgentsSettings,
  storedAgentsChoice,
  type AgentsSettingChoice,
  type AgentsSettingField,
} from "../shared/index.js";
import {
  AGENTIC_RUN_SERVICE_KEY,
  AGENT_HIERARCHY_SERVICE_KEY,
  AGENT_PROFILE_SERVICE_KEY,
  TASK_FLOW_SERVICE_KEY,
  type AgentHierarchyServiceLike,
  type AgentProfileServiceLike,
  type AgenticRunServiceLike,
  type TaskFlowServiceLike,
} from "./contracts.js";

/** What an accepted value of a choice looks like, said after its name. */
function choiceRule(field: AgentsSettingChoice): string {
  const def = AGENTS_SETTINGS_CHOICES[field];
  if (def.kind === "switch") return "must be true or false";
  if (def.kind === "option") return `must be one of ${def.values.join(", ")}`;
  return `must be a text of at most ${def.max} characters`;
}

/** A core service by key, or `undefined` when the core is not registered (a unit test of the plugin alone). */
function tryService<T>(key: string): T | undefined {
  try {
    return (Service.get<any>(key) as T | undefined) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * @description Reads and writes the settings row of the agents plugin
 * @summary The one owner of the row: validates every field against its bounds and the
 * ceiling of the operator environment, saves it through `ModelService`, and hands the values
 * to the team run service (`initialize`) and the agent profile service
 * (`configureTestBenchLimits`), at the start of the plugin and after every save. What it
 * answers and what it hands to the core is `effectiveAgentsSettings`: the stored value cut at
 * the operator ceiling, so a value above that ceiling never reaches the core and saving back
 * what was read is always accepted.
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
   * @description The settings at the value that really holds
   * @summary Each field is the stored value (or its default) cut at the operator ceiling; the
   * first call creates the row with the defaults.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {Promise<AgentsSettings>} the effective values.
   * @method get
   */
  async get(...args: MaybeContextualArg<any>): Promise<AgentsSettings> {
    const { ctxArgs } = (await this.logCtx(args, "get", true)).for(this.get);
    const stored =
      (await this.read(...ctxArgs)) ??
      (await this.change(() => this.readOrCreate(...ctxArgs)));
    return new AgentsSettings(effectiveAgentsSettings(stored));
  }

  /**
   * @description Push the stored values to the core services
   * @summary Runs at the start of the plugin: the team runs and the test bench obey the
   * saved row from the first request on, without a restart, inside the ceiling of the
   * operator.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {Promise<AgentsSettings>} the effective values that were applied.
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
   * over the ceiling of the server, and stores nothing. A field is known when it is in the
   * numeric limits table, in the choices table or is the end-of-turn question card switch, each
   * checked by its own function. The row keeps what was stored plus
   * what changed, cut at the operator ceiling only when it is answered and handed over, so a
   * choice made under a ceiling that came later is not lost. The effective values are handed
   * to the team runs and the test bench at once. `id` is accepted when it is the fixed id of
   * the row, so the values `get` answered may be saved back whole.
   * @param {unknown} patch - the fields to change.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {Promise<AgentsSettings>} the effective values after the save.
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
    const stored: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(patch)) {
      if (field === "id") {
        if (value !== DEFAULT_AGENTS_SETTINGS.id) {
          throw new BadRequestError(`Unknown field "${field}"`);
        }
        stored[field] = value;
        continue;
      }
      if ((AGENTS_SETTINGS_FIELDS as string[]).includes(field)) {
        if (!acceptsAgentSetting(field as AgentsSettingField, value)) {
          throw new BadRequestError(
            `${field} ${agentsSettingRule(field as AgentsSettingField)}`
          );
        }
        stored[field] = value;
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(AGENTS_SETTINGS_CHOICES, field)) {
        const choice = field as AgentsSettingChoice;
        if (!acceptsAgentChoice(choice, value)) {
          throw new BadRequestError(`${field} ${choiceRule(choice)}`);
        }
        stored[field] = storedAgentsChoice(choice, value);
        continue;
      }
      if (field === AGENTS_QUESTION_CARD_FIELD) {
        if (!acceptsAgentsSettingField(field, value)) {
          throw new BadRequestError(
            `${field} ${agentsSettingFieldRule(field)}`
          );
        }
        stored[field] = value;
        continue;
      }
      throw new BadRequestError(`Unknown field "${field}"`);
    }
    const saved = await this.change(async () => {
      // What was there plus what changed is stored as it is: a choice over a ceiling the operator set
      // later is kept and comes back when the ceiling is taken away. Only the answers and what is
      // handed to the core are cut. A template that is blank or its default is stored as the empty text.
      const next = new AgentsSettings({
        ...(await this.readOrCreate(...ctxArgs)),
        ...stored,
      });
      return this.repo().update(next, ...ctxArgs);
    });
    this.push(saved);
    log.info("Updated the agents settings", { fields: Object.keys(patch) });
    return new AgentsSettings(effectiveAgentsSettings(saved));
  }

  /** Hands the effective values to the core services that read them; absent in a plugin-only test. */
  private push(settings: AgentsSettings): void {
    const effective = effectiveAgentsSettings(settings);
    const agentic = tryService<AgenticRunServiceLike>(AGENTIC_RUN_SERVICE_KEY);
    if (agentic && typeof agentic.initialize === "function") {
      agentic.initialize({
        maxDepth: effective.maxDepth,
        maxChildren: effective.maxChildren,
        maxSteps: effective.maxSteps,
        maxTokens: effective.maxTokens,
        maxOutputTokens: effective.maxOutputTokens,
      });
    }
    const profiles = tryService<AgentProfileServiceLike>(
      AGENT_PROFILE_SERVICE_KEY
    );
    if (profiles && typeof profiles.configureTestBenchLimits === "function") {
      profiles.configureTestBenchLimits({
        maxCalls: effective.testCalls,
        maxSpend: effective.testSpend,
      });
    }
    const hierarchies = tryService<AgentHierarchyServiceLike>(
      AGENT_HIERARCHY_SERVICE_KEY
    );
    if (
      hierarchies &&
      typeof hierarchies.configureTeamDefaults === "function"
    ) {
      hierarchies.configureTeamDefaults({
        reviewRounds: effective.reviewRounds,
        tasksAtOnce: effective.tasksAtOnce,
      });
    }
    const flow = tryService<TaskFlowServiceLike>(TASK_FLOW_SERVICE_KEY);
    if (flow && typeof flow.configure === "function") {
      flow.configure({
        worktrees: effective.worktrees,
        afterMerge: effective.afterMerge,
        taskNotices: effective.taskNotices,
        talk: effective.talk,
        followPullRequests: effective.followPullRequests,
        protectedBranches: effective.protectedBranches,
        leadInstructions: effective.leadInstructions,
        workerInstructions: effective.workerInstructions,
        reviewerInstructions: effective.reviewerInstructions,
        maxChildren: effective.maxChildren,
        stallMinutes: effective.stallMinutes,
        checkMinutes: effective.checkMinutes,
        pullRequestSeconds: effective.pullRequestSeconds,
        chainDepth: effective.chainDepth,
        chainRequests: effective.chainRequests,
        chainTurns: effective.chainTurns,
        chainTotal: effective.chainTotal,
        chainFailures: effective.chainFailures,
      });
    }
    const loop = tryService<{
      configure?: (config: { questionCardOnQuestion?: boolean }) => void;
    }>("harness-agents");
    if (loop && typeof loop.configure === "function") {
      loop.configure({
        questionCardOnQuestion: effective[AGENTS_QUESTION_CARD_FIELD],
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
