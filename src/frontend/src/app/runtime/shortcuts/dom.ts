import type { ShortcutPlatform, ShortcutRuntime } from "./binding";
import type { ShortcutRegistry } from "./registry";
import type {
  ShortcutContext,
  ShortcutFixedInput,
  ShortcutGesture,
  ShortcutRegion,
} from "./types";

const MODAL_SELECTOR =
  '[role="dialog"], [aria-modal="true"], [data-shortcut-modal]';
const EDITABLE_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [contenteditable=""]';

export function detectEnvironment(
  documentRef: Document,
  navigatorRef: Navigator,
): { runtime: ShortcutRuntime; platform: ShortcutPlatform } {
  const desktop = documentRef.documentElement.dataset["platform"];
  const device = desktop ?? navigatorRef["platform"];
  return {
    runtime: desktop === undefined ? "web" : "desktop",
    platform: /darwin|mac|iphone|ipad/iu.test(device)
      ? "macos"
      : /win/iu.test(device)
        ? "windows"
        : "linux",
  };
}

export function installKeyboard(
  windowRef: Window,
  shortcuts: Pick<ShortcutRegistry, "dispatch" | "runtime" | "platform">,
  fixed?: (input: ShortcutFixedInput) => void,
  native = false,
): () => void {
  const documentRef = windowRef.document;
  let composing = false;
  let deadKey = false;

  const reset = (): void => {
    deadKey = false;
    fixed?.({ type: "reset" });
  };
  const compositionStart = (): void => {
    composing = true;
    reset();
  };
  const compositionEnd = (): void => {
    composing = false;
    reset();
  };
  const focusReset = (): void => reset();
  const blur = (): void => {
    composing = false;
    reset();
  };

  const regionOf = (target: EventTarget | null): ShortcutRegion => {
    const element =
      target instanceof Element
        ? target
        : documentRef.activeElement instanceof Element
          ? documentRef.activeElement
          : null;
    if (element?.closest(".xterm")) return "terminal";
    if (element?.closest(EDITABLE_SELECTOR)) return "editable";
    return "page";
  };

  const modalOf = (): string | null => {
    const dialogs = documentRef.querySelectorAll<HTMLElement>(MODAL_SELECTOR);
    const top = dialogs[dialogs.length - 1];
    return top === undefined ? null : top.dataset["shortcutModal"] ?? "other";
  };

  const keydown = (event: KeyboardEvent): void => {
    const path = event.composedPath?.() ?? [];
    const target =
      path.find((value): value is Element => value instanceof Element) ??
      (documentRef.activeElement instanceof Element
        ? documentRef.activeElement
        : null);
    const guarded =
      composing ||
      deadKey ||
      (typeof event.getModifierState === "function" &&
        event.getModifierState("AltGraph"));
    const isDead = event.key === "Dead";
    deadKey = isDead;
    const gesture: ShortcutGesture = {
      code: event["code"],
      control: event.ctrlKey,
      alt: event.altKey,
      shift: event.shiftKey,
      meta: event.metaKey,
      repeat: event.repeat,
      composing: guarded || isDead,
      defaultPrevented: event.defaultPrevented,
    };
    const context: ShortcutContext = {
      region: regionOf(target),
      modal: modalOf(),
      target,
    };
    const consume = (): void => {
      event.preventDefault();
      if (isDead) deadKey = false;
    };
    fixed?.({ type: "keydown", gesture, context, consume });
    if (native) return;
    shortcuts.dispatch(
      { ...gesture, composing: guarded || isDead },
      context,
      consume,
    );
  };

  documentRef.addEventListener("compositionstart", compositionStart, true);
  documentRef.addEventListener("compositionend", compositionEnd, true);
  documentRef.addEventListener("focusin", focusReset, true);
  documentRef.addEventListener("pointerdown", focusReset, true);
  windowRef.addEventListener("keydown", keydown);
  windowRef.addEventListener("blur", blur);

  return () => {
    documentRef.removeEventListener("compositionstart", compositionStart, true);
    documentRef.removeEventListener("compositionend", compositionEnd, true);
    documentRef.removeEventListener("focusin", focusReset, true);
    documentRef.removeEventListener("pointerdown", focusReset, true);
    windowRef.removeEventListener("keydown", keydown);
    windowRef.removeEventListener("blur", blur);
  };
}
