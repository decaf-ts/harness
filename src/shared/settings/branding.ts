/**
 * @module shared/settings/branding
 * @description Branding rules shared by the server and the client.
 * @summary The versions of the logo and favicon, their upload constraints (targets, media types,
 * byte caps and base64 validation) and the document title rule. The branding texts belong to the
 * settings plugin (`plugins/settings`).
 */
import { HarnessError } from "../errors";

/** Supported branding asset targets. */
export const BRANDING_TARGETS = ["logo", "favicon"] as const;
/** One branding asset target. */
export type BrandingTarget = (typeof BRANDING_TARGETS)[number];

/** Default browser tab title when no application title is set. */
export const DEFAULT_DOCUMENT_TITLE = "Decaf Harness";

/** Server-owned versions of the stored branding images: the `branding` group of the settings row. */
export interface BrandingVersions {
  /** Version of the stored logo asset (`0` when unset). */
  logoVersion: number;
  /** Version of the stored favicon asset (`0` when unset). */
  faviconVersion: number;
}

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

/** Read a stored asset version, defaulting to zero. */
function versionValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

/**
 * @description Read the asset versions of a stored `branding` group
 * @param {unknown} input - raw stored group.
 * @return {BrandingVersions} both versions, `0` when unset.
 * @function brandingVersions
 */
export function brandingVersions(input: unknown): BrandingVersions {
  const record = (input ?? {}) as Record<string, unknown>;
  return {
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
 * @description Resolve the browser tab title of an application title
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
