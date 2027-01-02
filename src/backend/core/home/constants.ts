/** Version written in the config file. */
export const HARNESS_HOME_CONFIG_VERSION = 2;

/** Time a second server waits for the folder record lock before it stops. */
export const HARNESS_HOME_LOCK_WAIT_MS = 30_000;

/** Grace of an empty or unreadable folder lock file before a waiter may claim it as dead. */
export const HARNESS_HOME_EMPTY_LOCK_GRACE_MS = 100;
