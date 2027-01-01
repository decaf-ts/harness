/**
 * @description In-memory, JSON-lines and event-bus audit sink for control decisions and calls.
 */
import "reflect-metadata";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Service, service } from "@decaf-ts/core";
import { redactControlDetails } from "@decaf-ts/integrations/control";
import { CONTROL_AUDIT_CHANNEL } from "../../shared/index.js";
import type { ControlAuditEntry } from "../contracts.js";

const MAX_AUDIT_RECORDS = 2000;

/**
 * @description Audit service for control policy decisions, calls and approvals
 * @summary Keeps the most recent records in memory (bounded to
 * `MAX_AUDIT_RECORDS`), appends redacted JSON lines to
 * `$HARNESS__HOME/control/audit.jsonl` when a harness home is configured, and
 * publishes each record on the `control/audit` event bus channel. Secrets and
 * tokens are redacted before any storage or publication.
 * @class ControlAuditService
 * @extends Service
 * @category Control
 * @example
 * ```typescript
 * const audit = Service.get<ControlAuditService>("harness-control-audit");
 * audit.configure({ harnessHome, bus });
 * const record = audit.record(entry);
 * const recent = audit.tail(20);
 * ```
 */
@service("harness-control-audit")
export class ControlAuditService extends Service {
  private readonly records: ControlAuditEntry[] = [];
  private filePath?: string;
  private bus?: { dispatch(event: string, payload: unknown): Promise<unknown> };

  /**
   * Configures the audit sink with the harness home and event bus.
   * @summary Sets `$HARNESS__HOME/control/audit.jsonl` as the JSON-lines output
   * when `harnessHome` is given and stores the bus used to publish `control/audit`.
   * @param {{ harnessHome?: string, bus?: { dispatch(event: string, payload: unknown): Promise<unknown> } }} options - host wiring options.
   * @return {void}
   * @function configure
   */
  configure(options: {
    harnessHome?: string;
    bus?: { dispatch(event: string, payload: unknown): Promise<unknown> };
  }): void {
    if (options.bus) this.bus = options.bus;
    if (options.harnessHome) {
      this.filePath = join(options.harnessHome, "control", "audit.jsonl");
    }
  }

  /**
   * Clears the in-memory audit tail.
   * @return {void}
   * @function reset
   */
  reset(): void {
    this.records.length = 0;
  }

  /**
   * Redacts, stores and publishes one audit record.
   * @summary Redaction removes secrets and tokens before the record is pushed
   * to the bounded in-memory tail, appended asynchronously to the audit file,
   * and dispatched on the `control/audit` channel. File and bus failures are
   * best effort and never break the control call.
   * @param {ControlAuditEntry} entry - the audit entry to record.
   * @return {ControlAuditEntry} the redacted record that was stored.
   * @function record
   */
  record(entry: ControlAuditEntry): ControlAuditEntry {
    const redacted = redactControlDetails({
      timestamp: entry.timestamp,
      principal: entry.principal,
      ...(entry.tenant !== undefined ? { tenant: entry.tenant } : {}),
      ...(entry.workspace !== undefined ? { workspace: entry.workspace } : {}),
      ...(entry.session !== undefined ? { session: entry.session } : {}),
      channel: entry.channel,
      policyRev: entry.policyRev,
      op: entry.op,
      surface: entry.surface,
      ...(entry.target !== undefined ? { target: entry.target } : {}),
      decision: entry.decision,
      reasonCode: entry.reasonCode,
      reason: entry.reason,
      ...(entry.profileId !== undefined ? { profileId: entry.profileId } : {}),
      ...(entry.kind !== undefined ? { kind: entry.kind } : {}),
    }) as unknown as ControlAuditEntry;
    this.records.push(redacted);
    if (this.records.length > MAX_AUDIT_RECORDS) {
      this.records.splice(0, this.records.length - MAX_AUDIT_RECORDS);
    }
    if (this.filePath) {
      const file = this.filePath;
      void mkdir(dirname(file), { recursive: true })
        .then(() => appendFile(file, `${JSON.stringify(redacted)}\n`, "utf8"))
        .catch(() => undefined);
    }
    if (this.bus && typeof this.bus.dispatch === "function") {
      void Promise.resolve(
        this.bus.dispatch(CONTROL_AUDIT_CHANNEL, redacted)
      ).catch(() => undefined);
    }
    return redacted;
  }

  /**
   * Returns a copy of the most recent audit records.
   * @param {number} [limit=50] - maximum records to return; bounded to at most 500.
   * @return {ControlAuditEntry[]} shallow copies of the selected records.
   * @function tail
   */
  tail(limit = 50): ControlAuditEntry[] {
    const size = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 500) : 50;
    return this.records.slice(-size).map((entry) => ({ ...entry }));
  }

  /**
   * Returns shallow copies of every in-memory audit record.
   * @return {ControlAuditEntry[]} all stored audit records.
   * @function all
   */
  all(): ControlAuditEntry[] {
    return this.records.map((entry) => ({ ...entry }));
  }
}
