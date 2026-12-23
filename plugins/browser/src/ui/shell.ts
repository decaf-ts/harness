/**
 * @module harness-browser/ui/shell
 * @description What the application needs from the browser plugin at start
 * (`@decaf-ts/harness-browser/ui/shell`).
 * @summary The full entry (`/ui`) carries the panel components; anything imported statically from it
 * lands in the first load of the client. Nothing here may import a component.
 */
export { BrowserPlugin } from "./plugin.js";
