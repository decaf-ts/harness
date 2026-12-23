import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  list,
  max,
  min,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { CustomProviderModel } from "../../../shared/models/CustomProviderModel";
import { CLI_PROVIDER_TABLE } from "../constants/tables";
import { CliMcpServer } from "./CliMcpServer";
import { CliVariable } from "./CliVariable";

/**
 * How a CLI answers a conversation: `live` keeps one process open, `turn` starts one for each
 * message, and `auto` is `live` that changes to `turn` when it fails.
 */
export const CLI_WAYS = ["auto", "live", "turn"] as const;

/** One of {@link CLI_WAYS}. */
export type CliWay = (typeof CLI_WAYS)[number];

/** Profile that uses the login the CLI already has on this computer; it always exists. */
export const CLI_TERMINAL_PROFILE = "terminal";

/** Shortest and longest {@link CliProvider.timeLimit}, in minutes. */
export const CLI_TIME_LIMIT = { min: 1, max: 1440 } as const;

/**
 * @description Values of a CLI nobody has configured
 * @summary Read by the constructor of {@link CliProvider}, which the form and the server use.
 * @const DEFAULT_CLI_PROVIDER
 */
export const DEFAULT_CLI_PROVIDER: Readonly<
  Pick<CliProvider, "on" | "command" | "isolated" | "way" | "timeLimit" | "profile">
> = {
  on: false,
  command: "",
  isolated: true,
  way: "auto",
  timeLimit: 30,
  profile: CLI_TERMINAL_PROFILE,
};

/**
 * @description Settings of one installed CLI
 * @summary The one settings model of this part: the stored row and the form of the screen. One row
 * for each CLI, with the id of its driver. The value of a secret variable is never in it.
 * @class CliProvider
 * @extends Model
 * @category Providers
 */
@table(CLI_PROVIDER_TABLE)
@uimodel("ngx-decaf-crud-form", { class: "dcf-cli-provider-model" })
@model()
export class CliProvider extends Model {
  static readonly description = "Settings of a CLI installed on this computer.";

  constructor(data?: ModelArg<CliProvider>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_CLI_PROVIDER, { mcpServers: [], environment: [], models: [] });
  }

  /** Id of the driver. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "harness.ai.cli.id" })
  id!: string;

  /** Whether the models are offered. While off, no process of the CLI stays open. */
  @required()
  @prop()
  on!: boolean;

  /** Program to start: an absolute path or a name on `PATH`. Empty for the installed one. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.ai.cli.command",
    helperText: "harness.ai.cli.help.command",
    type: "text",
  })
  command!: string;

  /** Whether the CLI uses only what the harness gives it, and none of its own configuration. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.ai.cli.isolated",
    helperText: "harness.ai.cli.help.isolated",
    type: "checkbox",
    switcher: true,
  })
  isolated!: boolean;

  /** How the CLI answers a conversation. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.ai.cli.way",
    helperText: "harness.ai.cli.help.way",
    type: "select",
    startEmpty: false,
    options: CLI_WAYS.map((value) => ({ value, text: `harness.ai.cli.ways.${value}` })),
  })
  way!: CliWay;

  /** MCP servers the CLI may use while it is isolated. */
  @required()
  @list(() => CliMcpServer)
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.ai.cli.mcpServers",
    helperText: "harness.ai.cli.help.mcpServers",
    type: "textarea",
  })
  mcpServers!: CliMcpServer[];

  /** Variables given only to this CLI. */
  @required()
  @list(() => CliVariable)
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.ai.cli.environment",
    helperText: "harness.ai.cli.help.environment",
    type: "textarea",
  })
  environment!: CliVariable[];

  /** Longest time of one answer, in minutes. */
  @required()
  @min(CLI_TIME_LIMIT.min)
  @max(CLI_TIME_LIMIT.max)
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.ai.cli.timeLimit",
    helperText: "harness.ai.cli.help.timeLimit",
    type: "number",
  })
  timeLimit!: number;

  /** Profile of the new conversations. Being one field, it makes one default for each CLI. */
  @required()
  @prop()
  profile!: string;

  /** Models the CLI announced, in the order of preference. The server fills them. */
  @required()
  @list(() => CustomProviderModel)
  models!: CustomProviderModel[];

  /** Last-update timestamp in epoch milliseconds. */
  @required()
  @prop()
  updatedAt!: number;
}
