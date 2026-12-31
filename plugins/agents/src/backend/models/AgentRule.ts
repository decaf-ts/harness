import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { AGENT_RULES_TABLE } from "../../shared/constants/tables.js";

/**
 * @description One stored rule of an agent conversation
 * @summary A list of records of their own: one row per rule. The built-in rule keeps its
 * default in code and holds a row only after the person changes it. Only
 * `AgentsRulesService` writes the rows; no generated route reaches them.
 * @class AgentRule
 * @extends Model
 * @category Plugins
 */
@table(AGENT_RULES_TABLE)
@model()
export class AgentRule extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description =
    "Stored rule of an agent conversation: its name, text, switch and scope.";

  constructor(data?: ModelArg<AgentRule>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @prop()
  name!: string;

  @required()
  @prop()
  text!: string;

  @required()
  @prop()
  on!: boolean;

  @required()
  @prop()
  global!: boolean;

  /** Creation order of the rules after the built-in one. */
  @prop()
  createdAt!: number;
}
