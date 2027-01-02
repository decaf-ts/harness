/** Folder of the repository that holds the checks file. */
export const CHECKS_FOLDER = ".harness";

/** Name of the checks file inside {@link CHECKS_FOLDER}. */
export const CHECKS_FILE = "checks.json";

/** Biggest checks file read, in bytes. */
export const MAX_FILE_BYTES = 64 * 1024;

/** Default time limit of the setup, in minutes. */
export const DEFAULT_SETUP_MINUTES = 30;

/** Folder under the temporary directory that holds the package manager caches. */
export const CACHE_FOLDER = "harness-checks";

/** Most characters of what a command printed that a run keeps, the last ones. */
export const MAX_LOG_CHARS = 65536;

/** Most runs kept for each name in each workspace and place. */
export const KEEP_RUNS = 20;

/** Runs one page of the history holds when `limit` is absent. */
export const RUN_PAGE_LIMIT = 10;
