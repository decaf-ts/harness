/**
 * Window fitting for a headless Chrome: a page's size is its window minus the
 * window frame, and the frame differs by platform and by tab, so the window is
 * resized in a few measured rounds until the page is the size asked for. Pure
 * rule: the CDP calls come in as `io`, so it runs against a model in tests.
 * @module harness-browser/backend/browser/window-fit
 */

/** Width and height in CSS pixels. */
export interface Size {
  w: number;
  h: number;
}

/** Window reads and writes {@link fitWindow} needs. */
export interface WindowFitIo {
  /** The page's `innerWidth` x `innerHeight`, or undefined when it cannot be read. */
  measure(): Promise<Size | undefined>;
  /** The window's outer size, or undefined when it cannot be read. */
  bounds(): Promise<Size | undefined>;
  setBounds(size: Size): Promise<void>;
}

/** The largest window a host can show; a headless server declares a desktop-sized display. */
export const HOST_SCREEN: Size = { w: 1920, h: 1200 };
/** Most times the window is resized to reach one size. */
export const FIT_ROUNDS = 4;

/**
 * Resize the window until the page is `target` (clamped to the screen), at most
 * `rounds` times. Answers the size the page ended up with, which a window held
 * to its screen can leave smaller, or undefined when no measurement was possible.
 */
export async function fitWindow(
  target: Size,
  io: WindowFitIo,
  screen: Size = HOST_SCREEN,
  rounds = FIT_ROUNDS
): Promise<Size | undefined> {
  const goal = { w: Math.min(target.w, screen.w), h: Math.min(target.h, screen.h) };
  let size = await io.measure();
  if (size === undefined) return undefined;
  for (let round = 0; round < rounds && (size.w !== goal.w || size.h !== goal.h); round++) {
    const outer = await io.bounds();
    if (outer === undefined) break;
    const next = {
      w: Math.min(outer.w + goal.w - size.w, screen.w),
      h: Math.min(outer.h + goal.h - size.h, screen.h),
    };
    if (next.w < 1 || next.h < 1 || (next.w === outer.w && next.h === outer.h)) break;
    await io.setBounds(next);
    const after = await io.measure();
    if (after === undefined) break;
    if (after.w === size.w && after.h === size.h) {
      size = after;
      break;
    }
    size = after;
  }
  return size;
}

type Send = (method: string, params?: Record<string, unknown>) => Promise<unknown>;

const WINDOW_POLL_MS = 25;
const WINDOW_POLLS = 20;

/** The CDP calls behind a {@link WindowFitIo}, over any session of the page. */
export function cdpWindowIo(send: Send): WindowFitIo {
  let windowId: number | undefined;
  const win = async (): Promise<number> => {
    windowId ??= ((await send("Browser.getWindowForTarget")) as { windowId: number }).windowId;
    return windowId;
  };
  const measure = async (): Promise<Size | undefined> => {
    const reply = (await send("Runtime.evaluate", { expression: "[innerWidth, innerHeight]", returnByValue: true })) as
      { result?: { value?: unknown } } | undefined;
    const value = reply?.result?.value;
    return Array.isArray(value) && typeof value[0] === "number" && typeof value[1] === "number"
      ? { w: value[0], h: value[1] }
      : undefined;
  };
  return {
    measure,
    async bounds() {
      const reply = (await send("Browser.getWindowBounds", { windowId: await win() })) as
        { bounds?: { width?: number; height?: number } } | undefined;
      const bounds = reply?.bounds;
      return bounds?.width !== undefined && bounds.height !== undefined
        ? { w: bounds.width, h: bounds.height }
        : undefined;
    },
    async setBounds(size) {
      const before = await measure();
      await send("Browser.setWindowBounds", { windowId: await win(), bounds: { width: size.w, height: size.h } });
      // The window resizes asynchronously: wait for the page to report a new size.
      for (let poll = 0; poll < WINDOW_POLLS; poll++) {
        await new Promise((resolve) => setTimeout(resolve, WINDOW_POLL_MS));
        const now = await measure();
        if (now === undefined || before === undefined || now.w !== before.w || now.h !== before.h) return;
      }
    },
  };
}
