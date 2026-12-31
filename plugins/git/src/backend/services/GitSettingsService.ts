import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import {
  isValidWorktreesPath,
  normalizeGitSettings,
  normalizeGitViewOptions,
  type GitSettingsValues,
} from "../../shared/settings.js";
import type { GitViewOptions } from "../../shared/contracts.js";
import {
  GIT_SETTINGS_ID,
  GitSettings,
  defaultGitSettingsRow,
} from "../../shared/models/GitSettings.js";
import { asGitError, GitValidationError } from "../../shared/errors.js";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";

interface FieldRule {
  readonly expected: string;
  readonly accepts: (value: unknown) => boolean;
}

const BOOLEAN_RULE: FieldRule = { expected: "a boolean", accepts: (value) => typeof value === "boolean" };

const VIEW_FIELD_RULES: Record<keyof GitViewOptions, FieldRule> = {
  diffSideBySide: BOOLEAN_RULE,
  diffWrap: BOOLEAN_RULE,
  diffHideWhitespace: BOOLEAN_RULE,
  fileListOpen: BOOLEAN_RULE,
  fileListPosition: {
    expected: 'one of "auto", "left" or "right"',
    accepts: (value) => value === "auto" || value === "left" || value === "right",
  },
  fileTree: BOOLEAN_RULE,
};

/** What a client may send, with the limits of the configuration schema of the manifest. */
const FIELD_RULES: Record<keyof GitSettingsValues, FieldRule> = {
  autoIsolate: BOOLEAN_RULE,
  agentTool: BOOLEAN_RULE,
  commitAiEnabled: BOOLEAN_RULE,
  autoBaseline: { expected: '"current" or "default"', accepts: (value) => value === "current" || value === "default" },
  worktreesPath: {
    expected: "a folder of up to 1024 characters, with no `..` segment when relative",
    accepts: (value) => isValidWorktreesPath(value) && (value as string).length <= 1024,
  },
  commitModel: {
    expected: "a model of up to 512 characters",
    accepts: (value) => typeof value === "string" && value.trim() !== "" && value.length <= 512,
  },
};

/**
 * @description Read and update the persisted git plugin settings
 * @summary Registered as `harness-git-settings`. Backed by the singleton
 * {@link GitSettings} row through decaf `ModelService`; the first read of a
 * missing row creates it from the seed handed by the bundle (the effective
 * plugin config defaults). The row is then what counts: the settings routes
 * write it through {@link save} and a configuration change of the plugin loader
 * through {@link update}.
 * @class GitSettingsService
 * @extends Service
 */
@service("harness-git-settings")
export class GitSettingsService extends Service {
  private persistence?: ModelService<GitSettings>;
  private seed: GitSettingsValues = normalizeGitSettings(undefined);
  private readonly listeners = new Set<(next: GitSettingsValues) => void>();

  constructor() {
    super();
  }

  /**
   * @description Install the values used when the settings row does not exist yet
   * @param {unknown} config - effective plugin configuration.
   * @return {void}
   * @method
   */
  configureSeed(config: unknown): void {
    this.seed = normalizeGitSettings(config);
  }

  /**
   * @description Read the resolved settings
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitSettingsValues>} the resolved settings.
   * @method
   */
  async get(...args: MaybeContextualArg<any>): Promise<GitSettingsValues> {
    const { log } = (await this.logCtx(args, "get", true)).for(this.get);
    const row = await this.ensure(...args);
    log.debug("Read git settings", { id: row.id });
    return this.project(row);
  }

  /**
   * @description Persist one field update
   * @param {Partial<GitSettingsValues>} patch - values to merge over the current row.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitSettingsValues>} the settings after the update.
   * @method
   */
  async update(
    patch: Partial<GitSettingsValues>,
    ...args: MaybeContextualArg<any>
  ): Promise<GitSettingsValues> {
    const { log, ctxArgs } = (await this.logCtx(args, "update", true)).for(
      this.update
    );
    const current = await this.ensure(...args);
    const values = normalizeGitSettings({ ...this.project(current), ...patch });
    const row = defaultGitSettingsRow({
      id: GIT_SETTINGS_ID,
      ...values,
      ...this.viewOf(current),
      redactDiff: current.redactDiff !== false,
      updatedAt: Date.now(),
    });
    const saved = await this.repo().update(row, ...ctxArgs);
    log.info("Updated git settings", { fields: Object.keys(patch).sort() });
    const next = this.project(saved);
    for (const listener of [...this.listeners]) listener(next);
    return next;
  }

  /**
   * @description Read the view options of the Changes tab
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitViewOptions>} the six view options, with defaults for an older row.
   * @method
   */
  async viewOptions(...args: MaybeContextualArg<any>): Promise<GitViewOptions> {
    await this.logCtx(args, "viewOptions", true);
    return this.viewOf(await this.ensure(...args));
  }

  /**
   * @description Validate and save a partial view-options patch
   * @param {unknown} patch - fields of {@link GitViewOptions} to change.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitViewOptions>} the six view options after the change.
   * @throws {GitValidationError} (400) for a body that is not an object, an unknown field or a refused value.
   * @method
   */
  async setViewOptions(patch: unknown, ...args: MaybeContextualArg<any>): Promise<GitViewOptions> {
    const { log, ctxArgs } = (await this.logCtx(args, "setViewOptions", true)).for(this.setViewOptions);
    if (!isPlainObject(patch)) throw new GitValidationError("A view options update requires an object body");
    for (const [field, value] of Object.entries(patch)) {
      if (!Object.hasOwn(VIEW_FIELD_RULES, field)) {
        throw new GitValidationError(`Unknown view option "${field}"`);
      }
      const rule = VIEW_FIELD_RULES[field as keyof GitViewOptions];
      if (!rule.accepts(value)) throw new GitValidationError(`${field} must be ${rule.expected}`);
    }
    const current = await this.ensure(...args);
    const next = normalizeGitViewOptions({ ...this.viewOf(current), ...(patch as Partial<GitViewOptions>) });
    const row = defaultGitSettingsRow({
      ...this.project(current),
      ...next,
      id: GIT_SETTINGS_ID,
      redactDiff: current.redactDiff !== false,
      updatedAt: Date.now(),
    });
    const saved = await this.repo().update(row, ...ctxArgs);
    log.info("Saved git view options", { fields: Object.keys(patch).sort() });
    return this.viewOf(saved);
  }

  private viewOf(row: GitSettings): GitViewOptions {
    return normalizeGitViewOptions({
      diffSideBySide: row.diffSideBySide,
      diffWrap: row.diffWrap,
      diffHideWhitespace: row.diffHideWhitespace,
      fileListOpen: row.fileListOpen,
      fileListPosition: row.fileListPosition,
      fileTree: row.fileTree,
    });
  }

  /**
   * @description Validate and save a patch sent by a client
   * @summary Unlike {@link update}, which falls back to the default, a refused value is an error.
   * @param {unknown} patch - fields to change.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitSettingsValues>} the settings after the update.
   * @throws {GitValidationError} (400) for a body that is not an object, an unknown field or a refused value.
   * @method
   */
  async save(patch: unknown, ...args: MaybeContextualArg<any>): Promise<GitSettingsValues> {
    await this.logCtx(args, "save", true);
    if (!isPlainObject(patch)) throw new GitValidationError("A settings update requires an object body");
    for (const [field, value] of Object.entries(patch)) {
      if (!Object.hasOwn(FIELD_RULES, field)) throw new GitValidationError(`Unknown git settings field "${field}"`);
      const rule = FIELD_RULES[field as keyof GitSettingsValues];
      if (!rule.accepts(value)) throw new GitValidationError(`${field} must be ${rule.expected}`);
    }
    return this.update(patch as Partial<GitSettingsValues>, ...args);
  }

  /**
   * @description Subscribe to settings updates
   * @param {function(GitSettingsValues): void} listener - called after each persisted update.
   * @return {function(): void} disposer that unsubscribes the listener.
   * @method
   */
  onChange(listener: (next: GitSettingsValues) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * @description Whether the diff viewer masks secrets
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} true unless the person chose to show them.
   * @method
   */
  async redactDiff(...args: MaybeContextualArg<any>): Promise<boolean> {
    await this.logCtx(args, "redactDiff", true);
    return (await this.ensure(...args)).redactDiff !== false;
  }

  /**
   * @description Save whether the diff viewer masks secrets
   * @param {boolean} redactDiff - true to mask them.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} the saved choice.
   * @method
   */
  async setRedactDiff(redactDiff: boolean, ...args: MaybeContextualArg<any>): Promise<boolean> {
    const { log, ctxArgs } = (await this.logCtx(args, "setRedactDiff", true)).for(this.setRedactDiff);
    const current = await this.ensure(...args);
    const row = new GitSettings({
      ...current,
      // An older row may hold values the model refuses today.
      ...this.project(current),
      redactDiff,
      updatedAt: Date.now(),
    });
    const saved = await this.repo().update(row, ...ctxArgs);
    log.info("Saved the diff redaction choice", { redactDiff });
    return saved.redactDiff !== false;
  }

  private project(row: GitSettings): GitSettingsValues {
    return normalizeGitSettings({
      autoIsolate: row.autoIsolate,
      autoBaseline: row.autoBaseline,
      worktreesPath: row.worktreesPath,
      agentTool: row.agentTool,
      commitAiEnabled: row.commitAiEnabled,
      commitModel: row.commitModel,
    });
  }

  private repo(): ModelService<GitSettings> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        GitSettings,
        ModelService<GitSettings>
      >(GitSettings);
    }
    return this.persistence;
  }

  private async ensure(
    ...args: MaybeContextualArg<any>
  ): Promise<GitSettings> {
    try {
      return await this.repo().read(GIT_SETTINGS_ID, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) {
        throw asGitError(error, "Failed to read git settings", 500);
      }
      return this.repo().create(
        defaultGitSettingsRow({ ...this.seed }),
        ...args
      );
    }
  }
}
