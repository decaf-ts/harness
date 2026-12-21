/**
 * @module shared/settings/branding
 * @description Branding rules shared by the server and the client.
 * @summary Pure validation and normalisation of the `branding` settings group
 * and the logo/favicon upload constraints (targets, media types, byte caps and
 * base64 validation).
 */
import { HarnessError } from "../errors";

/** Supported branding asset targets. */
export const BRANDING_TARGETS = ["logo", "favicon"] as const;
/** One branding asset target. */
export type BrandingTarget = (typeof BRANDING_TARGETS)[number];

/** Maximum hero headline length, in characters. */
export const HERO_HEADLINE_MAX_LENGTH = 80;

/** Default browser tab title when no application title is set. */
export const DEFAULT_DOCUMENT_TITLE = "Decaf Harness";

/** Stored branding settings group. */
export interface BrandingSettings {
  /** Headline shown on the empty workspace chat. */
  heroHeadline: string;
  /** Badge shown beside the greeting title. */
  heroBadge: string;
  /** Product name shown as the shell logo title and alternative text. */
  harnessName: string;
  /** Browser tab title. */
  appTitle: string;
  /** Server-owned version of the stored logo asset (`0` when unset). */
  logoVersion: number;
  /** Server-owned version of the stored favicon asset (`0` when unset). */
  faviconVersion: number;
}

/** Default branding values read when the group is absent. */
export const DEFAULT_BRANDING_SETTINGS: Readonly<BrandingSettings> = {
  heroHeadline: "",
  heroBadge: "",
  harnessName: "",
  appTitle: "",
  logoVersion: 0,
  faviconVersion: 0,
};

/** Allowed media types per branding target. */
export const BRANDING_MEDIA_TYPES: Readonly<
  Record<BrandingTarget, readonly string[]>
> = {
  logo: ["image/png", "image/svg+xml", "image/webp"],
  favicon: ["image/png", "image/svg+xml", "image/webp", "image/x-icon"],
};

/** Maximum asset size in bytes per branding target. */
export const BRANDING_MAX_BYTES: Readonly<Record<BrandingTarget, number>> = {
  logo: 524288,
  favicon: 262144,
};

function validationError(message: string): HarnessError {
  return new HarnessError(message, "ValidationError", 400);
}

/**
 * @description Check whether a value is a branding asset target
 * @param {unknown} value - raw target value.
 * @return {boolean} `true` for `logo` or `favicon`.
 * @function isBrandingTarget
 */
export function isBrandingTarget(value: unknown): value is BrandingTarget {
  return (
    typeof value === "string" &&
    (BRANDING_TARGETS as readonly string[]).includes(value)
  );
}

/**
 * @description Allowed media types for a branding target
 * @param {BrandingTarget} target - the asset target.
 * @return {readonly string[]} the allowed media types.
 * @function allowedBrandingMediaTypes
 */
export function allowedBrandingMediaTypes(
  target: BrandingTarget
): readonly string[] {
  return BRANDING_MEDIA_TYPES[target];
}

/**
 * @description Maximum allowed asset size for a branding target
 * @param {BrandingTarget} target - the asset target.
 * @return {number} the cap in bytes.
 * @function brandingMaxBytes
 */
export function brandingMaxBytes(target: BrandingTarget): number {
  return BRANDING_MAX_BYTES[target];
}

/** Coerce a stored text value to a string. */
function textValue(value: unknown, field: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw validationError(`${field} must be a string`);
  }
  return value;
}

/**
 * Validate the hero headline length rule.
 * @param {unknown} value - raw headline.
 * @return {string} the headline.
 */
function headlineValue(value: unknown): string {
  const headline = textValue(value, "Hero headline");
  if (headline.length > HERO_HEADLINE_MAX_LENGTH) {
    throw validationError(
      `Hero headline must be at most ${HERO_HEADLINE_MAX_LENGTH} characters`
    );
  }
  return headline;
}

/** Trim a name; whitespace-only names are stored empty. */
function blankNameValue(value: unknown, field: string): string {
  const name = textValue(value, field).trim();
  return name;
}

/** Read a stored asset version, defaulting to zero. */
function versionValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

/**
 * @description Validate the client-editable branding fields
 * @summary Validates only the fields present in the patch. Asset versions are
 * never taken from a client patch.
 * @param {unknown} input - raw submitted branding patch.
 * @return {Partial<BrandingSettings>} the validated editable fields.
 * @throws {HarnessError} `ValidationError` (400) on an invalid field.
 * @function validateBrandingPatch
 */
export function validateBrandingPatch(
  input: unknown
): Partial<Omit<BrandingSettings, "logoVersion" | "faviconVersion">> {
  if (input === undefined || input === null) return {};
  if (typeof input !== "object" || Array.isArray(input)) {
    throw validationError("Branding settings must be an object");
  }
  const record = input as Record<string, unknown>;
  const patch: Partial<
    Omit<BrandingSettings, "logoVersion" | "faviconVersion">
  > = {};
  if (Object.prototype.hasOwnProperty.call(record, "heroHeadline")) {
    patch.heroHeadline = headlineValue(record["heroHeadline"]);
  }
  if (Object.prototype.hasOwnProperty.call(record, "heroBadge")) {
    patch.heroBadge = textValue(record["heroBadge"], "Hero badge");
  }
  if (Object.prototype.hasOwnProperty.call(record, "harnessName")) {
    patch.harnessName = blankNameValue(record["harnessName"], "Harness name");
  }
  if (Object.prototype.hasOwnProperty.call(record, "appTitle")) {
    patch.appTitle = blankNameValue(record["appTitle"], "Application title");
  }
  return patch;
}

/**
 * @description Normalise a stored branding settings group
 * @summary Absent fields read as defaults; asset versions are coerced to
 * non-negative integers. The hero headline length rule is enforced.
 * @param {unknown} input - raw stored branding group.
 * @return {BrandingSettings} the complete normalised group.
 * @throws {HarnessError} `ValidationError` (400) on an invalid field.
 * @function normalizeBrandingSettings
 */
export function normalizeBrandingSettings(input: unknown): BrandingSettings {
  if (input === undefined || input === null) {
    return { ...DEFAULT_BRANDING_SETTINGS };
  }
  if (typeof input !== "object" || Array.isArray(input)) {
    throw validationError("Branding settings must be an object");
  }
  const record = input as Record<string, unknown>;
  return {
    heroHeadline: headlineValue(record["heroHeadline"]),
    heroBadge: textValue(record["heroBadge"], "Hero badge"),
    harnessName: blankNameValue(record["harnessName"], "Harness name"),
    appTitle: blankNameValue(record["appTitle"], "Application title"),
    logoVersion: versionValue(record["logoVersion"]),
    faviconVersion: versionValue(record["faviconVersion"]),
  };
}

/**
 * @description Measure a base64 payload after validating its syntax
 * @param {unknown} data - base64 string (without a data URL prefix).
 * @return {number} the decoded byte length.
 * @throws {HarnessError} `ValidationError` (400) when the payload is not
 * valid base64.
 * @function base64ByteLength
 */
export function base64ByteLength(data: unknown): number {
  if (typeof data !== "string" || data.length === 0) {
    throw validationError("Branding image data must be a valid base64 string");
  }
  if (data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) {
    throw validationError("Branding image data must be a valid base64 string");
  }
  const padding = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
  return (data.length * 3) / 4 - padding;
}

/**
 * @description Validate one branding upload against the target rules
 * @summary Checks the media type allowlist, base64 syntax and the byte cap of
 * the target.
 * @param {string} target - raw route target.
 * @param {unknown} contentType - submitted media type.
 * @param {unknown} data - submitted base64 payload.
 * @return {{ target: BrandingTarget; contentType: string; data: string; size: number }}
 * the validated upload.
 * @throws {HarnessError} `ValidationError` (400) for a disallowed media type
 * or bad base64; `PayloadTooLargeError` (413) over the cap.
 * @function validateBrandingUpload
 */
export function validateBrandingUpload(
  target: string,
  contentType: unknown,
  data: unknown
): {
  target: BrandingTarget;
  contentType: string;
  data: string;
  size: number;
} {
  if (!isBrandingTarget(target)) {
    throw new HarnessError(
      `Unknown branding target: ${target}`,
      "NotFoundError",
      404
    );
  }
  const normalizedType =
    typeof contentType === "string" ? contentType.trim().toLowerCase() : "";
  const allowed = allowedBrandingMediaTypes(target);
  if (!allowed.includes(normalizedType)) {
    throw validationError(
      `Unsupported media type "${normalizedType || String(contentType ?? "")}" for ${target}; allowed: ${allowed.join(", ")}`
    );
  }
  const size = base64ByteLength(data);
  const cap = brandingMaxBytes(target);
  if (size > cap) {
    const label = target === "logo" ? "Logo" : "Favicon";
    const capKb = Math.floor(cap / 1024);
    throw new HarnessError(
      `${label} exceeds the ${capKb} KB limit`,
      "PayloadTooLargeError",
      413
    );
  }
  return {
    target,
    contentType: normalizedType,
    data: data as string,
    size,
  };
}

/**
 * @description Collapse ASCII whitespace the way the HTML title getter does
 * @summary `document.title` normalises runs of ASCII whitespace to one space
 * and trims the ends; comparing raw stored values against it would never
 * settle for a title with internal runs of spaces.
 * @param {string} value - raw title text.
 * @return {string} the whitespace-normalised title.
 * @function normalizeBrowserTitle
 */
export function normalizeBrowserTitle(value: string): string {
  return value.replace(/[\t\n\f\r ]+/g, " ").trim();
}

/**
 * @description Resolve the browser tab title for a branding snapshot
 * @summary Empty application titles fall back to {@link DEFAULT_DOCUMENT_TITLE};
 * any title is whitespace-normalised to the form the browser's `document.title`
 * getter returns, so applying it is idempotent and never re-triggers the title
 * guard observer.
 * @param {string} appTitle - stored application title.
 * @return {string} the title to assign to `document.title`.
 * @function resolveBrandingDocumentTitle
 */
export function resolveBrandingDocumentTitle(appTitle: string): string {
  const resolved = appTitle.trim().length > 0 ? appTitle : DEFAULT_DOCUMENT_TITLE;
  return normalizeBrowserTitle(resolved);
}
