/**
 * @module harness-voice/ui/helpers/desktop
 * @description Whether the screen runs inside the desktop (Tauri) app
 * @summary The app injects `window.__TAURI__`; a browser page has none. The desktop webview has
 * no speech recognition, so the browser engine is hidden there and a stored choice is refused
 * with a visible reason.
 */

/**
 * @description Whether this page is the desktop app
 * @return {boolean} `true` inside the Tauri window.
 * @function isDesktopApp
 */
export function isDesktopApp(): boolean {
  return typeof globalThis !== "undefined" && Boolean((globalThis as { __TAURI__?: unknown }).__TAURI__);
}
