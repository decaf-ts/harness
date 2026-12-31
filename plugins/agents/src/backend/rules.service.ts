import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { BadRequestError, NotFoundError } from "@decaf-ts/db-decorators";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import {
  AGENT_ASK_USER_RULE_ID,
  AGENT_ASK_USER_RULE_NAME,
  AGENT_ASK_USER_RULE_TEXT,
  AGENT_RULES_LIMITS,
  type AgentRuleSnapshot,
  type CreateAgentRuleRequest,
  type AgentRuleView,
  type UpdateAgentRuleRequest,
} from "../shared/index.js";
import { AgentRule } from "./models/AgentRule.js";

/** Service key of the core rule owner (`AgentRulesService`). */
export const AGENT_RULES_OWNER_KEY = "harness-agent-rules";

/** A core service by key, or `undefined` when the core is not registered (a plugin-only test). */
function tryService<T>(key: string): T | undefined {
  try {
    return (Service.get<any>(key) as T | undefined) ?? undefined;
  } catch {
    return undefined;
  }
}

/** The built-in rule as it is while nobody changed it; its default lives in code. */
export function builtinAgentRule(): AgentRuleView {
  return {
    id: AGENT_ASK_USER_RULE_ID,
    name: AGENT_ASK_USER_RULE_NAME,
    text: AGENT_ASK_USER_RULE_TEXT,
    on: true,
    global: true,
    builtin: true,
  };
}

function parseName(value: unknown): string {
  if (typeof value !== "string") {
    throw new BadRequestError("name must be a string");
  }
  if (/[\r\n]/.test(value)) {
    throw new BadRequestError("name must be a single line");
  }
  const trimmed = value.trim();
  if (trimmed.length < AGENT_RULES_LIMITS.name.min) {
    throw new BadRequestError("name must be a non-empty string");
  }
  if (trimmed.length > AGENT_RULES_LIMITS.name.max) {
    throw new BadRequestError(
      `name must be at most ${AGENT_RULES_LIMITS.name.max} characters`
    );
  }
  return trimmed;
}

function parseText(value: unknown): string {
  if (typeof value !== "string") {
    throw new BadRequestError("text must be a string");
  }
  const trimmed = value.trim();
  if (trimmed.length < AGENT_RULES_LIMITS.text.min) {
    throw new BadRequestError("text must be a non-empty string");
  }
  if (trimmed.length > AGENT_RULES_LIMITS.text.max) {
    throw new BadRequestError(
      `text must be at most ${AGENT_RULES_LIMITS.text.max} characters`
    );
  }
  return trimmed;
}

function parseFlag(field: "on" | "global", value: unknown): boolean {
  if (typeof value !== "boolean") {
    throw new BadRequestError(`${field} must be true or false`);
  }
  return value;
}

function view(row: AgentRule): AgentRuleView {
  const builtin = row.id === AGENT_ASK_USER_RULE_ID;
  return {
    id: row.id,
    name: row.name,
    text: row.text,
    on: row.on === true,
    global: row.global === true,
    builtin,
  };
}

/**
 * @description The one owner of the rules records of the agents plugin
 * @summary Validates name, text, flags, sizes and count, persists through `ModelService`, and
 * hands the ordered snapshot to the core rule owner (`harness-agent-rules`) at the start of the
 * plugin and after every change, so a rule holds from the next message with no restart. The
 * built-in rule keeps its default in code and has a stored row only while the person changed it;
 * it cannot be deleted.
 * @class AgentsRulesService
 * @extends Service
 * @category Plugins
 */
@service("harness-agents-rules")
export class AgentsRulesService extends Service {
  private persistence?: ModelService<AgentRule>;
  private changing: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description The rules in their order, the built-in one first
   * @summary The built-in rule is answered from its default when it has no stored row.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {Promise<AgentRuleView[]>} the rules.
   * @method list
   */
  async list(...args: MaybeContextualArg<any>): Promise<AgentRuleView[]> {
    const { ctxArgs } = (await this.logCtx(args, "list", true)).for(this.list);
    return this.views(...ctxArgs);
  }

  /**
   * @description Push the stored rules to the core rule owner
   * @summary Runs at the start of the plugin: the first prompt already obeys the stored rules.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {Promise<AgentRuleView[]>} the rules that were handed over.
   * @method applyStored
   */
  async applyStored(
    ...args: MaybeContextualArg<any>
  ): Promise<AgentRuleView[]> {
    const { ctxArgs } = (
      await this.logCtx(args, "applyStored", true)
    ).for(this.applyStored);
    const rules = await this.views(...ctxArgs);
    this.push(rules);
    return rules;
  }

  /**
   * @description Create a rule; it comes on and not Global
   * @param {unknown} body - `name` and `text` only.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {Promise<AgentRuleView>} the stored rule.
   * @throws {BadRequestError} `400` for an unknown or refused field, or past the rule count.
   * @method create
   */
  async create(
    body: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentRuleView> {
    const { log, ctxArgs } = (
      await this.logCtx(args, "create", true)
    ).for(this.create);
    if (!isPlainObject(body)) {
      throw new BadRequestError("A rule must be an object");
    }
    for (const key of Object.keys(body)) {
      if (key !== "name" && key !== "text") {
        throw new BadRequestError(`${key} is not a recognized field of a rule`);
      }
    }
    const request = body as unknown as CreateAgentRuleRequest;
    const name = parseName(request.name);
    const text = parseText(request.text);
    const saved = await this.change(async () => {
      const rows = await this.rows(...ctxArgs);
      const count = rows.length + (this.hasBuiltin(rows) ? 0 : 1);
      if (count >= AGENT_RULES_LIMITS.count) {
        throw new BadRequestError(
          `At most ${AGENT_RULES_LIMITS.count} rules may be stored`
        );
      }
      const row = new AgentRule({
        id: randomUUID(),
        name,
        text,
        on: true,
        global: false,
        createdAt: Date.now(),
      });
      return this.repo().create(row, ...ctxArgs);
    });
    const rules = await this.views(...ctxArgs);
    this.push(rules);
    log.info("Created an agent rule", { id: saved.id });
    return view(saved);
  }

  /**
   * @description Change a rule
   * @summary The built-in rule may change its name, text and flags; its stored row appears on
   * the first change and goes away when it matches its defaults again.
   * @param {string} id - the rule id.
   * @param {unknown} patch - the fields to change.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {Promise<AgentRuleView>} the rule after the change.
   * @throws {BadRequestError} `400` for an unknown or refused field.
   * @throws {NotFoundError} `404` when no rule has that id.
   * @method update
   */
  async update(
    id: string,
    patch: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentRuleView> {
    const { log, ctxArgs } = (
      await this.logCtx(args, "update", true)
    ).for(this.update);
    if (!isPlainObject(patch)) {
      throw new BadRequestError("A rule must be an object");
    }
    for (const key of Object.keys(patch)) {
      if (!["name", "text", "on", "global"].includes(key)) {
        throw new BadRequestError(`${key} is not a recognized field of a rule`);
      }
    }
    const request = patch as unknown as UpdateAgentRuleRequest;
    if (Object.prototype.hasOwnProperty.call(request, "name")) {
      parseName(request.name);
    }
    if (Object.prototype.hasOwnProperty.call(request, "text")) {
      parseText(request.text);
    }
    if (Object.prototype.hasOwnProperty.call(request, "on")) {
      parseFlag("on", request.on);
    }
    if (Object.prototype.hasOwnProperty.call(request, "global")) {
      parseFlag("global", request.global);
    }
    const saved = await this.change(async () => {
      const { row: current, wasStored } = await this.effectiveRow(
        id,
        ...ctxArgs
      );
      const next = new AgentRule({
        ...current,
        ...(Object.prototype.hasOwnProperty.call(request, "name")
          ? { name: parseName(request.name) }
          : {}),
        ...(Object.prototype.hasOwnProperty.call(request, "text")
          ? { text: parseText(request.text) }
          : {}),
        ...(Object.prototype.hasOwnProperty.call(request, "on")
          ? { on: request.on === true }
          : {}),
        ...(Object.prototype.hasOwnProperty.call(request, "global")
          ? { global: request.global === true }
          : {}),
      });
      if (id === AGENT_ASK_USER_RULE_ID) {
        return this.saveBuiltin(next, wasStored, ...ctxArgs);
      }
      return this.repo().update(next, ...ctxArgs);
    });
    const rules = await this.views(...ctxArgs);
    this.push(rules);
    log.info("Updated an agent rule", { id });
    return view(saved);
  }

  /**
   * @description Restore the default text of the built-in rule
   * @param {string} id - the rule id; only the built-in rule has a default text.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {Promise<AgentRuleView>} the rule after the restore.
   * @throws {BadRequestError} `400` for any other rule.
   * @throws {NotFoundError} `404` when no rule has that id.
   * @method restore
   */
  async restore(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentRuleView> {
    const { log, ctxArgs } = (
      await this.logCtx(args, "restore", true)
    ).for(this.restore);
    if (id !== AGENT_ASK_USER_RULE_ID) {
      throw new BadRequestError("Only the built-in rule has a default text");
    }
    const saved = await this.change(async () => {
      const { row: current, wasStored } = await this.effectiveRow(
        id,
        ...ctxArgs
      );
      const next = new AgentRule({
        ...current,
        text: AGENT_ASK_USER_RULE_TEXT,
      });
      return this.saveBuiltin(next, wasStored, ...ctxArgs);
    });
    const rules = await this.views(...ctxArgs);
    this.push(rules);
    log.info("Restored the default text of the built-in rule");
    return view(saved);
  }

  /**
   * @description Delete a rule
   * @summary The built-in rule cannot be deleted.
   * @param {string} id - the rule id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {Promise<void>}
   * @throws {BadRequestError} `400` for the built-in rule.
   * @throws {NotFoundError} `404` when no rule has that id.
   * @method remove
   */
  async remove(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log, ctxArgs } = (
      await this.logCtx(args, "remove", true)
    ).for(this.remove);
    if (id === AGENT_ASK_USER_RULE_ID) {
      throw new BadRequestError("The built-in rule cannot be deleted");
    }
    await this.change(async () => {
      try {
        await this.repo().delete(id, ...ctxArgs);
      } catch (error: unknown) {
        if (error instanceof NotFoundError) {
          throw new NotFoundError(`Rule "${id}" was not found`);
        }
        throw error;
      }
    });
    const rules = await this.views(...ctxArgs);
    this.push(rules);
    log.info("Deleted an agent rule", { id });
  }

  /** Hands the snapshot to the core rule owner; absent in a plugin-only test. */
  private push(rules: readonly AgentRuleView[]): void {
    const snapshot: AgentRuleSnapshot[] = rules.map((rule) => ({
      id: rule.id,
      name: rule.name,
      text: rule.text,
      on: rule.on,
      global: rule.global,
      builtin: rule.builtin,
    }));
    const owner = tryService<{
      configure?: (rules: readonly AgentRuleSnapshot[]) => void;
    }>(AGENT_RULES_OWNER_KEY);
    if (owner && typeof owner.configure === "function") {
      owner.configure(snapshot);
    }
  }

  private async rows(
    ...ctxArgs: MaybeContextualArg<any>
  ): Promise<AgentRule[]> {
    return (await this.repo()
      .select()
      .execute(...ctxArgs)) as AgentRule[];
  }

  private hasBuiltin(rows: readonly AgentRule[]): boolean {
    return rows.some((row) => row.id === AGENT_ASK_USER_RULE_ID);
  }

  private async views(
    ...ctxArgs: MaybeContextualArg<any>
  ): Promise<AgentRuleView[]> {
    const rows = await this.rows(...ctxArgs);
    const views = rows.map((row) => view(row));
    if (!this.hasBuiltin(rows)) views.push(builtinAgentRule());
    return views.sort((left, right) => {
      if (left.builtin !== right.builtin) return left.builtin ? -1 : 1;
      const leftRow = rows.find((row) => row.id === left.id);
      const rightRow = rows.find((row) => row.id === right.id);
      return (
        (leftRow?.createdAt ?? 0) - (rightRow?.createdAt ?? 0) ||
        left.id.localeCompare(right.id)
      );
    });
  }

  /** The stored row of a rule, or the built-in default when the built-in one was never changed. */
  private async effectiveRow(
    id: string,
    ...ctxArgs: MaybeContextualArg<any>
  ): Promise<{ row: AgentRule; wasStored: boolean }> {
    try {
      const row = new AgentRule(await this.repo().read(id, ...ctxArgs));
      return { row, wasStored: true };
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      if (id !== AGENT_ASK_USER_RULE_ID) {
        throw new NotFoundError(`Rule "${id}" was not found`);
      }
      return {
        row: new AgentRule({
          id: AGENT_ASK_USER_RULE_ID,
          name: AGENT_ASK_USER_RULE_NAME,
          text: AGENT_ASK_USER_RULE_TEXT,
          on: true,
          global: true,
          createdAt: 0,
        }),
        wasStored: false,
      };
    }
  }

  /** Saves the built-in rule; a row that equals the defaults again is removed. */
  private async saveBuiltin(
    next: AgentRule,
    wasStored: boolean,
    ...ctxArgs: MaybeContextualArg<any>
  ): Promise<AgentRule> {
    const defaults =
      next.name === AGENT_ASK_USER_RULE_NAME &&
      next.text === AGENT_ASK_USER_RULE_TEXT &&
      next.on === true &&
      next.global === true;
    if (defaults) {
      if (wasStored) await this.repo().delete(next.id, ...ctxArgs);
      return next;
    }
    const row = new AgentRule({
      id: next.id,
      name: next.name,
      text: next.text,
      on: next.on,
      global: next.global,
      createdAt: wasStored ? next.createdAt : Date.now(),
    });
    return wasStored
      ? this.repo().update(row, ...ctxArgs)
      : this.repo().create(row, ...ctxArgs);
  }

  /** Runs one change at a time so two saves do not overwrite each other. */
  private change<T>(run: () => Promise<T>): Promise<T> {
    const done = this.changing.then(run);
    this.changing = done.catch(() => undefined);
    return done;
  }

  private repo(): ModelService<AgentRule> {
    this.persistence ??= ModelService.forModel<
      AgentRule,
      ModelService<AgentRule>
    >(AgentRule);
    return this.persistence;
  }
}
