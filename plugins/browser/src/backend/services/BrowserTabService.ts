/**
 * @module harness-browser/backend/services/BrowserTabService
 * @description Stored browser tabs, so that they come back after a restart.
 */
import "reflect-metadata";
import { type MaybeContextualArg, ModelService, Service, service } from "@decaf-ts/core";
import { BrowserTabRecord } from "../models/BrowserTabRecord.js";

/** Fields of a stored tab. */
export type IBrowserStoredTab = Pick<
  BrowserTabRecord,
  "id" | "sessionId" | "url" | "title" | "openedAt" | "usedAt" | "selectedAt"
>;

// Query parameters that carry a credential in the address of a page; the whole name has to match.
const SECRET_PARAM = new RegExp(
  "^(" +
    [
      "(access_|refresh_|id_|auth_)?token",
      "(client_)?secret",
      "(api_?)?key",
      "password|passwd|pwd|otp|ticket|sig|signature|jwt",
      "session(_?id)?",
      "auth|authorization|credentials?",
      "x-(amz|goog)-(signature|credential|security-token)",
    ].join("|") +
    ")$",
  "i"
);
const MAX_TITLE = 256;

/**
 * @description The part of an address that may be stored.
 * @summary Only http(s): other schemes can carry page content. User and password, parameters whose
 * whole name is a credential, `code` with `state` (a sign-in return) and a fragment that holds
 * parameters are removed.
 * @param {string} address - address of the page.
 * @returns {string} address to store; empty when nothing of it may be kept.
 * @function storableAddress
 */
export function storableAddress(address: string): string {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return "";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "";
  url.username = "";
  url.password = "";
  const names = [...url.searchParams.keys()];
  const signIn = names.includes("code") && names.includes("state");
  for (const name of names) {
    if (SECRET_PARAM.test(name) || (signIn && (name === "code" || name === "state"))) url.searchParams.delete(name);
  }
  if (url.hash.includes("=")) url.hash = "";
  return url.toString();
}

/**
 * @description Persistence of the open browser tabs, through `ModelService`.
 * @summary Registered as `harness-browser-tabs`. Every write strips credentials from the address.
 * @class BrowserTabService
 * @extends Service
 * @category Plugins
 */
@service("harness-browser-tabs")
export class BrowserTabService extends Service {
  private persistence: ModelService<BrowserTabRecord> | undefined;

  constructor() {
    super();
  }

  /**
   * @description Stored tabs, oldest first.
   * @param {string} [sessionId] - only those of this session.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BrowserTabRecord[]>} the stored tabs.
   */
  async list(sessionId?: string, ...args: MaybeContextualArg<any>): Promise<BrowserTabRecord[]> {
    const { log, ctxArgs } = (await this.logCtx(args, "list", true)).for(this.list);
    // The table never holds more than the tab limit, so it is read whole.
    const rows = (await this.repo()
      .select()
      .execute(...ctxArgs)) as BrowserTabRecord[];
    log.silly(`Read ${rows.length} stored browser tabs`);
    return rows
      .filter((row) => sessionId === undefined || row.sessionId === sessionId)
      .sort((left, right) => left.openedAt - right.openedAt);
  }

  /**
   * @description Create or update a stored tab.
   * @param {IBrowserStoredTab} tab - fields of the tab.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async save(tab: IBrowserStoredTab, ...args: MaybeContextualArg<any>): Promise<void> {
    const { log, ctxArgs } = (await this.logCtx(args, "save", true)).for(this.save);
    const url = storableAddress(tab.url);
    // A page without a title reports its address, which is stripped the same way.
    const title = storableAddress(tab.title) === "" ? tab.title.slice(0, MAX_TITLE) : url;
    const next = new BrowserTabRecord({ ...tab, url, title });
    const known = (await this.list(undefined, ...ctxArgs)).some((row) => row.id === tab.id);
    if (known) await this.repo().update(next, ...ctxArgs);
    else await this.repo().create(next, ...ctxArgs);
    log.silly(`Stored a browser tab of "${tab.sessionId}"`);
  }

  /**
   * @description Forget one tab; a tab that is not stored is not an error.
   * @param {string} id - id of the tab.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async remove(id: string, ...args: MaybeContextualArg<any>): Promise<void> {
    const { log, ctxArgs } = (await this.logCtx(args, "remove", true)).for(this.remove);
    if (!(await this.list(undefined, ...ctxArgs)).some((row) => row.id === id)) return;
    await this.repo().delete(id, ...(ctxArgs as unknown as []));
    log.silly("Forgot a browser tab");
  }

  /**
   * @description Forget every stored tab of one conversation
   * @param {string} sessionId - conversation whose tabs leave.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async removeSession(sessionId: string, ...args: MaybeContextualArg<any>): Promise<void> {
    if (typeof sessionId !== "string" || sessionId.length === 0) return;
    const { log, ctxArgs } = (await this.logCtx(args, "removeSession", true)).for(this.removeSession);
    const rows = await this.list(sessionId, ...ctxArgs);
    for (const row of rows) {
      await this.repo().delete(row.id, ...(ctxArgs as unknown as []));
    }
    log.silly(`Forgot ${rows.length} browser tab(s) of "${sessionId}"`);
  }

  private repo(): ModelService<BrowserTabRecord> {
    this.persistence ??= ModelService.forModel<BrowserTabRecord, ModelService<BrowserTabRecord>>(BrowserTabRecord);
    return this.persistence;
  }
}
