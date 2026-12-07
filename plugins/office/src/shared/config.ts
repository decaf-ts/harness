/**
 * @module harness-office/shared/config
 * @summary Environment shape and accumulated defaults for the office plugin.
 */
import { Environment } from "@decaf-ts/logging";
import {
  DEFAULT_CACHE_BYTES,
  DEFAULT_CACHE_ENTRIES,
  DEFAULT_DPI,
  DEFAULT_EXECUTABLE,
  DEFAULT_GRACE_MS,
  DEFAULT_MAX_CONCURRENT,
  DEFAULT_MAX_IMAGE_BYTES,
  DEFAULT_MAX_IMAGE_DIMENSION,
  DEFAULT_MAX_IMAGE_PIXELS,
  DEFAULT_MAX_IMAGES,
  DEFAULT_MAX_INPUT_BYTES,
  DEFAULT_MAX_OUTPUT_BYTES,
  DEFAULT_MAX_OUTPUT_STORE_BYTES,
  DEFAULT_MAX_PROCESS_OUTPUT_BYTES,
  DEFAULT_MAX_QUEUED,
  DEFAULT_OUTPUT_RETENTION_MS,
  DEFAULT_SCRATCH_DIRECTORY,
  DEFAULT_TIMEOUT_MS,
} from "./defaults";

/**
 * @description Environment shape consumed by the office plugin.
 * @summary Grouped under `office` so the block can be merged into the process
 * environment with `Environment.accumulate`; nested `office__...` variables
 * override the defaults.
 * @interface OfficeEnvironmentShape
 */
export interface OfficeEnvironmentShape {
  office: {
    /** Whether the plugin registers its tools when allowlisted. */
    enabled: boolean;
    sandbox: {
      /** Whether real engine execution is enabled at all. */
      enabled: boolean;
      /**
       * Whether the engine must run under an OS sandbox runner. When `true`
       * and no runner can confine the process, the call fails `unavailable`.
       */
      requireConfinement: boolean;
      /** Office engine executable, resolved through the sandbox PATH. */
      executable: string;
      /** Override for the scratch root; omission uses the OS temp directory. */
      scratchDirectory: string;
      /** Per-operation deadline in milliseconds. */
      timeoutMs: number;
      /** Grace period between SIGTERM and SIGKILL. */
      graceMs: number;
      /** Maximum bytes retained from engine output. */
      maxProcessOutputBytes: number;
      /** Maximum simultaneous operations. */
      maxConcurrent: number;
      /** Maximum operations waiting for a slot. */
      maxQueued: number;
    };
    limits: {
      /** Maximum accepted source bytes. */
      maxInputBytes: number;
      /** Maximum complete output bytes. */
      maxOutputBytes: number;
      /** Maximum images returned by one render. */
      maxImages: number;
      /** Maximum pixels of each rendered image. */
      maxImagePixels: number;
      /** Maximum width or height of a rendered image. */
      maxImageDimension: number;
      /** Maximum PNG bytes across one rendered-image set. */
      maxImageBytes: number;
      /** Default raster resolution in DPI. */
      defaultDpi: number;
      /** Maximum content-addressed cache entries. */
      cacheEntries: number;
      /** Maximum bytes retained across cached conversions. */
      cacheBytes: number;
      /** Retention of one output file in milliseconds. */
      outputRetentionMs: number;
      /** Maximum bytes across retained output files. */
      maxOutputStoreBytes: number;
      /** Output directory override; omission uses `<workspace>/.harness/office/outputs`. */
      outputDirectory?: string;
    };
  };
}

/**
 * @description Accumulated process environment for the office plugin.
 * @summary Built from the defaults below with `Environment.accumulate`, so
 * nested `office__...` variables override them. The plugin is enabled, engine
 * execution is enabled, and confinement is required by default.
 * @const OfficeEnvironment
 */
export const OfficeEnvironment = Environment.accumulate<OfficeEnvironmentShape>({
  office: {
    enabled: true,
    sandbox: {
      enabled: true,
      requireConfinement: true,
      executable: DEFAULT_EXECUTABLE,
      scratchDirectory: DEFAULT_SCRATCH_DIRECTORY,
      timeoutMs: DEFAULT_TIMEOUT_MS,
      graceMs: DEFAULT_GRACE_MS,
      maxProcessOutputBytes: DEFAULT_MAX_PROCESS_OUTPUT_BYTES,
      maxConcurrent: DEFAULT_MAX_CONCURRENT,
      maxQueued: DEFAULT_MAX_QUEUED,
    },
    limits: {
      maxInputBytes: DEFAULT_MAX_INPUT_BYTES,
      maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES,
      maxImages: DEFAULT_MAX_IMAGES,
      maxImagePixels: DEFAULT_MAX_IMAGE_PIXELS,
      maxImageDimension: DEFAULT_MAX_IMAGE_DIMENSION,
      maxImageBytes: DEFAULT_MAX_IMAGE_BYTES,
      defaultDpi: DEFAULT_DPI,
      cacheEntries: DEFAULT_CACHE_ENTRIES,
      cacheBytes: DEFAULT_CACHE_BYTES,
      outputRetentionMs: DEFAULT_OUTPUT_RETENTION_MS,
      maxOutputStoreBytes: DEFAULT_MAX_OUTPUT_STORE_BYTES,
    },
  },
});
