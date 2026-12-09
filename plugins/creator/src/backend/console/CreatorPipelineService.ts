import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { Logging } from "@decaf-ts/logging";
import { CreatorEnvironment, type CreatorConsoleSettings } from "./config.js";
import {
  CreatorApprovalRequiredError,
  CreatorBuildError,
  CreatorPipelineError,
  CreatorRequestNotFoundError,
  CreatorStageError,
  CreatorSandboxError,
  asCreatorPipelineError,
} from "./errors.js";
import { CreatorAuditEvent, CreatorRequest } from "./models.js";
import {
  buildPlan,
  derivePluginName,
  normalizeAction,
  normalizeRegistry,
  optionalString,
  parsePackageName,
  requiredPrompt,
} from "./planner.js";
import {
  redactDeep,
  redactSecrets,
  scanSecrets,
} from "./redaction.js";
import {
  buildPreview,
  cleanupWorkspace,
  confineSource,
  copyPackage,
  diffTrees,
  hashTree,
  readPackageIdentity,
  sandboxRoot,
  scaffold,
  scanPackageSecrets,
  validatePackage,
  workspacePaths,
  writePreviewArtifact,
  type FileStamp,
  type PackageIdentity,
  type TreeResult,
} from "./sandbox.js";
import type {
  ApproveCreatorRequestInput,
  CreateCreatorRequestInput,
  CreatorApply,
  CreatorApplyPlugin,
  CreatorAuditOutcome,
  CreatorAuditView,
  CreatorPlan,
  CreatorPluginOperations,
  CreatorPluginStatus,
  CreatorRequestStatus,
  CreatorRequestView,
  PlanCreatorRequestInput,
} from "./types.js";

/**
 * @description Injectable key for the creator pipeline service.
 * @type {string}
 * @const CREATOR_PIPELINE_SERVICE_KEY
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_PIPELINE_SERVICE_KEY = "harness-creator-pipeline";

const log = Logging.for("HarnessCreatorPipeline");

/**
 * @description Runtime wiring supplied when the console mounts.
 * @interface CreatorPipelineConfig
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorPipelineConfig {
  /** Approval-gated harness plugin loader used by apply and rollback. */
  loader: CreatorPluginOperations;
  /** Optional decaf context forwarded to every model call. */
  decafContext?: unknown;
  /** Environment source for enable checks and redaction, defaults to `process.env`. */
  environment?: NodeJS.ProcessEnv;
  /** Optional overrides merged over the accumulated console settings. */
  settings?: Partial<CreatorConsoleSettings>;
}

function emptyTree(): TreeResult {
  return { files: new Map<string, FileStamp>(), truncated: false };
}

function safeId(value: unknown): string {
  if (typeof value !== "string" || !value.trim().length) {
    throw new CreatorPipelineError("A request id is required");
  }
  const id = value.trim();
  if (id.length > 120) {
    throw new CreatorPipelineError("The request id is too long");
  }
  return id;
}

/**
 * @description Stateful service driving the creator request pipeline.
 * @summary Owns the state machine `draft → planned → preview → approved →
 * applied → rolled_back` (plus `failed`/`cancelled`). It plans requests,
 * builds them in an isolated sandbox, computes previews and diffs, records
 * approvals, and applies, rolls back, cancels, deletes, and audits requests
 * through the approval-gated harness plugin loader. Apply requires a recorded
 * approval; apply and rollback are idempotent and audited; every response and
 * audit row is redacted. Install scaffolds a sandbox package when no local
 * source is given and never auto-enables a plugin. Concurrent stages on one
 * request are serialized by an in-memory lock.
 * @class CreatorPipelineService
 * @extends Service
 * @example
 * ```typescript
 * const pipeline = Service.get<CreatorPipelineService>(
 *   CREATOR_PIPELINE_SERVICE_KEY,
 * );
 * pipeline.configure({ loader });
 * const request = await pipeline.create({
 *   prompt: "install a plugin called harness-sample",
 * });
 * const planned = await pipeline.plan(request.id);
 * const built = await pipeline.build(request.id);
 * const approved = await pipeline.approve(request.id, { actor: "board" });
 * const applied = await pipeline.apply(request.id);
 * ```
 */
@service(CREATOR_PIPELINE_SERVICE_KEY)
export class CreatorPipelineService extends Service {
  private loader?: CreatorPluginOperations;
  private decafContext?: unknown;
  private environment: NodeJS.ProcessEnv = process.env;
  private settings: CreatorConsoleSettings = {
    ...CreatorEnvironment.creator.console,
  };
  private requestRepo?: ModelService<CreatorRequest>;
  private auditRepo?: ModelService<CreatorAuditEvent>;
  private readonly locks = new Map<string, Promise<void>>();

  constructor() {
    super();
  }

  /**
   * @description Configures the service with the plugin loader and settings.
   * @param {CreatorPipelineConfig} config The runtime wiring.
   * @return {void}
   * @throws {CreatorSandboxError} when no loader is supplied.
   */
  configure(config: CreatorPipelineConfig): void {
    if (!config || !config.loader) {
      throw new CreatorSandboxError(
        "The creator pipeline requires the harness plugin loader"
      );
    }
    this.loader = config.loader;
    this.decafContext = config.decafContext;
    this.environment = config.environment ?? process.env;
    this.settings = {
      ...CreatorEnvironment.creator.console,
      ...(config.settings ?? {}),
    };
    log.info("Configured creator pipeline", {
      sandboxRoot: sandboxRoot(this.settings),
      maxFiles: this.settings.maxFiles,
    });
  }

  /**
   * @description Reports whether the service has a plugin loader.
   * @return {boolean} `true` when {@link configure} has supplied a loader.
   */
  isConfigured(): boolean {
    return !!this.loader;
  }

  /**
   * @description Clears runtime wiring and cached repositories.
   * @summary Used by the bundle's reversible unload path; after a reset the
   * service must be configured again before any stage can run.
   * @return {void}
   */
  reset(): void {
    this.loader = undefined;
    this.decafContext = undefined;
    this.requestRepo = undefined;
    this.auditRepo = undefined;
    this.locks.clear();
  }

  /**
   * @description Lists creator requests newest first.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<CreatorRequestView[]>} redacted request views.
   * @throws {CreatorSandboxError} when the pipeline is not configured.
   */
  async list(...args: MaybeContextualArg<any>[]): Promise<CreatorRequestView[]> {
    this.requireLoader();
    const rows = (await this.requests()
      .select()
      .execute(...this.args(args))) as CreatorRequest[];
    return rows
      .sort((left, right) => right.createdAt - left.createdAt)
      .map((row) => this.view(row));
  }

  /**
   * @description Reads one creator request.
   * @param {string} id The request id.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<CreatorRequestView>} the redacted request view.
   * @throws {CreatorRequestNotFoundError} when the request does not exist.
   */
  async get(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CreatorRequestView> {
    this.requireLoader();
    return this.view(await this.row(id, ...args));
  }

  /**
   * @description Creates a `draft` creator request.
   * @summary Validates and redacts the prompt, resolves the action, target, and
   * registry, persists the row, and records a `create` audit event.
   * @param {CreateCreatorRequestInput} input The request body.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<CreatorRequestView>} the created request view.
   * @throws {CreatorPipelineError} when the prompt, action, target, or registry is invalid.
   */
  async create(
    input: CreateCreatorRequestInput,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CreatorRequestView> {
    this.requireLoader();
    const prompt = redactSecrets(requiredPrompt(input?.prompt), this.environment);
    const action = normalizeAction(input?.action, prompt);
    const target = this.optionalTarget(input?.target);
    const registry = normalizeRegistry(input?.registry);
    const now = Date.now();
    const row = new CreatorRequest({
      id: randomUUID(),
      prompt,
      action,
      status: "draft",
      target,
      registry,
      createdAt: now,
      updatedAt: now,
    });
    const created = await this.requests().create(row, ...this.args(args));
    await this.audit(
      created.id,
      "create",
      "request",
      "ok",
      "Creator request recorded",
      { action },
      args
    );
    log.info("Created creator request", { requestId: created.id, action });
    return this.view(created);
  }

  /**
   * @description Plans a creator request.
   * @summary Accepts `draft`, `planned`, `preview`, `approved`, or `failed`.
   * Confines a supplied local source to the configured roots (or derives a
   * scaffolded name), builds a redacted plan, persists it, and audits the stage.
   * Re-planning clears downstream artifacts.
   * @param {string} id The request id.
   * @param {PlanCreatorRequestInput} [input] Optional overrides for action, target, registry, or source.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<CreatorRequestView>} the `planned` request view.
   * @throws {CreatorStageError} when the request is in an invalid status.
   * @throws {CreatorPipelineError} when inputs are invalid or the source mismatches the target.
   */
  async plan(
    id: string,
    input: PlanCreatorRequestInput = {},
    ...args: MaybeContextualArg<any>[]
  ): Promise<CreatorRequestView> {
    this.requireLoader();
    return this.serialize(id, async () => {
      const row = await this.row(id, ...args);
      this.requireStatus(row, ["draft", "planned", "preview", "approved", "failed"], "plan");
      try {
        const prompt = row.prompt;
        const action = normalizeAction(input?.action ?? row.action, prompt);
        const target = this.optionalTarget(input?.target) ?? row.target;
        const registry = normalizeRegistry(input?.registry) ?? row.registry;
        const rawSource = optionalString(input?.source, "source", 1024);
        let source: string | undefined;
        let sourceKind: "scaffold" | "local" = "scaffold";
        let pluginName: string;
        if (rawSource) {
          source = await confineSource(this.settings, rawSource, this.environment);
          sourceKind = "local";
          const identity = await readPackageIdentity(source, this.environment);
          pluginName = identity.name;
          if (target && parsePackageName(target) !== pluginName) {
            throw new CreatorPipelineError(
              `The request targets "${parsePackageName(target)}" but the source package is "${pluginName}"`
            );
          }
        } else {
          pluginName = derivePluginName(prompt, target, action);
        }
        const plan = buildPlan(
          {
            prompt,
            action,
            pluginName,
            registry,
            source,
            sourceKind,
            createdAt: Date.now(),
          },
          this.environment
        );
        const next = new CreatorRequest({
          ...row,
          action,
          target,
          registry,
          plan,
          status: "planned",
          preview: undefined,
          diff: undefined,
          approval: undefined,
          apply: undefined,
          rollback: undefined,
          error: undefined,
          sandboxDir: undefined,
          updatedAt: Date.now(),
        });
        const updated = await this.requests().update(next, ...this.args(args));
        await this.audit(
          row.id,
          "plan",
          "plan",
          "ok",
          plan.summary,
          {
            action: plan.action,
            pluginName: plan.pluginName,
            sourceKind: plan.sourceKind,
            planHash: plan.planHash,
            secretReferences: plan.secretReferences,
          },
          args
        );
        log.info("Planned creator request", {
          requestId: row.id,
          action: plan.action,
          pluginName: plan.pluginName,
        });
        return this.view(updated);
      } catch (error: unknown) {
        await this.fail(id, "plan", error, args);
        throw asCreatorPipelineError(error, "Failed to plan the creator request", this.environment);
      }
    });
  }

  /**
   * @description Builds a sandbox preview for a planned request.
   * @summary Accepts `planned`, `preview`, or `failed`. For install/update it
   * copies the local source or scaffolds the package in the sandbox, validates
   * the manifest, hashes the tree, computes the diff and secret scan, writes the
   * preview artifact, and persists the `preview` status. For remove it hashes
   * the installed package instead. Install rejects an already-installed plugin
   * and update rejects a missing one.
   * @param {string} id The request id.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<CreatorRequestView>} the `preview` request view.
   * @throws {CreatorStageError} when the status or install/update precondition is wrong.
   * @throws {CreatorBuildError} when the sandbox package is invalid.
   */
  async build(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CreatorRequestView> {
    this.requireLoader();
    return this.serialize(id, async () => {
      const row = await this.row(id, ...args);
      this.requireStatus(row, ["planned", "preview", "failed"], "build");
      const plan = this.requirePlan(row);
      const loader = this.requireLoader();
      const paths = workspacePaths(this.settings, row.id);
      try {
        await fs.rm(paths.buildDir, { recursive: true, force: true });
        await fs.rm(paths.previewPath, { force: true });
        await fs.mkdir(paths.buildDir, { recursive: true, mode: 0o700 });
        const statuses = await loader.status(...this.args(args));
        const current = statuses.find(
          (entry) => entry.name === plan.pluginName
        );
        if (plan.action === "install" && current) {
          throw new CreatorStageError(
            `Plugin "${plan.pluginName}" is already installed; plan an update instead`
          );
        }
        if (plan.action === "update" && !current) {
          throw new CreatorStageError(
            `Plugin "${plan.pluginName}" is not installed; plan an install instead`
          );
        }
        let identity: PackageIdentity;
        let before = emptyTree();
        let after = emptyTree();
        let base: "not-installed" | "installed" = "not-installed";
        let sourceKind: "scaffold" | "local" | "installed" = plan.sourceKind;
        if (plan.action === "remove") {
          if (!current) {
            throw new CreatorBuildError(
              `Plugin "${plan.pluginName}" is not installed; nothing to remove`
            );
          }
          identity = await readPackageIdentity(current.directory, this.environment);
          before = await hashTree(
            current.directory,
            this.settings.maxFiles,
            this.settings.maxFileBytes
          );
          base = "installed";
          sourceKind = "installed";
        } else {
          if (plan.source) {
            const source = await confineSource(this.settings, plan.source, this.environment);
            await copyPackage(
              source,
              paths.buildDir,
              this.settings.maxSnapshotBytes
            );
          } else {
            await scaffold(paths.buildDir, plan, row.prompt, this.environment);
          }
          identity = await validatePackage(paths.buildDir, this.environment);
          if (identity.name !== plan.pluginName) {
            throw new CreatorPipelineError(
              `The sandbox package is "${identity.name}" but the plan targets "${plan.pluginName}"`
            );
          }
          after = await hashTree(
            paths.buildDir,
            this.settings.maxFiles,
            this.settings.maxFileBytes
          );
          if (current) {
            before = await hashTree(
              current.directory,
              this.settings.maxFiles,
              this.settings.maxFileBytes
            );
            base = "installed";
          }
        }
        const diff = diffTrees(before, after, plan.action, base);
        const secretScan = await this.scan(
          row,
          plan,
          identity,
          plan.action === "remove" ? current!.directory : paths.buildDir,
          plan.action === "remove" ? before : after
        );
        const preview = buildPreview({
          identity,
          tree: plan.action === "remove" ? before : after,
          diff,
          secretScan,
          sourceKind,
        });
        await writePreviewArtifact(paths.previewPath, preview, diff);
        const next = new CreatorRequest({
          ...row,
          status: "preview",
          preview,
          diff,
          approval: undefined,
          apply: undefined,
          rollback: undefined,
          error: undefined,
          sandboxDir: plan.action === "remove" ? undefined : paths.buildDir,
          updatedAt: Date.now(),
        });
        const updated = await this.requests().update(next, ...this.args(args));
        await this.audit(
          row.id,
          "build",
          "build",
          "ok",
          preview.summary,
          {
            pluginName: preview.pluginName,
            version: preview.version,
            files: preview.fileCount,
            diff: diff.summary,
            secretScan: secretScan.found ? secretScan.kinds : [],
          },
          args
        );
        log.info("Built creator sandbox preview", {
          requestId: row.id,
          pluginName: preview.pluginName,
          files: preview.fileCount,
        });
        return this.view(updated);
      } catch (error: unknown) {
        await this.fail(id, "build", error, args);
        throw asCreatorPipelineError(error, "Failed to build the sandbox preview", this.environment);
      }
    });
  }

  /**
   * @description Records an approval decision for a previewed request.
   * @summary Accepts `preview` or `approved` and requires a preview. `approved`
   * must be an explicit boolean: `{}` or the string `"false"` throws a 400
   * `CreatorPipelineError` instead of approving. A `true` decision moves the
   * request to `approved`, so apply can proceed; a `false` decision returns it
   * to `preview`. The actor defaults to `creator-console` and every recorded
   * string is redacted. Already-applied or rolled-back requests are returned
   * unchanged. The stage is audited with `ok` or `denied`.
   * @param {string} id The request id.
   * @param {ApproveCreatorRequestInput} [input] The approval decision, actor, and note.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<CreatorRequestView>} the updated request view.
   * @throws {CreatorStageError} when the status is invalid or no preview exists.
   * @throws {CreatorPipelineError} when `approved` is not an explicit boolean.
   */
  async approve(
    id: string,
    input: ApproveCreatorRequestInput = {},
    ...args: MaybeContextualArg<any>[]
  ): Promise<CreatorRequestView> {
    this.requireLoader();
    return this.serialize(id, async () => {
      const row = await this.row(id, ...args);
      if (row.status === "applied" || row.status === "rolled_back") {
        return this.view(row);
      }
      this.requireStatus(row, ["preview", "approved"], "approve");
      if (!row.preview) {
        throw new CreatorStageError(
          "A preview must be built before the request can be approved"
        );
      }
      const decision = input?.approved;
      if (decision !== true && decision !== false) {
        throw new CreatorPipelineError(
          "approve requires approved to be an explicit boolean"
        );
      }
      const approved = decision;
      const actor =
        redactSecrets(
          optionalString(input?.actor, "actor", 120) ?? "creator-console",
          this.environment
        ) || "creator-console";
      const note = optionalString(input?.note, "note", 500);
      const approval = {
        approved,
        actor,
        ...(note ? { note: redactSecrets(note, this.environment) } : {}),
        at: Date.now(),
      };
      const next = new CreatorRequest({
        ...row,
        status: approved ? "approved" : "preview",
        approval,
        error: undefined,
        updatedAt: Date.now(),
      });
      const updated = await this.requests().update(next, ...this.args(args));
      await this.audit(
        row.id,
        "approve",
        "approval",
        approved ? "ok" : "denied",
        approved ? "Request approved for apply" : "Request approval denied",
        { actor, ...(note ? { note: approval.note } : {}) },
        args
      );
      log.info("Recorded creator approval", {
        requestId: row.id,
        approved,
        actor,
      });
      return this.view(updated);
    });
  }

  /**
   * @description Applies an approved request through the plugin loader.
   * @summary Accepts `preview`, `approved`, or `failed`. Applying a built
   * preview without an approval is rejected with 403
   * ({@link CreatorApprovalRequiredError}); applying from `draft`/`planned` or
   * any other non-preview status is rejected with 409 ({@link CreatorStageError}).
   * Apply is idempotent via the derived `idempotencyKey`; a repeated apply
   * returns the existing result. Install calls the loader without enabling the
   * plugin; update snapshots the installed package, removes it, installs the new
   * build, and restores the prior enabled state; remove snapshots then removes.
   * The installed `appliedVersion` is recorded for rollback, and a failed
   * update/remove apply restores the prior snapshot and enabled state before the
   * error propagates. The outcome is persisted, audited, and redacted.
   * @param {string} id The request id.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<CreatorRequestView>} the `applied` request view.
   * @throws {CreatorApprovalRequiredError} when no approval is recorded.
   * @throws {CreatorStageError} when the status or install/update precondition is wrong.
   */
  async apply(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CreatorRequestView> {
    this.requireLoader();
    return this.serialize(id, async () => {
      const row = await this.row(id, ...args);
      if (row.apply?.status === "applied") {
        return this.view(row);
      }
      this.requireStatus(row, ["preview", "approved", "failed"], "apply");
      if (!row.approval?.approved) {
        throw new CreatorApprovalRequiredError(
          "Apply requires an explicit approval recorded after the preview"
        );
      }
      this.requireStatus(row, ["approved", "failed"], "apply");
      if (!row.preview) {
        throw new CreatorStageError(
          "A preview must be built before the request can be applied"
        );
      }
      const plan = this.requirePlan(row);
      const loader = this.requireLoader();
      const paths = workspacePaths(this.settings, row.id);
      const idempotencyKey = this.applyKey(row, plan);
      try {
        const statuses = await loader.status(...this.args(args));
        const current = statuses.find(
          (entry) => entry.name === plan.pluginName
        );
        let apply: CreatorApply;
        if (plan.action === "install") {
          if (current) {
            throw new CreatorStageError(
              `Plugin "${plan.pluginName}" is already installed; plan an update instead`
            );
          }
          const installed = await loader.install(
            paths.buildDir,
            { registry: plan.registry },
            ...this.args(args)
          );
          apply = {
            status: "applied",
            action: plan.action,
            pluginName: plan.pluginName,
            plugin: this.applyPlugin(installed),
            appliedVersion: installed.version,
            noop: false,
            idempotencyKey,
            at: Date.now(),
          };
        } else if (plan.action === "update") {
          if (!current) {
            throw new CreatorStageError(
              `Plugin "${plan.pluginName}" is not installed; plan an install instead`
            );
          }
          await fs.rm(paths.backupDir, { recursive: true, force: true });
          await copyPackage(
            current.directory,
            paths.backupDir,
            this.settings.maxSnapshotBytes,
            true
          );
          try {
            if (current.enabled) await this.setEnabled(loader, current.name, false);
            await loader.remove(current.name, ...this.args(args));
            const installed = await loader.install(
              paths.buildDir,
              { registry: plan.registry },
              ...this.args(args)
            );
            if (current.enabled) await this.setEnabled(loader, installed.name, true);
            apply = {
              status: "applied",
              action: plan.action,
              pluginName: plan.pluginName,
              plugin: this.applyPlugin(installed),
              appliedVersion: installed.version,
              previousVersion: current.version,
              previousEnabled: current.enabled,
              noop: false,
              idempotencyKey,
              at: Date.now(),
            };
          } catch (error: unknown) {
            await this.restoreBackup(loader, paths, current, current.enabled, args);
            throw error;
          }
        } else {
          if (!current) {
            apply = {
              status: "applied",
              action: plan.action,
              pluginName: plan.pluginName,
              noop: true,
              idempotencyKey,
              at: Date.now(),
            };
          } else {
            await fs.rm(paths.backupDir, { recursive: true, force: true });
            await copyPackage(
              current.directory,
              paths.backupDir,
              this.settings.maxSnapshotBytes,
              true
            );
            try {
              await loader.remove(current.name, ...this.args(args));
            } catch (error: unknown) {
              await this.restoreBackup(loader, paths, current, current.enabled, args);
              throw error;
            }
            apply = {
              status: "applied",
              action: plan.action,
              pluginName: plan.pluginName,
              appliedVersion: current.version,
              previousVersion: current.version,
              previousEnabled: current.enabled,
              noop: false,
              idempotencyKey,
              at: Date.now(),
            };
          }
        }
        const next = new CreatorRequest({
          ...row,
          status: "applied",
          apply,
          error: undefined,
          updatedAt: Date.now(),
        });
        const updated = await this.requests().update(next, ...this.args(args));
        await this.audit(
          row.id,
          "apply",
          apply.action,
          apply.noop ? "noop" : "ok",
          apply.noop
            ? "Plugin was not installed; apply recorded as a no-op"
            : `Applied ${apply.action} for ${apply.pluginName}`,
          {
            pluginName: apply.pluginName,
            idempotencyKey,
            previousVersion: apply.previousVersion,
          },
          args
        );
        log.info("Applied creator request", {
          requestId: row.id,
          action: apply.action,
          pluginName: apply.pluginName,
        });
        return this.view(updated);
      } catch (error: unknown) {
        await this.fail(id, "apply", error, args);
        throw asCreatorPipelineError(error, "Failed to apply the creator request", this.environment);
      }
    });
  }

  /**
   * @description Rolls back an applied request.
   * @summary Requires `applied`. Rollback of an install removes the package;
   * rollback of an update/remove reinstalls the retained backup snapshot and
   * restores the prior enabled state. When the installed version no longer
   * matches the recorded `appliedVersion`, rollback refuses with 409 so a newer
   * install is never clobbered. The backup workspace is removed after a
   * successful rollback. It is idempotent via `idempotencyKey` and audited; a
   * no-op apply rolls back as a no-op.
   * @param {string} id The request id.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<CreatorRequestView>} the `rolled_back` request view.
   * @throws {CreatorStageError} when the request has not been applied or the
   * installed version changed since apply.
   */
  async rollback(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CreatorRequestView> {
    this.requireLoader();
    return this.serialize(id, async () => {
      const row = await this.row(id, ...args);
      if (row.rollback?.status === "rolled_back") {
        return this.view(row);
      }
      this.requireStatus(row, ["applied"], "rollback");
      const apply = row.apply;
      if (!apply || apply.status !== "applied") {
        throw new CreatorStageError("The request has not been applied");
      }
      const loader = this.requireLoader();
      const paths = workspacePaths(this.settings, row.id);
      const idempotencyKey = this.rollbackKey(row);
      try {
        const statuses = await loader.status(...this.args(args));
        const current = statuses.find(
          (entry) => entry.name === apply.pluginName
        );
        if (
          apply.appliedVersion &&
          current &&
          current.version !== apply.appliedVersion
        ) {
          throw new CreatorStageError(
            `Plugin "${apply.pluginName}" changed since apply (was ${apply.appliedVersion}, now ${current.version}); refusing to roll back`
          );
        }
        if (!apply.noop) {
          if (apply.action === "install") {
            if (current) await loader.remove(current.name, ...this.args(args));
          } else {
            if (current) await loader.remove(current.name, ...this.args(args));
            const restored = await loader.install(
              paths.backupDir,
              {},
              ...this.args(args)
            );
            if (apply.previousEnabled && restored)
              await this.setEnabled(loader, restored.name, true);
          }
        }
        await fs
          .rm(paths.backupDir, { recursive: true, force: true })
          .catch(() => undefined);
        const rollback = {
          status: "rolled_back" as const,
          action: apply.action,
          pluginName: apply.pluginName,
          idempotencyKey,
          at: Date.now(),
        };
        const next = new CreatorRequest({
          ...row,
          status: "rolled_back",
          rollback,
          error: undefined,
          updatedAt: Date.now(),
        });
        const updated = await this.requests().update(next, ...this.args(args));
        await this.audit(
          row.id,
          "rollback",
          apply.action,
          apply.noop ? "noop" : "ok",
          apply.noop
            ? "Nothing to roll back; recorded as a no-op"
            : `Rolled back ${apply.action} for ${apply.pluginName}`,
          { pluginName: apply.pluginName, idempotencyKey },
          args
        );
        log.info("Rolled back creator request", {
          requestId: row.id,
          action: apply.action,
          pluginName: apply.pluginName,
        });
        return this.view(updated);
      } catch (error: unknown) {
        const message = this.errorMessage(error);
        const next = new CreatorRequest({
          ...row,
          error: message,
          updatedAt: Date.now(),
        });
        await this.requests().update(next, ...this.args(args)).catch(() => undefined);
        await this.audit(row.id, "rollback", apply.action, "failed", message, {}, args);
        throw asCreatorPipelineError(error, "Failed to roll back the creator request", this.environment);
      }
    });
  }

  /**
   * @description Cancels a request that has not been applied.
   * @summary Accepts `draft`, `planned`, `preview`, `approved`, or `failed` and
   * moves the request to terminal `cancelled`, recording an audit event.
   * @param {string} id The request id.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<CreatorRequestView>} the `cancelled` request view.
   * @throws {CreatorStageError} when the request is in a non-cancellable status.
   */
  async cancel(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CreatorRequestView> {
    this.requireLoader();
    return this.serialize(id, async () => {
      const row = await this.row(id, ...args);
      this.requireStatus(row, ["draft", "planned", "preview", "approved", "failed"], "cancel");
      const next = new CreatorRequest({
        ...row,
        status: "cancelled",
        error: undefined,
        updatedAt: Date.now(),
      });
      const updated = await this.requests().update(next, ...this.args(args));
      await this.audit(row.id, "cancel", "request", "ok", "Request cancelled", {}, args);
      return this.view(updated);
    });
  }

  /**
   * @description Deletes a creator request and its sandbox workspace.
   * @summary Refuses to delete an `applied` request; the request must be rolled
   * back first. Records a `remove` audit event, deletes the row, and best-effort
   * cleans the workspace.
   * @param {string} id The request id.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<{ id: string; removed: boolean }>} the deleted id and a `removed` flag.
   * @throws {CreatorStageError} when the request is still applied.
   */
  async remove(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<{ id: string; removed: boolean }> {
    this.requireLoader();
    return this.serialize(id, async () => {
      const row = await this.row(id, ...args);
      if (row.status === "applied") {
        throw new CreatorStageError(
          "Roll the request back before deleting it"
        );
      }
      await this.audit(row.id, "remove", "request", "ok", "Request deleted", {}, args);
      await this.requests().delete(row.id, ...this.args(args));
      await cleanupWorkspace(this.settings, row.id).catch(() => undefined);
      return { id: row.id, removed: true };
    });
  }

  /**
   * @description Returns the redacted audit trail for a request.
   * @param {string} id The request id.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<CreatorAuditView[]>} audit events for the request, oldest first.
   * @throws {CreatorRequestNotFoundError} when the request does not exist.
   */
  async auditTrail(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CreatorAuditView[]> {
    this.requireLoader();
    await this.row(id, ...args);
    const events = (await this.audits()
      .select()
      .execute(...this.args(args))) as CreatorAuditEvent[];
    return events
      .filter((event) => event.requestId === id)
      .sort((left, right) => left.createdAt - right.createdAt)
      .map((event) => this.auditView(event));
  }

  /**
   * @description Validates and redacts an optional target package name.
   * @param {unknown} value The candidate target.
   * @return {string | undefined} the parsed, redacted package name, or `undefined`.
   * @throws {CreatorPipelineError} when the target is not a string or is too long.
   */
  private optionalTarget(value: unknown): string | undefined {
    const target = optionalString(value, "target", 214);
    if (!target) return undefined;
    return redactSecrets(parsePackageName(target), this.environment);
  }

  /**
   * @description Returns the configured plugin loader or fails.
   * @return {CreatorPluginOperations} the configured loader.
   * @throws {CreatorSandboxError} when the pipeline has no loader.
   */
  private requireLoader(): CreatorPluginOperations {
    if (!this.loader) {
      throw new CreatorSandboxError(
        "The creator pipeline is not configured; the creator plugin is not active"
      );
    }
    return this.loader;
  }

  /**
   * @description Lazily builds and caches the request repository.
   * @return {ModelService<CreatorRequest>} the request model service.
   */
  private requests(): ModelService<CreatorRequest> {
    if (!this.requestRepo) {
      this.requestRepo = ModelService.forModel<
        CreatorRequest,
        ModelService<CreatorRequest>
      >(CreatorRequest);
    }
    return this.requestRepo;
  }

  /**
   * @description Lazily builds and caches the audit repository.
   * @return {ModelService<CreatorAuditEvent>} the audit model service.
   */
  private audits(): ModelService<CreatorAuditEvent> {
    if (!this.auditRepo) {
      this.auditRepo = ModelService.forModel<
        CreatorAuditEvent,
        ModelService<CreatorAuditEvent>
      >(CreatorAuditEvent);
    }
    return this.auditRepo;
  }

  /**
   * @description Prepends the configured decaf context to model call args.
   * @param {MaybeContextualArg<any>[]} extra Trailing caller arguments.
   * @return {MaybeContextualArg<any>[]} the context-prefixed argument list.
   */
  private args(
    extra: MaybeContextualArg<any>[]
  ): MaybeContextualArg<any>[] {
    return this.decafContext
      ? [this.decafContext as MaybeContextualArg<any>, ...extra]
      : extra;
  }

  /**
   * @description Reads a request row, mapping a missing row to a domain error.
   * @param {string} id The request id.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<CreatorRequest>} the persisted request row.
   * @throws {CreatorPipelineError} when the id is invalid.
   * @throws {CreatorRequestNotFoundError} when the request does not exist.
   */
  private async row(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CreatorRequest> {
    const key = safeId(id);
    try {
      return await this.requests().read(key, ...this.args(args));
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new CreatorRequestNotFoundError(`Creator request "${key}" was not found`);
      }
      throw error;
    }
  }

  /**
   * @description Returns a request's plan or fails.
   * @param {CreatorRequest} row The request row.
   * @return {CreatorPlan} the stored plan.
   * @throws {CreatorStageError} when the request has no plan.
   */
  private requirePlan(row: CreatorRequest): CreatorPlan {
    if (!row.plan) {
      throw new CreatorStageError("The request has no plan yet");
    }
    return row.plan;
  }

  /**
   * @description Asserts that a request is in an allowed status.
   * @param {CreatorRequest} row The request row.
   * @param {readonly CreatorRequestStatus[]} allowed Statuses that permit the action.
   * @param {string} action The action name used in the error message.
   * @return {void}
   * @throws {CreatorStageError} when the current status is not allowed.
   */
  private requireStatus(
    row: CreatorRequest,
    allowed: readonly CreatorRequestStatus[],
    action: string
  ): void {
    if (!allowed.includes(row.status)) {
      throw new CreatorStageError(
        `Cannot ${action} a creator request in status "${row.status}"`
      );
    }
  }

  /**
   * @description Derives the idempotency key for an apply.
   * @param {CreatorRequest} row The request row.
   * @param {CreatorPlan} plan The request plan.
   * @return {string} SHA-256 over the request id, plan hash, and approval time.
   */
  private applyKey(row: CreatorRequest, plan: CreatorPlan): string {
    return createHash("sha256")
      .update(
        JSON.stringify({
          request: row.id,
          plan: plan.planHash,
          approval: row.approval?.at ?? 0,
        })
      )
      .digest("hex");
  }

  /**
   * @description Derives the idempotency key for a rollback.
   * @param {CreatorRequest} row The request row.
   * @return {string} SHA-256 over the request id and apply time.
   */
  private rollbackKey(row: CreatorRequest): string {
    return createHash("sha256")
      .update(JSON.stringify({ request: row.id, applied: row.apply?.at ?? 0 }))
      .digest("hex");
  }

  /**
   * @description Projects a loader plugin status into the apply result shape.
   * @param {CreatorPluginStatus} status The loader-reported status.
   * @return {CreatorApplyPlugin} the sanitized plugin details.
   */
  private applyPlugin(status: CreatorPluginStatus): CreatorApplyPlugin {
    return {
      name: status.name,
      version: status.version,
      enabled: status.enabled,
      bundles: [...status.bundles],
      ...(status.trustModel ? { trustModel: status.trustModel } : {}),
    };
  }

  /**
   * @description Toggles a plugin when the loader supports it.
   * @param {CreatorPluginOperations} loader The plugin loader.
   * @param {string} name The plugin name.
   * @param {boolean} enabled The desired enabled state.
   * @return {Promise<void>} resolves after the toggle, or immediately when unsupported.
   */
  private async setEnabled(
    loader: CreatorPluginOperations,
    name: string,
    enabled: boolean
  ): Promise<void> {
    if (typeof loader.setEnabled !== "function") return;
    await loader.setEnabled(name, enabled);
  }

  /**
   * @description Best-effort restores the pre-apply plugin snapshot after a
   * failed update or remove.
   * @summary Reinstalls the retained backup directory when present, removing a
   * partially installed replacement first, and restores the prior enabled state.
   * Failures are logged and swallowed so the original apply error stays
   * authoritative.
   * @param {CreatorPluginOperations} loader The plugin loader.
   * @param {WorkspacePaths} paths The per-request sandbox paths.
   * @param {CreatorPluginStatus} previous The status captured before apply.
   * @param {boolean} wasEnabled Whether the plugin was enabled before apply.
   * @param {MaybeContextualArg<any>[]} args Trailing decaf contextual arguments.
   * @return {Promise<void>} resolves after the restore attempt.
   */
  private async restoreBackup(
    loader: CreatorPluginOperations,
    paths: { backupDir: string },
    previous: CreatorPluginStatus,
    wasEnabled: boolean,
    args: MaybeContextualArg<any>[]
  ): Promise<void> {
    try {
      const statuses = await loader
        .status(...this.args(args))
        .catch(() => [] as CreatorPluginStatus[]);
      if (statuses.some((entry) => entry.name === previous.name)) {
        await loader
          .remove(previous.name, ...this.args(args))
          .catch(() => undefined);
      }
      const restored = await loader.install(
        paths.backupDir,
        {},
        ...this.args(args)
      );
      if (wasEnabled && restored) {
        await this.setEnabled(loader, restored.name, true).catch(
          () => undefined
        );
      }
      log.info("Restored the pre-apply plugin snapshot", {
        pluginName: previous.name,
      });
    } catch (error: unknown) {
      log.error("Failed to restore the pre-apply plugin snapshot", {
        pluginName: previous.name,
        reason: this.errorMessage(error),
      });
    }
  }

  /**
   * @description Scans request metadata and sandbox files for secrets.
   * @param {CreatorRequest} row The request row.
   * @param {CreatorPlan} plan The request plan.
   * @param {PackageIdentity} identity The built package identity.
   * @param {string} directory The directory whose files are scanned.
   * @param {TreeResult} tree The hashed tree to scan.
   * @return {Promise<ReturnType<typeof scanSecrets>>} the merged scan result.
   */
  private async scan(
    row: CreatorRequest,
    plan: CreatorPlan,
    identity: PackageIdentity,
    directory: string,
    tree: TreeResult
  ): Promise<ReturnType<typeof scanSecrets>> {
    const base = scanSecrets(
      [
        row.prompt,
        plan.summary,
        identity.name,
        identity.version,
        identity.id ?? "",
        identity.entry ?? "",
        ...identity.bundles,
        ...identity.capabilities,
      ].join("\n"),
      this.environment
    );
    const files =
      tree.files.size > 0
        ? await scanPackageSecrets(
            directory,
            tree.files.entries(),
            50,
            200_000,
            this.environment
          ).catch(() => ({
            found: false,
            kinds: [],
            secretReferences: [],
          }))
        : { found: false, kinds: [], secretReferences: [] };
    return {
      found: base.found || files.found,
      kinds: [...new Set([...base.kinds, ...files.kinds])].sort(),
      secretReferences: [
        ...new Set([...base.secretReferences, ...files.secretReferences]),
      ].sort(),
    };
  }

  /**
   * @description Writes a redacted audit event, swallowing persistence errors.
   * @param {string} requestId The request the event belongs to.
   * @param {string} stage The pipeline stage.
   * @param {string} action The action label.
   * @param {CreatorAuditOutcome} outcome The stage outcome.
   * @param {string} [message] Optional redacted message.
   * @param {Record<string, unknown>} [metadata] Optional redacted metadata.
   * @param {MaybeContextualArg<any>[]} [args] Trailing decaf contextual arguments.
   * @return {Promise<void>} resolves after the attempt; failures are logged.
   */
  private async audit(
    requestId: string,
    stage: string,
    action: string,
    outcome: CreatorAuditOutcome,
    message?: string,
    metadata?: Record<string, unknown>,
    args: MaybeContextualArg<any>[] = []
  ): Promise<void> {
    try {
      const event = new CreatorAuditEvent({
        id: randomUUID(),
        requestId,
        stage,
        action,
        outcome,
        ...(message
          ? { message: redactSecrets(message, this.environment) }
          : {}),
        ...(metadata
          ? { metadata: redactDeep(metadata, this.environment) }
          : {}),
        createdAt: Date.now(),
      });
      await this.audits().create(event, ...this.args(args));
    } catch (error: unknown) {
      log.error("Failed to write a creator audit event", {
        requestId,
        stage,
        reason: this.errorMessage(error),
      });
    }
  }

  /**
   * @description Records a stage failure and best-effort marks the request `failed`.
   * @summary Applied or rolled-back requests keep their status and only receive
   * a failure audit event. Persistence problems are swallowed.
   * @param {string} id The request id.
   * @param {string} stage The failing stage.
   * @param {unknown} error The thrown value.
   * @param {MaybeContextualArg<any>[]} args Trailing decaf contextual arguments.
   * @return {Promise<void>} resolves after the attempt.
   */
  private async fail(
    id: string,
    stage: string,
    error: unknown,
    args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const message = this.errorMessage(error);
    try {
      const row = await this.row(id, ...args);
      if (row.status === "applied" || row.status === "rolled_back") {
        await this.audit(row.id, stage, stage, "failed", message, {}, args);
        return;
      }
      const next = new CreatorRequest({
        ...row,
        status: "failed",
        error: message,
        updatedAt: Date.now(),
      });
      await this.requests().update(next, ...this.args(args));
      await this.audit(row.id, stage, stage, "failed", message, {}, args);
    } catch {
      return;
    }
  }

  /**
   * @description Extracts and redacts an error message.
   * @param {unknown} error The thrown value.
   * @return {string} the redacted message.
   */
  private errorMessage(error: unknown): string {
    const detail = error instanceof Error ? error.message : String(error);
    return redactSecrets(detail, this.environment);
  }

  /**
   * @description Projects a stored request into a fully redacted view.
   * @param {CreatorRequest} row The stored request.
   * @return {CreatorRequestView} the redacted client-facing view.
   */
  private view(row: CreatorRequest): CreatorRequestView {
    const view: CreatorRequestView = {
      id: row.id,
      prompt: redactSecrets(row.prompt, this.environment),
      action: row.action,
      ...(row.target ? { target: redactSecrets(row.target, this.environment) } : {}),
      ...(row.registry
        ? { registry: redactSecrets(row.registry, this.environment) }
        : {}),
      status: row.status,
      ...(row.plan ? { plan: redactDeep(row.plan, this.environment) } : {}),
      ...(row.preview
        ? { preview: redactDeep(row.preview, this.environment) }
        : {}),
      ...(row.diff ? { diff: redactDeep(row.diff, this.environment) } : {}),
      ...(row.approval
        ? { approval: redactDeep(row.approval, this.environment) }
        : {}),
      ...(row.apply ? { apply: redactDeep(row.apply, this.environment) } : {}),
      ...(row.rollback
        ? { rollback: redactDeep(row.rollback, this.environment) }
        : {}),
      ...(row.error ? { error: redactSecrets(row.error, this.environment) } : {}),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
    return redactDeep(view, this.environment);
  }

  /**
   * @description Projects a stored audit event into a redacted view.
   * @param {CreatorAuditEvent} event The stored audit event.
   * @return {CreatorAuditView} the redacted audit view.
   */
  private auditView(event: CreatorAuditEvent): CreatorAuditView {
    return {
      id: event.id,
      requestId: event.requestId,
      stage: event.stage,
      action: event.action,
      outcome: event.outcome,
      ...(event.message
        ? { message: redactSecrets(event.message, this.environment) }
        : {}),
      ...(event.metadata
        ? { metadata: redactDeep(event.metadata, this.environment) }
        : {}),
      createdAt: event.createdAt,
    };
  }

  /**
   * @description Serializes stage work per request id.
   * @summary Chains a task behind any in-flight task for the same request so
   * plan/build/apply/rollback for one request never interleave, releasing the
   * lock when the task settles.
   * @template T The task result type.
   * @param {string} id The request id.
   * @param {function(): Promise<T>} task The critical-section task.
   * @return {Promise<T>} the task result.
   * @throws {CreatorPipelineError} when the id is invalid.
   */
  private async serialize<T>(
    id: string,
    task: () => Promise<T>
  ): Promise<T> {
    const key = safeId(id);
    const previous = this.locks.get(key) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => gate);
    this.locks.set(key, chained);
    await previous;
    try {
      return await task();
    } finally {
      release();
      if (this.locks.get(key) === chained) this.locks.delete(key);
    }
  }
}
