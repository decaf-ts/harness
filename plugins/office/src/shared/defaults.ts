/**
 * @module harness-office/shared/defaults
 * @summary Default bounds for the office plugin. These are safety limits, not
 * performance tuning: every one may be lowered through the `office` environment
 * slice and is clamped by the service.
 */

/** Maximum accepted source bytes (50 MiB). */
export const DEFAULT_MAX_INPUT_BYTES = 50 * 1024 * 1024;

/** Maximum complete output bytes (100 MiB). */
export const DEFAULT_MAX_OUTPUT_BYTES = 100 * 1024 * 1024;

/** Maximum images returned by one render (20). */
export const DEFAULT_MAX_IMAGES = 20;

/** Maximum pixels of each rendered image. */
export const DEFAULT_MAX_IMAGE_PIXELS = 8_388_608;

/** Maximum width or height of a rendered image. */
export const DEFAULT_MAX_IMAGE_DIMENSION = 8192;

/** Maximum PNG bytes across one rendered-image set (32 MiB). */
export const DEFAULT_MAX_IMAGE_BYTES = 32 * 1024 * 1024;

/** Default raster resolution in DPI. */
export const DEFAULT_DPI = 144;

/** Maximum simultaneous conversions. */
export const DEFAULT_MAX_CONCURRENT = 2;

/** Maximum queued conversions awaiting a slot. */
export const DEFAULT_MAX_QUEUED = 8;

/** Default per-operation deadline (60 seconds). */
export const DEFAULT_TIMEOUT_MS = 60_000;

/** Grace period between SIGTERM and SIGKILL for a sandbox process. */
export const DEFAULT_GRACE_MS = 5_000;

/** Maximum bytes retained from engine stdout/stderr. */
export const DEFAULT_MAX_PROCESS_OUTPUT_BYTES = 256 * 1024;

/** Maximum content-addressed cache entries. */
export const DEFAULT_CACHE_ENTRIES = 8;

/** Maximum bytes retained across cached conversions (128 MiB). */
export const DEFAULT_CACHE_BYTES = 128 * 1024 * 1024;

/** Retention of one converted or recalculated file (24 hours). */
export const DEFAULT_OUTPUT_RETENTION_MS = 24 * 60 * 60 * 1000;

/** Maximum bytes across retained output files (512 MiB). */
export const DEFAULT_MAX_OUTPUT_STORE_BYTES = 512 * 1024 * 1024;

/** Directory inside the workspace that holds office outputs. */
export const DEFAULT_OUTPUT_DIRECTORY = ".harness/office/outputs";

/** Directory inside the temporary root that holds sandbox scratch space. */
export const DEFAULT_SCRATCH_DIRECTORY = "harness-office";

/** Default office engine executable. */
export const DEFAULT_EXECUTABLE = "soffice";
