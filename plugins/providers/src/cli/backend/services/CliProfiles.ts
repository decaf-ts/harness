import { ModelService } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { randomBytes } from "node:crypto";
import { chmod, mkdir, realpath, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  ProviderConflictError,
  ProviderNotFoundError,
  ProvidersError,
  ProviderValidationError,
} from "../../../shared/errors";
import type { CliProfileUpdateRequest, CliProfileView, CliStatus } from "../../shared/contracts";
import { CliProfile, cliProfileKey } from "../../shared/models/CliProfile";
import { CLI_TERMINAL_PROFILE } from "../../shared/models/CliProvider";
import { CliSession, cliSessionKey } from "../../shared/models/CliSession";
import type { CliService } from "../CliService";
import { cliSecretName } from "../secrets";

/** Longest name of a profile. */
const MAX_NAME = 64;
/** A login token: printable characters without a space. */
const TOKEN = /^[\x21-\x7e]{1,4096}$/;
/** The fields a change of a profile may have. */
const FIELDS = ["name", "isDefault", "token"];

/**
 * @description The profile one message runs on
 * @interface CliProfileUse
 * @category Providers
 */
export interface CliProfileUse {
  /** Id of the profile. */
  profile: string;
  /** Account the profile is signed in to now, when the CLI tells it. */
  account?: string;
  /** Organization of the current login, when the CLI tells it. */
  organization?: string;
  /**
   * The session of the CLI to resume. Absent for a new conversation and for one whose profile was
   * removed: the CLI then needs the earlier conversation.
   */
  session?: CliSession;
  /** Says the message ended: until then the profile cannot be removed. */
  release(): void;
}

/** The part of a state that is kept with the profile. */
type LastState = Pick<CliStatus, "signedIn" | "account" | "organization" | "plan">;

/** The name as it is kept. A name is only shown: it is never part of a path. */
function profileName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > MAX_NAME || /^\.+$/.test(name) || /\p{Cc}/u.test(name)) {
    throw new ProviderValidationError(`Give the profile a name of 1 to ${MAX_NAME} characters`);
  }
  return name;
}

/** `terminal` first, then the others as they were created, which their ids follow. */
function profileIds(rows: CliProfile[]): string[] {
  return [
    CLI_TERMINAL_PROFILE,
    ...rows.map(({ profile }) => profile).filter((id) => id !== CLI_TERMINAL_PROFILE),
  ];
}

/** The name of a profile; `terminal` needs no row to have one. */
function nameOf(rows: CliProfile[], profile: string): string {
  return rows.find((row) => row.profile === profile)?.name ?? profile;
}

/**
 * Creation order of generated profile ids: the base36 stamp grows in length, so the shorter id is
 * older, and equal lengths sort by code point.
 */
function byCreation(one: CliProfile, other: CliProfile): number {
  if (one.profile.length !== other.profile.length) {
    return one.profile.length - other.profile.length;
  }
  return one.profile < other.profile ? -1 : one.profile > other.profile ? 1 : 0;
}

/** Same account and organization. A login token tells neither, so it repeats no other. */
function sameLogin(one: LastState, other: LastState): boolean {
  return (
    !!one.account &&
    !!one.organization &&
    one.account === other.account &&
    one.organization === other.organization
  );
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
 * other profile has a folder under `<harness home>/cli/<cli>/`, named by its id, which the CLI
 * signs in to and renews by itself: the harness never reads, copies or links the login. A profile
 * whose login is the one of an earlier profile is repeated, and answers no conversation.
 * @class CliProfiles
 * @category Providers
 */
export class CliProfiles {
  /** Last version of the program of each CLI; not known after a restart until it is asked. */
  private readonly versions = new Map<string, string>();
  /** Messages in progress on each profile, by the key of its row. */
  private readonly held = new Map<string, number>();
  /** Time part of the last id made, so that two ids never have the same one. */
  private stamp = 0;

  constructor(private readonly host: CliService) {}

  /** The harness home given by the host; the profile folders live under it. */
  private harnessHome(): string {
    const home = this.host.deps.harnessHome;
    if (typeof home !== "string" || !home.trim()) {
      throw new ProviderConflictError(
        "The harness home is not configured for the CLI profiles"
      );
    }
    return resolve(home.trim());
  }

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
      folder: this.folder(cli, id),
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
   * @summary Each login is asked its state; one that cannot be asked gives the last known one.
   * @param {string} cli - id of the CLI.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<CliProfileView[]>} `terminal` first, then the others as they were created.
   * @throws {ProviderNotFoundError} (404) when the harness does not know the CLI.
   */
  async list(cli: string, ...args: any[]): Promise<CliProfileView[]> {
    this.host.known(cli);
    // Independent reads: both start before either answers.
    const [{ profile: chosen }, rows] = await Promise.all([
      this.host.row(cli, ...args),
      this.rows(cli, ...args),
    ]);
    const ids = profileIds(rows);
    const states = await Promise.all(ids.map((id) => this.host.status(cli, id, ...args)));
    return ids.map((id, index) => {
      const { signedIn, account, plan, stale, reason, signInCommand } = states[index];
      const repeated = states
        .slice(0, index)
        .some((earlier) => earlier.signedIn && sameLogin(earlier, states[index]));
      return {
        id,
        name: nameOf(rows, id),
        signedIn: signedIn ?? false,
        isDefault: id === chosen,
        ...(account ? { account } : {}),
        ...(plan ? { plan } : {}),
        ...(stale ? { stale } : {}),
        ...(reason ? { reason } : {}),
        ...(signInCommand ? { signInCommand } : {}),
        ...(repeated ? { repeated } : {}),
      };
    });
  }

  /**
   * @description Create a profile and its folder, readable only by the user
   * @summary The harness signs in to nothing: the answer has the command the user runs.
   * @param {string} cli - id of the CLI.
   * @param {string} name - its name.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<CliProfileView>} the profile, with the command that signs in when the CLI is
   * installed.
   * @throws {ProviderNotFoundError} (404) when the harness does not know the CLI.
   * @throws {ProviderValidationError} (400) for a name that cannot be one.
   * @throws {ProviderConflictError} (409) when another profile has the name.
   */
  async create(cli: string, name: string, ...args: any[]): Promise<CliProfileView> {
    this.host.known(cli);
    const shown = profileName(name);
    const id = await this.locked(cli, async () => {
      this.requireFreeName(await this.rows(cli, ...args), shown);
      this.stamp = Math.max(Date.now(), this.stamp + 1);
      const profile = `p${this.stamp.toString(36)}${randomBytes(3).toString("hex")}`;
      const folder = this.folder(cli, profile);
      await mkdir(folder, { recursive: true, mode: 0o700 });
      // The mask of the process may have taken permissions of the user away.
      await chmod(folder, 0o700);
      await this.repo().create(
        new CliProfile({
          id: cliProfileKey(cli, profile),
          cli,
          profile,
          name: shown,
          updatedAt: Date.now(),
        }),
        ...args
      );
      return profile;
    });
    return this.view(cli, id, ...args);
  }

  /**
   * @description Change a profile
   * @summary Everything is checked before anything is stored. `isDefault` makes it the profile of
   * the new conversations; the started ones keep theirs. `token` goes to the encrypted store and is
   * never answered.
   * @param {string} cli - id of the CLI.
   * @param {string} profile - id of the profile.
   * @param {CliProfileUpdateRequest} request - the fields to change.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<CliProfileView>} the profile after it.
   * @throws {ProviderNotFoundError} (404) for an unknown CLI or profile.
   * @throws {ProviderValidationError} (400) for a bad value, a token for `terminal`, or taking the
   * default away without giving it to another profile.
   * @throws {ProviderConflictError} (409) when another profile has the name, or without the
   * encrypted store for a token.
   */
  async update(
    cli: string,
    profile: string,
    request: CliProfileUpdateRequest,
    ...args: any[]
  ): Promise<CliProfileView> {
    this.host.known(cli);
    if (
      !request ||
      typeof request !== "object" ||
      Object.keys(request).some((field) => !FIELDS.includes(field)) ||
      (request.isDefault !== undefined && typeof request.isDefault !== "boolean")
    ) {
      throw new ProviderValidationError(`A profile changes its ${FIELDS.join(", ")} only`);
    }
    const name = request.name === undefined ? undefined : profileName(request.name);
    const token = typeof request.token === "string" ? request.token.trim() : undefined;
    if (request.token !== undefined && !TOKEN.test(token ?? "")) {
      throw new ProviderValidationError("The login token is not one");
    }
    await this.locked(cli, async () => {
      await this.stored(cli, profile, ...args);
      if (token && profile === CLI_TERMINAL_PROFILE) {
        throw new ProviderValidationError("The login of this computer takes no token");
      }
      if (name !== undefined) {
        this.requireFreeName(await this.rows(cli, ...args), name, profile);
      }
      if (request.isDefault === false && (await this.host.row(cli, ...args)).profile === profile) {
        throw new ProviderValidationError("Make another profile the default one instead");
      }
      if (token) {
        const { secrets } = this.host.deps;
        if (!secrets) throw new ProviderConflictError("The encrypted store is not available");
        await secrets.store(cliSecretName(cli, profile, "token"), token);
      }
      if (name !== undefined) await this.rename(cli, profile, name, ...args);
      if (request.isDefault) await this.host.save(cli, () => ({ profile }), ...args);
    });
    return this.view(cli, profile, ...args);
  }

  /**
   * @description Remove a profile, with its folder and its secrets
   * @summary The conversations that used it go on with the default one, and the processes kept open
   * on it end first. The folder is removed only when its real path is the one the harness made.
   * @param {string} cli - id of the CLI.
   * @param {string} profile - id of the profile.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<void>} resolves when it is gone.
   * @throws {ProviderNotFoundError} (404) for an unknown CLI or profile.
   * @throws {ProviderConflictError} (409) for `terminal`, the default profile, one with a message in
   * progress, and a folder that is somewhere else.
   * @throws {ProvidersError} (500) when the folder cannot be removed; the profile stays.
   */
  async remove(cli: string, profile: string, ...args: any[]): Promise<void> {
    this.host.known(cli);
    const key = cliProfileKey(cli, profile);
    await this.locked(cli, () =>
      // Also alone on the row, so that a state that arrives now does not write it back.
      this.host.alone(key, async () => {
        if (profile === CLI_TERMINAL_PROFILE) {
          throw new ProviderConflictError("The login of this computer cannot be removed");
        }
        const row = (await this.stored(cli, profile, ...args))!;
        if ((await this.host.row(cli, ...args)).profile === profile) {
          throw new ProviderConflictError("The default profile cannot be removed");
        }
        if (this.held.has(key)) {
          throw new ProviderConflictError("The profile is answering a conversation");
        }
        // None stays running in a folder that is gone.
        await this.host.conversations.closeProfile(cli, profile);
        await this.removeFolder(cli, row.profile);
        const { secrets } = this.host.deps;
        const token = cliSecretName(cli, row.profile, "token");
        if (await secrets?.exists(token)) await secrets?.delete(token);
        await this.repo().delete(row.id, ...args);
      })
    );
  }

  /**
   * @description Choose the profile of one message, and keep it until the message ends
   * @summary A conversation keeps the profile it started with. A new one, one whose profile was
   * removed and a request without a conversation get the default one. A message never goes to
   * another login than the chosen one: a profile that is signed out or repeated fails here, before
   * the CLI is started for the conversation. Call `release` when the message ends, however it ends.
   * @param {string} cli - id of the CLI.
   * @param {string} [conversation] - id of the conversation of the harness.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<CliProfileUse>} the profile, the session to resume and `release`.
   * @throws {ProviderNotFoundError} (404) when the harness does not know the CLI.
   * @throws {ProviderConflictError} (409) when the profile is signed out or repeated, with its name.
   */
  async use(cli: string, conversation?: string, ...args: any[]): Promise<CliProfileUse> {
    const { label } = this.host.known(cli);
    const { rows, ...chosen } = await this.locked(cli, async () => {
      const session = conversation ? await this.session(cli, conversation, ...args) : undefined;
      const rows = await this.rows(cli, ...args);
      const kept = session && profileIds(rows).includes(session.profile) ? session : undefined;
      const profile = kept?.profile ?? (await this.host.row(cli, ...args)).profile;
      const release = this.hold(cliProfileKey(cli, profile));
      return { rows, profile, release, ...(kept ? { session: kept } : {}) };
    });
    try {
      const status = await this.requireUsable(cli, label, chosen.profile, rows, ...args);
      return {
        ...chosen,
        ...(status.account ? { account: status.account } : {}),
        ...(status.organization ? { organization: status.organization } : {}),
      };
    } catch (error: unknown) {
      chosen.release();
      throw error;
    }
  }

  /**
   * Refuses a signed-out profile and a repeated one. The chosen profile and the earlier ones are
   * asked now, so a sign-out after the last stored row is seen.
   * ponytail: one state question per profile for each message; keep a short cache if it shows in
   * the time.
   */
  private async requireUsable(
    cli: string,
    label: string,
    profile: string,
    rows: CliProfile[],
    ...args: any[]
  ): Promise<CliStatus> {
    const named = `${label}: the profile "${nameOf(rows, profile)}"`;
    const status = await this.host.status(cli, profile, ...args);
    if (status.signedIn === false) {
      throw new ProviderConflictError(`${named} is signed out. Sign in to it again`);
    }
    const ids = profileIds(rows);
    for (const id of ids.slice(0, ids.indexOf(profile))) {
      const earlier = await this.host.status(cli, id, ...args);
      if (earlier.signedIn && sameLogin(earlier, status)) {
        throw new ProviderConflictError(
          `${named} has the same login as "${nameOf(rows, id)}" and is not used`
        );
      }
    }
    return status;
  }

  private async view(cli: string, profile: string, ...args: any[]): Promise<CliProfileView> {
    return (await this.list(cli, ...args)).find(({ id }) => id === profile)!;
  }

  /** The rows of a CLI, in creation order. */
  private async rows(cli: string, ...args: any[]): Promise<CliProfile[]> {
    const rows = (await this.repo().select().execute(...args)) as CliProfile[];
    return rows.filter((row) => row.cli === cli).sort(byCreation);
  }

  private async session(
    cli: string,
    conversation: string,
    ...args: any[]
  ): Promise<CliSession | undefined> {
    try {
      return await ModelService.forModel<CliSession, ModelService<CliSession>>(CliSession).read(
        cliSessionKey(cli, conversation),
        ...args
      );
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      return undefined;
    }
  }

  private requireFreeName(rows: CliProfile[], name: string, own?: string): void {
    const taken = profileIds(rows).some(
      (id) => id !== own && nameOf(rows, id).toLowerCase() === name.toLowerCase()
    );
    if (taken) throw new ProviderConflictError(`There is already a profile "${name}"`);
  }

  private rename(cli: string, profile: string, name: string, ...args: any[]): Promise<void> {
    const id = cliProfileKey(cli, profile);
    return this.host.alone(id, async () => {
      const row = await this.stored(cli, profile, ...args);
      const next = new CliProfile({ ...row, id, cli, profile, name, updatedAt: Date.now() });
      await (row ? this.repo().update(next, ...args) : this.repo().create(next, ...args));
    });
  }

  /** Runs what creates, changes, chooses or removes a profile of a CLI, one at a time. */
  private locked<T>(cli: string, work: () => Promise<T>): Promise<T> {
    return this.host.alone(`profiles:${cli}`, work);
  }

  /** Counts a message in progress; what it returns takes it back, once. */
  private hold(key: string): () => void {
    this.held.set(key, (this.held.get(key) ?? 0) + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const left = this.held.get(key)! - 1;
      if (left) this.held.set(key, left);
      else this.held.delete(key);
    };
  }

  private folder(cli: string, profile: string): string {
    return join(this.harnessHome(), "cli", cli, profile);
  }

  /**
   * Removes the folder of a profile after its real path is checked: a link put in its place, to any
   * other folder, removes nothing.
   */
  private async removeFolder(cli: string, profile: string): Promise<void> {
    const folder = this.folder(cli, profile);
    try {
      const real = await realpath(folder);
      if (real !== join(await realpath(join(folder, "..")), profile)) {
        throw new ProviderConflictError(
          "The folder of the profile is not where the harness made it: check it and remove it by hand"
        );
      }
      await rm(real, { recursive: true, force: true });
    } catch (error: unknown) {
      if (error instanceof ProviderConflictError) throw error;
      const { code } = error as NodeJS.ErrnoException;
      if (code !== "ENOENT") {
        throw new ProvidersError(`The folder of the profile could not be removed: ${code}`);
      }
    }
  }
}
