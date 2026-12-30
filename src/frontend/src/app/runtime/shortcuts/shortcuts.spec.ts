/**
 * @module app/runtime/shortcuts/shortcuts.spec
 * @summary Reserved browser and editing keys are refused on every web platform, and the default
 * close-pane key of macOS stays available.
 */
import { describe, expect, it } from "vitest";
import { bindingIssue, normalizeBinding } from "./index";
import type { ShortcutBinding, ShortcutPlatform } from "./index";

const PLATFORMS: readonly ShortcutPlatform[] = ["macos", "windows", "linux"];

describe("reserved browser keys", () => {
  const reserved: readonly ShortcutBinding[] = [
    { code: "KeyC", modifiers: ["primary"] },
    { code: "KeyV", modifiers: ["primary"] },
    { code: "KeyX", modifiers: ["primary"] },
    { code: "KeyZ", modifiers: ["primary"] },
    { code: "KeyA", modifiers: ["primary"] },
    { code: "KeyR", modifiers: ["primary"] },
    { code: "KeyT", modifiers: ["primary"] },
    { code: "KeyW", modifiers: ["primary"] },
    { code: "KeyN", modifiers: ["primary"] },
    { code: "KeyF", modifiers: ["primary"] },
    { code: "KeyL", modifiers: ["primary"] },
    { code: "KeyW", modifiers: ["primary", "shift"] },
    { code: "KeyT", modifiers: ["primary", "shift"] },
    { code: "KeyN", modifiers: ["primary", "shift"] },
    { code: "Digit1", modifiers: ["primary"] },
    { code: "Digit5", modifiers: ["primary"] },
    { code: "Digit9", modifiers: ["primary"] },
  ];

  for (const platform of PLATFORMS) {
    it.each(reserved.map((binding) => [binding.code + "+" + binding.modifiers.join("+"), binding] as const))(
      "refuses %s on web:%s",
      (_name, binding) => {
        expect(bindingIssue(normalizeBinding(binding, platform), "web", platform)).toBe("reserved");
      }
    );
  }

  it("keeps Ctrl+Shift+] available for the expand-panel default on macOS", () => {
    for (const runtime of ["web", "desktop"] as const) {
      const normalized = normalizeBinding({ code: "BracketRight", modifiers: ["control", "shift"] }, "macos");
      expect(bindingIssue(normalized, runtime, "macos")).toBeNull();
    }
  });

  it("keeps Cmd+Ctrl+W available for the close-pane default on macOS", () => {
    for (const runtime of ["web", "desktop"] as const) {
      const normalized = normalizeBinding({ code: "KeyW", modifiers: ["primary", "control"] }, "macos");
      expect(bindingIssue(normalized, runtime, "macos")).toBeNull();
    }
  });
});
