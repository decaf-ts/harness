import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import {
  normalizeGitSettings,
  type GitSettingsValues,
} from "../../shared/settings.js";
import {
  GIT_SETTINGS_ID,
  GitSettings,
  defaultGitSettingsRow,
} from "../../shared/models/GitSettings.js";
import { asGitError } from "../../shared/errors.js";

/**
 * @description Read and update the persisted git plugin settings
 * @summary Registered as `harness-git-settings`. Backed by the singleton
 * {@link GitSettings} row through decaf `ModelService`; the first read of a
 * missing row creates it from the seed handed by the bundle (the effective
 * plugin config defaults). Config updates from the plugin loader are written
 * through {@link applyConfig}.
 * @class GitSettingsService
 * @extends Service
 */
@service("harness-git-settings")
export class GitSettingsService extends Service {
  private persistence?: ModelService<GitSettings>;
  private seed: GitSettingsValues = normalizeGitSettings(undefined);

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
   * @description Write the settings from a plugin configuration document
   * @param {unknown} config - full effective plugin configuration.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitSettingsValues>} the settings after the update.
   * @method
   */
  async applyConfig(
    config: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<GitSettingsValues> {
    const { log, ctxArgs } = (await this.logCtx(args, "applyConfig", true)).for(
      this.applyConfig
    );
    const values = normalizeGitSettings(config);
    this.seed = values;
    const current = await this.ensure(...args);
    const row = defaultGitSettingsRow({
      id: GIT_SETTINGS_ID,
      ...values,
      redactDiff: current.redactDiff !== false,
      updatedAt: Date.now(),
    });
    const saved = await this.repo().update(row, ...ctxArgs);
    const currentValues = this.project(current);
    log.info("Updated git settings", {
      changed: Object.keys(values).filter(
        (key) =>
          values[key as keyof GitSettingsValues] !==
          currentValues[key as keyof GitSettingsValues]
      ).length,
    });
    return this.project(saved);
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
      redactDiff: current.redactDiff !== false,
      updatedAt: Date.now(),
    });
    const saved = await this.repo().update(row, ...ctxArgs);
    log.info("Updated git settings");
    return this.project(saved);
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
