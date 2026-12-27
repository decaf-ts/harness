import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { AGENTS_SETTINGS_TABLE } from "../constants/tables.js";
import { DEFAULT_AGENTS_SETTINGS } from "../settings.js";

/**
 * @description The stored row of the agents plugin settings
 * @summary One row with the limits of a team run (`maxDepth`, `maxChildren`, `maxSteps`,
 * `maxTokens`, `maxOutputTokens`) and of the test bench (`testCalls`, `testSpend`). The
 * service checks every bound on its own; no generated route may write the row.
 * @class AgentsSettings
 * @extends Model
 * @category Plugins
 */
@table(AGENTS_SETTINGS_TABLE)
@model()
export class AgentsSettings extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "Limits of agent team runs and of the agent test bench.";

  constructor(data?: ModelArg<AgentsSettings>) {
    super(data);
    Object.assign(this, DEFAULT_AGENTS_SETTINGS);
  }

  /** Fixed id of the only row; always `agents`. */
  @pk()
  id!: string;

  /** How many levels a team run may delegate below its root. */
  @required()
  @prop()
  maxDepth!: number;

  /** How many children one agent may call in a team run. */
  @required()
  @prop()
  maxChildren!: number;

  /** How many turns one agent of a team run may take. */
  @required()
  @prop()
  maxSteps!: number;

  /** Tokens a team run may spend in total. */
  @required()
  @prop()
  maxTokens!: number;

  /** Output tokens a call gets when the agent sets none. */
  @required()
  @prop()
  maxOutputTokens!: number;

  /** Calls of the test bench each minute for an agent. */
  @required()
  @prop()
  testCalls!: number;

  /** Cost of the test bench each minute for an agent. */
  @required()
  @prop()
  testSpend!: number;
}
