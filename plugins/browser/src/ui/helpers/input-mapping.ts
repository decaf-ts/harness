/**
 * @module harness-browser/ui/helpers/input-mapping
 * @description Pure input, geometry and panel-size rules mirrored from dsh `client/screencast.ts`.
 */
import {
  BROWSER_DEVICE_PRESETS,
  BROWSER_DEVICE_PRESET_NAMES,
  BROWSER_RESIZE_SETTLE_MS,
  BROWSER_ZOOM_CHOICES,
  type BrowserDevicePreset,
  type BrowserZoomChoice,
} from "../../shared/constants.js";
import type { BrowserPointerButton, IBrowserSelectEvent } from "../../shared/protocol.js";

export { BROWSER_DEVICE_PRESETS, BROWSER_DEVICE_PRESET_NAMES, BROWSER_ZOOM_CHOICES };
export type { BrowserDevicePreset, BrowserZoomChoice };

/**
 * @description Convert canvas client coordinates to page CSS pixels.
 * @param {number} clientX - pointer client X.
 * @param {number} clientY - pointer client Y.
 * @param {Object} rect - canvas bounding rect.
 * @param {Object} page - page size.
 * @returns {Object} page coordinates rounded to 2 decimals.
 * @function canvasToPage
 */
export function canvasToPage(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  page: { w: number; h: number }
): { x: number; y: number } {
  const sx = rect.width > 0 ? page.w / rect.width : 1;
  const sy = rect.height > 0 ? page.h / rect.height : 1;
  return {
    x: Math.round((clientX - rect.left) * sx * 100) / 100,
    y: Math.round((clientY - rect.top) * sy * 100) / 100,
  };
}

/**
 * @description CDP modifier bitmask: alt 1, ctrl 2, meta 4, shift 8.
 * @param {Object} event - keyboard or pointer event flags.
 * @returns {number} modifier bitmask.
 * @function modsOf
 */
export function modsOf(event: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): number {
  return (event.altKey ? 1 : 0) | (event.ctrlKey ? 2 : 0) | (event.metaKey ? 4 : 0) | (event.shiftKey ? 8 : 0);
}

/**
 * @description Map a DOM mouse button number to a CDP button name.
 * @param {number} button - DOM button number.
 * @returns {BrowserPointerButton} button name.
 * @function buttonOf
 */
export function buttonOf(button: number): BrowserPointerButton {
  return button === 0 ? "left" : button === 1 ? "middle" : button === 2 ? "right" : "none";
}

/**
 * @description Serialize a text-input command.
 * @param {string} text - pasted or composed text.
 * @returns {string} JSON command.
 * @function textMessage
 */
export function textMessage(text: string): string {
  return JSON.stringify({ t: "text", text });
}

/**
 * @description IME composition tracker: no key messages during composition, one text at its end.
 * @param {Function} send - command sender.
 * @returns {Object} tracker with `start`, `end` and `isComposing`.
 * @function createImeTracker
 */
export function createImeTracker(send: (message: string) => void): {
  start(): void;
  end(data: string): void;
  isComposing(event: { isComposing?: boolean; keyCode?: number }): boolean;
} {
  let composing = false;
  return {
    start(): void {
      composing = true;
    },
    end(data: string): void {
      composing = false;
      if (data !== "") send(textMessage(data));
    },
    isComposing(event: { isComposing?: boolean; keyCode?: number }): boolean {
      return composing || event.isComposing === true || event.keyCode === 229;
    },
  };
}

/**
 * @description Tell a resize drag from its end with a settle debounce.
 * @param {Function} start - called on the first change of a drag.
 * @param {Function} end - called once nothing changes for `ms`.
 * @param {number} [ms] - settle time.
 * @returns {Object} follower with `changed` and `cancel`.
 * @function createResizeFollower
 */
export function createResizeFollower(
  start: () => void,
  end: () => void,
  ms: number = BROWSER_RESIZE_SETTLE_MS
): { changed(): void; cancel(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dragging = false;
  return {
    changed(): void {
      if (!dragging) {
        dragging = true;
        start();
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        dragging = false;
        end();
      }, ms);
    },
    cancel(): void {
      clearTimeout(timer);
      timer = undefined;
      dragging = false;
    },
  };
}

/**
 * @description Measured canvas size to the w/h/dpr the server clamps.
 * @param {Object} rect - measured rect.
 * @param {number} devicePixelRatio - window devicePixelRatio.
 * @returns {Object} clamped measurement input.
 * @function measure
 */
export function measure(
  rect: { width: number; height: number },
  devicePixelRatio: number
): { w: number; h: number; dpr: number } {
  return {
    w: Math.round(rect.width),
    h: Math.round(rect.height),
    dpr: Math.min(2, devicePixelRatio || 1),
  };
}

/**
 * @description Resize command serialization for the panel or a fixed device.
 * @param {Object} panel - panel measurement.
 * @param {Object} [device] - fixed device size, when previewing one.
 * @returns {string} JSON command.
 * @function resizeMessage
 */
export function resizeMessage(
  panel: { w: number; h: number; dpr: number },
  device: { w: number; h: number } | undefined
): string {
  return JSON.stringify(
    device === undefined
      ? { t: "resize", ...panel, fixed: false }
      : { t: "resize", w: device.w, h: device.h, dpr: panel.dpr, fixed: true }
  );
}

/**
 * @description Position the native-select option list over the canvas.
 * @param {Object} rect - select rect in page CSS pixels.
 * @param {Object} page - page size.
 * @param {Object} canvas - canvas bounding rect.
 * @param {Object} host - stage bounding rect.
 * @returns {Object} left, top and minWidth in stage pixels.
 * @function selectListPosition
 */
export function selectListPosition(
  rect: IBrowserSelectEvent["rect"],
  page: { w: number; h: number },
  canvas: { left: number; top: number; width: number; height: number },
  host: { left: number; top: number }
): { left: number; top: number; minWidth: number } {
  const sx = page.w > 0 ? canvas.width / page.w : 1;
  const sy = page.h > 0 ? canvas.height / page.h : 1;
  return {
    left: canvas.left - host.left + rect.x * sx,
    top: canvas.top - host.top + (rect.y + rect.height) * sy,
    minWidth: rect.width * sx,
  };
}

/**
 * @description Address-pill value for a page URL; blank pages read as empty.
 * @param {string} [url] - page URL.
 * @returns {string} display value.
 * @function addressValue
 */
export function addressValue(url: string | undefined): string {
  if (url === undefined || /^about:blank(#.*)?$/u.test(url)) return "";
  return url;
}

/**
 * @description Whether the tab strip shows for a tab count.
 * @param {number} tabCount - number of tabs.
 * @returns {boolean} true with two or more tabs.
 * @function showTabStrip
 */
export function showTabStrip(tabCount: number): boolean {
  return tabCount >= 2;
}

/**
 * @description Tab label: blank for a new tab, else title, else URL.
 * @param {Object} tab - tab title and URL.
 * @param {string} blank - translated label for a blank tab.
 * @returns {string} tab label.
 * @function tabLabel
 */
export function tabLabel(tab: { title: string; url: string }, blank: string): string {
  const url = addressValue(tab.url);
  if (url === "") return blank;
  return tab.title !== "" ? tab.title : url;
}

/**
 * @description CSS scale of a page frame shown in a panel.
 * @param {BrowserZoomChoice} zoom - zoom choice.
 * @param {Object} page - page size.
 * @param {Object} panel - available panel size.
 * @returns {number} scale factor.
 * @function zoomFactor
 */
export function zoomFactor(
  zoom: BrowserZoomChoice,
  page: { w: number; h: number },
  panel: { w: number; h: number }
): number {
  if (zoom !== "fit") return Number(zoom) / 100;
  if (page.w <= 0 || page.h <= 0) return 1;
  return Math.min(1, panel.w / page.w, panel.h / page.h);
}
