/**
 * @module harness-browser/backend/screencast/core
 * @description Pure rules of the browser view: viewport, frame pacing, command parsing and input mapping.
 */
import {
  BROWSER_PICK_CAPS,
  BROWSER_VIEWPORT_LIMITS,
  SCREENCAST_ACK_PACE_MS,
  SCREENCAST_MAX_PENDING_FRAMES,
  SCREENCAST_MAX_TEXT_BYTES,
  SCREENCAST_MOTION_FRAMES,
  SCREENCAST_MOTION_QUALITY,
  SCREENCAST_MOTION_WINDOW_MS,
  SCREENCAST_QUALITY,
} from "../../shared/constants.js";
import { BrowserValidationError } from "../../shared/errors.js";
import type {
  BrowserClientCommand,
  IBrowserKeyCommand,
  IBrowserMouseCommand,
  IBrowserSelectionItem,
  IBrowserTabsEvent,
  IBrowserWheelCommand,
} from "../../shared/protocol.js";

/** Close code: the session does not exist. */
export const CLOSE_SESSION_GONE = 4404;
/** Close code: the server has no browser. */
export const CLOSE_NO_CHROME = 4503;
/** Close code: the browser restarted or closed, the panel connects again. */
export const CLOSE_RESTARTED = 1012;
/** Close code: too many views are open. */
export const CLOSE_BUSY = 1013;
/** Close code: the browser did not start. */
export const CLOSE_FAILED = 1011;

/** Page size asked by the panel. */
export interface IViewport {
  readonly w: number;
  readonly h: number;
  readonly dpr: number;
}

/** Keeps a viewport measured by the panel inside the supported sizes. */
export function clampViewport({ w, h, dpr }: IViewport): IViewport {
  const { minW, maxW, minH, maxH, minDpr, maxDpr } = BROWSER_VIEWPORT_LIMITS;
  const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
  return {
    w: clamp(Math.round(w), minW, maxW),
    h: clamp(Math.round(h), minH, maxH),
    dpr: clamp(dpr, minDpr, maxDpr),
  };
}

/** One JPEG of the page. */
export interface ISourceFrame {
  /** Base64 JPEG, as the protocol delivers it. */
  readonly data: string;
  readonly w: number;
  readonly h: number;
}

/**
 * @description Paces the frames between Chromium and one viewer.
 * @summary A frame is sent as soon as the viewer can take it. Chromium is acknowledged one pace
 * interval after a frame arrived, whether it was sent or not, so it renders no faster than the
 * pace. A viewer that does not keep up has at most 64 frames waiting; beyond that the oldest is
 * dropped, because only the newest picture matters.
 * @param {Function} send - sends one frame; false means the viewer is full until {@link resume}.
 * @param {number} [paceMs] - pace interval.
 * @class FramePacer
 */
export class FramePacer {
  private readonly waiting: { seq: number; frame: ISourceFrame }[] = [];
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private seq = 0;
  private full = false;
  private ended = false;

  constructor(
    private readonly send: (seq: number, frame: ISourceFrame) => boolean,
    private readonly paceMs: number = SCREENCAST_ACK_PACE_MS
  ) {}

  /** Frames waiting for the viewer. */
  get pending(): number {
    return this.waiting.length;
  }

  /** Takes a frame; `ack` tells Chromium to render the next one. A still has nothing to acknowledge. */
  push(frame: ISourceFrame, ack?: () => void): void {
    if (this.ended) return;
    if (ack !== undefined) {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        ack();
      }, this.paceMs);
      this.timers.add(timer);
    }
    this.seq += 1;
    this.waiting.push({ seq: this.seq, frame });
    if (this.waiting.length > SCREENCAST_MAX_PENDING_FRAMES) this.waiting.shift();
    this.flush();
  }

  /** The viewer can take frames again. */
  resume(): void {
    this.full = false;
    this.flush();
  }

  /** Forgets the waiting frames and acknowledgements. */
  dispose(): void {
    this.ended = true;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.waiting.length = 0;
  }

  private flush(): void {
    while (!this.full && !this.ended) {
      const next = this.waiting.shift();
      if (next === undefined) return;
      this.full = !this.send(next.seq, next.frame);
    }
  }
}

/**
 * @description Decides when a page is scrolling, so the frames get smaller meanwhile.
 * @class MotionTracker
 */
export class MotionTracker {
  private wheelAt = Number.NEGATIVE_INFINITY;
  private frames = 0;
  private moving = false;

  /** Whether the page is scrolling. */
  get motion(): boolean {
    return this.moving;
  }

  /** The viewer turned the wheel. */
  wheel(now: number): void {
    this.wheelAt = now;
    this.frames = 0;
  }

  /** A frame arrived: true when the screencast should now restart at half size. */
  frame(now: number): boolean {
    if (this.moving || now - this.wheelAt > SCREENCAST_MOTION_WINDOW_MS) return false;
    this.frames += 1;
    if (this.frames < SCREENCAST_MOTION_FRAMES) return false;
    this.moving = true;
    return true;
  }

  /** No frame for the settle time: true when the screencast must return to full size. */
  settle(): boolean {
    const was = this.moving;
    this.moving = false;
    this.frames = 0;
    return was;
  }
}

/** `Page.startScreencast` parameters, at full size or at half size while scrolling. */
export function screencastParams(viewport: IViewport, motion: boolean): Record<string, unknown> {
  const scale = viewport.dpr * (motion ? 0.5 : 1);
  return {
    format: "jpeg",
    quality: motion ? SCREENCAST_MOTION_QUALITY : SCREENCAST_QUALITY,
    maxWidth: Math.max(1, Math.round(viewport.w * scale)),
    maxHeight: Math.max(1, Math.round(viewport.h * scale)),
    everyNthFrame: 1,
  };
}

/** The `tabs` event: every tab, exactly one of them active (the first when none is). */
export function tabsEvent(
  tabs: readonly { id: string; title: string; url: string; isActive: boolean }[]
): IBrowserTabsEvent {
  const active = (tabs.find((tab) => tab.isActive) ?? tabs[0])?.id;
  return { t: "tabs", tabs: tabs.map(({ id, title, url }) => ({ id, title, url, active: id === active })) };
}

/** What the design runtime of a page reports. */
export type InspectEvent = { type: "pick"; item: IBrowserSelectionItem } | { type: "off" };

/** The only styles forwarded from a page. */
const INSPECT_STYLES = ["color", "background", "fontSize", "fontWeight", "fontFamily"] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const clip = (value: unknown, max: number): string => (typeof value === "string" ? value.slice(0, max) : "");
const finite = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

/** One element as the viewer may receive it: the page is not trusted, so every field is capped. */
function selectionItem(raw: unknown): IBrowserSelectionItem | undefined {
  if (!isRecord(raw) || typeof raw["selector"] !== "string") return undefined;
  const rect = isRecord(raw["rect"]) ? raw["rect"] : {};
  const styles = isRecord(raw["styles"]) ? raw["styles"] : {};
  return {
    selector: clip(raw["selector"], BROWSER_PICK_CAPS.selector),
    tag: clip(raw["tag"], BROWSER_PICK_CAPS.tag),
    text: clip(raw["text"], BROWSER_PICK_CAPS.text),
    html: clip(raw["html"], BROWSER_PICK_CAPS.html),
    rect: {
      x: finite(rect["x"]),
      y: finite(rect["y"]),
      width: finite(rect["width"]),
      height: finite(rect["height"]),
    },
    styles: Object.fromEntries(
      INSPECT_STYLES.filter((name) => typeof styles[name] === "string").map((name) => [
        name,
        clip(styles[name], BROWSER_PICK_CAPS.style),
      ])
    ),
  };
}

/**
 * @description Read what the design runtime queued.
 * @param {string} text - JSON drained from the page.
 * @returns {InspectEvent[]} the last element of each selection, and the end of the selection mode.
 * @function inspectEvents
 */
export function inspectEvents(text: string): InspectEvent[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isRecord).flatMap((raw): InspectEvent[] => {
    if (raw["type"] === "mode" && raw["mode"] === "off") return [{ type: "off" }];
    if (raw["type"] !== "selection" || !Array.isArray(raw["items"])) return [];
    const item = raw["items"].flatMap((entry) => selectionItem(entry) ?? []).at(-1);
    return item === undefined ? [] : [{ type: "pick", item }];
  });
}

type Check = (value: unknown) => boolean;

const text: Check = (value) => typeof value === "string" && Buffer.byteLength(value) <= SCREENCAST_MAX_TEXT_BYTES;
const id: Check = (value) => text(value) && value !== "";
const number: Check = (value) => typeof value === "number" && Number.isFinite(value);
const flag: Check = (value) => typeof value === "boolean";
const oneOf =
  (...values: unknown[]): Check =>
  (value) =>
    values.includes(value);
const optional =
  (check: Check): Check =>
  (value) =>
    value === undefined || check(value);
const size = { w: number, h: number, dpr: number };
const point = { x: number, y: number };

/** Fields of every command, by its name. */
const COMMANDS: Readonly<Record<BrowserClientCommand["t"], Readonly<Record<string, Check>>>> = {
  open: { url: text, ...size, allowedLoopback: optional(text) },
  nav: { url: text },
  back: {},
  forward: {},
  reload: {},
  resize: { ...size, fixed: flag },
  "tab-select": { id },
  "tab-new": {},
  "tab-close": { id },
  live: { on: flag },
  inspect: { on: flag },
  "dialog-answer": { accept: flag, text: optional(text) },
  "auth-answer": { username: text, password: text },
  "auth-cancel": {},
  "select-answer": { value: text },
  "perm-list": {},
  "perm-set": { id, setting: oneOf("granted", "denied", "prompt") },
  "perm-reset": {},
  "perm-answer": { id: number, allow: flag },
  mouse: {
    k: oneOf("move", "down", "up"),
    ...point,
    button: oneOf("left", "middle", "right", "none"),
    buttons: number,
    clicks: number,
    mods: number,
  },
  wheel: { ...point, dx: number, dy: number, mods: number },
  key: { k: oneOf("down", "up"), key: id, code: text, mods: number },
  text: { text },
};

/**
 * @description Read one panel command.
 * @param {string} name - command named by the route.
 * @param {unknown} body - JSON body; its `t` must be the same command.
 * @returns {BrowserClientCommand} the command with its known fields only.
 * @throws {BrowserValidationError} when the command is unknown or a field is malformed. The value
 * is never part of the message: a command may carry a password.
 * @function parseBrowserCommand
 */
export function parseBrowserCommand(name: string, body: unknown): BrowserClientCommand {
  const fields = Object.hasOwn(COMMANDS, name) ? COMMANDS[name as BrowserClientCommand["t"]] : undefined;
  if (fields === undefined) throw new BrowserValidationError("Unknown browser command");
  if (!isRecord(body) || body["t"] !== name) {
    throw new BrowserValidationError(`The body is not a "${name}" command`, "t");
  }
  const invalid = Object.keys(fields).find((field) => !fields[field]!(body[field]));
  if (invalid !== undefined) {
    throw new BrowserValidationError(`The field "${invalid}" of the "${name}" command is invalid`, invalid);
  }
  const known = Object.keys(fields).filter((field) => body[field] !== undefined);
  return Object.fromEntries([["t", name], ...known.map((field) => [field, body[field]])]) as BrowserClientCommand;
}

/** `Input.dispatchMouseEvent` parameters of a mouse command. */
export function mouseParams(command: IBrowserMouseCommand): Record<string, unknown> {
  const { k, x, y, button, buttons, clicks, mods } = command;
  const type = k === "move" ? "mouseMoved" : k === "down" ? "mousePressed" : "mouseReleased";
  return { type, x, y, button, buttons, clickCount: clicks, modifiers: mods };
}

/** `Input.dispatchMouseEvent` parameters of a wheel command. */
export function wheelParams({ x, y, dx, dy, mods }: IBrowserWheelCommand): Record<string, unknown> {
  return { type: "mouseWheel", x, y, deltaX: dx, deltaY: dy, modifiers: mods };
}

const KEY_CODES: Readonly<Record<string, number>> = {
  Backspace: 8,
  Tab: 9,
  Enter: 13,
  Shift: 16,
  Control: 17,
  Alt: 18,
  Escape: 27,
  " ": 32,
  PageUp: 33,
  PageDown: 34,
  End: 35,
  Home: 36,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  Insert: 45,
  Delete: 46,
  Meta: 91,
};

/** Windows virtual key code Chromium needs to act on a key, when it has one. */
export function virtualKeyCode(key: string): number | undefined {
  if (Object.hasOwn(KEY_CODES, key)) return KEY_CODES[key];
  if (/^F([1-9]|1[0-2])$/.test(key)) return 111 + Number(key.slice(1));
  return /^[a-z0-9]$/i.test(key) ? key.toUpperCase().charCodeAt(0) : undefined;
}

/**
 * @description `Input.dispatchKeyEvent` parameters of a key command.
 * @summary A printable key and Enter also emit a `char`. Modifiers are alt 1, ctrl 2, meta 4 and
 * shift 8; ctrl or meta make a shortcut, except ctrl with alt, which is AltGr.
 * @param {IBrowserKeyCommand} command - key command.
 * @returns {object[]} events in the order they are dispatched.
 * @function keyEvents
 */
export function keyEvents({ k, key, code, mods }: IBrowserKeyCommand): Record<string, unknown>[] {
  const virtual = virtualKeyCode(key);
  const base = { modifiers: mods, key, code, ...(virtual === undefined ? {} : { windowsVirtualKeyCode: virtual }) };
  if (k === "up") return [{ type: "keyUp", ...base }];
  const down = { type: "rawKeyDown", ...base };
  const altGr = (mods & 7) === 3;
  const printable = [...key].length === 1 && ((mods & 6) === 0 || altGr);
  if (key !== "Enter" && !printable) return [down];
  const typed = key === "Enter" ? "\r" : key;
  return [down, { type: "char", ...base, text: typed, unmodifiedText: typed }];
}
