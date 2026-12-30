/**
 * @module harness-hooks/backend/services/HookStore
 * @description The single owner of the managed hooks.
 * @summary User hooks are one {@link UserHookRecord} each, kept through the
 * decaf persistence. Project hooks live under the `hooks` key of
 * `<workspace>/.harness/settings[.local].json` in Claude's shape; unrelated
 * keys are kept and an unreadable file is never rewritten. Writes are
 * serialized and atomic. A project file stays trusted across an edit only when
 * it was trusted, or absent, before it.
 */
import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rename, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import type { HookDialect, MatcherGroup } from "../../shared/contracts.js";
import {
  hookCommandsOf,
  hookEventMap,
  hookTypeOf,
  parseHookConfig,
} from "../../shared/protocol/parse.js";
import {
  HOOK_EVENTS,
  PROJECT_HOOK_SOURCE_IDS,
  validateHookInput,
  type HookEntry,
  type HookInput,
  type HookPatch,
  type HookStoreErrorCode,
  type ProjectHookFile,
} from "../../shared/store.js";
import type { LoadedHookSource } from "../sources/load-sources.js";
import { UserHookRecord } from "../models/UserHookRecord.js";
import type { HookTrustStore } from "./HookTrustStore.js";

/** Where a mutation applies: no `root` means the user scope. */
export interface HookTarget {
  /** Canonical workspace root of a project scope. */
  readonly root?: string;
  readonly file?: ProjectHookFile;
}

/** Outcome of a store operation. */
export type HookStoreResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly code: HookStoreErrorCode };

/** State of one project hook file. */
export interface ProjectHookFileState {
  readonly sourceId: string;
  readonly sha256: string;
  readonly trusted: boolean;
  readonly commands: string[];
}

/**
 * Events of one project file, as written. Values this store does not recognise
 * are carried along untouched.
 */
type HooksMap = Record<string, unknown>;
type HookGroup = Record<string, unknown> & { hooks: unknown[] };

/**
 * @description Deterministic identity of a hook within its file
 * @param {string} event - event name.
 * @param {string | undefined} matcher - matcher, when any.
 * @param {string} command - command line.
 * @return {string} 16 hex characters.
 * @function hookId
 * @category Hooks
 */
export function hookId(event: string, matcher: string | undefined, command: string): string {
  return createHash("sha256")
    .update(`${event}\0${matcher ?? ""}\0${command}`)
    .digest("hex")
    .slice(0, 16);
}

function isGroup(value: unknown): value is HookGroup {
  return isPlainObject(value) && Array.isArray(value["hooks"]);
}

function commandOf(hook: unknown): string | undefined {
  if (!isPlainObject(hook) || hookTypeOf(hook) !== "command") return undefined;
  const command = hook["command"];
  return typeof command === "string" && command.trim() !== "" ? command : undefined;
}

/**
 * Splits a project document into its event map and the keys that stay outside
 * it. A bare event map (no `hooks` object) is read as the runner reads it and
 * is written back under `hooks`.
 */
function splitDocument(document: Record<string, unknown>): { map: HooksMap; rest: Record<string, unknown> } {
  const source = hookEventMap(document) ?? {};
  if (source !== document) return { map: source, rest: document };
  const map: HooksMap = {};
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(document)) {
    if (HOOK_EVENTS.includes(key) && Array.isArray(value)) map[key] = value;
    else rest[key] = value;
  }
  return { map, rest };
}

function groupsOf(map: HooksMap): Array<[string, HookGroup]> {
  return Object.entries(map).flatMap(([event, groups]) =>
    Array.isArray(groups)
      ? groups.filter(isGroup).map((group): [string, HookGroup] => [event, group])
      : []
  );
}

function matcherOf(group: Record<string, unknown>): string | undefined {
  return typeof group["matcher"] === "string" && group["matcher"] !== "" ? group["matcher"] : undefined;
}

function rowsOf(map: HooksMap): HookEntry[] {
  const rows: HookEntry[] = [];
  for (const [event, group] of groupsOf(map)) {
    const matcher = matcherOf(group);
    for (const hook of group.hooks) {
      const command = commandOf(hook);
      if (command === undefined) continue;
      const { timeout, timeoutSec, enabled } = hook as Record<string, unknown>;
      const seconds = typeof timeout === "number" ? timeout : timeoutSec;
      rows.push({
        id: hookId(event, matcher, command),
        event,
        ...(matcher !== undefined ? { matcher } : {}),
        command,
        ...(typeof seconds === "number" ? { timeoutSec: seconds } : {}),
        dialect: "claude-code",
        enabled: enabled !== false,
      });
    }
  }
  return rows;
}

function hookJson(hook: HookInput, enabled: boolean, previous: Record<string, unknown> = {}) {
  const { timeout: _timeout, timeoutSec: _timeoutSec, ...rest } = previous;
  void _timeout;
  void _timeoutSec;
  return {
    ...rest,
    type: "command",
    command: hook.command,
    ...(hook.timeoutSec !== undefined ? { timeout: hook.timeoutSec } : {}),
    enabled,
  };
}

/** Every handler object of the row `id`, where it sits. */
function handlersOf(map: HooksMap, id: string): Array<Record<string, unknown>> {
  return groupsOf(map).flatMap(([event, group]) =>
    group.hooks.filter((hook): hook is Record<string, unknown> => {
      const command = commandOf(hook);
      return command !== undefined && hookId(event, matcherOf(group), command) === id;
    })
  );
}

/** Removes the row `id` from the map, returning the removed hook object. */
function takeFromMap(map: HooksMap, id: string): Record<string, unknown> | undefined {
  const found = new Set<unknown>(handlersOf(map, id));
  if (!found.size) return undefined;
  for (const [event, groups] of Object.entries(map)) {
    if (!Array.isArray(groups)) continue;
    const kept = groups.filter((group) => {
      if (!isGroup(group)) return true;
      const before = group.hooks.length;
      group.hooks = group.hooks.filter((hook) => !found.has(hook));
      return group.hooks.length > 0 || before === 0;
    });
    if (kept.length) map[event] = kept;
    else delete map[event];
  }
  return [...found].pop() as Record<string, unknown>;
}

function addToMap(map: HooksMap, hook: HookInput, json: Record<string, unknown>): void {
  const groups = (Array.isArray(map[hook.event]) ? map[hook.event] : (map[hook.event] = [])) as unknown[];
  const group = groups.filter(isGroup).find((entry) => matcherOf(entry) === hook.matcher);
  if (group) group.hooks.push(json);
  else groups.push({ ...(hook.matcher !== undefined ? { matcher: hook.matcher } : {}), hooks: [json] });
}

/** Whether a patch only switches the hook. */
function onlySwitches(patch: HookPatch): boolean {
  return (
    patch.enabled !== undefined &&
    Object.entries(patch).every(([key, value]) => key === "enabled" || value === undefined)
  );
}

async function writeAtomic(path: string, data: unknown): Promise<string> {
  const text = `${JSON.stringify(data, null, 2)}\n`;
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, text, "utf8");
  await rename(temp, path);
  return text;
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

async function readOptional(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

function isInside(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target));
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/** Refuses a project file whose real location leaves its workspace. */
async function insideRoot(root: string, path: string): Promise<boolean> {
  const realRoot = await realpath(root);
  for (const candidate of [path, dirname(path)]) {
    try {
      const real = await realpath(candidate);
      if (!isInside(realRoot, real)) return false;
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") return false;
    }
  }
  return true;
}

/**
 * @description Path of one project hook file
 * @param {string} root - workspace root.
 * @param {ProjectHookFile} file - file name.
 * @return {string} the absolute path.
 * @function projectHookFile
 * @category Hooks
 */
export function projectHookFile(root: string, file: ProjectHookFile = "settings.json"): string {
  return join(root, ".harness", file);
}

/**
 * @description Store of the user and project managed hooks
 * @class HookStore
 * @extends Service
 * @category Plugins
 */
@service("harness-hooks-store")
export class HookStore extends Service {
  private persistence?: ModelService<UserHookRecord>;
  private queue: Promise<unknown> = Promise.resolve();

  private repo(): ModelService<UserHookRecord> {
    this.persistence ??= ModelService.forModel<UserHookRecord, ModelService<UserHookRecord>>(
      UserHookRecord
    );
    return this.persistence;
  }

  /** The stored user hooks in run order. */
  private async userRows(...args: MaybeContextualArg<any>): Promise<UserHookRecord[]> {
    try {
      const rows = (await this.repo().select().execute(...args)) as UserHookRecord[];
      return rows.sort((a, b) => a.order - b.order);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return [];
      throw error;
    }
  }

  private async userHooks(...args: MaybeContextualArg<any>): Promise<HookEntry[]> {
    return (await this.userRows(...args)).map(
      (row) => ({ id: row.id, ...JSON.parse(row.hook) }) as HookEntry
    );
  }

  private record(entry: HookEntry, order: number): UserHookRecord {
    const { id, ...hook } = entry;
    return new UserHookRecord({ id, hook: JSON.stringify(hook), order });
  }

  /**
   * @description List the hooks of one scope
   * @param {HookTarget} target - user scope, or a project file.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<HookEntry[]>} the rows; empty for a missing or unreadable file.
   * @method list
   */
  async list(target: HookTarget, ...args: MaybeContextualArg<any>): Promise<HookEntry[]> {
    await this.logCtx(args, "list", true);
    if (!target.root) return this.userHooks(...args);
    try {
      const path = projectHookFile(target.root, target.file);
      const text = await readOptional(path);
      return text === undefined ? [] : rowsOf(splitDocument(JSON.parse(text)).map);
    } catch {
      return [];
    }
  }

  /**
   * @description The enabled user hooks as runnable sources, one per dialect
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<LoadedHookSource[]>} sources in the loader's shape.
   * @method userSources
   */
  async userSources(...args: MaybeContextualArg<any>): Promise<LoadedHookSource[]> {
    await this.logCtx(args, "userSources", true);
    const hooks = (await this.userHooks(...args)).filter((hook) => hook.enabled === true);
    return (["claude-code", "codex"] as HookDialect[]).flatMap((dialect) => {
      const map: Record<string, MatcherGroup[]> = {};
      for (const hook of hooks.filter((entry) => entry.dialect === dialect)) {
        (map[hook.event] ??= []).push({
          ...(hook.matcher !== undefined ? { matcher: hook.matcher } : {}),
          hooks: [{ command: hook.command, ...(hook.timeoutSec !== undefined ? { timeoutSec: hook.timeoutSec } : {}) }],
        });
      }
      if (Object.keys(map).length === 0) return [];
      const parsed = parseHookConfig(map, dialect);
      return [{
        view: {
          id: "harness-user",
          scope: "user" as const,
          dialect,
          path: "",
          status: "loaded" as const,
          events: Object.keys(parsed.events),
          skipped: parsed.skipped,
          workspace: "",
        },
        parsed,
      }];
    });
  }

  /**
   * @description Trust state of a project hook file
   * @param {string} root - workspace root.
   * @param {ProjectHookFile} file - file name.
   * @param {HookTrustStore} trust - trust records.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<ProjectHookFileState | undefined>} undefined when the file is missing.
   * @method projectState
   */
  async projectState(
    root: string,
    file: ProjectHookFile,
    trust: Pick<HookTrustStore, "isTrusted">,
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectHookFileState | undefined> {
    await this.logCtx(args, "projectState", true);
    const text = await readOptional(projectHookFile(root, file)).catch(() => undefined);
    if (text === undefined) return undefined;
    const sourceId = PROJECT_HOOK_SOURCE_IDS[file];
    const hash = sha256(text);
    let commands: string[] = [];
    try {
      // The runner's parser: the card lists exactly what trusting would run.
      commands = hookCommandsOf(parseHookConfig(JSON.parse(text), "claude-code"));
    } catch {
      // Unparseable: nothing would run.
    }
    return { sourceId, sha256: hash, trusted: await trust.isTrusted(root, sourceId, hash, ...args), commands };
  }

  /**
   * @description Create a hook
   * @param {HookTarget} target - scope.
   * @param {HookInput} input - hook fields.
   * @param {object} options - switch state, origin and trust records.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<HookStoreResult<HookEntry>>} the row, or a stable code.
   * @method create
   */
  async create(
    target: HookTarget,
    input: HookInput,
    options: { enabled: boolean; origin: "created" | "imported"; trust: HookTrustStore },
    ...args: MaybeContextualArg<any>
  ): Promise<HookStoreResult<HookEntry>> {
    await this.logCtx(args, "create", true);
    const check = validateHookInput(input);
    if (!check.ok) return { ok: false, code: check.code };
    const hook = check.hook;
    const id = hookId(hook.event, hook.matcher, hook.command);
    const entry: HookEntry = { id, ...hook, enabled: options.enabled };
    if (!target.root) {
      return this.enqueue(async (): Promise<HookStoreResult<HookEntry>> => {
        const rows = await this.userRows(...args);
        if (rows.some((row) => row.id === id)) return { ok: false, code: "duplicate" };
        const value: HookEntry = { ...entry, origin: options.origin };
        const order = (rows[rows.length - 1]?.order ?? 0) + 1;
        await this.repo().create(this.record(value, order), ...args);
        return { ok: true, value };
      });
    }
    return this.changeProject(
      target,
      options.trust,
      (map) => {
        if (rowsOf(map).some((row) => row.id === id)) return { ok: false, code: "duplicate" };
        addToMap(map, hook, hookJson(hook, options.enabled));
        return { ok: true, value: { ...entry, dialect: "claude-code" } };
      },
      ...args
    );
  }

  /**
   * @description Edit or switch a hook
   * @summary A patch that only switches flips the hook where it is, without
   * validating it: a hand-written hook can always be turned off.
   * @param {HookTarget} target - scope.
   * @param {string} id - row id.
   * @param {HookPatch} patch - changed fields.
   * @param {HookTrustStore} trust - trust records.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<HookStoreResult<HookEntry>>} the new row, or a stable code.
   * @method update
   */
  async update(
    target: HookTarget,
    id: string,
    patch: HookPatch,
    trust: HookTrustStore,
    ...args: MaybeContextualArg<any>
  ): Promise<HookStoreResult<HookEntry>> {
    await this.logCtx(args, "update", true);
    const plan = (current: HookEntry | undefined, rows: readonly HookEntry[]) => {
      if (!current) return { ok: false as const, code: "notFound" as const };
      const check = validateHookInput({
        event: patch.event ?? current.event,
        matcher: patch.matcher === null ? undefined : patch.matcher ?? current.matcher,
        command: patch.command ?? current.command,
        timeoutSec: patch.timeoutSec === null ? undefined : patch.timeoutSec ?? current.timeoutSec,
        dialect: patch.dialect ?? current.dialect,
      });
      if (!check.ok) return { ok: false as const, code: check.code };
      const nextId = hookId(check.hook.event, check.hook.matcher, check.hook.command);
      if (nextId !== id && rows.some((row) => row.id === nextId)) {
        return { ok: false as const, code: "duplicate" as const };
      }
      const entry: HookEntry = {
        id: nextId,
        ...check.hook,
        enabled: patch.enabled ?? current.enabled,
        ...(current.origin ? { origin: current.origin } : {}),
      };
      return { ok: true as const, hook: check.hook, entry };
    };
    if (!target.root) {
      return this.enqueue(async (): Promise<HookStoreResult<HookEntry>> => {
        const rows = await this.userRows(...args);
        const hooks = await this.userHooks(...args);
        const index = rows.findIndex((row) => row.id === id);
        const current = hooks.find((hook) => hook.id === id);
        const next =
          current && onlySwitches(patch)
            ? { ok: true as const, entry: { ...current, enabled: patch.enabled! } }
            : plan(current, hooks);
        if (!next.ok) return next;
        const record = this.record(next.entry, rows[index].order);
        if (next.entry.id === id) await this.repo().update(record, ...args);
        else {
          await this.repo().create(record, ...args);
          await this.repo().delete(id, ...(args as []));
        }
        return { ok: true, value: next.entry };
      });
    }
    return this.changeProject(
      target,
      trust,
      (map) => {
        const rows = rowsOf(map);
        const current = rows.find((row) => row.id === id);
        if (current && onlySwitches(patch)) {
          for (const hook of handlersOf(map, id)) hook["enabled"] = patch.enabled;
          return { ok: true, value: { ...current, enabled: patch.enabled! } };
        }
        const next = plan(current, rows);
        if (!next.ok) return next;
        if (next.entry.id === id) {
          // Same event, matcher and command: rewrite the handler where it sits.
          for (const hook of handlersOf(map, id)) {
            const json = hookJson(next.hook, next.entry.enabled, hook);
            for (const key of Object.keys(hook)) delete hook[key];
            Object.assign(hook, json);
          }
        } else {
          const previous = takeFromMap(map, id);
          addToMap(map, next.hook, hookJson(next.hook, next.entry.enabled, previous));
        }
        return { ok: true, value: { ...next.entry, dialect: "claude-code" } };
      },
      ...args
    );
  }

  /**
   * @description Delete a hook
   * @param {HookTarget} target - scope.
   * @param {string} id - row id.
   * @param {HookTrustStore} trust - trust records.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<HookStoreResult<{ id: string }>>} the removed id, or `notFound`.
   * @method remove
   */
  async remove(
    target: HookTarget,
    id: string,
    trust: HookTrustStore,
    ...args: MaybeContextualArg<any>
  ): Promise<HookStoreResult<{ id: string }>> {
    await this.logCtx(args, "remove", true);
    if (!target.root) {
      return this.enqueue(async (): Promise<HookStoreResult<{ id: string }>> => {
        if (!(await this.userRows(...args)).some((row) => row.id === id)) {
          return { ok: false, code: "notFound" };
        }
        await this.repo().delete(id, ...(args as []));
        return { ok: true, value: { id } };
      });
    }
    return this.changeProject(
      target,
      trust,
      (map) => (takeFromMap(map, id) ? { ok: true, value: { id } } : { ok: false, code: "notFound" }),
      ...args
    );
  }

  private enqueue<T>(change: () => Promise<T>): Promise<T> {
    const run = this.queue.then(change, change);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private changeProject<T>(
    target: HookTarget,
    trust: HookTrustStore,
    change: (map: HooksMap) => HookStoreResult<T>,
    ...args: MaybeContextualArg<any>
  ): Promise<HookStoreResult<T>> {
    const root = target.root!;
    const file = target.file ?? "settings.json";
    const path = projectHookFile(root, file);
    return this.enqueue(async (): Promise<HookStoreResult<T>> => {
      let text: string | undefined;
      let document: unknown;
      try {
        if (!(await insideRoot(root, path))) return { ok: false, code: "operationFailed" };
        text = await readOptional(path);
        document = text === undefined ? {} : JSON.parse(text);
      } catch {
        return { ok: false, code: "operationFailed" };
      }
      if (!isPlainObject(document)) return { ok: false, code: "operationFailed" };
      const sourceId = PROJECT_HOOK_SOURCE_IDS[file];
      // Never approve, through one edit, commands nobody reviewed.
      const keepTrust = text === undefined || (await trust.isTrusted(root, sourceId, sha256(text), ...args));
      const { map, rest } = splitDocument(document);
      const result = change(map);
      if (!result.ok) return result;
      const written = await writeAtomic(path, { ...rest, hooks: map });
      if (keepTrust) await trust.trust(root, sourceId, sha256(written), ...args);
      return result;
    });
  }
}
