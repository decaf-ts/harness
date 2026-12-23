import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { ConflictError, NotFoundError } from "@decaf-ts/db-decorators";
import {
  DEFAULT_VOICE_SETTINGS,
  VOICE_SETTINGS_ID,
  VOICE_MAX_SECONDS_LIMIT,
  VOICE_MIN_SECONDS_LIMIT,
  VoiceSettings,
  type VoiceBackend,
  type VoiceLanguage,
} from "../../shared/models/VoiceSettings.js";
import { VoiceError } from "../../shared/errors.js";

/** Encrypted secret store the plugin uses for the remote transcription key. */
export interface VoiceSecretStoreLike {
  store(name: string, value: string): Promise<void>;
  retrieve(name: string): Promise<string>;
  exists(name: string): Promise<boolean>;
  delete(name: string): Promise<void>;
}

/** Name of the secret that holds the remote transcription key. */
export const VOICE_SECRET_NAME = "HARNESS_VOICE_API_KEY";

/** Reference token of a stored secret, as the providers plugin writes one. */
export function voiceCredentialToken(name: string = VOICE_SECRET_NAME): string {
  return `\${credential:${name}}`;
}

/** Whether a value is a stored-secret reference and not key material. */
export function isVoiceCredentialToken(value: unknown): boolean {
  return typeof value === "string" && /^\$\{credential:[^}\s]+\}$/.test(value.trim());
}

/** What each field accepts; the message names the field, so the page shows it there. */
const BACKENDS: readonly VoiceBackend[] = ["auto", "browser", "whisper", "parakeet", "native", "remote"];
const LANGUAGES: readonly VoiceLanguage[] = ["auto", "en", "de", "fr", "es", "it", "nl", "pl", "pt"];
const CHOICES: Readonly<Record<string, readonly string[]>> = {
  whisperModel: ["", "tiny", "base", "small", "medium", "large", "turbo"],
  gpuVariant: ["", "cuda", "vulkan"],
  shortcutMode: ["toggle", "hold"],
};
/** Lowest, highest and, for some, the step of each number. */
const RANGES: Readonly<Record<string, readonly [number, number, number?]>> = {
  silenceSeconds: [0, 30, 0.5],
  noiseGate: [0, 0.5],
  gain: [0.25, 4],
};
const SWITCHES = ["gpuEnabled", "echoCancellation", "noiseSuppression", "autoGainControl", "normalize"];
/** Keys the shortcut accepts: only the function keys, so no key needed to type is taken. */
const SHORTCUT_PATTERN = /^F(?:[1-9]|1[0-9]|2[0-4])$/u;
const MAX_TEXT_LENGTH = 200;

function invalid(message: string): VoiceError {
  return new VoiceError(message, "VoiceValidationError", 400);
}

/** Listener called after a settings update was persisted. */
export type VoiceSettingsListener = (
  next: VoiceSettings,
  previous: VoiceSettings
) => void;

/** Scheme, host and port of an endpoint; empty for none. */
function originOf(endpoint: string): string {
  return URL.canParse(endpoint) ? new URL(endpoint).origin : "";
}

function acceptsText(value: unknown, field: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw invalid(`${field} must be a text`);
  if (value.length > MAX_TEXT_LENGTH) throw invalid(`${field} must be at most ${MAX_TEXT_LENGTH} characters`);
  return value;
}

/**
 * @description Reads and writes the settings row of the voice plugin
 * @summary Backed by the `VoiceSettings` singleton row (`id` `"voice"`). `update` validates a
 * patch and moves a raw transcription key to the encrypted secret store: the row keeps only
 * the `${credential:NAME}` reference, and no answer of the service carries key material.
 * Registered as `harness-voice-settings`.
 * @class VoiceSettingsService
 * @extends Service
 * @category Plugins
 */
@service("harness-voice-settings")
export class VoiceSettingsService extends Service {
  private persistence?: ModelService<VoiceSettings>;
  private secrets?: VoiceSecretStoreLike;
  /** Saves run one at a time, so a key never ends beside the endpoint of another save. */
  private writes: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<VoiceSettingsListener>();

  constructor() {
    super();
  }

  /**
   * @description Registers a listener called after every persisted settings update
   * @param {VoiceSettingsListener} listener - the listener.
   * @return {() => void} disposer that removes the listener.
   */
  addListener(listener: VoiceSettingsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * @description Binds the encrypted secret store
   * @summary Called once by the plugin bundle; without a store a raw key is refused with a
   * clear message instead of being kept in clear text.
   * @param {VoiceSecretStoreLike | undefined} secrets - the store, when the server wired one.
   * @return {void}
   */
  attachSecrets(secrets: VoiceSecretStoreLike | undefined): void {
    this.secrets = secrets;
  }

  /**
   * @description Reads the settings, creating the row when absent
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<VoiceSettings>} the settings row; the reference of the key, never the key.
   */
  async get(...args: MaybeContextualArg<any>): Promise<VoiceSettings> {
    const { ctxArgs } = (await this.logCtx(args, "get", true)).for(this.get);
    try {
      // The constructor gives the default of a field that an older row does not have.
      return new VoiceSettings(await this.repo().read(VOICE_SETTINGS_ID, ...ctxArgs));
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      try {
        return await this.repo().create(new VoiceSettings(), ...ctxArgs);
      } catch (failure: unknown) {
        // Another first read (the probe at boot, a status poll) may have created the row.
        if (!(failure instanceof ConflictError)) throw failure;
        return new VoiceSettings(await this.repo().read(VOICE_SETTINGS_ID, ...ctxArgs));
      }
    }
  }

  /**
   * @description Validates and saves a settings patch
   * @summary A raw `credential` value is stored in the encrypted secret store under
   * {@link VOICE_SECRET_NAME} and replaced by its reference; clearing the field deletes the
   * secret. A reference passes through unchanged, so a save that did not touch the key keeps
   * it. A saved key belongs to the origin of the endpoint it was typed for: a patch that moves
   * the endpoint to another origin has to type a new key or empty it.
   * @param {unknown} patch - fields to change.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<VoiceSettings>} settings after the change.
   * @throws {VoiceError} (400) a refused value; the message names the field.
   */
  update(patch: unknown, ...args: MaybeContextualArg<any>): Promise<VoiceSettings> {
    const run = this.writes.then(() => this.save(patch, ...args));
    this.writes = run.catch(() => undefined);
    return run;
  }

  private async save(patch: unknown, ...args: MaybeContextualArg<any>): Promise<VoiceSettings> {
    const { log, ctxArgs } = (await this.logCtx(args, "update", true)).for(this.save);
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      throw invalid("A settings update requires an object body");
    }
    const validated = this.validatePatch(patch as Record<string, unknown>);
    const current = await this.get(...ctxArgs);
    const wanted = String(validated.credential ?? current.credential);
    if (isVoiceCredentialToken(wanted) && wanted !== current.credential && wanted !== voiceCredentialToken()) {
      throw invalid("credential takes a key, not a reference to another secret");
    }
    const row = (credential: string): VoiceSettings =>
      new VoiceSettings({
        ...(current as unknown as Record<string, unknown>),
        ...validated,
        credential,
        id: VOICE_SETTINGS_ID,
      });
    const next = row(wanted);
    this.assertRemoteEndpoint(next);
    const moved = Boolean(next.endpoint) && originOf(next.endpoint) !== originOf(current.endpoint);
    // A reference, the unchanged one included, is not a new key.
    if (moved && isVoiceCredentialToken(wanted)) {
      throw invalid("credential must be typed again, or emptied, for an endpoint of another origin");
    }
    if (moved && wanted) {
      // The row leaves the old host before the new key is stored, and the old key is gone.
      await this.repo().update(row(""), ...ctxArgs);
      await this.deleteSecret();
    }
    const credential = await this.resolveCredentialWrite(wanted, current.credential);
    const saved = await this.repo().update(row(credential?.stored ?? current.credential), ...ctxArgs);
    for (const listener of this.listeners) {
      try {
        listener(saved, current);
      } catch (error: unknown) {
        log.warn("A voice settings listener failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    log.info("Updated the voice settings", { fields: Object.keys(validated) });
    return saved;
  }

  /**
   * @description Refuses a `remote` backend without an endpoint
   * @summary Checked against the merged row: the endpoint may come from the patch or from the
   * stored settings.
   * @param {VoiceSettings} row - the merged row.
   * @return {void}
   * @throws {VoiceError} (400) when `backend` is `remote` and `endpoint` is empty.
   */
  private assertRemoteEndpoint(row: VoiceSettings): void {
    if (row.backend === "remote" && !row.endpoint.trim()) {
      throw invalid("A remote backend requires a transcription endpoint");
    }
  }

  /**
   * @description Resolves the bearer key of the remote backend
   * @summary Follows the reference stored on the row into the encrypted secret store. The
   * key is handed to the recording engine and to the remote request only and is never logged,
   * returned or echoed. Only the reference of the plugin's own secret is followed.
   * @param {VoiceSettings} settings - the settings row.
   * @return {Promise<string | undefined>} the key, or `undefined` when none is stored.
   */
  async resolveKey(settings: VoiceSettings): Promise<string | undefined> {
    const reference = settings.credential.trim();
    // A row that names the secret of another owner gets no key.
    if (reference !== voiceCredentialToken() || !this.secrets) return undefined;
    try {
      if (!(await this.secrets.exists(VOICE_SECRET_NAME))) return undefined;
      const key = await this.secrets.retrieve(VOICE_SECRET_NAME);
      return key || undefined;
    } catch {
      // A store that cannot answer keeps the recording without a key; the endpoint refuses it.
      return undefined;
    }
  }

  /**
   * @description Validates every field of a patch
   * @param {Record<string, unknown>} patch - fields to change.
   * @return {Record<string, unknown>} the accepted fields, with numbers coerced.
   */
  private validatePatch(patch: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(patch)) {
      if (field === "id") continue;
      if (SWITCHES.includes(field)) {
        if (typeof value !== "boolean") throw invalid(`${field} must be a boolean`);
        out[field] = value;
        continue;
      }
      if (Object.hasOwn(CHOICES, field)) {
        if (typeof value !== "string" || !CHOICES[field]!.includes(value)) {
          const empty = CHOICES[field]!.includes("") ? ", or empty" : "";
          throw invalid(`${field} must be one of: ${CHOICES[field]!.filter(Boolean).join(", ")}${empty}`);
        }
        out[field] = value;
        continue;
      }
      if (Object.hasOwn(RANGES, field)) {
        const [low, high, step] = RANGES[field]!;
        const number = typeof value === "number" ? value : Number(String(value ?? "").trim() || Number.NaN);
        if (!(number >= low && number <= high) || (step && !Number.isInteger(number / step))) {
          throw invalid(`${field} must be a number from ${low} to ${high}${step ? `, in steps of ${step}` : ""}`);
        }
        out[field] = number;
        continue;
      }
      if (field === "enabled") {
        if (typeof value !== "boolean") throw invalid("enabled must be a boolean");
        out.enabled = value;
        continue;
      }
      if (field === "backend") {
        const text = acceptsText(value, "backend").trim();
        if (!BACKENDS.includes(text as VoiceBackend)) {
          throw invalid(`backend must be one of: ${BACKENDS.join(", ")}`);
        }
        out.backend = text;
        continue;
      }
      if (field === "language") {
        const text = acceptsText(value, "language").trim();
        if (!LANGUAGES.includes(text as VoiceLanguage)) {
          throw invalid(`language must be one of: ${LANGUAGES.join(", ")}`);
        }
        out.language = text;
        continue;
      }
      if (field === "endpoint") {
        const text = acceptsText(value, "endpoint").trim();
        if (text) {
          let parsed: URL;
          try {
            parsed = new URL(text);
          } catch {
            throw invalid("endpoint must be an absolute http(s) URL");
          }
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            throw invalid("endpoint must use the http or https protocol");
          }
        }
        out.endpoint = text;
        continue;
      }
      if (field === "model") {
        out.model = acceptsText(value, "model").trim() || DEFAULT_VOICE_SETTINGS.model;
        continue;
      }
      if (field === "credential") {
        out.credential = acceptsText(value, "credential").trim();
        continue;
      }
      if (field === "device") {
        out.device = acceptsText(value, "device");
        continue;
      }
      if (field === "keywords") {
        out.keywords = acceptsText(value, "keywords");
        continue;
      }
      if (field === "maxRecordingSeconds") {
        const seconds = typeof value === "number" ? value : Number(String(value).trim());
        if (
          !Number.isInteger(seconds) ||
          seconds < VOICE_MIN_SECONDS_LIMIT ||
          seconds > VOICE_MAX_SECONDS_LIMIT
        ) {
          throw invalid(
            `maxRecordingSeconds must be a whole number from ${VOICE_MIN_SECONDS_LIMIT} to ${VOICE_MAX_SECONDS_LIMIT}`
          );
        }
        out.maxRecordingSeconds = seconds;
        continue;
      }
      if (field === "shortcut") {
        const text = acceptsText(value, "shortcut").trim();
        if (!SHORTCUT_PATTERN.test(text)) {
          throw invalid(
            "shortcut accepts only F1 to F24 for now: a key needed to type is never taken"
          );
        }
        out.shortcut = text;
        continue;
      }
      throw invalid(`Unknown field "${field}"`);
    }
    return out;
  }

  /**
   * @description Stores or clears the transcription key of a save
   * @summary A raw key is written to the encrypted secret store and answered as its
   * reference; a reference passes through; empty deletes the stored secret. The key itself
   * never reaches the row, an answer or a log.
   * @param {string} wanted - credential value of the patch, or the stored one.
   * @param {string} stored - credential reference held before the save.
   * @return {Promise<{ stored: string } | undefined>} the value to store, or `undefined` when unchanged.
   */
  private async resolveCredentialWrite(
    wanted: string,
    stored: string
  ): Promise<{ stored: string } | undefined> {
    if (wanted === stored) return undefined;
    if (!wanted) {
      await this.deleteSecret();
      return { stored: "" };
    }
    if (isVoiceCredentialToken(wanted)) return { stored: wanted };
    if (!this.secrets) {
      throw new VoiceError(
        "The credential store is not available on this server: the transcription key cannot be stored",
        "VoiceValidationError",
        400
      );
    }
    if (/\s/.test(wanted)) {
      throw invalid("credential must be a single token without white space");
    }
    await this.secrets.store(VOICE_SECRET_NAME, wanted);
    return { stored: voiceCredentialToken() };
  }

  private async deleteSecret(): Promise<void> {
    if (!this.secrets) return;
    try {
      if (await this.secrets.exists(VOICE_SECRET_NAME)) await this.secrets.delete(VOICE_SECRET_NAME);
    } catch {
      // A store that cannot answer must not block the save of an emptied field.
    }
  }

  private repo(): ModelService<VoiceSettings> {
    this.persistence ??= ModelService.forModel<VoiceSettings, ModelService<VoiceSettings>>(VoiceSettings);
    return this.persistence;
  }
}
