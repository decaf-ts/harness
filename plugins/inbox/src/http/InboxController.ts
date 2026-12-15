import "reflect-metadata";
import { Controller, Get, Param, Post, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type {
  InboxCategory,
  InboxItemView,
  InboxListFilter,
  InboxStatus,
} from "../contracts";
import { InboxError } from "../errors";
import type {
  InboxBadge,
  InboxProjectionService,
} from "../services/InboxProjectionService";

const STATUSES: readonly InboxStatus[] = ["unread", "read"];
const CATEGORIES: readonly InboxCategory[] = [
  "session",
  "interaction",
  "workflow",
  "task",
  "ai",
  "plugin",
  "workspace",
  "other",
];
const MAX_LIMIT = 1_000;

/**
 * @description Resolve the registered inbox projection service
 * @returns {InboxProjectionService} the `harness-inbox-projection` singleton.
 * @function inbox
 * @category Plugins
 * @memberOf module:harness-inbox
 */
function inbox(): InboxProjectionService {
  return Service.get<InboxProjectionService>("harness-inbox-projection");
}

/**
 * @description Validate and normalise an inbox `category` query value
 * @summary Trims and lowercases the value, rejects anything outside
 * {@link CATEGORIES} with a `400` `InboxValidationError`, and treats an empty
 * or missing value as "no category filter".
 * @param {string} [value] - the raw query value.
 * @returns {InboxCategory | undefined} the validated category, or `undefined`.
 * @throws {InboxError} with name `InboxValidationError` and code `400` when the
 * category is unknown.
 * @function parseCategory
 * @category Plugins
 * @memberOf module:harness-inbox
 */
function parseCategory(value?: string): InboxCategory | undefined {
  if (value === undefined || value === "") return undefined;
  const category = value.trim().toLowerCase() as InboxCategory;
  if (!CATEGORIES.includes(category)) {
    throw new InboxError(
      `Unknown inbox category "${value}"`,
      "InboxValidationError",
      400
    );
  }
  return category;
}

/**
 * @description Validate and normalise an inbox `status` query value
 * @summary Accepts only `unread` or `read` (case-insensitive); anything else is
 * rejected with a `400` `InboxValidationError`.
 * @param {string} [value] - the raw query value.
 * @returns {InboxStatus | undefined} the validated status, or `undefined`.
 * @throws {InboxError} with name `InboxValidationError` and code `400` when the
 * status is unknown.
 * @function parseStatus
 * @category Plugins
 * @memberOf module:harness-inbox
 */
function parseStatus(value?: string): InboxStatus | undefined {
  if (value === undefined || value === "") return undefined;
  const status = value.trim().toLowerCase() as InboxStatus;
  if (!STATUSES.includes(status)) {
    throw new InboxError(
      `Unknown inbox status "${value}"`,
      "InboxValidationError",
      400
    );
  }
  return status;
}

/**
 * @description Validate the inbox `limit` query value against its cap
 * @summary Accepts only positive integers up to {@link MAX_LIMIT} (`1000`) so a
 * single request cannot ask for an unbounded scan; non-positive or oversized
 * values are rejected with a `400` `InboxValidationError`.
 * @param {string} [value] - the raw query value.
 * @returns {number | undefined} the floored limit, or `undefined` when absent.
 * @throws {InboxError} with name `InboxValidationError` and code `400` when the
 * limit is non-positive or greater than {@link MAX_LIMIT}.
 * @function parseLimit
 * @category Plugins
 * @memberOf module:harness-inbox
 */
function parseLimit(value?: string): number | undefined {
  if (value === undefined || value === "") return undefined;
  const limit = Number(value);
  if (!Number.isFinite(limit) || limit <= 0) {
    throw new InboxError(
      `Invalid inbox limit "${value}"`,
      "InboxValidationError",
      400
    );
  }
  if (limit > MAX_LIMIT) {
    throw new InboxError(
      `Inbox limit must be at most ${MAX_LIMIT}`,
      "InboxValidationError",
      400
    );
  }
  return Math.floor(limit);
}

/**
 * @description REST surface for the inbox plugin
 * @summary Mounted at `/inbox` while the inbox plugin is enabled. `GET /inbox`
 * lists projected items, `GET /inbox/badge` is the unread count the rail
 * `statusItem` reads, and the mark-read routes are reversible (mark-read /
 * mark-unread / mark-all-read). Items are produced by
 * {@link InboxProjectionService} from core events; disabling the plugin
 * unmounts this controller and removes its page and rail badge.
 * @class InboxController
 * @category Plugins
 * @example
 * ```typescript
 * const items = await fetch("http://127.0.0.1:3080/inbox?status=unread").then(
 *   (response) => response.json(),
 * );
 * ```
 */
@Controller("inbox")
export class InboxController {
  static readonly description =
    "Serves the inbox REST API for listing, reading, and updating inbox items.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List inbox items, newest first
   * @param {string} [status] - `unread` or `read`; unknown values yield `400`.
   * @param {string} [category] - source category filter; unknown values yield `400`.
   * @param {string} [kind] - exact kind filter.
   * @param {string} [sessionId] - session filter.
   * @param {string} [limit] - max items to return; must be `1..1000`.
   * @returns {Promise<InboxItemView[]>} the matching items.
   */
  @Get()
  list(
    @Query("status") status?: string,
    @Query("category") category?: string,
    @Query("kind") kind?: string,
    @Query("sessionId") sessionId?: string,
    @Query("limit") limit?: string
  ): Promise<InboxItemView[]> {
    const parsedStatus = parseStatus(status);
    const parsedCategory = parseCategory(category);
    const parsedLimit = parseLimit(limit);
    const filter: InboxListFilter = {
      ...(parsedStatus ? { status: parsedStatus } : {}),
      ...(parsedCategory ? { category: parsedCategory } : {}),
      ...(kind ? { kind } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(parsedLimit !== undefined ? { limit: parsedLimit } : {}),
    };
    return inbox().list(filter, this.context);
  }

  /**
   * @description Read the unread count for the rail badge
   * @returns {Promise<InboxBadge>} the unread count and per-category split.
   */
  @Get("badge")
  badge(): Promise<InboxBadge> {
    return inbox().unreadCount(this.context);
  }

  /**
   * @description Read one inbox item
   * @param {string} id - the item id.
   * @returns {Promise<InboxItemView>} the item.
   */
  @Get(":id")
  get(@Param("id") id: string): Promise<InboxItemView> {
    return inbox().get(id, this.context);
  }

  /**
   * @description Mark every unread item read
   * @returns {Promise<{ updated: number }>} the number of items changed.
   */
  @Post("read-all")
  markAllRead(): Promise<{ updated: number }> {
    return inbox().markAllRead(this.context);
  }

  /**
   * @description Mark one item read
   * @param {string} id - the item id.
   * @returns {Promise<InboxItemView>} the updated item.
   */
  @Post(":id/read")
  markRead(@Param("id") id: string): Promise<InboxItemView> {
    return inbox().markRead(id, this.context);
  }

  /**
   * @description Mark one item unread (reverses {@link markRead})
   * @param {string} id - the item id.
   * @returns {Promise<InboxItemView>} the updated item.
   */
  @Post(":id/unread")
  markUnread(@Param("id") id: string): Promise<InboxItemView> {
    return inbox().markUnread(id, this.context);
  }
}
