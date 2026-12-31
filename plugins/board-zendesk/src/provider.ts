import "reflect-metadata";
import {
  HttpApiService,
  httpError,
  type HttpApiServiceConfig,
} from "@decaf-ts/integrations/shared/http";
import {
  canonicalHost,
  environmentSecretResolver,
  safeBaseUrl,
} from "@decaf-ts/harness-plugin-sdk/source";
import { redactSecrets } from "@decaf-ts/harness-plugin-sdk/shared";
import type {
  BoardIntakeScope,
  BoardIntakeSecretResolver,
  BoardSourceProvider,
  ExternalTaskInput,
  TaskPriority,
  TaskStatus,
} from "./contracts";

/**
 * @description Configuration of the Zendesk REST service.
 * @summary `username` is the account e-mail and `token` the API key; the
 * header is the HTTP Basic pair `<username>/token:<key>`.
 * @interface ZendeskServiceConfig
 */
export type ZendeskServiceConfig = HttpApiServiceConfig;

/** One raw ticket row as Zendesk answers it. */
export interface ZendeskTicketRow {
  id?: unknown;
  subject?: unknown;
  description?: unknown;
  status?: unknown;
  priority?: unknown;
  tags?: unknown;
  updated_at?: unknown;
}

/**
 * @description Minimal Zendesk ticket surface used by the provider.
 * @summary Kept structurally small so tests can inject a double without
 * standing up HTTP.
 * @interface ZendeskListClient
 */
export interface ZendeskListClient {
  /** Searches one page of tickets. */
  search?(input: {
    query: string;
    page: number;
  }): Promise<{ tickets: ZendeskTicketRow[]; nextPage: string | null }>;
  /** Reads the user of the key (`GET /api/v2/users/me.json`). */
  me?(): Promise<{ id?: unknown } | null | undefined>;
  /** Reads one ticket by its number. */
  ticket?(id: number): Promise<ZendeskTicketRow | undefined>;
  /** Reads up to 100 tickets by their numbers. */
  showMany?(ids: number[]): Promise<ZendeskTicketRow[]>;
  /** Updates the status or adds a comment to one ticket. */
  updateTicket?(
    id: number,
    patch: {
      status?: string;
      comment?: { body: string; public: boolean };
    }
  ): Promise<void>;
}

/**
 * @description Injection seams and hardening knobs for the Zendesk provider.
 * @summary `secretResolver` decouples the provider from the concrete secret
 * store, and `createClient` lets tests observe the resolved configuration
 * without standing up HTTP.
 * @interface ZendeskBoardSourceProviderOptions
 */
export interface ZendeskBoardSourceProviderOptions {
  /** Replace the default environment-backed secret resolver. */
  secretResolver?: BoardIntakeSecretResolver;
  /** Build the client from the resolved config (test seam). */
  createClient?: (config: ZendeskServiceConfig | undefined) => ZendeskListClient;
  /**
   * Secret-name prefixes the default resolver accepts. Defaults to
   * `ZENDESK_` and `HARNESS_ZENDESK_`; a reference outside the set is rejected
   * before the environment is read.
   */
  allowedSecretPrefixes?: ReadonlyArray<string>;
}

const MAX_PAGES = 10;
const MAX_PICK_IDS = 100;
const ZENDESK_SECRET_PREFIXES = ["ZENDESK_", "HARNESS_ZENDESK_"] as const;
const WRITABLE_STATES = ["open", "pending", "hold", "solved"] as const;
const DETAILS_BLOCK =
  /<details><summary>([^<]*)<\/summary>\n\n(`{3,})([A-Za-z]*)\n([\s\S]*?)\n\2\n<\/details>/g;

function asText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

function asNumber(value: unknown): number | undefined {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value)
        : NaN;
  return Number.isFinite(numeric) && numeric > 0 ? numeric : undefined;
}

function timestampOf(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim().length) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function idOf(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return String(value);
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    return value.trim();
  }
  return undefined;
}

function statusOfError(error: unknown): number | undefined {
  const record = error as
    | { status?: unknown; code?: unknown; response?: { status?: unknown } }
    | null
    | undefined;
  const status = record?.response?.status ?? record?.status ?? record?.code;
  return typeof status === "number" ? status : undefined;
}

function mergedConfig(scope?: BoardIntakeScope): Record<string, unknown> {
  return {
    ...((scope?.integration?.binding?.config ?? {}) as Record<string, unknown>),
    ...((scope?.config ?? {}) as unknown as Record<string, unknown>),
  };
}

function labelsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const labels: string[] = [];
  for (const entry of value) {
    const text = asText(entry);
    if (text && !labels.includes(text)) labels.push(text);
  }
  return labels;
}

function mapState(status: string | undefined): TaskStatus | undefined {
  if (!status) return undefined;
  if (status === "solved" || status === "closed") return "done";
  if (status === "pending" || status === "hold") return "blocked";
  return "todo";
}

function mapPriority(value: unknown): TaskPriority | undefined {
  switch (asText(value)?.toLowerCase()) {
    case "urgent":
      return "critical";
    case "high":
      return "high";
    case "normal":
      return "medium";
    case "low":
      return "low";
    default:
      return undefined;
  }
}

function hostOfBase(baseUrl?: string): string | undefined {
  if (!baseUrl) return undefined;
  try {
    return canonicalHost(new URL(baseUrl).hostname);
  } catch {
    return undefined;
  }
}

function zendeskLink(
  link: string
): { number: number; host: string } | undefined {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:") return undefined;
  let segments: string[];
  try {
    segments = url.pathname
      .split("/")
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment));
  } catch {
    return undefined;
  }
  let number: string | undefined;
  if (segments.length === 3 && segments[0] === "agent" && segments[1] === "tickets") {
    number = segments[2];
  } else if (segments.length === 2 && segments[0] === "tickets") {
    number = segments[1];
  }
  if (!number || !/^\d+$/.test(number)) return undefined;
  return { number: Number(number), host: canonicalHost(url.hostname) };
}

/**
 * @description Renders a Zendesk comment body as plain text
 * @summary Removes the `<details>` blocks of a result comment, keeping each
 * summary line and its body with no code marks (the form of Jira without
 * `{code}`).
 * @param {string} text - comment text, in English and already masked.
 * @returns {string} the plain text body for the Zendesk ticket comment.
 * @function zendeskComment
 * @memberOf module:harness-board-zendesk
 */
function zendeskComment(text: string): string {
  return text.replace(
    DETAILS_BLOCK,
    (_match: string, title: string, _fence: string, _language: string, body: string) =>
      `${title}\n${body}`
  );
}

function searchQuery(config: Record<string, unknown>, since?: number): string {
  const words = asText(config.query) ?? "";
  const day =
    since !== undefined
      ? new Date(since).toISOString().slice(0, 10)
      : undefined;
  return `type:ticket${words ? ` ${words}` : ""}${day ? ` updated>=${day}` : ""}`;
}

/**
 * @description Zendesk REST service with the endpoints the board uses.
 * @summary `search` reads `GET /api/v2/search.json` ordered by `updated_at`
 * desc, 100 per page; `me` reads `/api/v2/users/me.json`; `ticket` reads
 * `/api/v2/tickets/<id>.json`; `showMany` reads
 * `/api/v2/tickets/show_many.json?ids=…`; `updateTicket` PUTs
 * `/api/v2/tickets/<id>.json` with `{ ticket: patch }`. A `429` becomes the
 * failure `Zendesk asked to wait`, so the next try comes later.
 * @class BoardZendeskService
 * @extends HttpApiService
 * @category Board
 */
export class BoardZendeskService extends HttpApiService<ZendeskServiceConfig> {
  protected readonly serviceName = "Zendesk";

  /**
   * @description No default address; the person sets the Zendesk site.
   * @returns {string} an empty string.
   */
  protected override defaultBaseUrl(): string {
    return "";
  }

  /**
   * @description Builds the HTTP Basic header of the Zendesk key
   * @summary `<username>/token:<key>` encoded as base64; no header while the
   * account or the key is missing.
   * @param {ZendeskServiceConfig} config - resolved service configuration.
   * @returns {Record<string, string>} the `Authorization` header.
   */
  protected override authHeaders(config: ZendeskServiceConfig): Record<string, string> {
    if (!config.username || !config.token) return {};
    const pair = Buffer.from(
      `${config.username}/token:${config.token}`,
      "utf8"
    ).toString("base64");
    return { Authorization: `Basic ${pair}` };
  }

  private httpFailure(action: string, error: unknown): unknown {
    const status = statusOfError(error);
    if (status === 429) return new Error("Zendesk asked to wait");
    const mapped = httpError("Zendesk", action, error) as {
      code?: number;
      status?: number;
    };
    if (typeof status === "number") {
      mapped.code = status;
      mapped.status = status;
    }
    return mapped;
  }

  /**
   * @description One page of the ticket search.
   * @param {{ query: string; page: number }} input - search words and page number.
   * @returns {Promise<{ tickets: ZendeskTicketRow[]; nextPage: string | null }>} ticket rows and the page marker, if any.
   */
  async search(input: {
    query: string;
    page: number;
  }): Promise<{ tickets: ZendeskTicketRow[]; nextPage: string | null }> {
    try {
      const response = await this.client.get("/api/v2/search.json", {
        params: {
          query: input.query,
          sort_by: "updated_at",
          sort_order: "desc",
          per_page: 100,
          page: input.page,
        },
      });
      const tickets = Array.isArray(response.data?.results)
        ? (response.data.results as ZendeskTicketRow[])
        : [];
      const nextPage =
        typeof response.data?.next_page === "string" &&
        response.data.next_page.length
          ? response.data.next_page
          : null;
      return { tickets, nextPage };
    } catch (error) {
      throw this.httpFailure("search tickets", error);
    }
  }

  /**
   * @description Reads the user of the key.
   * @returns {Promise<{ id?: unknown } | null>} the user row, or `null`.
   */
  async me(): Promise<{ id?: unknown } | null> {
    try {
      const response = await this.client.get("/api/v2/users/me.json");
      return (response.data?.user ?? null) as { id?: unknown } | null;
    } catch (error) {
      throw this.httpFailure("read the user", error);
    }
  }

  /**
   * @description Reads one ticket.
   * @param {number} id - ticket number.
   * @returns {Promise<ZendeskTicketRow | undefined>} the ticket, or `undefined` when Zendesk has no such ticket.
   */
  async ticket(id: number): Promise<ZendeskTicketRow | undefined> {
    try {
      const response = await this.client.get(`/api/v2/tickets/${id}.json`);
      return response.data?.ticket as ZendeskTicketRow | undefined;
    } catch (error) {
      if (statusOfError(error) === 404) return undefined;
      throw this.httpFailure("read ticket", error);
    }
  }

  /**
   * @description Reads up to 100 tickets by their numbers.
   * @param {number[]} ids - ticket numbers.
   * @returns {Promise<ZendeskTicketRow[]>} the tickets Zendesk found.
   */
  async showMany(ids: number[]): Promise<ZendeskTicketRow[]> {
    try {
      const response = await this.client.get("/api/v2/tickets/show_many.json", {
        params: { ids: ids.join(",") },
      });
      return Array.isArray(response.data?.tickets)
        ? (response.data.tickets as ZendeskTicketRow[])
        : [];
    } catch (error) {
      throw this.httpFailure("read tickets", error);
    }
  }

  /**
   * @description Updates the status or adds a comment to one ticket.
   * @param {number} id - ticket number.
   * @param {{ status?: string; comment?: { body: string; public: boolean } }} patch - fields of the `ticket` object sent.
   * @returns {Promise<void>} resolves when Zendesk stored the update.
   */
  async updateTicket(
    id: number,
    patch: {
      status?: string;
      comment?: { body: string; public: boolean };
    }
  ): Promise<void> {
    try {
      await this.client.put(`/api/v2/tickets/${id}.json`, { ticket: patch });
    } catch (error) {
      throw this.httpFailure("update ticket", error);
    }
  }
}

/**
 * @description Zendesk-backed board-source provider.
 * @summary Pulls tickets through the Zendesk search and normalizes them into
 * {@link ExternalTaskInput} rows. `externalId` is the ticket number,
 * `externalStatus` is `status`, the guessed `status` maps `solved` and
 * `closed` to `done`, `pending` and `hold` to `blocked`, else `todo`;
 * `priority` maps `urgent`/`high`/`normal`/`low`; `tags` become `labels`;
 * `externalUrl` is `<baseUrl>/agent/tickets/<id>`.
 *
 * The key is resolved from the credential reference of the scope through the
 * shared secret guard (`ZENDESK_` and `HARNESS_ZENDESK_` prefixes) and sent
 * with HTTP Basic (`<username>/token:<key>`). A comment is always a private
 * note of the team (`public: false`), never seen by the customer.
 * @class ZendeskBoardSourceProvider
 * @implements {BoardSourceProvider}
 * @memberOf module:harness-board-zendesk
 */
export class ZendeskBoardSourceProvider implements BoardSourceProvider {
  readonly id = "zendesk";
  readonly title = "Zendesk";
  readonly provider = "zendesk";
  readonly source = "zendesk" as const;
  readonly pluginId = "board.zendesk";
  private lastBinding?: { host?: string; baseUrl?: string };

  constructor(
    private readonly client?: ZendeskListClient,
    private readonly options: ZendeskBoardSourceProviderOptions = {}
  ) {}

  private integrationConfig(scope?: BoardIntakeScope): Record<string, unknown> {
    return mergedConfig(scope);
  }

  private async resolveKey(
    scope: BoardIntakeScope
  ): Promise<string | undefined> {
    const secretRef = scope.credential?.binding?.secretRef;
    if (!secretRef) return undefined;
    const prefixes =
      this.options.allowedSecretPrefixes ?? ZENDESK_SECRET_PREFIXES;
    const resolver =
      this.options.secretResolver ??
      environmentSecretResolver(prefixes, "Zendesk");
    return resolver.resolve(secretRef);
  }

  private async serviceConfig(
    scope?: BoardIntakeScope
  ): Promise<ZendeskServiceConfig | undefined> {
    if (!scope) {
      this.lastBinding = undefined;
      return undefined;
    }
    if (!scope.integration) {
      throw new Error(
        "A scoped Zendesk intake requires an effective integration binding"
      );
    }
    if (scope.integration.binding?.enabled === false) {
      throw new Error(
        "A scoped Zendesk intake requires an enabled integration binding"
      );
    }
    const config = this.integrationConfig(scope);
    const token = await this.resolveKey(scope);
    const baseUrl = await safeBaseUrl(config.baseUrl, { service: "Zendesk" });
    this.lastBinding = { host: hostOfBase(baseUrl), baseUrl };
    return {
      baseUrl,
      username: asText(config.username),
      token,
      timeout: asNumber(config.timeout),
    };
  }

  private async clientOf(scope?: BoardIntakeScope): Promise<ZendeskListClient> {
    const config = await this.serviceConfig(scope);
    if (this.client) return this.client;
    if (this.options.createClient) return this.options.createClient(config);
    const service = new BoardZendeskService();
    await service.initialize(config ?? {});
    return service;
  }

  private masked(text: string, key?: string): string {
    let output = text;
    if (key && key.length) output = output.split(key).join("***");
    return redactSecrets(output);
  }

  private async call<T>(
    key: string | undefined,
    run: () => Promise<T>
  ): Promise<T> {
    try {
      return await run();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const next = new Error(this.masked(message, key), {
        cause: error,
      }) as Error & {
        status?: number;
        code?: number;
      };
      const status = statusOfError(error);
      if (status !== undefined) {
        next.status = status;
        next.code = status;
      }
      throw next;
    }
  }

  private normalizeTicket(
    ticket: ZendeskTicketRow | null | undefined,
    baseUrl?: string
  ): ExternalTaskInput | undefined {
    const id = idOf(ticket?.id);
    if (!id) return undefined;
    const status = asText(ticket?.status)?.toLowerCase();
    const priority = mapPriority(ticket?.priority);
    const tags = labelsOf(ticket?.tags);
    const updated = timestampOf(ticket?.updated_at);
    const base = asText(baseUrl)?.replace(/\/+$/, "");
    return {
      externalId: id,
      title: asText(ticket?.subject) ?? `Ticket ${id}`,
      description: asText(ticket?.description),
      status: mapState(status),
      ...(priority ? { priority } : {}),
      ...(base ? { externalUrl: `${base}/agent/tickets/${id}` } : {}),
      ...(status ? { externalStatus: status } : {}),
      ...(tags.length ? { labels: tags } : {}),
      ...(updated !== undefined ? { updatedAt: updated } : {}),
    };
  }

  /**
   * @description Pull and normalize Zendesk tickets.
   * @summary Searches `type:ticket <query> updated>=<day>` ordered by
   * `updated_at` desc, 100 per page, pages 1 to 10; ends when `next_page` is
   * null or when a ticket older than `since` appears.
   * @param {BoardIntakeScope} [scope] - resolved bindings for a scoped pull.
   * @param {{ since?: number }} [options] - epoch ms of the last reading.
   * @returns {Promise<ExternalTaskInput[]>} normalized external tasks.
   */
  async intake(
    scope?: BoardIntakeScope,
    options?: { since?: number }
  ): Promise<ExternalTaskInput[]> {
    const client = await this.clientOf(scope);
    const config = this.integrationConfig(scope);
    const key = scope ? await this.resolveKey(scope) : undefined;
    const since =
      typeof options?.since === "number" && Number.isFinite(options.since)
        ? options.since
        : undefined;
    const query = searchQuery(config, since);
    const baseUrl = this.lastBinding?.baseUrl ?? asText(config.baseUrl);
    const tasks: ExternalTaskInput[] = [];
    if (typeof client.search !== "function") {
      throw new Error("The Zendesk client cannot search tickets");
    }
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const result = await this.call(key, () =>
        client.search!({ query, page })
      );
      const tickets = Array.isArray(result?.tickets) ? result.tickets : [];
      let stop = !result?.nextPage;
      for (const ticket of tickets) {
        const updated = timestampOf(ticket?.updated_at);
        if (since !== undefined && updated !== undefined && updated < since) {
          stop = true;
          break;
        }
        const task = this.normalizeTicket(ticket, baseUrl);
        if (task) tasks.push(task);
      }
      if (stop || tickets.length === 0) break;
    }
    return tasks;
  }

  /**
   * @description Test the connection of the source.
   * @summary Reads `/api/v2/users/me.json`; a `401` or a missing user id
   * answers `The key was refused`. Creates nothing.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope tested.
   * @returns {Promise<void>} resolves when Zendesk accepts the key.
   */
  async check(scope?: BoardIntakeScope): Promise<void> {
    const client = await this.clientOf(scope);
    const key = scope ? await this.resolveKey(scope) : undefined;
    if (typeof client.me !== "function") {
      throw new Error("The Zendesk client cannot check the user");
    }
    let user: { id?: unknown } | null | undefined;
    try {
      user = await this.call(key, () => client.me!());
    } catch (error: unknown) {
      if (statusOfError(error) === 401) {
        throw new Error("The key was refused", { cause: error });
      }
      throw error;
    }
    if (!user || user.id === undefined || user.id === null || String(user.id).trim() === "") {
      throw new Error("The key was refused");
    }
  }

  private bindingHost(scope?: BoardIntakeScope): string | undefined {
    if (!scope) return this.lastBinding?.host;
    return hostOfBase(asText(this.integrationConfig(scope).baseUrl));
  }

  /**
   * @description Whether an address is a ticket of the Zendesk site.
   * @param {string} link - address of the ticket.
   * @param {BoardIntakeScope} [scope] - resolved bindings; the last scope seen is used when omitted.
   * @returns {boolean} `true` for `https://<host>/agent/tickets/<n>` or `/tickets/<n>` on the binding host.
   */
  knows(link: string, scope?: BoardIntakeScope): boolean {
    const parsed = zendeskLink(link);
    if (!parsed) return false;
    const host = this.bindingHost(scope);
    return Boolean(host) && parsed.host === host;
  }

  /**
   * @description Bring Zendesk tickets named by addresses.
   * @summary Reads up to 100 tickets with `show_many`; another address
   * answers "Not a Zendesk ticket address" and a missing ticket "Not found in
   * Zendesk".
   * @param {readonly string[]} links - addresses of tickets.
   * @param {BoardIntakeScope} [scope] - resolved bindings.
   * @returns {Promise<Array<{ link: string; item?: ExternalTaskInput; why?: string }>>} one answer per address.
   */
  async pick(
    links: readonly string[],
    scope?: BoardIntakeScope
  ): Promise<{ link: string; item?: ExternalTaskInput; why?: string }[]> {
    const host = this.bindingHost(scope);
    const parsed = links.map((link) => {
      const target = zendeskLink(link);
      return {
        link,
        target: target && host && target.host === host ? target : undefined,
      };
    });
    const wanted = [
      ...new Set(
        parsed
          .map((entry) => entry.target?.number)
          .filter((number): number is number => number !== undefined)
      ),
    ].slice(0, MAX_PICK_IDS);
    const client =
      wanted.length || this.client ? await this.clientOf(scope) : undefined;
    const key = scope ? await this.resolveKey(scope) : undefined;
    const baseUrl =
      this.lastBinding?.baseUrl ??
      asText(this.integrationConfig(scope).baseUrl);
    const found = new Map<string, ExternalTaskInput>();
    if (wanted.length) {
      if (!client || typeof client.showMany !== "function") {
        throw new Error("The Zendesk client cannot read tickets");
      }
      const tickets = await this.call(key, () => client.showMany!(wanted));
      for (const ticket of Array.isArray(tickets) ? tickets : []) {
        const item = this.normalizeTicket(ticket, baseUrl);
        if (item) found.set(item.externalId, item);
      }
    }
    return parsed.map((entry) => {
      if (!entry.target) {
        return { link: entry.link, why: "Not a Zendesk ticket address" };
      }
      const item = found.get(String(entry.target.number));
      return item
        ? { link: entry.link, item }
        : { link: entry.link, why: "Not found in Zendesk" };
    });
  }

  private ticketNumberOf(externalId: string): number | undefined {
    const trimmed = externalId.trim();
    return /^\d+$/.test(trimmed) ? Number(trimmed) : undefined;
  }

  /**
   * @description Write a status to a Zendesk ticket
   * @summary `to` is `open`, `pending`, `hold` or `solved` (trimmed, no
   * difference of case); another name answers `done: false` with `Zendesk has
   * no status "<to>" that can be written`. The ticket is read first: a
   * `closed` one answers `A closed ticket of Zendesk cannot change`, one
   * already there answers `done`, else `PUT /api/v2/tickets/<id>.json` sends
   * `{ ticket: { status } }`. `externalStatus` afterwards is that status.
   * @param {string} externalId - number of the ticket.
   * @param {string} to - target status.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<{ done: boolean; why?: string; externalStatus?: string }>} whether the ticket holds the status.
   */
  async writeStatus(
    externalId: string,
    to: string,
    scope?: BoardIntakeScope
  ): Promise<{ done: boolean; why?: string; externalStatus?: string }> {
    const target = asText(to);
    const wanted = target?.toLowerCase();
    if (
      !wanted ||
      !(WRITABLE_STATES as readonly string[]).includes(wanted)
    ) {
      return {
        done: false,
        why: `Zendesk has no status "${target ?? ""}" that can be written`,
      };
    }
    const number = this.ticketNumberOf(externalId);
    if (number === undefined) {
      throw new Error("The issue address is not a Zendesk ticket");
    }
    const client = await this.clientOf(scope);
    const key = scope ? await this.resolveKey(scope) : undefined;
    if (
      typeof client.ticket !== "function" ||
      typeof client.updateTicket !== "function"
    ) {
      throw new Error("The Zendesk client cannot change the state of a ticket");
    }
    const current = await this.call(key, () => client.ticket!(number));
    if (!current) return { done: false, why: "Not found in Zendesk" };
    const state = asText(current.status)?.toLowerCase();
    if (state === "closed") {
      return { done: false, why: "A closed ticket of Zendesk cannot change" };
    }
    if (state === wanted) return { done: true, externalStatus: wanted };
    await this.call(key, () =>
      client.updateTicket!(number, { status: wanted })
    );
    return { done: true, externalStatus: wanted };
  }

  /**
   * @description Add a private note to a Zendesk ticket
   * @summary Sends `{ ticket: { comment: { body, public: false } } }` to
   * `PUT /api/v2/tickets/<id>.json`; the note is always internal and never
   * seen by the customer, and the body is plain text.
   * @param {string} externalId - number of the ticket.
   * @param {string} text - comment text, in English and already masked.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<void>} resolves when Zendesk stored the note.
   */
  async comment(
    externalId: string,
    text: string,
    scope?: BoardIntakeScope
  ): Promise<void> {
    const number = this.ticketNumberOf(externalId);
    if (number === undefined) {
      throw new Error("The issue address is not a Zendesk ticket");
    }
    const client = await this.clientOf(scope);
    const key = scope ? await this.resolveKey(scope) : undefined;
    if (typeof client.updateTicket !== "function") {
      throw new Error("The Zendesk client cannot comment on a ticket");
    }
    await this.call(key, () =>
      client.updateTicket!(number, {
        comment: { body: zendeskComment(text), public: false },
      })
    );
  }
}
