import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { ConflictError, NotFoundError } from "@decaf-ts/db-decorators";
import {
  SLACK_CHANNEL_MAX_LENGTH,
  SLACK_SECRET_NAME,
  SLACK_SETTINGS_ID,
  SlackSettings,
} from "../../shared/models/SlackSettings.js";
import {
  SLACK_TEST_MESSAGE,
  classifySlackFailure,
  slackSentState,
} from "../../shared/slack.js";
import { SlackError } from "../../shared/errors.js";
import {
  defaultSlackClient,
  type SlackClientFactory,
} from "./slack-client.js";

/** Encrypted secret store the plugin uses for the Slack app key. */
export interface SlackSecretStoreLike {
  store(name: string, value: string): Promise<void>;
  retrieve(name: string): Promise<string>;
  exists(name: string): Promise<boolean>;
  delete(name: string): Promise<void>;
}

/** Reference token of a stored secret, as the providers plugin writes one. */
export function slackCredentialToken(name: string = SLACK_SECRET_NAME): string {
  return `\${credential:${name}}`;
}

/** Whether a value is a stored-secret reference and not key material. */
export function isSlackCredentialToken(value: unknown): boolean {
  return typeof value === "string" && /^\$\{credential:[^}\s]+\}$/.test(value.trim());
}

const SWITCHES = ["enabled", "waits", "done", "failed", "notify"] as const;
const MAX_CREDENTIAL_LENGTH = 500;

function invalid(message: string): SlackError {
  return new SlackError(message, "SlackValidationError", 400);
}

/** A stored row as it is read; the constructor fills a field an older row lacks. */
function rowOf(data: SlackSettings): SlackSettings {
  return new SlackSettings(data);
}

/**
 * @description Reads and writes the settings row of the slack plugin
 * @summary Backed by the `SlackSettings` singleton row (`id` `"slack"`).
 * `update` validates a patch, tests the connection when the key or the channel
 * is new, and moves a raw app key to the encrypted secret store: the row keeps
 * only the `${credential:NAME}` reference, and no answer of the service carries
 * key material. Registered as `harness-slack-settings`.
 * @class SlackSettingsService
 * @extends Service
 * @category Plugins
 */
@service("harness-slack-settings")
export class SlackSettingsService extends Service {
  private persistence?: ModelService<SlackSettings>;
  private secrets?: SlackSecretStoreLike;
  private clientFactory: SlackClientFactory = defaultSlackClient;
  /** Saves and state writes run one at a time, so a key never ends beside the channel of another save. */
  private writes: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description Binds the encrypted secret store
   * @summary Called once by the plugin bundle; without a store a raw key is
   * refused with a clear message instead of being kept in clear text.
   * @param {SlackSecretStoreLike | undefined} secrets - the store, when the server wired one.
   * @return {void}
   */
  attachSecrets(secrets: SlackSecretStoreLike | undefined): void {
    this.secrets = secrets;
  }

  /**
   * @description Binds the Slack client builder
   * @summary Called by the bundle with the default client; tests give a client
   * of their own so no message reaches the real Slack.
   * @param {SlackClientFactory | undefined} factory - the builder, or `undefined` for the default one.
   * @return {void}
   */
  attachClient(factory: SlackClientFactory | undefined): void {
    this.clientFactory = factory ?? defaultSlackClient;
  }

  /**
   * @description Reads the settings, creating the row when absent
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SlackSettings>} the settings row; the reference of the key, never the key.
   */
  async get(...args: MaybeContextualArg<any>): Promise<SlackSettings> {
    const { ctxArgs } = (await this.logCtx(args, "get", true)).for(this.get);
    try {
      return rowOf(await this.repo().read(SLACK_SETTINGS_ID, ...ctxArgs));
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      try {
        return rowOf(await this.repo().create(new SlackSettings(), ...ctxArgs));
      } catch (failure: unknown) {
        // Another first read may have created the row.
        if (!(failure instanceof ConflictError)) throw failure;
        return rowOf(await this.repo().read(SLACK_SETTINGS_ID, ...ctxArgs));
      }
    }
  }

  /**
   * @description Validates and saves a settings patch
   * @summary With a key and a channel, when the key or the channel is new,
   * the save first posts `This channel hears the harness now.`; when Slack
   * refuses it the call throws `400` with the reason in words and stores
   * nothing, the old key included. A raw `credential` value is stored in the
   * encrypted secret store under {@link SLACK_SECRET_NAME} and replaced by its
   * reference; clearing it deletes the secret. `state` is written by the service
   * and ignored here.
   * @param {unknown} patch - fields to change.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SlackSettings>} settings after the change.
   * @throws {SlackError} (400) a refused value or a refused test message.
   */
  update(patch: unknown, ...args: MaybeContextualArg<any>): Promise<SlackSettings> {
    const run = this.writes.then(() => this.save(patch, ...args));
    this.writes = run.catch(() => undefined);
    return run;
  }

  /**
   * @description Stores the last answer of Slack in the row
   * @summary Written by the notices service after a send; never validated and
   * never part of a save's input.
   * @param {string} state - `Sent, <hour>` or the reason of the last failure.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves when the row is stored.
   */
  recordState(state: string, ...args: MaybeContextualArg<any>): Promise<void> {
    const run = this.writes.then(() => this.writeState(state, ...args));
    this.writes = run.catch(() => undefined);
    return run;
  }

  /**
   * @description Resolves the Slack app key of the settings
   * @summary Follows the reference stored on the row into the encrypted secret
   * store. The key is handed to the Slack client only and is never logged,
   * returned or echoed. Only the reference of the plugin's own secret is
   * followed.
   * @param {SlackSettings} settings - the settings row.
   * @return {Promise<string | undefined>} the key, or `undefined` when none is stored.
   */
  async resolveKey(settings: SlackSettings): Promise<string | undefined> {
    const reference = settings.credential.trim();
    // A row that names the secret of another owner gets no key.
    if (reference !== slackCredentialToken() || !this.secrets) return undefined;
    try {
      if (!(await this.secrets.exists(SLACK_SECRET_NAME))) return undefined;
      const key = await this.secrets.retrieve(SLACK_SECRET_NAME);
      return key || undefined;
    } catch {
      // A store that cannot answer leaves the notice unsent; the state says why.
      return undefined;
    }
  }

  private async writeState(state: string, ...args: MaybeContextualArg<any>): Promise<void> {
    const { ctxArgs } = (await this.logCtx(args, "recordState", true)).for(this.writeState);
    const current = await this.get(...ctxArgs);
    if (current.state === state) return;
    await this.repo().update(new SlackSettings({ ...(current as unknown as Record<string, unknown>), state }), ...ctxArgs);
  }

  private async save(patch: unknown, ...args: MaybeContextualArg<any>): Promise<SlackSettings> {
    const { log, ctxArgs } = (await this.logCtx(args, "update", true)).for(this.save);
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      throw invalid("A settings update requires an object body");
    }
    const validated = this.validatePatch(patch as Record<string, unknown>);
    const current = await this.get(...ctxArgs);
    const wantedCredential = String(validated.credential ?? current.credential);
    if (
      isSlackCredentialToken(wantedCredential) &&
      wantedCredential !== current.credential &&
      wantedCredential !== slackCredentialToken()
    ) {
      throw invalid("credential takes a key, not a reference to another secret");
    }
    const keyChanged = wantedCredential !== current.credential;
    const channelChanged =
      validated.channel !== undefined && String(validated.channel) !== current.channel;
    const rawKey =
      wantedCredential && !isSlackCredentialToken(wantedCredential)
        ? wantedCredential
        : undefined;
    const nextChannel = String(validated.channel ?? current.channel);
    let state = current.state;
    if (nextChannel && wantedCredential && (keyChanged || channelChanged)) {
      const key = rawKey ?? (await this.resolveKey(current));
      if (!key) {
        throw invalid("The key of the app is not stored; type it again");
      }
      await this.sendTest(key, nextChannel);
      state = slackSentState(Date.now());
    }
    let storedCredential = current.credential;
    let previousSecret: string | undefined;
    let storedNewSecret = false;
    if (keyChanged) {
      if (!wantedCredential) {
        storedCredential = "";
      } else if (rawKey) {
        if (!this.secrets) {
          throw invalid(
            "The credential store is not available on this server: the Slack key cannot be stored"
          );
        }
        if (/\s/.test(rawKey)) {
          throw invalid("credential must be a single token without white space");
        }
        previousSecret = await this.readSecret();
        await this.secrets.store(SLACK_SECRET_NAME, rawKey);
        storedNewSecret = true;
        storedCredential = slackCredentialToken();
      } else {
        storedCredential = wantedCredential;
      }
    }
    let saved: SlackSettings;
    try {
      saved = rowOf(
        await this.repo().update(
          new SlackSettings({
            ...(current as unknown as Record<string, unknown>),
            ...validated,
            credential: storedCredential,
            state,
            id: SLACK_SETTINGS_ID,
          }),
          ...ctxArgs
        )
      );
    } catch (error: unknown) {
      if (storedNewSecret) await this.restoreSecret(previousSecret);
      throw error;
    }
    if (keyChanged && !wantedCredential) await this.deleteSecret();
    log.info("Updated the slack settings", { fields: Object.keys(validated) });
    return saved;
  }

  private validatePatch(patch: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(patch)) {
      if (field === "id" || field === "state") continue;
      if ((SWITCHES as readonly string[]).includes(field)) {
        if (typeof value !== "boolean") throw invalid(`${field} must be a boolean`);
        out[field] = value;
        continue;
      }
      if (field === "channel") {
        if (value !== undefined && value !== null && typeof value !== "string") {
          throw invalid("channel must be a text");
        }
        const text = String(value ?? "").trim();
        if (text.length > SLACK_CHANNEL_MAX_LENGTH) {
          throw invalid(`channel must be at most ${SLACK_CHANNEL_MAX_LENGTH} characters`);
        }
        out.channel = text;
        continue;
      }
      if (field === "credential") {
        if (value !== undefined && value !== null && typeof value !== "string") {
          throw invalid("credential must be a text");
        }
        const text = String(value ?? "").trim();
        if (text.length > MAX_CREDENTIAL_LENGTH) {
          throw invalid(`credential must be at most ${MAX_CREDENTIAL_LENGTH} characters`);
        }
        out.credential = text;
        continue;
      }
      throw invalid(`Unknown field "${field}"`);
    }
    return out;
  }

  private async sendTest(key: string, channel: string): Promise<void> {
    try {
      const client = await this.clientFactory(key);
      await client.postMessage({
        channel,
        text: SLACK_TEST_MESSAGE,
        unfurlLinks: false,
        unfurlMedia: false,
      });
    } catch (error: unknown) {
      throw invalid(classifySlackFailure(error).reason);
    }
  }

  private async readSecret(): Promise<string | undefined> {
    if (!this.secrets) return undefined;
    try {
      if (!(await this.secrets.exists(SLACK_SECRET_NAME))) return undefined;
      return (await this.secrets.retrieve(SLACK_SECRET_NAME)) || undefined;
    } catch {
      return undefined;
    }
  }

  private async restoreSecret(previous: string | undefined): Promise<void> {
    try {
      if (!this.secrets) return;
      if (previous) await this.secrets.store(SLACK_SECRET_NAME, previous);
      else if (await this.secrets.exists(SLACK_SECRET_NAME)) {
        await this.secrets.delete(SLACK_SECRET_NAME);
      }
    } catch {
      // Best effort: the save already failed; the old key is reported by the caller.
    }
  }

  private async deleteSecret(): Promise<void> {
    if (!this.secrets) return;
    try {
      if (await this.secrets.exists(SLACK_SECRET_NAME)) await this.secrets.delete(SLACK_SECRET_NAME);
    } catch {
      // A store that cannot answer must not block the save of an emptied field.
    }
  }

  private repo(): ModelService<SlackSettings> {
    this.persistence ??= ModelService.forModel<SlackSettings, ModelService<SlackSettings>>(SlackSettings);
    return this.persistence;
  }
}
