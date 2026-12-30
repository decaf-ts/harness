import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { CLI_PROFILE_TABLE } from "../constants/tables";

/**
 * @description One login of a CLI
 * @summary The login of this computer (`terminal`) or one in a folder of the harness. The login
 * itself is never here: the CLI keeps it. The account, the organization, the plan and the state are
 * the last ones the CLI told, given again when it cannot be asked. Which profile is the default is
 * `CliProvider.profile`.
 * @class CliProfile
 * @extends Model
 * @category Providers
 */
@table(CLI_PROFILE_TABLE)
@model()
export class CliProfile extends Model {
  static readonly description = "One login of a CLI installed on this computer.";

  constructor(data?: ModelArg<CliProfile>) {
    super(data);
  }

  /** `<cli>.<profile>`, made by {@link cliProfileKey}. */
  @pk()
  id!: string;

  /** Id of the CLI. */
  @required()
  cli!: string;

  /** Id of the profile inside its CLI: the one of the routes, and the name of its folder. */
  @required()
  profile!: string;

  /** Name shown to people. */
  @required()
  name!: string;

  /** Account the CLI said it is signed in to. */
  @prop()
  account?: string;

  /** Organization of that account; with the account, it tells two equal logins. */
  @prop()
  organization?: string;

  /** Plan of that account. */
  @prop()
  plan?: string;

  /** Whether the CLI said it is signed in; absent while it was never asked. */
  @prop()
  signedIn?: boolean;

  /** Last-update timestamp in epoch milliseconds. */
  @required()
  @prop()
  updatedAt!: number;
}

/**
 * @description Primary key of a profile
 * @param {string} cli - id of the CLI.
 * @param {string} profile - id of the profile inside it.
 * @return {string} the key of its row.
 * @function cliProfileKey
 * @category Providers
 */
export function cliProfileKey(cli: string, profile: string): string {
  return `${cli}.${profile}`;
}
