import "reflect-metadata";
import { Controller, Get, Param, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type {
  AuditCategory,
  AuditEntryView,
  AuditListFilter,
} from "../contracts";
import { AuditError } from "../errors";
import type {
  AuditCount,
  AuditProjectionService,
} from "../services/AuditProjectionService";

const CATEGORIES: readonly AuditCategory[] = [
  "session",
  "interaction",
  "workflow",
  "task",
  "plugin",
  "workspace",
  "ai",
  "permission",
  "skills",
  "prompt",
  "goal",
  "change",
  "other",
];
const MAX_LIMIT = 1_000;

/**
 * @description Resolve the registered audit projection service
 * @returns {AuditProjectionService} the `harness-audit-projection` singleton.
 * @function audit
 * @category Plugins
 * @memberOf module:harness-audit
 */
function audit(): AuditProjectionService {
  return Service.get<AuditProjectionService>("harness-audit-projection");
}

/**
 * @description Validate and normalise an audit `category` query value
 * @summary Trims and lowercases the value, rejects anything outside
 * {@link CATEGORIES} with a `400` `AuditValidationError`, and treats an empty
 * or missing value as "no category filter".
 * @param {string | undefined} value - the raw query value.
 * @returns {AuditCategory | undefined} the validated category, or `undefined`.
 * @throws {AuditError} with name `AuditValidationError` and code `400` when the
 * category is unknown.
 * @function parseCategory
 * @category Plugins
 * @memberOf module:harness-audit
 */
function parseCategory(value: string | undefined): AuditCategory | undefined {
  if (value === undefined || value === "") return undefined;
  const category = value.trim().toLowerCase() as AuditCategory;
  if (!CATEGORIES.includes(category)) {
    throw new AuditError(
      `Unknown audit category "${value}"`,
      "AuditValidationError",
      400
    );
  }
  return category;
}

/**
 * @description Parse an optional numeric query value
 * @param {string | undefined} value - the raw query value.
 * @param {string} field - the field name used in the error message.
 * @returns {number | undefined} the parsed number, or `undefined` when absent.
 * @throws {AuditError} with name `AuditValidationError` and code `400` when the
 * value is not a finite number.
 * @function parseNumber
 * @category Plugins
 * @memberOf module:harness-audit
 */
function parseNumber(value: string | undefined, field: string): number | undefined {
  if (value === undefined || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new AuditError(
      `Invalid audit ${field} "${value}"`,
      "AuditValidationError",
      400
    );
  }
  return parsed;
}

/**
 * @description Validate the audit `limit` query value against its cap
 * @summary Accepts only positive integers up to {@link MAX_LIMIT} (`1000`) so a
 * single request cannot ask for an unbounded scan; values above the cap are
 * rejected with a `400` `AuditValidationError`.
 * @param {string | undefined} value - the raw query value.
 * @returns {number | undefined} the floored limit, or `undefined` when absent.
 * @throws {AuditError} with name `AuditValidationError` and code `400` when the
 * limit is non-positive or greater than {@link MAX_LIMIT}.
 * @function parseLimit
 * @category Plugins
 * @memberOf module:harness-audit
 */
function parseLimit(value: string | undefined): number | undefined {
  const limit = parseNumber(value, "limit");
  if (limit !== undefined && limit <= 0) {
    throw new AuditError(
      `Invalid audit limit "${value}"`,
      "AuditValidationError",
      400
    );
  }
  if (limit !== undefined && limit > MAX_LIMIT) {
    throw new AuditError(
      `Audit limit must be at most ${MAX_LIMIT}`,
      "AuditValidationError",
      400
    );
  }
  return limit === undefined ? undefined : Math.floor(limit);
}

/**
 * @description REST surface for the audit plugin
 * @summary Mounted at `/audit` while the audit plugin is enabled. Entries are
 * produced append-only by {@link AuditProjectionService} from core events;
 * `GET /audit` lists them newest first, `GET /audit/count` is the rail badge
 * source, and `GET /audit/:id` reads one. Disabling the plugin unmounts this
 * controller and removes its page and rail badge.
 * @class AuditController
 * @category Plugins
 * @example
 * ```typescript
 * const entries = await fetch(
 *   "http://127.0.0.1:3080/audit?category=workflow",
 * ).then((response) => response.json());
 * ```
 */
@Controller("audit")
export class AuditController {
  static readonly description =
    "Serves the audit REST API for listing, counting, and reading append-only audit entries.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List audit entries, newest first
   * @param {string} [category] - category filter; unknown values yield `400`.
   * @param {string} [action] - exact action filter.
   * @param {string} [sessionId] - session filter.
   * @param {string} [since] - lower bound timestamp (ms).
   * @param {string} [until] - upper bound timestamp (ms).
   * @param {string} [limit] - max entries to return; must be `1..1000`.
   * @returns {Promise<AuditEntryView[]>} the matching entries.
   */
  @Get()
  list(
    @Query("category") category?: string,
    @Query("action") action?: string,
    @Query("sessionId") sessionId?: string,
    @Query("since") since?: string,
    @Query("until") until?: string,
    @Query("limit") limit?: string
  ): Promise<AuditEntryView[]> {
    const parsedSince = parseNumber(since, "since");
    const parsedUntil = parseNumber(until, "until");
    const parsedLimit = parseLimit(limit);
    const parsedCategory = parseCategory(category);
    const filter: AuditListFilter = {
      ...(parsedCategory ? { category: parsedCategory } : {}),
      ...(action ? { action } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(parsedSince !== undefined ? { since: parsedSince } : {}),
      ...(parsedUntil !== undefined ? { until: parsedUntil } : {}),
      ...(parsedLimit !== undefined ? { limit: parsedLimit } : {}),
    };
    return audit().list(filter, this.context);
  }

  /**
   * @description Count audit entries for the rail badge
   * @param {string} [category] - optional category filter.
   * @returns {Promise<AuditCount>} the total and per-category split.
   */
  @Get("count")
  count(@Query("category") category?: string): Promise<AuditCount> {
    const parsedCategory = parseCategory(category);
    return audit().count(
      parsedCategory ? { category: parsedCategory } : {},
      this.context
    );
  }

  /**
   * @description Read one audit entry
   * @param {string} id - the entry id.
   * @returns {Promise<AuditEntryView>} the entry.
   */
  @Get(":id")
  get(@Param("id") id: string): Promise<AuditEntryView> {
    return audit().get(id, this.context);
  }
}
