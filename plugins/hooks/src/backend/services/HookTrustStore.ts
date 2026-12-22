/**
 * @module harness-hooks/backend/services/HookTrustStore
 * @description Project-scope hook file trust records (door 3).
 * @summary Keeps one {@link HookTrustRecord} per workspace and source through
 * the decaf persistence. A project file runs only while its current sha256
 * equals the trusted one; a changed file fails closed.
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { HooksError } from "../../shared/errors.js";
import { HookTrustRecord } from "../models/HookTrustRecord.js";

function recordId(workspace: string, sourceId: string): string {
  return createHash("sha256").update(`${workspace}\u0000${sourceId}`).digest("hex");
}

/**
 * @description Trust records for project-scope hook source files
 * @class HookTrustStore
 * @extends Service
 * @category Plugins
 */
@service("harness-hooks-trust")
export class HookTrustStore extends Service {
  private persistence?: ModelService<HookTrustRecord>;
  private queue: Promise<unknown> = Promise.resolve();

  /**
   * @description Whether a project source sha256 is trusted for a workspace
   * @param {string} workspace - absolute workspace directory.
   * @param {string} sourceId - configured source id.
   * @param {string} sha256 - current file sha256.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<boolean>} true only when a record matches the exact sha256.
   * @method isTrusted
   */
  async isTrusted(
    workspace: string,
    sourceId: string,
    sha256: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    await this.logCtx(args, "isTrusted", true);
    if (!workspace || !sourceId || !sha256) return false;
    const record = await this.row(workspace, sourceId, ...args);
    return record?.sha256 === sha256;
  }

  /**
   * @description Record trust for one source file at its current sha256
   * @param {string} workspace - absolute workspace directory.
   * @param {string} sourceId - configured source id.
   * @param {string} sha256 - trusted file sha256.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<HookTrustRecord>} the persisted record.
   * @method trust
   */
  async trust(
    workspace: string,
    sourceId: string,
    sha256: string,
    ...args: MaybeContextualArg<any>
  ): Promise<HookTrustRecord> {
    await this.logCtx(args, "trust", true);
    if (!workspace || !sourceId || !sha256) {
      throw new HooksError(
        "A trust record requires a workspace, source id and sha256",
        "HooksValidationError",
        400
      );
    }
    const record = new HookTrustRecord({
      id: recordId(workspace, sourceId),
      workspace,
      sourceId,
      sha256,
      trustedAt: Date.now(),
    });
    await this.enqueue(async () => {
      if (await this.row(workspace, sourceId, ...args)) await this.repo().update(record, ...args);
      else await this.repo().create(record, ...args);
    });
    return record;
  }

  /**
   * @description Remove the trust record of one project source
   * @param {string} workspace - absolute workspace directory.
   * @param {string} sourceId - configured source id.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<boolean>} true when a record existed and was removed.
   * @method untrust
   */
  async untrust(
    workspace: string,
    sourceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    await this.logCtx(args, "untrust", true);
    return this.enqueue(async () => {
      if (!(await this.row(workspace, sourceId, ...args))) return false;
      await this.repo().delete(recordId(workspace, sourceId), ...(args as []));
      return true;
    });
  }

  /**
   * @description List trust records, optionally filtered by workspace
   * @param {string} [workspace] - workspace filter.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<HookTrustRecord[]>} the records.
   * @method list
   */
  async list(workspace?: string, ...args: MaybeContextualArg<any>): Promise<HookTrustRecord[]> {
    await this.logCtx(args, "list", true);
    const all = (await this.repo().select().execute(...args)) as HookTrustRecord[];
    return workspace ? all.filter((record) => record.workspace === workspace) : all;
  }

  private repo(): ModelService<HookTrustRecord> {
    this.persistence ??= ModelService.forModel<HookTrustRecord, ModelService<HookTrustRecord>>(
      HookTrustRecord
    );
    return this.persistence;
  }

  private async row(
    workspace: string,
    sourceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<HookTrustRecord | undefined> {
    try {
      return await this.repo().read(recordId(workspace, sourceId), ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private enqueue<T>(change: () => Promise<T>): Promise<T> {
    const run = this.queue.then(change, change);
    this.queue = run.catch(() => undefined);
    return run;
  }
}
