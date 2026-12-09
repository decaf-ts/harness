import "reflect-metadata";
import type { ModelService } from "@decaf-ts/core";
import { Model } from "@decaf-ts/decorator-validation";
import {
  ConflictError,
  InternalError,
  NotFoundError,
  OperationKeys,
  type PrimaryKeyType,
} from "@decaf-ts/db-decorators";

/**
 * @description Normalises a persisted optimistic-concurrency token.
 * @summary Returns the value unchanged when it is a finite number, falling back
 * to `0` when it is missing, `undefined`, `null`, `NaN`, or otherwise
 * non-finite. This makes legacy run rows that predate the `version` column (or
 * rows persisted with a non-finite token) comparable, so a conditional update
 * sees a usable expected value instead of `NaN`/`undefined`.
 * @param {unknown} value - the raw `version` value read from the adapter.
 * @returns {number} the finite version, or `0` when the input is not a finite number.
 * @function normalizeVersion
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function normalizeVersion(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

type AnyRecord = Record<string, any>;

interface VersionedAdapter {
  constructor: { name: string };
  client?: Map<string, Map<PrimaryKeyType, AnyRecord>>;
  lock?: {
    acquire(name: string): Promise<void>;
    release(name: string): void;
  };
  fs?: { readFile(path: string, encoding: string): Promise<string> };
  ensureReady?: () => Promise<void>;
  recordPath?: (table: string, id: PrimaryKeyType) => string;
  writeRecord?: (
    table: string,
    id: PrimaryKeyType,
    record: AnyRecord
  ) => Promise<void>;
  syncIndexesForWrite?: (
    clazz: any,
    table: string,
    id: PrimaryKeyType,
    record: AnyRecord,
    previous?: AnyRecord
  ) => Promise<void>;
  prepare?: (
    model: any,
    ...args: any[]
  ) => { record: AnyRecord; id: PrimaryKeyType; transient?: AnyRecord };
  revert?: (
    record: AnyRecord,
    clazz: any,
    id: PrimaryKeyType,
    transient?: AnyRecord,
    ...args: any[]
  ) => any;
}

/**
 * @description Resolve the version to persist for a conditional update.
 * @summary Uses the caller-supplied `record.version` when it is a finite number,
 * falling back to `expectedVersion + 1` when the prepared record carries a
 * missing or non-finite `version` (for example a model whose `version` was not
 * advanced before the call). The fallback keeps the row moving forward by
 * exactly one version per successful compare-and-swap instead of persisting
 * `NaN`/`undefined`.
 * @param {AnyRecord} record - the prepared record carrying the caller's next version.
 * @param {number} expectedVersion - the version the caller observed.
 * @returns {number} `record.version` when finite, otherwise `expectedVersion + 1`.
 * @function nextVersion
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
function nextVersion(record: AnyRecord, expectedVersion: number): number {
  return typeof record.version === "number" && Number.isFinite(record.version)
    ? record.version
    : expectedVersion + 1;
}

function versionConflict(
  tableName: string,
  id: PrimaryKeyType,
  expectedVersion: number,
  stored: number
): ConflictError {
  return new ConflictError(
    `Version mismatch for ${tableName} ${String(
      id
    )}: expected ${expectedVersion}, found ${stored}`
  );
}

/**
 * @description Performs the adapter-level compare-and-swap for a run row.
 * @summary Reaches into the active RAM or filesystem adapter to compare the
 * authoritative persisted `version` against `expectedVersion` and write only on
 * a match. This keeps the whole harness change outside `@decaf-ts/core`:
 * - The **filesystem** adapter is detected by its `recordPath`/`writeRecord`
 *   members; the record is re-read **from disk** (not the debounced in-process
 *   cache) under the adapter's cross-process `FilesystemMultiLock`, so two OS
 *   processes sharing one persistence root cannot both win — the loser reads the
 *   winner's committed version and receives a {@link ConflictError} (409).
 * - The **RAM** adapter is detected by its in-process table `client`/`lock`; the
 *   compare and write happen under the same per-table lock, so two callers in
 *   one process serialise and the loser receives the same {@link ConflictError}.
 * Any other adapter raises {@link InternalError} rather than degrading to a
 * non-atomic read–compare–write.
 *
 * The version written is the prepared record's finite `version`, or
 * `expectedVersion + 1` when that value is non-finite; a stored legacy token is
 * normalised to `0` before the comparison.
 * @param {VersionedAdapter} adapter - the active persistence adapter.
 * @param {any} clazz - the model constructor / table.
 * @param {PrimaryKeyType} id - the record primary key.
 * @param {AnyRecord} record - the prepared record carrying the next version.
 * @param {number} expectedVersion - the version the caller observed.
 * @returns {Promise<AnyRecord>} the persisted record.
 * @throws {NotFoundError} when the record does not exist.
 * @throws {ConflictError} when the stored version differs from `expectedVersion`.
 * @throws {InternalError} when the adapter supports neither strategy.
 * @function compareAndSwapVersion
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
async function compareAndSwapVersion(
  adapter: VersionedAdapter,
  clazz: any,
  id: PrimaryKeyType,
  record: AnyRecord,
  expectedVersion: number
): Promise<AnyRecord> {
  const tableName = Model.tableName(clazz);
  const isFilesystem =
    typeof adapter.recordPath === "function" &&
    typeof adapter.writeRecord === "function" &&
    typeof adapter.fs?.readFile === "function";

  if (isFilesystem) {
    if (typeof adapter.ensureReady === "function") await adapter.ensureReady();
    const lock = adapter.lock;
    if (!lock) throw new InternalError(`Adapter ${adapter.constructor.name} has no lock`);
    await lock.acquire(tableName);
    try {
      let payload: { record?: AnyRecord } | undefined;
      try {
        const raw = await adapter.fs!.readFile(
          adapter.recordPath!(tableName, id),
          "utf8"
        );
        payload = JSON.parse(raw);
      } catch {
        payload = undefined;
      }
      if (!payload)
        throw new NotFoundError(
          `Record with id ${id} not found in table ${tableName}`
        );
      const stored = normalizeVersion(payload.record?.version);
      if (stored !== expectedVersion)
        throw versionConflict(tableName, id, expectedVersion, stored);
      const previous = payload.record;
      const next = Object.assign({}, record, {
        version: nextVersion(record, expectedVersion),
      });
      await adapter.writeRecord!(tableName, id, next);
      let map = adapter.client?.get(tableName);
      if (!map) {
        map = new Map<PrimaryKeyType, AnyRecord>();
        adapter.client?.set(tableName, map);
      }
      map.set(id as any, next);
      if (typeof adapter.syncIndexesForWrite === "function")
        await adapter.syncIndexesForWrite(clazz, tableName, id, next, previous);
      return next;
    } finally {
      lock.release(tableName);
    }
  }

  const lock = adapter.lock;
  const table = adapter.client?.get(tableName);
  if (!lock || !adapter.client)
    throw new InternalError(
      `Adapter ${adapter.constructor.name} does not support conditional versioned updates`
    );
  await lock.acquire(tableName);
  try {
    if (!table) throw new NotFoundError(`Table ${tableName} not found`);
    if (!table.has(id as any))
      throw new NotFoundError(
        `Record with id ${id} not found in table ${tableName}`
      );
    const stored = normalizeVersion(table.get(id as any)?.version);
    if (stored !== expectedVersion)
      throw versionConflict(tableName, id, expectedVersion, stored);
    const next = Object.assign({}, record, {
      version: nextVersion(record, expectedVersion),
    });
    table.set(id as any, next);
    return next;
  } finally {
    lock.release(tableName);
  }
}

/**
 * @description Conditionally updates a model only when its stored version matches.
 * @summary Harness-local equivalent of a repository compare-and-swap: prepares
 * the model through its repository, delegates the authoritative compare/write
 * to {@link compareAndSwapVersion} against the active RAM or filesystem adapter,
 * then reverts the persisted record back to a model. The caller supplies
 * `model.version` (normally `expectedVersion + 1`), which is the version the
 * record is written with; if it is missing or non-finite the write falls back to
 * `expectedVersion + 1`. The adapter compares the exact token the caller
 * observed. Because the comparison happens at the
 * adapter boundary under the adapter's own lock, a stale claim shared across
 * callers or processes is rejected with {@link ConflictError} (409) instead of
 * silently overwriting a newer version.
 * @template M - the model type.
 * @param {ModelService<M>} service - the model service whose repository/adapter to use.
 * @param {M} model - the model carrying the new state and next version.
 * @param {number} expectedVersion - the version the caller observed.
 * @param {...any[]} args - contextual arguments.
 * @returns {Promise<M>} the persisted model.
 * @throws {NotFoundError} when the record does not exist.
 * @throws {ConflictError} when the stored version differs from `expectedVersion`.
 * @throws {InternalError} when the adapter cannot prepare models or supports no CAS strategy.
 * @function updateIfVersion
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export async function updateIfVersion<M extends Model>(
  service: ModelService<M>,
  model: M,
  expectedVersion: number,
  ...args: any[]
): Promise<M> {
  const repo = service.repo as any;
  const adapter = repo.adapter as VersionedAdapter;
  const clazz = repo.class;
  const { ctx } = await repo.logCtx(args, OperationKeys.UPDATE, true);
  if (typeof adapter.prepare !== "function")
    throw new InternalError(
      `Adapter ${adapter.constructor.name} cannot prepare models`
    );
  const { record, id, transient } = adapter.prepare(model, ctx);
  const persisted = await compareAndSwapVersion(
    adapter,
    clazz,
    id,
    record,
    expectedVersion
  );
  return adapter.revert!(persisted, clazz, id, transient, ctx) as M;
}
