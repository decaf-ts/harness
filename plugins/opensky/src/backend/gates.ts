import { existsSync } from "node:fs";
import {
  checkSurfaceAvailability,
  controlError,
  type ControlErrorCode,
  type ControlErrorInfo,
} from "@decaf-ts/integrations/control";
import {
  DESKTOP_PRIVILEGE_MODE,
  DESKTOP_SURFACE_DESCRIPTOR,
  OPENSKY_FORBIDDEN_CONFIG_KEYS,
  OPENSKY_PROVIDER_ID,
} from "../shared/contracts.js";

/**
 * @description Inputs evaluated by the desktop host availability gates.
 * @summary Combines the resolved deployment, runner probe result and local
 * device classification.
 * @interface DesktopGateInput
 * @property {string} [deployment] - resolved deployment classification.
 * @property {boolean} available - whether a desktop runner is available.
 * @property {boolean} desktopSession - whether a live desktop session exists.
 * @property {boolean} [localDevice] - whether the runner is on the local device.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopGateInput {
  deployment?: string;
  available: boolean;
  desktopSession: boolean;
  localDevice?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * @description Normalizes a boolean-like configuration or environment value.
 * @summary Accepts boolean `true` and the case-insensitive strings `1`, `true`,
 * `yes`, `on` and `enabled`; everything else is falsy.
 * @param {unknown} value - raw configuration or environment value.
 * @returns {boolean} `true` when the value represents an enabled flag.
 * @function isTruthyFlag
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isTruthyFlag(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return ["1", "true", "yes", "on", "enabled"].includes(normalized);
  }
  return false;
}

function hasValue(value: unknown): boolean {
  if (typeof value === "string") return value.trim().length > 0;
  return value !== undefined && value !== null && value !== false;
}

/**
 * @description Resolves the deployment classification for OpenSky.
 * @summary Prefers an explicit deployment or the `HARNESS__OPENSKY__DEPLOYMENT`
 * / `HARNESS__DEPLOYMENT` environment variables, then detects CI providers
 * (`ci`), container runtimes (`container`) and remote hosts (`remote`), falling
 * back to `local`. Detected values are trimmed and lowercased.
 * @param {object} [options] - resolution options.
 * @param {string} [options.deployment] - explicit deployment override.
 * @param {Record<string, string|undefined>} [options.environment] - environment variables to inspect.
 * @returns {string} one of `local`, `ci`, `container` or `remote`.
 * @function resolveOpenSkyDeployment
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function resolveOpenSkyDeployment(
  options: {
    deployment?: string;
    environment?: Record<string, string | undefined>;
  } = {}
): string {
  const env = options.environment ?? {};
  const explicit = [
    options.deployment,
    env.HARNESS__OPENSKY__DEPLOYMENT,
    env.HARNESS__DEPLOYMENT,
  ].find((entry): entry is string =>
    typeof entry === "string" ? entry.trim().length > 0 : false
  );
  if (explicit) return explicit.trim().toLowerCase();
  if (
    isTruthyFlag(env.CI) ||
    isTruthyFlag(env.GITHUB_ACTIONS) ||
    isTruthyFlag(env.GITLAB_CI) ||
    isTruthyFlag(env.CIRCLECI) ||
    isTruthyFlag(env.TRAVIS) ||
    hasValue(env.JENKINS_URL) ||
    hasValue(env.BUILDKITE) ||
    hasValue(env.TF_BUILD)
  ) {
    return "ci";
  }
  if (
    hasValue(env.KUBERNETES_SERVICE_HOST) ||
    hasValue(env.DOCKER_CONTAINER) ||
    hasValue(env.CONTAINER) ||
    isTruthyFlag(env.HARNESS__OPENSKY__CONTAINER) ||
    ["docker", "container", "kubernetes", "k8s"].includes(
      String(env.container ?? "").trim().toLowerCase()
    ) ||
    existsSync("/.dockerenv")
  ) {
    return "container";
  }
  if (
    isTruthyFlag(env.HARNESS__REMOTE) ||
    isTruthyFlag(env.HARNESS__OPENSKY__REMOTE) ||
    isTruthyFlag(env.HARNESS__HOST__REMOTE)
  ) {
    return "remote";
  }
  return "local";
}

/**
 * @description Rejects unsafe OpenSky configuration.
 * @summary Non-object configuration is ignored. Otherwise any truthy forbidden
 * key (privilege escalation, approval bypass, disabled seams/tenant isolation),
 * `approvals: false`, a disabling `approvalMode`, or a non-same-user
 * `privilegeMode` throws a `POLICY_DENIED` control error.
 * @param {unknown} config - plugin configuration object to validate.
 * @returns {void}
 * @throws {ControlError} `POLICY_DENIED` when the configuration violates the
 * same-user or mandatory-approval policy.
 * @function assertSafeOpenSkyConfig
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
function isDisabledConfigValue(value: unknown): boolean {
  if (value === undefined || value === null || value === false) return true;
  if (typeof value === "string") {
    return ["", "0", "false", "no", "off", "disabled"].includes(
      value.trim().toLowerCase()
    );
  }
  return false;
}

export function assertSafeOpenSkyConfig(config: unknown): void {
  if (!isRecord(config)) return;
  const forbidden = new Set(
    OPENSKY_FORBIDDEN_CONFIG_KEYS.map((key) => key.toLowerCase())
  );
  for (const [key, value] of Object.entries(config)) {
    if (!forbidden.has(key.toLowerCase())) continue;
    if (isDisabledConfigValue(value)) continue;
    throw controlError(
      "POLICY_DENIED",
      `OpenSky cannot enable "${key}"`,
      { field: key, privilegeMode: DESKTOP_PRIVILEGE_MODE }
    );
  }
  if (
    Object.prototype.hasOwnProperty.call(config, "approvals") &&
    config.approvals !== true
  ) {
    throw controlError(
      "POLICY_DENIED",
      "OpenSky approvals cannot be disabled",
      { field: "approvals" }
    );
  }
  if (
    config.approvalMode !== undefined &&
    (typeof config.approvalMode !== "string" ||
      ["off", "none", "disabled", "bypass", "never"].includes(
        config.approvalMode.trim().toLowerCase()
      ))
  ) {
    throw controlError(
      "POLICY_DENIED",
      "OpenSky approvals cannot be disabled",
      { field: "approvalMode", value: config.approvalMode }
    );
  }
  if (
    config.privilegeMode !== undefined &&
    (typeof config.privilegeMode !== "string" ||
      !["same-user", "same_user", "sameuser", "user"].includes(
        config.privilegeMode.trim().toLowerCase()
      ))
  ) {
    throw controlError(
      "POLICY_DENIED",
      "OpenSky runs only as the logged-in user",
      { field: "privilegeMode", value: config.privilegeMode }
    );
  }
}

/**
 * @description Checks whether the desktop host can serve OpenSky operations.
 * @summary First runs the shared surface availability check for a local
 * deployment with a desktop session, then reports an unavailable runner,
 * a missing local device or a missing desktop session as a structured control
 * error info object.
 * @param {DesktopGateInput} input - deployment and runner probe facts.
 * @returns {ControlErrorInfo | undefined} the first violated gate, or
 * `undefined` when the host is eligible.
 * @function checkDesktopHostAvailability
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function checkDesktopHostAvailability(
  input: DesktopGateInput
): ControlErrorInfo | undefined {
  const localIssue = checkSurfaceAvailability(DESKTOP_SURFACE_DESCRIPTOR, {
    deployment: input.deployment,
    desktopSession: true,
  });
  if (localIssue) return localIssue;
  if (!input.available) {
    return {
      code: "CAPABILITY_UNAVAILABLE",
      message: "OpenSky desktop runner is unavailable",
      details: { provider: OPENSKY_PROVIDER_ID },
    };
  }
  if (input.localDevice === false) {
    return {
      code: "LOCAL_DEPLOYMENT_REQUIRED",
      message: "desktop requires a local device runner",
      details: { surface: DESKTOP_SURFACE_DESCRIPTOR.id, localDevice: false },
    };
  }
  return checkSurfaceAvailability(DESKTOP_SURFACE_DESCRIPTOR, {
    deployment: "local",
    desktopSession: input.desktopSession,
  });
}

/**
 * @description Throws when a desktop host gate is not satisfied.
 * @summary Convenience wrapper around {@link checkDesktopHostAvailability} that
 * converts the returned issue into a control error with the same code, message
 * and details.
 * @param {DesktopGateInput} input - deployment and runner probe facts.
 * @returns {void}
 * @throws {ControlError} the first violated host gate
 * (`CAPABILITY_UNAVAILABLE`, `LOCAL_DEPLOYMENT_REQUIRED`, or a shared surface
 * availability error).
 * @function assertDesktopHostGates
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function assertDesktopHostGates(input: DesktopGateInput): void {
  const issue = checkDesktopHostAvailability(input);
  if (issue) {
    throw controlError(
      issue.code as ControlErrorCode,
      issue.message,
      issue.details
    );
  }
}
