/**
 * @module harness-browser/backend/screencast/permissions
 * @description Site-permission rules of the browser view.
 * @summary The shared table names the rows; this module adds the protocol descriptors of each row,
 * the decisions of one browser, and the page script that holds a permission call until the user
 * decides. Decisions live in memory and end with the browser.
 */
import {
  BROWSER_PERMISSIONS,
  type BrowserPermissionSetting,
  type IBrowserPermissionDescriptor,
} from "../../shared/permissions.js";

/** Permission descriptor as `Browser.setPermission` takes it. */
export type CdpPermission = { name: string } & Record<string, unknown>;

const DESCRIPTORS: Readonly<Record<string, readonly CdpPermission[]>> = {
  "camera-microphone": [{ name: "camera" }, { name: "microphone" }],
  clipboard: [{ name: "clipboard-read" }],
  location: [{ name: "geolocation" }],
  notifications: [{ name: "notifications" }],
  midi: [{ name: "midi" }],
  "midi-sysex": [{ name: "midi", sysex: true }],
  "idle-detection": [{ name: "idle-detection" }],
  "speaker-selection": [{ name: "speaker-selection" }],
  "window-management": [{ name: "window-management" }],
  "storage-access": [{ name: "storage-access" }],
  "top-level-storage-access": [{ name: "top-level-storage-access" }],
  "keyboard-lock": [{ name: "keyboard-lock" }],
  "file-system": [{ name: "file-system" }],
};

/** Protocol descriptors of a row. */
export function descriptorsOf(id: string): readonly CdpPermission[] {
  return DESCRIPTORS[id] ?? [];
}

/** The row of the shared table with this id. */
export function permissionOf(id: string): IBrowserPermissionDescriptor | undefined {
  return BROWSER_PERMISSIONS.find((row) => row.id === id);
}

/** Origin a decision is stored under; none for a page that is not http or https. */
export function originOf(url: string): string | undefined {
  try {
    const { protocol, origin } = new URL(url);
    return protocol === "http:" || protocol === "https:" ? origin : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether Chrome refuses every permission on an origin: plain http outside the local machine. The
 * panel then disables the rows instead of offering choices that cannot be stored.
 */
export function isInsecureOrigin(origin: string): boolean {
  const { protocol, hostname } = new URL(origin);
  const local = hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "[::1]";
  return protocol === "http:" && !local && !/^127\./.test(hostname);
}

/** Decisions of one browser, by origin and row. */
export class PermissionStore {
  private readonly origins = new Map<string, Map<string, "granted" | "denied">>();
  /** Rows this browser does not know. */
  readonly unsupported = new Set<string>();
  /** Whether the descriptors were already tried on this browser. */
  probed = false;

  /** The setting of a row; `prompt` while nothing was decided. */
  get(origin: string, id: string): BrowserPermissionSetting {
    return this.origins.get(origin)?.get(id) ?? "prompt";
  }

  /** Stores a decision; `prompt` forgets it. */
  set(origin: string, id: string, setting: BrowserPermissionSetting): void {
    const rows = this.origins.get(origin) ?? new Map<string, "granted" | "denied">();
    if (setting === "prompt") rows.delete(id);
    else rows.set(id, setting);
    this.origins.set(origin, rows);
  }

  /** Forgets every decision of an origin. */
  clear(origin: string): void {
    this.origins.delete(origin);
  }

  /** What a page request does: a decision settles it, otherwise a viewer is asked, if there is one. */
  decide(origin: string, id: string, viewer: boolean): "allow" | "deny" | "ask" {
    const setting = this.get(origin, id);
    if (setting !== "prompt") return setting === "granted" ? "allow" : "deny";
    return viewer ? "ask" : "deny";
  }
}

/** Names a page may pass `navigator.permissions.request` with, mapped to askable rows. */
const PERMISSION_BY_NAME: Record<string, string> = {
  camera: "camera-microphone",
  microphone: "camera-microphone",
  geolocation: "location",
  notifications: "notifications",
  "clipboard-read": "clipboard",
  midi: "midi",
  "midi-sysex": "midi-sysex",
};

/**
 * The row a wrapped page entry point asks for, by the `api` name the
 * page script reports through the binding, or undefined when the call is
 * released as Chrome decides it (no row reaches it, or the row is modal-only:
 * Chrome raises no event to hold those). `opts.sysex`
 * tells the second `MIDI devices` row; `opts.name` carries the descriptor of
 * a `navigator.permissions.request` call.
 */
export function askableOf(api: string, opts: { sysex?: boolean; name?: string } = {}): string | undefined {
  switch (api) {
    case "getUserMedia":
      return "camera-microphone";
    case "getDisplayMedia":
      return undefined; // released as Chrome decides it
    case "getCurrentPosition":
    case "watchPosition":
      return "location";
    case "Notification.requestPermission":
      return "notifications";
    case "clipboard.read":
    case "clipboard.readText":
      return "clipboard";
    case "clipboard.write":
    case "clipboard.writeText":
      return undefined; // writing asks no row of the table
    case "requestMIDIAccess":
      return opts.sysex === true ? "midi-sysex" : "midi";
    case "permissions.request":
      return opts.name === undefined ? undefined : PERMISSION_BY_NAME[opts.name];
    default:
      return undefined;
  }
}

/** Name of the function the page script reports a held call through. */
export const PERMISSION_BINDING = "__dcfPermissionAsk";

/**
 * Whether a failure of `Browser.setPermission` means this browser does not know the permission. Any
 * other failure, such as an origin that cannot hold it, leaves the row usable.
 */
export function marksUnsupported(message: string): boolean {
  return /Invalid PermissionDescriptor/i.test(message);
}

/** The descriptor names a page may hold through `navigator.permissions.request` (the askable rows'). */
const ASKABLE_NAMES = [
  "camera",
  "microphone",
  "geolocation",
  "notifications",
  "clipboard-read",
  "midi",
  "midi-sysex",
] as const;

/**
 * @description Page script that holds the calls needing a permission until the view answers.
 * @summary It installs itself once per document and reports each held call through
 * {@link PERMISSION_BINDING}; {@link deliverExpression} releases it.
 * @returns {string} script source.
 * @function permissionScriptSource
 */
export function permissionScriptSource(): string {
  return `(() => {
  const w = window;
  if (w.__dcfPermissionReady) return;
  w.__dcfPermissionReady = true;
  const holds = new Map();
  let seq = 0;
  const denial = () => new DOMException('The site permission was denied', 'NotAllowedError');
  const hold = (api, extra) => {
    const mySeq = ++seq;
    return new Promise((resolve, reject) => {
      holds.set(mySeq, { resolve, reject, api });
      try { w.${PERMISSION_BINDING}(JSON.stringify(Object.assign({ api, seq: mySeq }, extra))) }
      catch (e) { holds.delete(mySeq); resolve(true) }
    });
  };
  const raw = (owner, name) => owner && typeof owner[name] === 'function' ? owner[name] : undefined;
  const original = {
    getUserMedia: raw(navigator.mediaDevices, 'getUserMedia'),
    getDisplayMedia: raw(navigator.mediaDevices, 'getDisplayMedia'),
    getPosition: raw(navigator.geolocation, 'getCurrentPosition'),
    watchPosition: raw(navigator.geolocation, 'watchPosition'),
    requestPermission: raw(typeof Notification === 'function' ? Notification : undefined, 'requestPermission'),
    read: raw(navigator.clipboard, 'read'),
    readText: raw(navigator.clipboard, 'readText'),
    write: raw(navigator.clipboard, 'write'),
    writeText: raw(navigator.clipboard, 'writeText'),
    requestMIDIAccess: raw(navigator, 'requestMIDIAccess'),
    request: raw(navigator.permissions, 'request'),
  };
  // prop is the page property replaced, api is the name askableOf maps: they differ on the
  // clipboard pair and on permissions.request.
  const wrap = (owner, prop, api, held) => {
    const real = original[prop];
    if (!owner || !real) return;
    owner[prop] = held
      ? function (...args) {
          return hold(api, extraOf(api, args)).then((allow) => {
            if (!allow) throw denial();
            return real.apply(owner, args);
          });
        }
      : function (...args) { return real.apply(owner, args) };
  };
  const extraOf = (api, args) => {
    if (api === 'requestMIDIAccess') return { sysex: args[0] && args[0].sysex === true };
    if (api === 'permissions.request') return { name: args[0] && args[0].name };
    return {};
  };
  const media = navigator.mediaDevices;
  if (media) {
    wrap(media, 'getUserMedia', 'getUserMedia', true);
    wrap(media, 'getDisplayMedia', 'getDisplayMedia', false);
  }
  const geo = navigator.geolocation;
  const geoDeny = (error) => { if (typeof error === 'function') error({ code: 1, PERMISSION_DENIED: 1, message: 'User denied Geolocation' }) };
  if (geo) {
    geo.getCurrentPosition = function (...args) {
      const success = args[0];
      const error = args[1];
      hold('getCurrentPosition').then((allow) => {
        if (!allow) { geoDeny(error); return }
        if (typeof success === 'function') original.getPosition.call(navigator.geolocation, success, error, args[2]);
      }, () => geoDeny(error));
    };
    geo.watchPosition = function (...args) {
      hold('watchPosition').then((allow) => {
        if (!allow) { geoDeny(args[1]); return }
        original.watchPosition.call(navigator.geolocation, args[0], args[1], args[2]);
      }, () => geoDeny(args[1]));
    };
  }
  if (typeof Notification === 'function') {
    Notification.requestPermission = function (...args) {
      return hold('Notification.requestPermission').then((allow) => {
        if (allow) return original.requestPermission.apply(Notification, args);
        if (typeof args[0] === 'function') args[0]('denied');
        return 'denied';
      }, () => 'denied');
    };
  }
  const clip = navigator.clipboard;
  if (clip) {
    wrap(clip, 'read', 'clipboard.read', true);
    wrap(clip, 'readText', 'clipboard.readText', true);
    wrap(clip, 'write', 'clipboard.write', false);
    wrap(clip, 'writeText', 'clipboard.writeText', false);
  }
  wrap(navigator, 'requestMIDIAccess', 'requestMIDIAccess', true);
  if (original.request && navigator.permissions) {
    navigator.permissions.request = function (...args) {
      const name = args[0] && typeof args[0].name === 'string' ? args[0].name : undefined;
      // A descriptor with no askable row is not held: Chrome decides under the applied setting.
      if (name === undefined || !${JSON.stringify(ASKABLE_NAMES)}.includes(name)) return original.request.apply(navigator.permissions, args);
      return hold('permissions.request', { name }).then((allow) => {
        if (!allow) throw denial();
        return original.request.apply(navigator.permissions, args);
      });
    };
  }
  w.__dcfPermissionDeliver = (mySeq, allow) => {
    const entry = holds.get(mySeq);
    if (!entry) return;
    holds.delete(mySeq);
    entry.resolve(allow);
  };
})()`;
}

/**
 * The expression the registry evaluates to release one held call of the page
 * script: allowed, the wrapper runs the real API; denied, it fails the call.
 */
export function deliverExpression(seq: number, allow: boolean): string {
  return `window.__dcfPermissionDeliver && window.__dcfPermissionDeliver(${seq}, ${allow ? "true" : "false"})`;
}
