/**
 * @module harness-core/shared/desktop
 * @description Texts and keys of the desktop application that the server and the page share.
 */

/** Translation key of the notice shown when the desktop app cannot isolate commands. */
export const DESKTOP_ISOLATION_NOTICE_KEY = "desktop.isolation.refused";

/**
 * @description English text of the isolation notice, the same one the server writes to the log
 * @summary Used in the server log line (criterion 39 of the desktop plan) and kept equal to the
 * English translation of {@link DESKTOP_ISOLATION_NOTICE_KEY} by the tests.
 * @type {string}
 * @const DESKTOP_ISOLATION_REFUSED_MESSAGE
 */
export const DESKTOP_ISOLATION_REFUSED_MESSAGE =
  "Commands are refused in the confined modes: the isolation program cannot create its namespace. Load the AppArmor rule (sudo apparmor_parser -r /etc/apparmor.d/decaf-harness-bwrap), or reinstall decaf-harness to create it, then restart the app.";
