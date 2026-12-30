/**
 * @module harness-browser/shared/constants
 * @description Shared constants of the browser plugin.
 */

/** Plugin manifest id. */
export const BROWSER_PLUGIN_ID = "browser";
/** Right-sidebar slot entry id of the browser panel. */
export const BROWSER_PANEL_ID = "browser.panel";
/** Render order of the browser panel entry inside the right sidebar list slot. */
export const BROWSER_PANEL_ORDER = 100;
/** Persisted settings table name. */
export const BROWSER_SETTINGS_TABLE = "harness_browser_settings";
/** Update item of one browser view; the item is its JSON `[viewId, sessionId]` (session `null` for none). */
export const BROWSER_VIEW_UPDATES = "BrowserView";
/** Update item of the browser install job; the item is `all`. */
export const BROWSER_INSTALL_UPDATES = "BrowserInstall";
/** Longest view id, which is a path segment chosen by the panel. */
export const BROWSER_VIEW_ID_MAX = 128;

/** Accepted approval modes. */
export const BROWSER_APPROVAL_MODES = ["off", "mutating", "always"] as const;
/** Approval mode type derived from {@link BROWSER_APPROVAL_MODES}. */
export type BrowserApprovalMode = (typeof BROWSER_APPROVAL_MODES)[number];

/** Loopback authorities always allowed by the URL policy. */
export const BROWSER_ALWAYS_ALLOWED_LOOPBACK = ["localhost", "127.0.0.1", "::1", "0.0.0.0"] as const;

/** Schemes refused by the client address-bar policy. */
export const BROWSER_FORBIDDEN_SCHEMES = [
  "javascript",
  "data",
  "file",
  "about",
  "vbscript",
  "blob",
  "mailto",
  "tel",
  "ftp",
  "ftps",
  "ws",
  "wss",
  "sftp",
  "ssh",
  "chrome",
  "chrome-extension",
  "moz-extension",
  "edge",
  "opera",
  "resource",
  "view-source",
] as const;

/** Default browser data base dir used when the caller does not pass one. */
export const DEFAULT_BROWSER_BASE_DIR = "/browser-data";

/** Viewport clamp bounds. */
export const BROWSER_VIEWPORT_LIMITS = {
  minW: 200,
  maxW: 1920,
  minH: 200,
  maxH: 1200,
  minDpr: 1,
  maxDpr: 2,
} as const;

/** Device presets of the free-size preview bar. */
export const BROWSER_DEVICE_PRESETS = {
  custom: undefined,
  phone: { w: 390, h: 844 },
  tablet: { w: 820, h: 1180 },
  desktop: { w: 1440, h: 900 },
} as const;
/** Device preset type. */
export type BrowserDevicePreset = keyof typeof BROWSER_DEVICE_PRESETS;
/** Device preset names in display order. */
export const BROWSER_DEVICE_PRESET_NAMES = Object.keys(BROWSER_DEVICE_PRESETS) as BrowserDevicePreset[];

/** Zoom choices of the free-size preview bar. */
export const BROWSER_ZOOM_CHOICES = ["fit", "50", "75", "100", "125", "150"] as const;
/** Zoom choice type. */
export type BrowserZoomChoice = (typeof BROWSER_ZOOM_CHOICES)[number];

/**
 * HTTP route prefix of a browser view: `/browser/view/:viewId/:command`, with the optional `?sessionId=...` query parameter when
 * the view is associated with an open session.
 */
export const BROWSER_VIEW_PATH = "/browser/view";
/** `/browser/sessions/:sessionId`: the browser of a session; its tabs are under `/tabs`. */
export const BROWSER_SESSIONS_PATH = "/browser/sessions";
/** Table of the stored browser tabs. */
export const BROWSER_TABS_TABLE = "harness_browser_tabs";
/** Path of the in-app browser install route. */
export const BROWSER_CHROME_INSTALL_PATH = "/browser/chrome/install";
/** Path of the Chrome discovery and WebSocket-reason status route. */
export const BROWSER_CHROME_STATUS_PATH = "/browser/chrome/status";
/** Longest wait for the status route when a lost feed asks why it closed. */
export const BROWSER_STATUS_TIMEOUT_MS = 5_000;
/** Close code reported when the backend has no browser route (plugin backend missing). */
export const BROWSER_BACKEND_UNAVAILABLE_CODE = 4504;
/** Close code reported when the server refuses the token of the panel. */
export const BROWSER_UNAUTHORIZED_CODE = 4401;
/** Reconnect backoff delays after 1012/1006/1001/1005, in ms. */
export const BROWSER_RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000, 8000, 8000, 8000] as const;
/** Retry delay after 1013 (busy), in ms. */
export const BROWSER_BUSY_RETRY_MS = 5000;
/** Resize settle debounce of the panel, in ms. */
export const BROWSER_RESIZE_SETTLE_MS = 160;
/** Most elements one inspection chip lists. */
export const BROWSER_INSPECT_PICK_CAP = 20;

/** Screencast pacing and backpressure constants. */
export const SCREENCAST_ACK_PACE_MS = 100;
export const SCREENCAST_MAX_UNACKED = 64;
/** Frames waiting for a viewer of the live image: only the newest is kept while it is behind. */
export const SCREENCAST_MAX_PENDING_FRAMES = 1;
export const SCREENCAST_MAX_BUFFERED = 8 * 1024 * 1024;
export const SCREENCAST_PING_MS = 15_000;
export const SCREENCAST_GRACE_MS = 30_000;
/** Most browser tabs the server keeps; past it the least recently used one is closed. */
export const BROWSER_MAX_TABS = 32;
export const SCREENCAST_MAX_TEXT_BYTES = 64 * 1024;
export const SCREENCAST_MAX_TEXT_MESSAGE_BYTES = SCREENCAST_MAX_TEXT_BYTES + 1024;
export const SCREENCAST_MOTION_FRAMES = 3;
export const SCREENCAST_MOTION_WINDOW_MS = 500;
export const SCREENCAST_SETTLE_MS = 300;
export const SCREENCAST_QUALITY = 70;
export const SCREENCAST_MOTION_QUALITY = 50;

/** Binary frame header: 0x01, seq u32 BE, w u16 BE, h u16 BE. */
export const SCREENCAST_FRAME_MAGIC = 0x01;
export const SCREENCAST_FRAME_HEADER_BYTES = 9;

/** Permit timeout of a pending page permission ask, in ms. */
export const BROWSER_PERMISSION_TIMEOUT_MS = 60_000;
/** Auth challenge fallback timeout, in ms. */
export const BROWSER_AUTH_TIMEOUT_MS = 60_000;

/** Screenshot/observation pick caps (selector, tag, text, html, style value). */
export const BROWSER_PICK_CAPS = {
  selector: 500,
  tag: 32,
  text: 200,
  html: 1000,
  style: 200,
} as const;
