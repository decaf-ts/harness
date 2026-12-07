import {
  bindingIssue,
  bindingKey,
  isWebBindingAllowed,
  normalizeBinding,
  presentBinding,
} from "../../../../../src/client/app/core/shortcuts";
import { HarnessError } from "../../../../../src/core/errors";

describe("normalizeBinding", () => {
  it("resolves the primary modifier per platform and orders modifiers canonically", () => {
    expect(
      normalizeBinding({ code: "KeyK", modifiers: ["primary"] }, "macos"),
    ).toEqual({ code: "KeyK", modifiers: ["meta"] });
    expect(
      normalizeBinding({ code: "KeyK", modifiers: ["primary"] }, "windows"),
    ).toEqual({ code: "KeyK", modifiers: ["control"] });
    expect(
      normalizeBinding(
        { code: "KeyK", modifiers: ["meta", "shift", "primary", "alt"] },
        "linux",
      ),
    ).toEqual({ code: "KeyK", modifiers: ["control", "alt", "shift", "meta"] });
  });

  it("sorts the two-key sequence and rejects non-distinct or unsupported codes", () => {
    expect(
      normalizeBinding(
        { code: "KeyP", secondCode: "KeyK", modifiers: ["control"] },
        "windows",
      ),
    ).toEqual({ code: "KeyK", secondCode: "KeyP", modifiers: ["control"] });
    expect(() =>
      normalizeBinding({ code: "KeyA", secondCode: "KeyA", modifiers: [] }, "windows"),
    ).toThrow(HarnessError);
    expect(() =>
      normalizeBinding({ code: "NotAKey", modifiers: [] }, "windows"),
    ).toThrow(HarnessError);
  });

  it("builds a stable binding key from modifiers and sorted codes", () => {
    expect(
      bindingKey(
        normalizeBinding(
          { code: "KeyP", secondCode: "KeyK", modifiers: ["primary"] },
          "windows",
        ),
      ),
    ).toBe("control+KeyK+KeyP");
  });
});

describe("presentBinding", () => {
  const mac = normalizeBinding({ code: "KeyK", modifiers: ["primary"] }, "macos");
  const win = normalizeBinding({ code: "KeyK", modifiers: ["primary"] }, "windows");

  it("renders macOS symbols and windows separators", () => {
    expect(presentBinding(mac, "macos")).toEqual({
      keys: ["⌘", "K"],
      aria: "Meta+K",
    });
    expect(presentBinding(win, "windows")).toEqual({
      keys: ["Ctrl", "+", "K"],
      aria: "Control+K",
    });
    expect(presentBinding(win, "linux")).toEqual({
      keys: ["Ctrl", "K"],
      aria: "Control+K",
    });
  });

  it("renders named keys and two-key sequences", () => {
    expect(
      presentBinding(normalizeBinding({ code: "Escape", modifiers: [] }, "windows"), "windows"),
    ).toEqual({ keys: ["Esc"], aria: "Escape" });
    expect(
      presentBinding(
        normalizeBinding(
          { code: "KeyK", secondCode: "KeyP", modifiers: ["control"] },
          "windows",
        ),
        "windows",
      ),
    ).toEqual({ keys: ["Ctrl", "+", "K", "P"], aria: undefined });
    expect(presentBinding(null, "windows")).toEqual({ keys: [], aria: undefined });
  });
});

describe("isWebBindingAllowed", () => {
  it("only permits browser-safe chords on the web runtime", () => {
    expect(
      isWebBindingAllowed(
        normalizeBinding({ code: "Slash", modifiers: ["primary"] }, "windows"),
        "windows",
      ),
    ).toBe(true);
    expect(
      isWebBindingAllowed(
        normalizeBinding({ code: "KeyK", modifiers: ["primary"] }, "windows"),
        "windows",
      ),
    ).toBe(false);
    expect(
      isWebBindingAllowed(
        normalizeBinding({ code: "KeyK", modifiers: ["primary", "alt"] }, "windows"),
        "windows",
      ),
    ).toBe(true);
    expect(
      isWebBindingAllowed(
        normalizeBinding(
          { code: "KeyK", modifiers: ["primary"], secondCode: "KeyP" },
          "windows",
        ),
        "windows",
      ),
    ).toBe(false);
  });
});

describe("bindingIssue", () => {
  it("flags reserved and modifier-less defaults outside the desktop allow-list", () => {
    expect(
      bindingIssue(
        normalizeBinding({ code: "KeyK", modifiers: [] }, "linux"),
        "web",
        "linux",
      ),
    ).toBe("modifier-required");
    expect(
      bindingIssue(
        normalizeBinding({ code: "KeyC", modifiers: ["primary"] }, "linux"),
        "desktop",
        "linux",
      ),
    ).toBe("reserved");
    expect(
      bindingIssue(
        normalizeBinding({ code: "KeyK", modifiers: ["primary"] }, "linux"),
        "desktop",
        "linux",
      ),
    ).toBeNull();
  });
});
