import "reflect-metadata";
import { Model, type ModelArg, list, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";

/**
 * @description One MCP server given to a CLI that runs isolated
 * @summary Kept inside the row of its `CliProvider`; it has no table. It has either the command
 * that starts it or the address it answers on, never both.
 * @class CliMcpServer
 * @extends Model
 * @category Providers
 */
@model()
export class CliMcpServer extends Model {
  constructor(data?: ModelArg<CliMcpServer>) {
    super(data);
    // `@model()` writes the given `data` over the defaults afterwards.
    Object.assign(this, { enabled: true });
  }

  /** Name the CLI shows, and the prefix of the tools of the server. */
  @required()
  name!: string;

  /** Program and its arguments, one entry for each. */
  @prop()
  @list(() => String)
  command?: string[];

  /** `http` or `https` address of a server that is already running. */
  @prop()
  url?: string;

  /** Whether the server is given to the CLI. */
  @required()
  @prop()
  enabled!: boolean;
}

/** The plain fields of a {@link CliMcpServer}, as they travel in JSON. */
export type CliMcpServerRecord = Pick<CliMcpServer, "name" | "command" | "url" | "enabled">;
