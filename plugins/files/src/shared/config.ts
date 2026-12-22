import { Environment } from "@decaf-ts/logging";
import { DEFAULT_IGNORE_DIRS } from "./defaults";
import { WORKSPACE_FILES_DOWNLOAD_MAX_BYTES } from "./workspace-files";

/**
 * @description Environment shape consumed by the files plugin
 * @summary Grouped under `files` so the block can be merged into the process
 * environment with `Environment.accumulate`; nested `files__...` variables
 * override the defaults. `search` bounds the workspace walk, `mentions` gates
 * the `agent/request` rewrite, `surface` gates the `/files` controller, and
 * `download` bounds the workspace file download.
 * @interface FilesEnvironmentShape
 * @category Plugins
 * @memberOf module:harness-files
 */
export interface FilesEnvironmentShape {
  /** Files plugin settings. */
  files: {
    /** Bounded workspace search settings. */
    search: {
      /** Whether the search service and `GET /files/search` are available. */
      enabled: boolean;
      /** Hard cap on indexed entries per walk; triggers `truncated`. */
      maxIndexedFiles: number;
      /** Directory basenames skipped by the walk. */
      ignoreDirs: string[];
    };
    /** `@path` mention rewrite settings. */
    mentions: {
      /** Whether the `agent/request` reference rewrite is installed. */
      enabled: boolean;
      /** Whether pasted `@` tokens are ignored by default. */
      ignorePastedMentions: boolean;
    };
    /** HTTP surface settings. */
    surface: {
      /** Whether the `/files` controller is registered. */
      enabled: boolean;
    };
    /** Host open-path settings. */
    open: {
      /** Whether `POST /files/open` is available. */
      enabled: boolean;
      /** When true, validates and returns a receipt without launching a process. */
      dryRun: boolean;
    };
    /** Workspace file download settings. */
    download: {
      /** Largest file that may be downloaded, in bytes (default 32 MiB). */
      maxBytes: number;
    };
  };
}

/**
 * @description Accumulated process environment for the files plugin
 * @summary Built from the defaults below with `Environment.accumulate`, so
 * nested `files__...` variables override them. Search, mentions, and the
 * surface are enabled; the walk is capped at 5000 entries and skips
 * {@link DEFAULT_IGNORE_DIRS}.
 * @const FilesEnvironment
 * @type {FilesEnvironmentShape}
 * @category Plugins
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import { FilesEnvironment } from "@decaf-ts/harness-files";
 *
 * console.log(FilesEnvironment.files.search.maxIndexedFiles); // 5000
 * console.log(FilesEnvironment.files.mentions.enabled); // true
 * ```
 */
export const FilesEnvironment = Environment.accumulate<FilesEnvironmentShape>({
  files: {
    search: {
      enabled: true,
      maxIndexedFiles: 5000,
      ignoreDirs: [...DEFAULT_IGNORE_DIRS],
    },
    mentions: {
      enabled: true,
      ignorePastedMentions: true,
    },
    surface: {
      enabled: true,
    },
    open: {
      enabled: true,
      dryRun: false,
    },
    download: {
      maxBytes: WORKSPACE_FILES_DOWNLOAD_MAX_BYTES,
    },
  },
});
