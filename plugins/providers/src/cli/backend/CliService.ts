import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { LlmCore } from "@decaf-ts/harness/llm";
import type {
  LlmSelectorLike,
  ProviderContributionLike,
  ProviderSecretStoreLike,
} from "../../shared/contracts";
import {
  ProviderConflictError,
  ProviderNotFoundError,
  ProvidersError,
  ProviderValidationError,
} from "../../shared/errors";
import {
  CustomProviderModel,
  providerModelRecords,
} from "../../shared/models/CustomProviderModel";
import type { CliStatus, CliSummary, CliUpdateRequest, CliView } from "../shared/contracts";
import { CliMcpServer } from "../shared/models/CliMcpServer";
import { CliProvider } from "../shared/models/CliProvider";
import { CliVariable } from "../shared/models/CliVariable";
import type { CliConfig } from "./CliDriver";
import { KNOWN_CLIS, type KnownCli } from "./drivers";
import { inheritedEnvironment, type CredentialNames } from "./environment";
import { findExecutable } from "./executable";
import { CliProcesses, type ProcessLog } from "./processes";
import { cliSecretName } from "./secrets";
import { CliConversations } from "./services/CliConversations";
import { CliModels } from "./services/CliModels";
import { CliProfiles } from "./services/CliProfiles";
import { CliQuota } from "./services/CliQuota";
import { cliChange } from "./settings";

/** Row name of the secrets of the settings, apart from the ones of a profile. */
const SETTINGS_SECRETS = "settings";

/**
 * @description What the bundle gives to {@link CliService}
 * @interface CliDependencies
 * @category Providers
 */
export interface CliDependencies {
  pluginId?: string;
  llm?: LlmSelectorLike & CredentialNames;
  /** The host's `@decaf-ts/harness/llm` module. */
  llmCore?: LlmCore;
  registerLlmProvider?: (contribution: ProviderContributionLike) => () => void;
  /** Encrypted store of the secret variables and the login tokens. */
  secrets?: ProviderSecretStoreLike;
  /** The CLIs to serve, {@link KNOWN_CLIS} by default. */
  clis?: readonly KnownCli[];
  /** Where the life of the processes is logged, the log of the service by default. */
  log?: ProcessLog;
  /** Global folder of the harness given by the host (`HARNESS__HOME`, choice or default). */
  harnessHome?: string;
}

/**
 * @description Raised when the program of a CLI is not on this computer
 * @class CliNotInstalledError
 * @extends ProvidersError
 * @category Providers
 */
export class CliNotInstalledError extends ProvidersError {
  constructor(label: string) {
    super(`${label} is not installed on this computer`, "CliNotInstalledError", 409);
  }
}

/**
 * @description Raised when the program of a CLI did not tell its login
 * @class CliUnansweredError
 * @extends ProvidersError
 * @category Providers
 */
export class CliUnansweredError extends ProvidersError {
  constructor(label: string) {
    super(`${label} did not tell whether it is signed in`, "CliUnansweredError", 503);
  }
}

/**
 * @description The entry of the CLIs installed on this computer
 * @summary Decaf service `harness-cli`. Every method receives which CLI and reads its row, its
 * profile and its driver. The row, the state and the settings are here; `models`, `quota`,
 * `conversations` and `profiles` are its other parts. It knows no program by name.
 * @class CliService
 * @extends Service
 * @category Providers
 */
@service("harness-cli")
export class CliService extends Service {
  /** The models: fetched, stored and offered. */
  readonly models = new CliModels(this);
  /** The quota of each login. */
  readonly quota = new CliQuota(this);
  /** The answers to the chat. */
  readonly conversations = new CliConversations(this);
  /** The logins. */
  readonly profiles = new CliProfiles(this);

  private dependencies: CliDependencies = {};
  private running?: CliProcesses;
  private writer?: ProcessLog;
  /** The write in progress of each row: the next one of the same row waits for it. */
  private readonly writes = new Map<string, Promise<unknown>>();
  /** The state being asked, by CLI, profile and version of the row. */
  private readonly asking = new Map<string, Promise<CliStatus>>();

  constructor() {
    super();
  }

  /** Where the life of the processes and the failures that are not answered are logged. */
  get journal(): ProcessLog {
    return this.writer ?? { info: () => undefined, warn: () => undefined };
  }

  /** What the bundle gave. */
  get deps(): CliDependencies {
    return this.dependencies;
  }

  /**
   * @description The only place that starts a process
   * @return {CliProcesses} the processes of the CLIs.
   * @throws {ProviderConflictError} (409) while the plugin is off.
   */
  get processes(): CliProcesses {
    if (!this.running) throw new ProviderConflictError("The CLIs are turned off");
    return this.running;
  }

  private repo(): ModelService<CliProvider> {
    return ModelService.forModel<CliProvider, ModelService<CliProvider>>(CliProvider);
  }

  /**
   * @description Take the dependencies and offer the models of the CLIs that are on
   * @summary Starts no process. A row that cannot be offered is logged and left out.
   * @param {CliDependencies} deps - the dependencies.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>}
   */
  async attach(deps: CliDependencies, ...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "attach", true)).for(this.attach);
    this.dependencies = deps;
    const writer: ProcessLog = deps.log ?? log;
    this.writer = writer;
    this.running = new CliProcesses(writer);
    this.conversations.watchArchive();
    for (const { driver } of this.clis()) {
      try {
        this.models.offer(await this.row(driver.id, ...args));
      } catch (error: unknown) {
        log.warn(`The models of the CLI "${driver.id}" are not offered: ${(error as Error).message}`);
      }
    }
    try {
      await this.models.restoreDefault();
    } catch (error: unknown) {
      log.warn(`The saved default model was not taken back: ${(error as Error).message}`);
    }
  }

  /**
   * @description Take the models out of the chat and end every process
   * @summary Called when the plugin is turned off and when the server stops. The rows stay.
   * @return {Promise<void>} resolves when no process is left.
   */
  async dispose(): Promise<void> {
    this.models.withdraw();
    this.quota.forget();
    const reason = "the plugin was turned off";
    // Closed first, so that nothing starts while the conversations end.
    const closed = this.running?.close(reason);
    await this.conversations.end(undefined, reason);
    await closed;
    this.running = undefined;
    this.dependencies = {};
  }

  private clis(): readonly KnownCli[] {
    return this.dependencies.clis ?? KNOWN_CLIS;
  }

  /**
   * @description The driver and the name of a CLI
   * @param {string} cli - id of the CLI.
   * @return {KnownCli} the CLI.
   * @throws {ProviderNotFoundError} (404) when the harness does not know it.
   */
  known(cli: string): KnownCli {
    const known = this.clis().find(({ driver }) => driver.id === cli);
    if (!known) throw new ProviderNotFoundError(`There is no CLI "${String(cli).slice(0, 64)}"`);
    return known;
  }

  /**
   * @description List the CLIs the harness knows
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<CliSummary[]>} each one, with its program and its login.
   */
  async list(...args: MaybeContextualArg<any>): Promise<CliSummary[]> {
    return Promise.all(
      this.clis().map(async ({ driver }) => this.summary(await this.row(driver.id, ...args), ...args))
    );
  }

  /**
   * @description Read one CLI
   * @param {string} cli - id of the CLI.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<CliView>} its configuration, state and models, without the value of a secret.
   * @throws {ProviderNotFoundError} (404) when the harness does not know it.
   */
  async get(cli: string, ...args: MaybeContextualArg<any>): Promise<CliView> {
    this.known(cli);
    const row = await this.row(cli, ...args);
    return {
      ...(await this.summary(row, ...args)),
      command: row.command,
      way: row.way,
      isolated: row.isolated,
      timeLimit: row.timeLimit,
      profile: row.profile,
      mcpServers: row.mcpServers.map(({ name, command, url, enabled }) => ({
        name,
        ...(command ? { command: [...command] } : {}),
        ...(url ? { url } : {}),
        enabled,
      })),
      environment: row.environment.map(({ name, value, secret }) => ({
        name,
        ...(secret ? {} : { value: value ?? "" }),
        secret,
      })),
      models: providerModelRecords(row.models),
    };
  }

  /**
   * @description Change the settings of a CLI
   * @summary Everything is checked before anything is stored. The first time the CLI is on without
   * models, they are fetched; when that fails the CLI stays on, and the log says why. Turned on, a
   * saved default model of it is selected again. Turned off, its models leave the chat and its
   * processes end before the answer.
   * @param {string} cli - id of the CLI.
   * @param {CliUpdateRequest} request - the fields to change.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<CliView>} the CLI after it.
   * @throws {ProviderNotFoundError} (404) when the harness does not know it.
   * @throws {ProviderValidationError} (400) for a bad value, or a command that cannot run.
   * @throws {ProviderConflictError} (409) when a provider of the user has the id of its models.
   */
  async update(
    cli: string,
    request: CliUpdateRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<CliView> {
    const { log } = (await this.logCtx(args, "update", true)).for(this.update);
    this.known(cli);
    const row = await this.alone(cli, async () => {
      const current = await this.row(cli, ...args);
      const { fields, secrets, dropped } = cliChange(request, current);
      if (fields.on && !current.on) this.models.requireFree(cli);
      const environment = fields.environment ?? current.environment;
      if (fields.command && !this.program(cli, fields.command, environment)) {
        throw new ProviderValidationError(
          "The command is not a file that can run: give an absolute path, or a name on PATH"
        );
      }
      if (secrets.size && !this.dependencies.secrets) {
        throw new ProviderConflictError("The encrypted store is not available");
      }
      const saved = await this.write(current, fields, ...args);
      // The row now names these variables; a failed row write leaves no orphaned secret.
      for (const [name, value] of secrets) {
        await this.dependencies.secrets?.store(cliSecretName(cli, SETTINGS_SECRETS, name), value);
      }
      for (const name of dropped) {
        await this.dependencies.secrets?.delete(cliSecretName(cli, SETTINGS_SECRETS, name));
      }
      return saved;
    });
    log.info(`Changed the CLI "${cli}"`, { fields: Object.keys(request).sort(), on: row.on });
    if (request.on === false) await this.end(cli, "the CLI was turned off");
    if (request.on && !row.models.length) {
      try {
        const view = await this.models.fetch(cli, ...args);
        if (view.reason === "renewal") {
          log.warn(`The models of the CLI "${cli}" were not fetched: its login expired and has to be renewed`);
        }
      } catch (error: unknown) {
        log.warn(`The models of the CLI "${cli}" were not fetched: ${(error as Error).message}`);
      }
    }
    if (request.on) {
      try {
        await this.models.restoreDefault();
      } catch (error: unknown) {
        log.warn(`The saved default model was not taken back: ${(error as Error).message}`);
      }
    }
    return this.get(cli, ...args);
  }

  /**
   * @description Read the row of a CLI
   * @param {string} cli - id of the CLI.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<CliProvider>} the stored row, or one with the default values.
   */
  async row(cli: string, ...args: MaybeContextualArg<any>): Promise<CliProvider> {
    let row: CliProvider;
    try {
      row = await this.repo().read(cli, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      return new CliProvider({ id: cli, updatedAt: 0 });
    }
    // The adapter gives plain records.
    row.mcpServers = (row.mcpServers ?? []).map((entry) => new CliMcpServer(entry));
    row.environment = (row.environment ?? []).map((entry) => new CliVariable(entry));
    row.models = providerModelRecords(row.models).map((entry) => new CustomProviderModel(entry));
    return row;
  }

  /**
   * @description Write part of the row of a CLI
   * @summary For the other parts of the CLIs. The writes of one CLI wait for each other, and the
   * offer in the chat follows each one.
   * @param {string} cli - id of the CLI.
   * @param {Function} change - gives the fields to write, from the row as it is then.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<CliProvider>} the row after it.
   */
  save(
    cli: string,
    change: (row: CliProvider) => Partial<CliProvider>,
    ...args: MaybeContextualArg<any>
  ): Promise<CliProvider> {
    return this.alone(cli, async () => {
      const current = await this.row(cli, ...args);
      return this.write(current, change(current), ...args);
    });
  }

  /**
   * @description How to run a CLI
   * @param {string} cli - id of the CLI.
   * @param {string} [profile] - id of the profile, the default one when absent.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<CliConfig>} what its driver needs. It holds secrets: never log or answer it.
   * @throws {CliNotInstalledError} (409) when the program is not found.
   * @throws {ProviderNotFoundError} (404) for an unknown CLI or profile.
   * @throws {ProviderConflictError} (409) when a secret variable lost its value.
   */
  async config(
    cli: string,
    profile?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CliConfig> {
    const { label } = this.known(cli);
    const { processes } = this;
    const row = await this.row(cli, ...args);
    const id = profile ?? row.profile;
    const login = await this.profiles.login(cli, id, ...args);
    const command = this.program(cli, row.command, row.environment);
    if (!command) throw new CliNotInstalledError(label);
    const variables: Record<string, string> = {};
    for (const { name, value, secret } of row.environment) {
      variables[name] = secret ? await this.secret(cli, name) : (value ?? "");
    }
    return {
      command,
      inherited: inheritedEnvironment(process.env, this.dependencies.llm),
      variables,
      profile: id,
      ...login,
      isolated: row.isolated,
      mcpServers: row.mcpServers.filter(({ enabled }) => enabled),
      timeLimitMs: row.timeLimit * 60_000,
      processes,
    };
  }

  /**
   * @description The state of the program and of a login
   * @summary Two calls at once share one answer. The program is asked also while the CLI is off, as
   * the settings show whether it can be turned on; what is asked ends before the answer.
   * @param {string} cli - id of the CLI.
   * @param {string} [profile] - id of the profile, the default one when absent.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<CliStatus>} the state, completed with the last known one when `stale`.
   * @throws {ProviderNotFoundError} (404) for an unknown CLI or profile.
   */
  async status(
    cli: string,
    profile?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CliStatus> {
    const row = await this.row(cli, ...args);
    const id = profile ?? row.profile;
    const key = JSON.stringify([cli, id, row.updatedAt]);
    const asked = this.asking.get(key);
    if (asked) return asked;
    const answer = this.ask(cli, id, ...args).finally(() => this.asking.delete(key));
    this.asking.set(key, answer);
    return answer;
  }

  /**
   * @description How to run a CLI that can be asked something
   * @param {string} cli - id of the CLI.
   * @param {string} [profile] - id of the profile, the default one when absent.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<Object>} the `config` for the driver and the `status`. When the status is
   * `stale`, start nothing: the login waits for a conversation to renew it.
   * @throws {CliUnansweredError} (503) when the program did not tell its login.
   * @throws {ProviderConflictError} (409) when it is not installed or not signed in.
   */
  async ready(
    cli: string,
    profile?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ config: CliConfig; status: CliStatus }> {
    const config = await this.config(cli, profile, ...args);
    const status = await this.status(cli, config.profile, ...args);
    if (status.reason === "unanswered") {
      throw new CliUnansweredError(this.known(cli).label);
    }
    if (!status.signedIn) {
      throw new ProviderConflictError(`${this.known(cli).label} is not signed in`);
    }
    return { config, status };
  }

  /**
   * @description Run the writes of one row one after the other
   * @template T What the work gives.
   * @param {string} key - key of the row.
   * @param {Function} work - reads and writes it. It must not wait for another write of the same row.
   * @return {Promise<T>} what the work gave.
   */
  alone<T>(key: string, work: () => Promise<T>): Promise<T> {
    const result = (this.writes.get(key) ?? Promise.resolve()).then(work);
    this.writes.set(
      key,
      result.catch(() => undefined)
    );
    return result;
  }

  private async ask(
    cli: string,
    profile: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CliStatus> {
    const { log } = (await this.logCtx(args, "status", true)).for(this.status);
    let status: CliStatus;
    try {
      status = await this.known(cli).driver.status(await this.config(cli, profile, ...args));
    } catch (error: unknown) {
      if (error instanceof CliNotInstalledError) return { installed: false };
      if (error instanceof NotFoundError) throw error;
      log.warn(`The state of the CLI "${cli}" is not known: ${(error as Error).message}`);
      status = { installed: true, stale: true, reason: "unanswered" };
    }
    return this.profiles.remember(cli, profile, status, ...args);
  }

  private async summary(row: CliProvider, ...args: MaybeContextualArg<any>): Promise<CliSummary> {
    const { organization, ...status } = await this.status(row.id, row.profile, ...args);
    void organization;
    return {
      ...status,
      id: row.id,
      label: this.known(row.id).label,
      signedIn: status.signedIn ?? false,
      on: row.on,
    };
  }

  /** The program of a CLI, searched with the variables of the user, one of which may be `PATH`. */
  private program(cli: string, command: string, environment: CliVariable[]): string | undefined {
    const plain = environment.flatMap(({ name, value }) => (value ? [[name, value]] : []));
    return findExecutable(command || this.known(cli).driver.command, {
      ...process.env,
      ...Object.fromEntries(plain),
    });
  }

  private async secret(cli: string, variable: string): Promise<string> {
    const { secrets } = this.dependencies;
    const name = cliSecretName(cli, SETTINGS_SECRETS, variable);
    if (!secrets || !(await secrets.exists(name))) {
      throw new ProviderConflictError(`The secret variable "${variable}" has no value: enter it again`);
    }
    return secrets.retrieve(name);
  }

  private async write(
    current: CliProvider,
    fields: Partial<CliProvider>,
    ...args: MaybeContextualArg<any>
  ): Promise<CliProvider> {
    const next = new CliProvider({ ...current, ...fields, updatedAt: Date.now() });
    await (current.updatedAt ? this.repo().update(next, ...args) : this.repo().create(next, ...args));
    const saved = await this.row(current.id, ...args);
    this.models.offer(saved);
    return saved;
  }

  private async end(cli: string, reason: string): Promise<void> {
    await this.conversations.end(cli, reason);
    await this.processes.endAll({ cli }, reason);
  }

}
