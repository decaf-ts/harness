import { ModelService } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { ProviderNotFoundError } from "../../../shared/errors";
import type { CliProfileUpdateRequest, CliProfileView, CliStatus } from "../../shared/contracts";
import { CliProfile, cliProfileKey } from "../../shared/models/CliProfile";
import { CLI_TERMINAL_PROFILE } from "../../shared/models/CliProvider";
import type { CliService } from "../CliService";
import { notMade } from "../not-made";
import { cliSecretName } from "../secrets";

/** The part of a state that is kept with the profile. */
type LastState = Pick<CliStatus, "signedIn" | "account" | "organization" | "plan">;

/** The home folder of the harness, by the same rule as the core. */
function harnessHome(): string {
  const home = process.env["HARNESS__HOME"]?.trim() || "~/.decaf-harness";
  return resolve(home.replace(/^~(?=$|[\\/])/, () => homedir()));
}

/** The known fields only: a cleared text is stored empty, because an update skips an absent field. */
function lastState({ signedIn, account, organization, plan }: LastState): LastState {
  return {
    ...(typeof signedIn === "boolean" ? { signedIn } : {}),
    ...(account ? { account } : {}),
    ...(organization ? { organization } : {}),
    ...(plan ? { plan } : {}),
  };
}

/**
 * @description The logins of the CLIs
 * @summary `terminal` is the login the CLI has on this computer and needs no row to exist. Every
 * other profile has a folder under `<harness home>/cli/<cli>/`.
 * @class CliProfiles
 * @category Providers
 */
export class CliProfiles {
  /** Last version of the program of each CLI; not known after a restart until it is asked. */
  private readonly versions = new Map<string, string>();

  constructor(private readonly host: CliService) {}

  private repo(): ModelService<CliProfile> {
    return ModelService.forModel<CliProfile, ModelService<CliProfile>>(CliProfile);
  }

  /** The stored row; `undefined` for a `terminal` profile that was never asked. */
  private async stored(cli: string, profile: string, ...args: any[]): Promise<CliProfile | undefined> {
    try {
      return await this.repo().read(cliProfileKey(cli, profile), ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      if (profile === CLI_TERMINAL_PROFILE) return undefined;
      throw new ProviderNotFoundError(`There is no profile "${profile.slice(0, 64)}"`);
    }
  }

  /**
   * @description Where the login of a profile is
   * @param {string} cli - id of the CLI.
   * @param {string} profile - id of the profile.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<Object>} its folder and its login token; neither for `terminal`.
   * @throws {ProviderNotFoundError} (404) when there is no such profile.
   */
  async login(
    cli: string,
    profile: string,
    ...args: any[]
  ): Promise<{ folder?: string; token?: string }> {
    if (profile === CLI_TERMINAL_PROFILE) return {};
    // The folder has the id of the stored row, never a text of the request.
    const id = (await this.stored(cli, profile, ...args))!.profile;
    const { secrets } = this.host.deps;
    const name = cliSecretName(cli, id, "token");
    return {
      folder: join(harnessHome(), "cli", cli, id),
      ...((await secrets?.exists(name)) ? { token: await secrets?.retrieve(name) } : {}),
    };
  }

  /**
   * @description Complete a state with the last known one, and keep a new one
   * @summary A `stale` state takes from the last one what the program did not tell; any other
   * replaces it.
   * @param {string} cli - id of the CLI.
   * @param {string} profile - id of the profile.
   * @param {CliStatus} status - what the driver answered.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<CliStatus>} the whole state.
   */
  remember(
    cli: string,
    profile: string,
    status: CliStatus,
    ...args: any[]
  ): Promise<CliStatus> {
    // Two answers at once would both create the row.
    return this.host.alone(cliProfileKey(cli, profile), () =>
      this.rememberNow(cli, profile, status, ...args)
    );
  }

  /** {@link CliProfiles.remember}, alone on its profile. */
  private async rememberNow(
    cli: string,
    profile: string,
    status: CliStatus,
    ...args: any[]
  ): Promise<CliStatus> {
    const row = await this.stored(cli, profile, ...args);
    const last = row ? lastState(row) : {};
    if (status.version) this.versions.set(cli, status.version);
    const version = this.versions.get(cli);
    if (status.stale) return { ...(version ? { version } : {}), ...last, ...status };
    const state = lastState(status);
    if (row && JSON.stringify(last) === JSON.stringify(state)) return status;
    const next = new CliProfile({
      id: cliProfileKey(cli, profile),
      cli,
      profile,
      name: row?.name ?? profile,
      account: "",
      organization: "",
      plan: "",
      ...state,
      updatedAt: Date.now(),
    });
    await (row ? this.repo().update(next, ...args) : this.repo().create(next, ...args));
    return status;
  }

  /**
   * @description List the profiles of a CLI
   * @param {string} cli - id of the CLI.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<CliProfileView[]>} the profiles.
   * @throws {ProvidersError} (501) always, for now.
   */
  async list(cli: string, ...args: any[]): Promise<CliProfileView[]> {
    void args;
    this.host.known(cli);
    throw notMade("The list of profiles");
  }

  /**
   * @description Create a profile
   * @param {string} cli - id of the CLI.
   * @param {string} name - its name.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<CliProfileView>} the profile, with the command that signs in.
   * @throws {ProvidersError} (501) always, for now.
   */
  async create(cli: string, name: string, ...args: any[]): Promise<CliProfileView> {
    void [name, args];
    this.host.known(cli);
    throw notMade("A new profile");
  }

  /**
   * @description Change a profile
   * @param {string} cli - id of the CLI.
   * @param {string} profile - id of the profile.
   * @param {CliProfileUpdateRequest} request - the fields to change.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<CliProfileView>} the profile after it.
   * @throws {ProvidersError} (501) always, for now.
   */
  async update(
    cli: string,
    profile: string,
    request: CliProfileUpdateRequest,
    ...args: any[]
  ): Promise<CliProfileView> {
    void [profile, request, args];
    this.host.known(cli);
    throw notMade("The change of a profile");
  }

  /**
   * @description Remove a profile, with its folder and its secrets
   * @param {string} cli - id of the CLI.
   * @param {string} profile - id of the profile.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<void>} resolves when it is gone.
   * @throws {ProvidersError} (501) always, for now.
   */
  async remove(cli: string, profile: string, ...args: any[]): Promise<void> {
    void [profile, args];
    this.host.known(cli);
    throw notMade("The removal of a profile");
  }
}
