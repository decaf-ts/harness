import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  InvalidEffect,
  InvalidPlan,
  InvalidPosition,
  InvalidStepCount,
  OPEN_SKY_ACTIONS,
  OPEN_SKY_DECLARED_EFFECTS,
  OPEN_SKY_EFFECTS,
  OPEN_SKY_MAX_STEPS,
  OPEN_SKY_MAX_TEXT,
  InvalidCloseup,
  UnsupportedCommand,
  gridPoint,
  isOpenSkyAction,
  isOpenSkyEffect,
  isValidShortcut,
  modelSteps,
  mutates,
  needsReview,
  nextLook,
  normalizeShortcut,
  planAgain,
  referenceStep,
  repeatSignature,
  repeats,
  supportsReferences,
  upToNextLook,
  usesReference,
  validateModelSteps,
  validateSteps,
  type OpenSkyStep,
} from "../../src/shared/actions.js";
import { captureThrow } from "./support.js";

describe("OpenSky action grammar", () => {
  it("declares the fourteen actions and the effect enum", () => {
    expect(OPEN_SKY_ACTIONS).toHaveLength(14);
    expect([...OPEN_SKY_ACTIONS]).toEqual([
      "open",
      "move",
      "click",
      "double_click",
      "right_click",
      "scroll",
      "press",
      "type",
      "label",
      "box",
      "line",
      "copy_region",
      "record",
      "wait",
    ]);
    expect([...OPEN_SKY_DECLARED_EFFECTS]).toEqual([
      "pay",
      "delete",
      "run",
      "send",
      "move",
      "agree",
    ]);
    expect([...OPEN_SKY_EFFECTS]).toEqual([
      "none",
      "pay",
      "delete",
      "run",
      "send",
      "move",
      "agree",
    ]);
    expect(isOpenSkyAction("click")).toBe(true);
    expect(isOpenSkyAction("click_control")).toBe(false);
    expect(isOpenSkyAction(7)).toBe(false);
    expect(isOpenSkyEffect("none")).toBe(true);
    expect(isOpenSkyEffect("agree")).toBe(true);
    expect(isOpenSkyEffect("unknown")).toBe(false);
  });

  it("rejects empty, oversized and non-array batches", () => {
    for (const input of [[], "click", null, undefined, {}]) {
      expect(() => validateSteps(input)).toThrow(InvalidStepCount);
    }
    const tooMany = Array.from({ length: OPEN_SKY_MAX_STEPS + 1 }, () => ({
      action: "wait",
    }));
    expect(() => validateSteps(tooMany)).toThrow(InvalidStepCount);
    const textInput = captureThrow(() => validateSteps("click"));
    expect(textInput.message).toMatch(/Expected 1–8 actions/);
    expect(textInput.hint).toMatch(/JSON array of objects/);
  });

  it("accepts up to eight steps and rejects unsupported actions", () => {
    const eight = Array.from({ length: OPEN_SKY_MAX_STEPS }, () => ({
      action: "wait",
    }));
    expect(validateSteps(eight)).toHaveLength(8);
    expect(() => validateSteps([{ action: "teleport" }])).toThrow(InvalidPlan);
    expect(() => validateSteps([{ action: "click_control", ref: "c0123456789ab-1" }])).toThrow(
      /Unsupported action/
    );
    expect(() => validateSteps([{ action: "click", ref: "c0123456789ab-1" }])).toThrow(
      /Unsupported action/
    );
  });

  it("requires bounded text for open, type, press and label", () => {
    for (const action of ["open", "type", "press", "label"]) {
      expect(
        () => validateSteps([{ action, text: "" }]),
        `${action} empty`
      ).toThrow(InvalidPlan);
      expect(
        () => validateSteps([{ action, text: "x".repeat(OPEN_SKY_MAX_TEXT + 1) }]),
        `${action} long`
      ).toThrow(InvalidPlan);
      expect(() => validateSteps([{ action }]), `${action} missing`).toThrow(
        InvalidPlan
      );
    }
    expect(
      validateSteps([{ action: "type", text: "x".repeat(OPEN_SKY_MAX_TEXT) }])
    ).toHaveLength(1);
  });

  it("normalizes and allowlists open targets", () => {
    const [aliased] = validateSteps(
      [{ action: "open", text: "Google Chrome" }],
      { platform: "linux" }
    );
    expect(aliased.text).toBe("chrome");
    const [folder] = validateSteps(
      [{ action: "open", text: "downloads" }],
      { platform: "linux" }
    );
    expect(folder.text).toBe("downloads");
    const windowsOnly = captureThrow(() =>
      validateSteps([{ action: "open", text: "edge" }], { platform: "linux" })
    );
    expect(windowsOnly).toBeInstanceOf(UnsupportedCommand);
    expect(windowsOnly.message).toMatch(/Unsupported app/);
    expect(windowsOnly.hint).toMatch(/listed app and folder names/);
    const [edge] = validateSteps([{ action: "open", text: "edge" }], {
      platform: "win32",
    });
    expect(edge.text).toBe("edge");
    expect(() =>
      validateSteps([{ action: "open", text: "not-a-real-app" }])
    ).toThrow(UnsupportedCommand);
  });

  it("normalizes shortcuts, rejects empty components and modifier-only chords", () => {
    expect(normalizeShortcut("  CMD + L ")).toBe("primary+l");
    expect(normalizeShortcut("Control+Shift+Tab")).toBe("ctrl+shift+tab");
    expect(normalizeShortcut("esc")).toBe("escape");
    expect(normalizeShortcut("return")).toBe("enter");
    expect(normalizeShortcut("arrow up")).toBe("up");
    expect(normalizeShortcut("page_up")).toBe("pageup");
    expect(normalizeShortcut("dash")).toBe("-");
    expect(isValidShortcut("primary+l")).toBe(true);
    expect(isValidShortcut("shift+down")).toBe(true);
    expect(isValidShortcut("enter")).toBe(true);
    expect(isValidShortcut("primary")).toBe(false);
    expect(isValidShortcut("shift+alt")).toBe(false);
    expect(isValidShortcut("primary+")).toBe(false);
    expect(isValidShortcut("+a")).toBe(false);
    expect(isValidShortcut("banana")).toBe(false);

    const [normalized] = validateSteps([{ action: "press", text: "cmd+l" }]);
    expect(normalized.text).toBe("primary+l");
    const [fromKey] = validateSteps([{ action: "press", key: "esc" }]);
    expect(fromKey.text).toBe("escape");
    expect((fromKey as Record<string, unknown>).key).toBeUndefined();
    expect(() => validateSteps([{ action: "press", text: "banana" }])).toThrow(
      UnsupportedCommand
    );
    expect(() => validateSteps([{ action: "press", text: "primary+" }])).toThrow(
      UnsupportedCommand
    );
    expect(() => validateSteps([{ action: "press", text: "shift+alt" }])).toThrow(
      UnsupportedCommand
    );
  });

  it("validates scroll amounts and record durations", () => {
    expect(validateSteps([{ action: "scroll", dy: 3000 }])[0].dy).toBe(3000);
    expect(validateSteps([{ action: "scroll", dy: -3000 }])[0].dy).toBe(-3000);
    for (const dy of [3001, -3001, 1.5, Number.NaN, "600"]) {
      expect(() => validateSteps([{ action: "scroll", dy }]), `dy=${String(dy)}`).toThrow(
        InvalidPlan
      );
    }
    expect(() => validateSteps([{ action: "scroll" }])).toThrow(InvalidPlan);
    expect(validateSteps([{ action: "record", seconds: 1 }])[0].seconds).toBe(1);
    expect(validateSteps([{ action: "record", seconds: 15 }])[0].seconds).toBe(15);
    for (const seconds of [0, 16, 2.5, "3"]) {
      expect(
        () => validateSteps([{ action: "record", seconds }]),
        `seconds=${String(seconds)}`
      ).toThrow(InvalidPlan);
    }
  });

  it("validates grid positions and regions", () => {
    expect(
      validateSteps([{ action: "move", x: 0, y: 1000 }])[0]
    ).toMatchObject({ x: 0, y: 1000 });
    for (const value of [-1, 1001, Number.NaN, Number.POSITIVE_INFINITY, "5"]) {
      expect(
        () => validateSteps([{ action: "move", x: value, y: 0 }]),
        `x=${String(value)}`
      ).toThrow(InvalidPosition);
      expect(
        () => validateSteps([{ action: "move", x: 0, y: value }]),
        `y=${String(value)}`
      ).toThrow(InvalidPosition);
    }
    expect(() => validateSteps([{ action: "move" }])).toThrow(InvalidPosition);
    expect(
      validateSteps([
        { action: "box", x: 0, y: 0, w: 1000, h: 1000 },
      ])[0]
    ).toMatchObject({ action: "box", w: 1000, h: 1000 });
    for (const step of [
      { action: "box", x: 100, y: 100, w: 0, h: 10 },
      { action: "box", x: 100, y: 100, w: 10, h: 0 },
      { action: "box", x: 900, y: 100, w: 101, h: 10 },
      { action: "box", x: 100, y: 900, w: 10, h: 101 },
      { action: "box", x: 500, y: 500, w: 600, h: 10 },
    ]) {
      expect(() => validateSteps([step]), JSON.stringify(step)).toThrow(InvalidPlan);
    }
    const missingRegion = captureThrow(() =>
      validateSteps([{ action: "copy_region", x: 10, y: 10 }])
    );
    expect(missingRegion).toBeInstanceOf(InvalidPosition);
    expect(missingRegion.message).toMatch(/Invalid region/);
    expect(
      validateSteps([
        { action: "copy_region", x: 10, y: 10, w: 20, h: 20 },
      ])[0]
    ).toMatchObject({ action: "copy_region" });
  });

  it("validates model steps requiring effects and click positions", () => {
    expect(() => validateModelSteps([{ action: "click", x: 10, y: 10 }])).toThrow(
      InvalidEffect
    );
    expect(
      validateModelSteps([{ action: "click", x: 10, y: 10, effect: "none" }])
    ).toHaveLength(1);
    expect(
      validateModelSteps([{ action: "click", text: "Save", x: 10, y: 10, effect: "none" }])
    ).toHaveLength(1);
    expect(() =>
      validateModelSteps([{ action: "click", text: "Save", effect: "none" }])
    ).toThrow(InvalidPosition);
    expect(
      validateModelSteps([
        { action: "move", x: 10, y: 10, effect: "none" },
        { action: "click", text: "Save", effect: "none" },
      ])
    ).toHaveLength(2);
  });

  it("truncates steps after a mutating click", () => {
    const steps: OpenSkyStep[] = [
      { action: "click", x: 10, y: 10 },
      { action: "click", x: 20, y: 20 },
      { action: "type", text: "later" },
    ];
    expect(nextLook(steps)).toBe(1);
    const limited = upToNextLook(steps);
    expect(limited.steps).toHaveLength(1);
    expect(limited.steps[0]).toMatchObject({ x: 10 });
    expect(limited.note).toMatch(/Step 2 and later were not sent/);
    expect(upToNextLook([{ action: "type", text: "a" }])).toEqual({
      steps: [{ action: "type", text: "a" }],
    });
    expect(nextLook([{ action: "type" }, { action: "press" }, { action: "click" }])).toBe(
      2
    );
    expect(nextLook([{ action: "wait" }, { action: "label" }])).toBe(2);
    const afterLook = upToNextLook([
      { action: "click", x: 1, y: 1 },
      { action: "move", x: 2, y: 2 },
      { action: "click", x: 3, y: 3 },
    ]);
    expect(afterLook.steps).toHaveLength(2);
    expect(afterLook.note).toMatch(/Step 3 and later/);
  });

  it("identifies mutating, review and repeat semantics", () => {
    expect(mutates({ action: "type" })).toBe(true);
    expect(mutates({ action: "click" })).toBe(true);
    expect(mutates({ action: "double_click" })).toBe(true);
    expect(mutates({ action: "right_click" })).toBe(true);
    expect(mutates({ action: "press" })).toBe(true);
    expect(mutates({ action: "scroll" })).toBe(true);
    expect(mutates({ action: "open" })).toBe(true);
    for (const action of ["move", "label", "box", "line", "wait", "record", "copy_region"]) {
      expect(mutates({ action }), action).toBe(false);
    }
    expect(needsReview({ action: "click", x: 1, y: 1 })).toBe(true);
    expect(needsReview({ action: "record", seconds: 2 })).toBe(true);
    expect(needsReview({ action: "copy_region" })).toBe(true);
    expect(needsReview({ action: "type", text: "hi" })).toBe(true);
    expect(needsReview({ action: "press", text: "tab" })).toBe(false);
    expect(needsReview({ action: "press", text: "primary+l" })).toBe(false);
    expect(needsReview({ action: "press", text: "ctrl+shift+tab" })).toBe(false);
    expect(needsReview({ action: "press", text: "enter" })).toBe(true);
    expect(needsReview({ action: "scroll", dy: 1 })).toBe(false);
    expect(needsReview({ action: "wait" })).toBe(false);

    expect(repeatSignature({ action: "click", x: 1, y: 2 })).toBe(
      '["click",1,2]'
    );
    expect(repeatSignature({ action: "click" })).toBe('["click"]');
    expect(repeatSignature({ action: "scroll", dy: 200 })).toBe('["scroll",200]');
    expect(repeatSignature({ action: "type", text: "a" })).toBe('["type","a"]');
    expect(
      repeats(
        [{ action: "click", x: 100, y: 100 }],
        [{ action: "click", x: 120, y: 80 }]
      )
    ).toBe(true);
    expect(
      repeats(
        [{ action: "click", x: 100, y: 100 }],
        [{ action: "click", x: 126, y: 100 }]
      )
    ).toBe(false);
    expect(repeats([{ action: "wait" }], [{ action: "wait" }, { action: "wait" }])).toBe(
      false
    );
  });

  it("maps grid points with clamping and offsets", () => {
    const bounds = { x: 100, y: 50, width: 800, height: 600 };
    expect(gridPoint(bounds, { x: 0, y: 0 })).toEqual({ x: 100, y: 50 });
    expect(gridPoint(bounds, { x: 500, y: 500 })).toEqual({ x: 500, y: 350 });
    expect(gridPoint(bounds, { x: 1000, y: 1000 })).toEqual({ x: 899, y: 649 });
    expect(gridPoint({ x: 0, y: 0, width: 1, height: 1 }, { x: 1000, y: 1000 })).toEqual({
      x: 0,
      y: 0,
    });
  });

  it("handles reference steps and capability detection", () => {
    const valid = {
      action: "click_control",
      ref: "c0123456789ab-12",
      effect: "none",
    };
    expect(usesReference(valid)).toBe(true);
    expect(usesReference({ action: "click", ref: "x" })).toBe(true);
    expect(usesReference({ action: "click" })).toBe(false);
    expect(referenceStep([valid])).toBe(valid);
    expect(referenceStep("not-an-array")).toBeNull();
    expect(referenceStep([{ action: "click", x: 1, y: 1 }])).toBeNull();
    expect(() => referenceStep([{ ...valid, extra: true }])).toThrow(
      /Unsupported action/
    );
    expect(() =>
      referenceStep([{ ...valid, ref: "c0123456789ab-0" }])
    ).toThrow(/Unsupported action/);
    expect(() =>
      referenceStep([{ ...valid, ref: "bad" }])
    ).toThrow(/Unsupported action/);
    expect(() =>
      referenceStep([{ ...valid, effect: "bogus" }])
    ).toThrow(/Unsupported action/);
    expect(() => referenceStep([{ ...valid, action: "click" }])).toThrow(
      /Unsupported action/
    );
    expect(
      supportsReferences({
        controlRefs: true,
        observe: () => undefined,
        bind: () => undefined,
      })
    ).toBe(true);
    expect(
      supportsReferences({ controlRefs: true, observe: () => undefined })
    ).toBe(false);
    expect(supportsReferences({ controlRefs: false })).toBe(false);
    const client = {
      controlRefs: true,
      observe: () => undefined,
      bind: () => undefined,
    };
    expect(modelSteps([valid], client, () => undefined)).toBeInstanceOf(Array);
    expect(() => modelSteps([valid], {}, () => undefined)).toThrow(
      /Unsupported action/
    );
    expect(() => modelSteps([valid], client, undefined)).toThrow(
      /Unsupported action/
    );
  });

  it("formats planAgain messages and exposes closeup errors", () => {
    expect(
      planAgain({ message: "Invalid position.", hint: "Use 0 to 1000." })
    ).toBe(
      "Nothing ran. Invalid position. Use 0 to 1000. Do not repeat earlier actions. Send a corrected plan in a new desktop call, or answer if no action is needed."
    );
    expect(planAgain({ message: "Bad." })).not.toMatch(/undefined/);
    expect(new InvalidCloseup().message).toBe("Invalid region");
    expect(new InvalidCloseup("why").hint).toBe("why");
  });
});
