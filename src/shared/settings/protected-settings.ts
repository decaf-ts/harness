/**
 * @module shared/settings/protected-settings
 * @description Browser-safe protected-setting key predicate shared by the settings form and the
 * control UI runtime.
 * @summary Mirrors `isProtectedSettingKey` of `@decaf-ts/integrations/control` (whose package
 * entry is Node-only and cannot be bundled in the browser), so the control path uses the same
 * protected names: security, approval, auth, credential, secret, token, cookie, key, policy,
 * tenant, RLS, trust, seam, permission, preset, env, host-control and sandbox settings, plus
 * camelCase and host-control flag forms (`sessionPermission`, `commandEnvFilter`,
 * `startWithComputer`, `closeToTray`, `videoAcceleration`).
 */

const PROTECTED_SETTING_SEGMENTS = new Set([
  "approval",
  "approvals",
  "security",
  "auth",
  "authentication",
  "authorization",
  "credential",
  "credentials",
  "secret",
  "secrets",
  "token",
  "tokens",
  "cookie",
  "cookies",
  "key",
  "keys",
  "policy",
  "policies",
  "tenant",
  "tenants",
  "rls",
  "row-level-security",
  "rowlevelsecurity",
  "tenantid",
  "plugin-trust",
  "plugintrust",
  "trust",
  "seam",
  "seams",
  "permission",
  "permissions",
  "preset",
  "presets",
  "env",
  "environment",
  "envfilter",
  "host",
  "hostcontrol",
  "sandbox",
  "remoteaccess",
  "startwithcomputer",
  "closetotray",
]);

const PROTECTED_SETTING_KEY_NAMES = new Set([
  "sessionpermission",
  "commandenvfilter",
  "permissionpreset",
  "permissionpresets",
  "approvalmode",
  "approvalpolicy",
  "approvalrequired",
  "securitymode",
  "hostcontrol",
  "hostcontrolflags",
  "startwithcomputer",
  "closetotray",
  "remoteaccess",
  "videoacceleration",
]);

function normalizeSegment(segment: string): string {
  return segment.trim().toLowerCase().replace(/_/g, "-").replace(/\s+/g, "");
}

function isProtectedSegment(segment: string): boolean {
  const normalized = normalizeSegment(segment);
  if (PROTECTED_SETTING_SEGMENTS.has(normalized)) return true;
  const compact = normalized.replace(/-/g, "");
  if (PROTECTED_SETTING_SEGMENTS.has(compact)) return true;
  if (/^[A-Z][A-Z0-9]+$/.test(segment.trim())) {
    for (const candidate of PROTECTED_SETTING_SEGMENTS) {
      const token = candidate.replace(/-/g, "");
      if (token.length >= 3 && compact.includes(token)) return true;
    }
    return false;
  }
  if (compact.startsWith("rls")) return true;
  for (const candidate of PROTECTED_SETTING_SEGMENTS) {
    const token = candidate.replace(/-/g, "");
    if (token.length >= 5 && compact.includes(token)) return true;
  }
  return false;
}

function splitSettingSegments(value: string): string[] {
  return value
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s./_-]+/)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function rawSettingTokens(value: string): string[] {
  return value
    .split(/[\s./_-]+/)
    .map((token) => token.trim().toLowerCase().replace(/[^a-z0-9]/g, ""))
    .filter(Boolean);
}

function isProtectedCompactSettingName(value: string): boolean {
  const compact = splitSettingSegments(value).join("").toLowerCase();
  if (!compact) return false;
  return (
    PROTECTED_SETTING_KEY_NAMES.has(compact) ||
    PROTECTED_SETTING_SEGMENTS.has(compact)
  );
}

/**
 * @description Reports whether a setting key is control-protected.
 * @summary Splits the key on `.`, `/`, `-`, `_`, whitespace and camelCase boundaries and matches
 * the canonical protected segments and key names; benign names such as `monkey` and `keyboard`
 * stay unprotected.
 * @param {string} key - setting key or field name to test.
 * @return {boolean} `true` when any segment or name is a protected setting.
 * @function isProtectedSettingKey
 */
export function isProtectedSettingKey(key: string): boolean {
  if (typeof key !== "string") return false;
  const rawTokens = rawSettingTokens(key);
  if (rawTokens.some((token) => PROTECTED_SETTING_KEY_NAMES.has(token))) {
    return true;
  }
  if (isProtectedCompactSettingName(key)) return true;
  const segments = splitSettingSegments(key);
  return segments.some((segment) => isProtectedSegment(segment));
}

/**
 * @description Collects the dots-and-brackets paths of protected keys in a payload.
 * @summary Walks objects and arrays recursively and returns the path of every key that
 * {@link isProtectedSettingKey} matches. Used to fail closed before a control payload touches
 * DOM or component state.
 * @param {unknown} value - payload to inspect.
 * @param {string} [prefix] - path prefix of the current branch.
 * @return {string[]} paths of the protected keys found.
 * @function protectedSettingKeyPaths
 */
export function protectedSettingKeyPaths(value: unknown, prefix = ""): string[] {
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value)) {
    const paths: string[] = [];
    value.forEach((entry, index) => {
      paths.push(...protectedSettingKeyPaths(entry, `${prefix}[${index}]`));
    });
    return paths;
  }
  const paths: string[] = [];
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isProtectedSettingKey(key)) paths.push(path);
    paths.push(...protectedSettingKeyPaths(entry, path));
  }
  return paths;
}

/**
 * @description Copies a payload without any protected setting keys at any depth.
 * @summary Used for the values a control read or write returns to the UI bridge, so protected
 * setting values are never exposed even when a registered target returns them.
 * @param {unknown} value - payload to copy.
 * @return {unknown} a copy with protected setting keys removed.
 * @function stripProtectedSettings
 */
export function stripProtectedSettings(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripProtectedSettings);
  if (!value || typeof value !== "object") return value;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (isProtectedSettingKey(key)) continue;
    out[key] = stripProtectedSettings(entry);
  }
  return out;
}
