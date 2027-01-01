/**
 * @description Policy store for the control plugin: layered policy loading, revision tracking, evaluation and audit.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type {
  ControlChannel,
  ControlPolicy,
  ControlPolicyOpTarget,
  ControlPolicyRequest,
  ControlPolicyDecision,
} from "@decaf-ts/integrations/control";
import {
  createDefaultPolicy,
  createPolicyEvaluator,
  createPolicyAuditRecord,
  isProtectedSettingKey,
  createSettingDescriptor,
  filterControlWritableSettings,
  validatePolicy,
  controlError,
  ControlPolicyEvaluator,
  type ControlSettingDescriptor,
} from "@decaf-ts/integrations/control";
import {
  ControlAuditService,
} from "./ControlAuditService.js";
import type { ControlAuditEntry } from "../contracts.js";

/**
 * @description Where the active control policy was loaded from
 * @summary Records the winning configuration source and, for file-based
 * sources, the path that was read.
 * @interface ControlPolicySourceInfo
 * @category Control
 */
export interface ControlPolicySourceInfo {
  source: "default" | "file" | "env-path" | "env-json" | "config";
  path?: string;
}

/**
 * @description Policy document with room for forward-compatible extra fields
 * @interface ControlPolicyLike
 * @extends ControlPolicy
 * @category Control
 */
export interface ControlPolicyLike extends ControlPolicy {
  [key: string]: unknown;
}

/**
 * @description Owns the active control policy, its revision and setting descriptors
 * @summary Loads policy with a fixed precedence (built-in default, then
 * `$HARNESS__HOME/control/policy.json`, `HARNESS__CONTROL__POLICY`,
 * `HARNESS__CONTROL__POLICY_JSON`, then plugin config `policy` or `policyPath`),
 * validates every document, bumps `policyRev` atomically on replacement,
 * notifies listeners, and audits every decision and policy change through
 * {@link ControlAuditService}. Policy files are read and persisted
 * synchronously; persistence failures are best effort and leave the in-memory
 * policy authoritative.
 * @class ControlPolicyStore
 * @category Control
 */
export class ControlPolicyStore {
  private evaluator: ControlPolicyEvaluator;
  private source: ControlPolicySourceInfo = { source: "default" };
  private revisionCounter = 1;
  private readonly listeners = new Set<(policy: ControlPolicy) => void>();
  private readonly descriptors = new Map<string, ControlSettingDescriptor>();
  private policyFilePath?: string;

  constructor(private readonly audit: ControlAuditService) {
    this.evaluator = createPolicyEvaluator(createDefaultPolicy());
  }

  get policy(): ControlPolicy {
    return this.evaluator.policy;
  }

  get policyRev(): string {
    return this.evaluator.policyRev;
  }

  get sourceInfo(): ControlPolicySourceInfo {
    return { ...this.source };
  }

  get evaluatorRef(): ControlPolicyEvaluator {
    return this.evaluator;
  }

  /**
   * Loads and installs the effective policy from the host configuration layers.
   * @summary Resolution order is built-in default, harness-home policy file,
   * `HARNESS__CONTROL__POLICY` path, `HARNESS__CONTROL__POLICY_JSON` inline
   * document, plugin config `policy` object, and plugin config `policyPath`.
   * Each later source replaces the previous one; invalid documents throw a
   * `VALIDATION` control error and listeners are notified on success.
   * @param {{ harnessHome?: string, environment?: Record<string, string | undefined>, config?: Readonly<Record<string, unknown>> }} options - policy source options.
   * @return {void}
   * @function configure
   */
  configure(options: {
    harnessHome?: string;
    environment?: Record<string, string | undefined>;
    config?: Readonly<Record<string, unknown>>;
  }): void {
    this.harnessHome = options.harnessHome;
    if (options.harnessHome) {
      this.policyFilePath = `${options.harnessHome}/control/policy.json`;
    }
    const environment = options.environment ?? {};
    const config = options.config ?? {};
    let next = createDefaultPolicy();
    this.source = { source: "default" };
    const fileCandidate = this.policyFilePath
      ? readPolicyFileSync(this.policyFilePath)
      : undefined;
    if (fileCandidate) {
      next = fileCandidate;
      this.source = { source: "file", path: this.policyFilePath };
    }
    const envPath = environment.HARNESS__CONTROL__POLICY;
    if (typeof envPath === "string" && envPath.trim().length > 0) {
      const parsed = readPolicyFileSync(envPath.trim());
      if (!parsed) {
        throw controlError(
          "VALIDATION",
          `HARNESS__CONTROL__POLICY could not be read or parsed: ${envPath}`,
          { path: envPath }
        );
      }
      next = parsed;
      this.source = { source: "env-path", path: envPath.trim() };
    }
    const envJson = environment.HARNESS__CONTROL__POLICY_JSON;
    if (typeof envJson === "string" && envJson.trim().length > 0) {
      next = parsePolicyDocument(envJson, "HARNESS__CONTROL__POLICY_JSON");
      this.source = { source: "env-json" };
    }
    const configPolicy = config.policy;
    if (configPolicy && typeof configPolicy === "object") {
      next = validatePolicyDocument(configPolicy);
      this.source = { source: "config" };
    } else if (typeof config.policyPath === "string" && config.policyPath.trim()) {
      const parsed = readPolicyFileSync(config.policyPath.trim());
      if (!parsed) {
        throw controlError(
          "VALIDATION",
          `controller policyPath could not be read or parsed: ${config.policyPath}`,
          { path: config.policyPath }
        );
      }
      next = parsed;
      this.source = { source: "file", path: config.policyPath.trim() };
    }
    this.evaluator = createPolicyEvaluator(next);
    this.revisionCounter = revisionNumber(next.policyRev);
    this.notify(next);
  }

  private harnessHome?: string;

  /**
   * Validates and atomically replaces the active policy document.
   * @summary Uses an explicit non-empty `policyRev` when it differs from the
   * current revision, otherwise advances `pv_<n+1>`. Optionally persists the
   * document to `$HARNESS__HOME/control/policy.json` (best effort), notifies
   * listeners, and reports the revision transition.
   * @param {ControlPolicy} document - the complete replacement policy.
   * @param {{ persist?: boolean }} [options={}] - whether to persist the policy to the policy file.
   * @return {{ previous: string, current: string, changed: boolean }} the previous and new revisions.
   * @function replacePolicy
   */
  replacePolicy(
    document: ControlPolicy,
    options: { persist?: boolean } = {}
  ): { previous: string; current: string; changed: boolean } {
    const validated = validatePolicyDocument(document);
    const previous = this.evaluator.policyRev;
    const explicitChanged =
      typeof validated.policyRev === "string" &&
      validated.policyRev.trim().length > 0 &&
      validated.policyRev !== previous;
    const nextRev = explicitChanged
      ? validated.policyRev
      : `pv_${Math.max(this.revisionCounter, revisionNumber(previous)) + 1}`;
    const next: ControlPolicy = { ...validated, policyRev: nextRev };
    this.evaluator = createPolicyEvaluator(next);
    this.revisionCounter = revisionNumber(nextRev);
    if (options.persist && this.policyFilePath) {
      try {
        mkdirSync(dirname(this.policyFilePath), { recursive: true });
        writeFileSync(
          this.policyFilePath,
          `${JSON.stringify(next, null, 2)}\n`,
          "utf8"
        );
      } catch {
        // persistence is best effort; the in-memory policy is authoritative
      }
    }
    this.notify(next);
    return { previous, current: next.policyRev, changed: true };
  }

  /**
   * Subscribes to policy activation and replacement.
   * @param {Function} listener - callback receiving the newly active policy.
   * @return {Function} a disposer that removes the listener.
   * @function onChange
   */
  onChange(listener: (policy: ControlPolicy) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(policy: ControlPolicy): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(policy);
      } catch {
        // listeners must not break policy activation
      }
    }
  }

  /**
   * Registers setting descriptors exposed by the policy store.
   * @summary Trims keys, marks protected keys non-writable, normalizes each
   * descriptor, and returns a disposer that removes every registered key.
   * @param {ControlSettingDescriptor[]} descriptors - descriptors to register.
   * @return {Function} a disposer that unregisters the added descriptors.
   * @function registerSettingDescriptors
   */
  registerSettingDescriptors(
    descriptors: ControlSettingDescriptor[]
  ): () => void {
    const keys: string[] = [];
    for (const descriptor of descriptors) {
      if (!descriptor || typeof descriptor.key !== "string") continue;
      const key = descriptor.key.trim();
      if (!key) continue;
      const protectedKey =
        descriptor.protected === true || isProtectedSettingKey(key);
      const stored: ControlSettingDescriptor = createSettingDescriptor({
        ...descriptor,
        key,
        protected: protectedKey,
        controlWritable:
          protectedKey === true ? false : descriptor.controlWritable !== false,
        ...(protectedKey
          ? { reason: descriptor.reason ?? "protected setting" }
          : {}),
      });
      this.descriptors.set(key, stored);
      keys.push(key);
    }
    return () => {
      for (const key of keys) this.descriptors.delete(key);
    };
  }

  /**
   * Lists registered setting descriptors with control-writable entries first.
   * @param {string} [prefix] - optional key prefix filter.
   * @return {ControlSettingDescriptor[]} the ordered descriptors.
   * @function settingDescriptors
   */
  settingDescriptors(prefix?: string): ControlSettingDescriptor[] {
    const list = [...this.descriptors.values()];
    const filtered = prefix
      ? list.filter((descriptor) => descriptor.key.startsWith(prefix))
      : list;
    return filterControlWritableSettings(filtered).concat(
      filtered.filter(
        (descriptor) =>
          !filterControlWritableSettings([descriptor]).some(
            (entry) => entry.key === descriptor.key
          )
      )
    );
  }

  /**
   * Looks up a registered setting descriptor by key.
   * @param {string} key - the setting key.
   * @return {ControlSettingDescriptor | undefined} the descriptor, when registered.
   * @function getSettingDescriptor
   */
  getSettingDescriptor(key: string): ControlSettingDescriptor | undefined {
    return this.descriptors.get(key);
  }

  /**
   * Describes the active policy without exposing the full document.
   * @summary Returns the revision, source info, default profile, and the
   * allow/deny/scope/channel summary of each profile for diagnostics and the
   * `describe` route.
   * @return {Object} a compact policy description.
   * @function describePolicy
   */
  describePolicy() {
    return {
      policyRev: this.policyRev,
      source: this.sourceInfo,
      defaultProfile: this.policy.defaultProfile,
      profiles: this.policy.profiles.map((profile) => ({
        id: profile.id,
        allow: profile.allow ?? [],
        deny: profile.deny ?? [],
        scopes: profile.scopes,
        channels: profile.channels,
      })),
    };
  }

  /**
   * Evaluates a policy request and audits the resulting decision.
   * @param {ControlPolicyRequest} request - the principal/op/channel request to evaluate.
   * @param {{ kind?: ControlAuditEntry["kind"] }} [auditScope] - audit kind override for the decision record.
   * @return {ControlPolicyDecision} the allow/deny decision.
   * @function evaluate
   */
  evaluate(
    request: ControlPolicyRequest,
    auditScope?: { kind?: ControlAuditEntry["kind"] }
  ): ControlPolicyDecision {
    const decision = this.evaluator.decide(request);
    this.auditDecision(request, decision, auditScope?.kind ?? "decision");
    return decision;
  }

  /**
   * Records one audited policy decision.
   * @param {ControlPolicyRequest} request - the evaluated request.
   * @param {ControlPolicyDecision} decision - the evaluator decision.
   * @param {ControlAuditEntry["kind"]} [kind="decision"] - audit record kind.
   * @return {void}
   * @function auditDecision
   */
  auditDecision(
    request: ControlPolicyRequest,
    decision: ControlPolicyDecision,
    kind: ControlAuditEntry["kind"] = "decision"
  ): void {
    const record = createPolicyAuditRecord(request, decision);
    this.audit.record({ ...record, kind });
  }

  /**
   * Records a policy revision change in the audit trail.
   * @param {string} previous - the previous policy revision.
   * @param {string} next - the new policy revision.
   * @param {string} [principal="system"] - the principal that changed the policy.
   * @return {void}
   * @function auditPolicyChange
   */
  auditPolicyChange(previous: string, next: string, principal = "system"): void {
    this.audit.record({
      timestamp: new Date().toISOString(),
      principal,
      channel: "tool",
      policyRev: next,
      op: "policy.replace",
      surface: "system",
      decision: "allow",
      reasonCode: "ALLOWED",
      reason: `policy revision changed from ${previous} to ${next}`,
      kind: "policy",
    });
  }
}

function revisionNumber(rev: string | undefined): number {
  const match = /^pv_(\d+)$/.exec(rev ?? "");
  return match ? Number(match[1]) : 0;
}

function validatePolicyDocument(input: unknown): ControlPolicy {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw controlError("VALIDATION", "control policy must be a JSON object");
  }
  const document = input as ControlPolicy;
  const result = validatePolicy(document);
  if (!result.valid) {
    throw controlError("VALIDATION", "control policy validation failed", {
      issues: result.errors.map((issue) => ({
        path: issue.path,
        message: issue.message,
      })),
    });
  }
  return JSON.parse(JSON.stringify(document)) as ControlPolicy;
}

function parsePolicyDocument(raw: string, label: string): ControlPolicy {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw controlError("VALIDATION", `${label} is not valid JSON`, {
      reason: error instanceof Error ? error.message : String(error),
    });
  }
  return validatePolicyDocument(parsed);
}

function readPolicyFileSync(path: string): ControlPolicy | undefined {
  try {
    const raw = readFileSync(path, "utf8");
    return parsePolicyDocument(raw, path);
  } catch (error) {
    if (error && (error as { controlCode?: string }).controlCode) throw error;
    return undefined;
  }
}

export type { ControlChannel, ControlPolicyOpTarget };
