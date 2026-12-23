import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { ProjectService } from "../project/ProjectService";
import type { WorkspaceRegistry } from "../workspace/WorkspaceRegistry";
import { ScopeError } from "./errors";
import {
  BINDING_SCOPE_TYPES,
  DEFAULT_ORGANIZATION_ID,
  isSecretReference,
  type BindingScopeRef,
  type BindingScopeType,
} from "./models";

/**
 * @description Validate and trim a required scope string.
 * @summary Rejects non-strings, blank values, and values longer than `max`;
 * the returned value is trimmed.
 * @param {unknown} value - candidate value.
 * @param {string} field - field name used in the error message.
 * @param {number} max - maximum accepted length after trimming.
 * @returns {string} the trimmed value.
 * @throws {ScopeError} `SCOPE_INVALID` when the value is missing or too long.
 * @function scopeText
 * @memberOf module:harness
 */
export function scopeText(
  value: unknown,
  field: string,
  max: number
): string {
  if (typeof value !== "string" || !value.trim().length) {
    throw new ScopeError("SCOPE_INVALID", `${field} must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw new ScopeError(
      "SCOPE_INVALID",
      `${field} must be at most ${max} characters`
    );
  }
  return trimmed;
}

/**
 * @description Validate and trim an optional scope string.
 * @summary `undefined` and `null` pass through; a blank string becomes
 * `undefined`; a non-string or over-long value throws.
 * @param {unknown} value - candidate value.
 * @param {string} field - field name used in the error message.
 * @param {number} max - maximum accepted length after trimming.
 * @returns {(string|undefined)} the trimmed value, or `undefined` when absent.
 * @throws {ScopeError} `SCOPE_INVALID` when a supplied value is not a string or
 * is too long.
 * @function optionalScopeText
 * @memberOf module:harness
 */
export function optionalScopeText(
  value: unknown,
  field: string,
  max: number
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new ScopeError("SCOPE_INVALID", `${field} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > max) {
    throw new ScopeError(
      "SCOPE_INVALID",
      `${field} must be at most ${max} characters`
    );
  }
  return trimmed;
}

/**
 * @description Normalize an organization id, falling back to the
 * single-organization default.
 * @param {unknown} value - candidate organization id.
 * @returns {string} the trimmed id, or {@link DEFAULT_ORGANIZATION_ID}.
 * @throws {ScopeError} `SCOPE_INVALID` when a supplied value is not a string or
 * exceeds 120 characters.
 * @function normalizeOrganizationId
 * @memberOf module:harness
 */
export function normalizeOrganizationId(value: unknown): string {
  return (
    optionalScopeText(value, "organizationId", 120) ?? DEFAULT_ORGANIZATION_ID
  );
}

/**
 * @description Validate a binding scope type.
 * @param {unknown} value - candidate scope type.
 * @returns {BindingScopeType} the validated scope type.
 * @throws {ScopeError} `SCOPE_INVALID` when the value is not one of
 * `organization`, `project`, or `workspace`.
 * @function normalizeScopeType
 * @memberOf module:harness
 */
export function normalizeScopeType(value: unknown): BindingScopeType {
  if (
    typeof value !== "string" ||
    !BINDING_SCOPE_TYPES.includes(value as BindingScopeType)
  ) {
    throw new ScopeError(
      "SCOPE_INVALID",
      `scopeType must be one of ${BINDING_SCOPE_TYPES.join(", ")}`
    );
  }
  return value as BindingScopeType;
}

/**
 * @description Normalize a scope selector into a concrete persisted scope
 * reference.
 * @summary Organization scope uses the organization id itself as `scopeId` so
 * the column is never null. Project and workspace scope require an explicit
 * non-empty `scopeId`.
 * @param {unknown} scopeType - candidate scope type.
 * @param {unknown} scopeId - identifier at that level; optional only for
 * organization scope.
 * @param {unknown} organizationId - tenant id; defaults to
 * {@link DEFAULT_ORGANIZATION_ID}.
 * @returns {BindingScopeRef} the normalized, fully populated scope reference.
 * @throws {ScopeError} `SCOPE_INVALID` for an unknown scope type or a missing
 * or over-long scope id.
 * @function normalizeScope
 * @memberOf module:harness
 */
export function normalizeScope(
  scopeType: unknown,
  scopeId: unknown,
  organizationId: unknown
): BindingScopeRef {
  const type = normalizeScopeType(scopeType);
  const org = normalizeOrganizationId(organizationId);
  if (type === "organization") {
    return {
      scopeType: "organization",
      scopeId: optionalScopeText(scopeId, "scopeId", 120) ?? org,
      organizationId: org,
    };
  }
  return {
    scopeType: type,
    scopeId: scopeText(scopeId, "scopeId", 120),
    organizationId: org,
  };
}

/**
 * @description Validate and canonicalize a stored secret reference.
 * @summary Accepts only a `${credential:...}` token or a `secretRef:name`
 * reference; a raw secret value is rejected so the binding never stores one.
 * The inner name is extracted from either form and checked with
 * {@link assertNoRawSecretValue}, so a `secretRef:<raw secret>` reference whose
 * name is itself secret material (for example a `ghp_...` token or a
 * high-entropy string) is rejected rather than stored. The name is trimmed and
 * the reference is returned in canonical form, so `${credential: KEY }` and
 * `secretRef:KEY` round-trip to a single spelling. An empty or whitespace-only
 * name is rejected.
 * @param {unknown} value - candidate reference.
 * @returns {string} the canonical reference token.
 * @throws {ScopeError} `BINDING_REFERENCE_INVALID` when the value is not a
 * supported reference, or when the reference names an empty or whitespace-only
 * secret.
 * @function validateSecretRef
 * @memberOf module:harness
 */
export function validateSecretRef(value: unknown): string {
  const secretRef = scopeText(value, "secretRef", 500);
  if (!isSecretReference(secretRef)) {
    throw new ScopeError(
      "BINDING_REFERENCE_INVALID",
      `secretRef must be a \${credential:...} token or a ${"secretRef:name"} reference; the binding never stores a raw secret value`
    );
  }
  const name = /^\$\{credential:/i.test(secretRef)
    ? secretRef.slice("${credential:".length, -1).trim()
    : secretRef.slice("secretRef:".length).trim();
  if (!name.length) {
    throw new ScopeError(
      "BINDING_REFERENCE_INVALID",
      "secretRef must name a non-empty secret"
    );
  }
  if (/\s/.test(name)) {
    throw new ScopeError(
      "BINDING_REFERENCE_INVALID",
      "secretRef names may not contain whitespace"
    );
  }
  assertNoRawSecretValue(name, "secretRef");
  return /^\$\{credential:/i.test(secretRef)
    ? `\${credential:${name}}`
    : `secretRef:${name}`;
}

/**
 * @description Validate a credential key.
 * @summary Keys may contain letters, digits, dot, underscore, colon, and
 * hyphen, and are at most 120 characters.
 * @param {unknown} value - candidate key.
 * @returns {string} the trimmed key.
 * @throws {ScopeError} `BINDING_INVALID` when the key contains other
 * characters; `SCOPE_INVALID` when it is missing or too long.
 * @function validateKey
 * @memberOf module:harness
 */
export function validateKey(value: unknown): string {
  const key = scopeText(value, "key", 120);
  if (!/^[A-Za-z0-9._:-]+$/.test(key)) {
    throw new ScopeError(
      "BINDING_INVALID",
      "key may only contain letters, digits, dot, underscore, colon, and hyphen"
    );
  }
  return key;
}

/**
 * @description Validate and normalize an integration provider identifier.
 * @summary Lowercases the value and restricts it to lowercase letters,
 * digits, dot, underscore, and hyphen, at most 120 characters.
 * @param {unknown} value - candidate provider identifier.
 * @returns {string} the lowercase provider identifier.
 * @throws {ScopeError} `BINDING_INVALID` when the identifier contains other
 * characters; `SCOPE_INVALID` when it is missing or too long.
 * @function validateProvider
 * @memberOf module:harness
 */
export function validateProvider(value: unknown): string {
  const provider = scopeText(value, "provider", 120).toLowerCase();
  if (!/^[a-z0-9._-]+$/.test(provider)) {
    throw new ScopeError(
      "BINDING_INVALID",
      "provider may only contain lowercase letters, digits, dot, underscore, and hyphen"
    );
  }
  return provider;
}

/**
 * @description Validate and copy an integration configuration object.
 * @summary A missing configuration becomes `{}`; any non-object or array is
 * rejected. The whole JSON value is walked recursively under a bounded depth
 * and entry count, so secret-shaped keys (for example `apiKey`, `x-api-key`,
 * `client_secret`, `accessToken`) and string values that look like raw secret
 * material are rejected at any depth. Secrets are therefore only ever carried
 * through a `secretRef`. The returned object is a detached deep copy so the
 * caller cannot mutate the binding through a shared reference.
 * @param {unknown} value - candidate configuration.
 * @returns {Record<string, any>} a detached copy of the configuration.
 * @throws {ScopeError} `BINDING_INVALID` when the value is not a plain object
 * or exceeds the depth or entry-count cap; `BINDING_REFERENCE_INVALID` when a
 * key at any depth is secret-shaped or a string value looks like a raw secret.
 * @function validateConfig
 * @memberOf module:harness
 */
export function validateConfig(value: unknown): Record<string, any> {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new ScopeError("BINDING_INVALID", "config must be a JSON object");
  }
  let entries = 0;
  const scan = (node: unknown, path: string, depth: number): any => {
    if (depth > MAX_CONFIG_DEPTH) {
      throw new ScopeError(
        "BINDING_INVALID",
        `config exceeds the maximum depth of ${MAX_CONFIG_DEPTH}`
      );
    }
    if (Array.isArray(node)) {
      return node.map((entry, index) => {
        entries += 1;
        assertConfigEntryCount(entries);
        return scan(entry, `${path}[${index}]`, depth + 1);
      });
    }
    if (node !== null && typeof node === "object") {
      const copy: Record<string, any> = {};
      for (const [key, entry] of Object.entries(
        node as Record<string, unknown>
      )) {
        entries += 1;
        assertConfigEntryCount(entries);
        if (isSecretConfigKey(key)) {
          throw new ScopeError(
            "BINDING_REFERENCE_INVALID",
            `config key "${key}" looks like secret material; store secrets through secretRef instead`
          );
        }
        const childPath = `${path}.${key}`;
        Object.defineProperty(copy, key, {
          value: scan(entry, childPath, depth + 1),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
      return copy;
    }
    if (typeof node === "string") {
      assertNoRawSecretValue(node, path);
    }
    return node;
  };
  return scan(value, "config", 0) as Record<string, any>;
}

const MAX_CONFIG_DEPTH = 8;
const MAX_CONFIG_ENTRIES = 512;

const SECRET_KEY_SUFFIX =
  /(apikey|token|secret|passwd|password|privatekey|credential|authorization)$/i;

/**
 * @description Reject a config key that names secret material.
 * @summary Normalizes the key (lowercase, optional `x-`/`x_` header prefix
 * removed, separators dropped) before matching a bounded suffix set, so
 * `x-api-key`, `X-Api-Key`, `client_secret`, and `accessToken` match the same
 * rule as `apiKey` and `token` while ordinary keys such as `projectKey` and
 * `secretRef` do not.
 * @param {string} key - candidate config key.
 * @returns {boolean} `true` when the key looks secret-shaped.
 * @function isSecretConfigKey
 * @memberOf module:harness
 */
function isSecretConfigKey(key: string): boolean {
  const normalized = key
    .trim()
    .toLowerCase()
    .replace(/^x[-_]/, "")
    .replace(/[^a-z0-9]/g, "");
  return SECRET_KEY_SUFFIX.test(normalized);
}

/**
 * @description Enforce the total entry cap for a config value.
 * @param {number} entries - entries visited so far.
 * @returns {void} resolves while the count is within the cap.
 * @throws {ScopeError} `BINDING_INVALID` when the cap is exceeded.
 * @function assertConfigEntryCount
 * @memberOf module:harness
 */
function assertConfigEntryCount(entries: number): void {
  if (entries > MAX_CONFIG_ENTRIES) {
    throw new ScopeError(
      "BINDING_INVALID",
      `config exceeds the maximum of ${MAX_CONFIG_ENTRIES} entries`
    );
  }
}

const RAW_SECRET_VALUE =
  /^(sk-|sk_live_|sk_test_|rk_live_|ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|glpat-|xox[baprs]-|AKIA|ASIA|AIza|ya29\.|npm_|pypi-|eyJ|-----BEGIN |Bearer )/i;

const HIGH_ENTROPY_SECRET =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z0-9+/=_-]{40,}$/;

/**
 * @description Reject a string that looks like raw secret material.
 * @param {string} value - candidate string.
 * @param {string} field - field name used in the error message.
 * @returns {void} resolves when the value is safe.
 * @throws {ScopeError} `BINDING_REFERENCE_INVALID` when the value looks like a
 * raw secret.
 * @function assertNoRawSecretValue
 * @memberOf module:harness
 */
export function assertNoRawSecretValue(value: string, field: string): void {
  const trimmed = value.trim();
  if (RAW_SECRET_VALUE.test(trimmed) || HIGH_ENTROPY_SECRET.test(trimmed)) {
    throw new ScopeError(
      "BINDING_REFERENCE_INVALID",
      `${field} looks like it contains a raw secret; store secrets through secretRef instead`
    );
  }
}

/**
 * @description Referential validation for a project- or workspace-scoped
 * binding.
 * @summary Organization scope needs no target row. Project scope must resolve
 * through the project service and workspace scope through the workspace
 * registry, so a binding cannot point at a deleted target.
 * @param {BindingScopeType} scopeType - scope level being validated.
 * @param {string} scopeId - identifier that must exist at that level.
 * @returns {Promise<void>} resolves when the target exists or no row is needed.
 * @throws {ScopeError} `SCOPE_NOT_FOUND` when the project or workspace is
 * missing.
 * @function assertScopeTargetExists
 * @memberOf module:harness
 */
export async function assertScopeTargetExists(
  scopeType: BindingScopeType,
  scopeId: string
): Promise<void> {
  if (scopeType === "project") {
    const projects = Service.get<ProjectService>("harness-projects");
    try {
      await projects.get(scopeId);
    } catch (error: unknown) {
      if (error instanceof ScopeError) throw error;
      throw new ScopeError(
        "SCOPE_NOT_FOUND",
        `Project "${scopeId}" was not found`
      );
    }
    return;
  }
  if (scopeType === "workspace") {
    const workspaces = Service.get<WorkspaceRegistry>(
      "harness-workspace-registry"
    );
    const workspace = await workspaces.get(scopeId);
    if (!workspace) {
      throw new ScopeError(
        "SCOPE_NOT_FOUND",
        `Workspace "${scopeId}" was not found`
      );
    }
  }
}
