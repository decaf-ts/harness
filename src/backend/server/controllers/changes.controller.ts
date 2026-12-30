import "reflect-metadata";
import { Controller, Get, Headers, Query } from "@nestjs/common";
import { DecafRequestContext, expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import {
  ChangeLogService,
} from "../../core/changes/ChangeLogService";
import {
  ChangeRecord,
  type ChangeRecordView,
} from "../../core/changes/models";
import { HarnessError } from "../../../shared/errors";
import { assertComputerOnly } from "../auth/limited-device";

// Core cannot import `expose`; a generated route would write rows around the service.
expose("never")(ChangeRecord);

const SUBJECTS: readonly string[] = ["project", "budget"];

function changes(): ChangeLogService {
  return Service.get<ChangeLogService>("harness-changes");
}

function wholeNumber(
  value: string | undefined,
  field: string,
  min: number,
  max: number,
  fallback: number
): number {
  if (value === undefined || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new HarnessError(
      `${field} must be a whole number from ${min} to ${max}`,
      "ValidationError",
      400
    );
  }
  return parsed;
}

/**
 * @description REST surface for the change log of projects and budgets
 * @summary Mounted at `/changes`; read-only, one page of the changes of a
 * subject, newest first.
 * @class ChangesController
 * @category Server
 */
@Controller("changes")
export class ChangesController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read one page of the changes of a subject
   * @param {string} subject - `project` or `budget`.
   * @param {string} [subjectId] - only the changes of this subject id.
   * @param {string} [page] - page number from 1; 1 when absent.
   * @param {string} [limit] - rows per page from 1 to 100; 10 when absent.
   * @param {ApprovalAccessHeaders} [headers] - request headers; a limited device gets 403.
   * @return {Promise<{ rows: ChangeRecordView[]; total: number }>} the rows of the page and the total.
   * @throws {HarnessError} (400) when `subject`, `page` or `limit` is not valid.
   * @method
   */
  @Get()
  page(
    @Query("subject") subject?: string,
    @Query("subjectId") subjectId?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<{ rows: ChangeRecordView[]; total: number }> {
    assertComputerOnly(headers);
    if (!subject || !SUBJECTS.includes(subject)) {
      throw new HarnessError(
        "subject must be project or budget",
        "ValidationError",
        400
      );
    }
    return changes().page(
      { subject, ...(subjectId ? { subjectId } : {}) },
      wholeNumber(page, "page", 1, Number.MAX_SAFE_INTEGER, 1),
      wholeNumber(limit, "limit", 1, 100, 10),
      this.context
    );
  }
}
