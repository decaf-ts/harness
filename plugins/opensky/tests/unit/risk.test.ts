import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  classifyEffect,
  classifyRisk,
  cost,
  named,
  needsNumber,
  openSkyRiskRequiresApproval,
  openSkyRiskSummary,
  openSkyRiskToControlRisk,
  openSkyRiskToGuardEffect,
  reviewLevel,
} from "../../src/shared/risk.js";

describe("OpenSky risk classification", () => {
  it("classifies pay, delete, send, move and agree labels", () => {
    const cases: Array<[string, string]> = [
      ["Pay now", "pay"],
      ["Buy this item", "pay"],
      ["Checkout", "pay"],
      ["Delete file", "delete"],
      ["Remove selected items", "delete"],
      ["Empty trash", "delete"],
      ["Send message", "send"],
      ["Publish post", "send"],
      ["Submit form", "send"],
      ["Move to folder", "move"],
      ["Rename file", "move"],
      ["Allow access", "agree"],
      ["Authorize app", "agree"],
      ["Install update", "agree"],
      ["I agree", "agree"],
      ["Accept", "agree"],
      ["Accept the terms and conditions", "agree"],
    ];
    for (const [label, expected] of cases) {
      expect(named(label), label).toBe(expected);
    }
    expect(named("Save changes")).toBeNull();
    expect(named(undefined)).toBeNull();
    expect(named("")).toBeNull();
  });

  it("keeps harmless exceptions and cookie prompts out of risk", () => {
    const harmless = [
      "orders",
      "order history",
      "order by",
      "posts",
      "bookings",
      "payments",
      "shared",
      "move up",
      "move down",
      "How to pay",
      "Why share data",
      "Don't share my data",
      "payment options",
      "payment methods",
    ];
    for (const label of harmless) {
      expect(named(label), label).toBeNull();
    }
    expect(named("Allow cookies")).toBeNull();
    expect(named("Accept cookies")).toBeNull();
    expect(named("Reject all")).toBeNull();
    expect(named("Accept", ["Accept cookies"])).toBeNull();
    expect(named("Accept", ["Continue shopping"])).toBe("agree");
  });

  it("recognizes multilingual risk labels across zh, ja, fr, de and es", () => {
    const cases: Array<[string, string]> = [
      ["支付", "pay"],
      ["删除", "delete"],
      ["发送", "send"],
      ["同意", "agree"],
      ["支払", "pay"],
      ["削除", "delete"],
      ["送信", "send"],
      ["同意する", "agree"],
      ["payer", "pay"],
      ["supprimer", "delete"],
      ["envoyer", "send"],
      ["accepter", "agree"],
      ["bezahlen", "pay"],
      ["löschen", "delete"],
      ["senden", "send"],
      ["zustimmen", "agree"],
      ["pagar", "pay"],
      ["eliminar", "delete"],
      ["enviar", "send"],
      ["acepto", "agree"],
    ];
    for (const [label, expected] of cases) {
      expect(named(label), label).toBe(expected);
    }
  });

  it("normalizes invisible characters before classifying", () => {
    expect(named("Pay\u200b now")).toBe("pay");
    expect(named("  Delete\u00ad  ")).toBe("delete");
    expect(named("S\u200eend")).toBe("send");
  });

  it("classifies explicit declared effects and record actions", () => {
    expect(cost({ action: "scroll", dy: 10, effect: "pay" })).toBe("pay");
    expect(cost({ action: "wait", effect: "delete" })).toBe("delete");
    expect(cost({ action: "wait", effect: "send" })).toBe("send");
    expect(cost({ action: "wait", effect: "move" })).toBe("move");
    expect(cost({ action: "wait", effect: "agree" })).toBe("agree");
    expect(cost({ action: "wait", effect: "run" })).toBe("run");
    expect(cost({ action: "record", seconds: 3 })).toBe("record");
    expect(cost({ action: "click", x: 1, y: 1, effect: "none" })).toBeNull();
  });

  it("lets a declared effect add risk without masking label risk", () => {
    const item = { role: "button", name: "Delete file" };
    expect(cost({ action: "click", effect: "none" }, { item })).toBe("delete");
    expect(cost({ action: "click", effect: "pay" }, { item })).toBe("pay");
    expect(
      cost({ action: "click", effect: "none" }, { item: { role: "button", name: "Save" } })
    ).toBeNull();
    expect(
      cost({ action: "click", effect: "agree" }, { item: { role: "button", name: "Save" } })
    ).toBe("agree");
    expect(
      cost({ action: "click", effect: "none" }, { item: { role: "listitem", name: "Delete" } })
    ).toBeNull();
    expect(cost({ action: "click", effect: "none" }, {})).toBeNull();
    expect(cost({ action: "click", effect: "run" }, {})).toBe("run");
  });

  it("treats newline typing as terminal run or messenger send", () => {
    const terminal = { id: "org.gnome.Terminal" };
    const messenger = { id: "com.whatsapp" };
    const editor = { id: "org.example.Editor" };
    expect(cost({ action: "type", text: "ls\n" }, { app: terminal })).toBe("run");
    expect(cost({ action: "type", text: "hello\r" }, { app: terminal })).toBe("run");
    expect(cost({ action: "type", text: "hi\n" }, { app: messenger })).toBe("send");
    expect(cost({ action: "type", text: "hi\n" })).toBe("unknown");
    expect(cost({ action: "type", text: "hi\n" }, { app: editor })).toBe("unknown");
    expect(cost({ action: "type", text: "no newline" }, { app: terminal })).toBeNull();
    expect(
      cost({ action: "type", text: "hi\n", effect: "none" }, { app: editor })
    ).toBeNull();
  });

  it("maps key chords to run, send, delete and move risks", () => {
    const terminal = { id: "org.gnome.Terminal" };
    const messenger = { id: "com.whatsapp" };
    const mail = { id: "com.apple.mail" };
    const editor = { id: "org.example.Editor" };
    const files = { id: "explorer" };

    expect(cost({ action: "press", text: "enter" }, { app: terminal })).toBe("run");
    expect(cost({ action: "press", text: "space" }, { app: terminal })).toBe("run");
    expect(cost({ action: "press", text: "enter" }, { app: messenger })).toBe("send");
    expect(cost({ action: "press", text: "enter" })).toBe("unknown");
    expect(cost({ action: "press", text: "enter" }, { app: editor })).toBe("unknown");
    expect(
      cost({ action: "press", text: "enter", effect: "none" }, { app: editor })
    ).toBeNull();
    expect(cost({ action: "press", text: "shift+enter" }, { app: messenger })).toBeNull();
    expect(cost({ action: "press", text: "ctrl+enter" })).toBe("send");
    expect(cost({ action: "press", text: "primary+enter" })).toBe("send");

    expect(cost({ action: "press", text: "backspace" }, { app: files })).toBeNull();
    expect(cost({ action: "press", text: "delete" }, { app: files, platform: "linux" })).toBe(
      "delete"
    );
    expect(cost({ action: "press", text: "delete" })).toBe("delete");
    expect(
      cost({ action: "press", text: "delete" }, { app: files, platform: "darwin" })
    ).toBeNull();
    expect(cost({ action: "press", text: "delete" }, { app: editor })).toBeNull();

    expect(cost({ action: "press", text: "primary+shift+d" }, { app: mail })).toBe(
      "send"
    );
    expect(cost({ action: "press", text: "primary+shift+d" }, { app: editor })).toBeNull();
    expect(cost({ action: "press", text: "alt+primary+v" })).toBe("move");
    expect(cost({ action: "press", text: "primary+v" }, { app: terminal })).toBe("run");
    expect(cost({ action: "press", text: "ctrl+v" }, { app: terminal })).toBe("run");
    expect(cost({ action: "press", text: "primary+v" })).toBe("unknown");
    expect(cost({ action: "press", text: "primary+v" }, { app: editor })).toBeNull();
    expect(cost({ action: "press", text: "primary+q" })).toBeNull();
    expect(cost({ action: "press", text: "tab" })).toBeNull();
    expect(cost({ action: "press", text: "f13" })).toBe("unknown");
  });

  it("decides when a numeric confirmation is required", () => {
    expect(needsNumber({ action: "click" }, "pay")).toBe(true);
    expect(needsNumber({ action: "click" }, "delete")).toBe(true);
    expect(needsNumber({ action: "click" }, "run")).toBe(true);
    expect(needsNumber({ action: "click" }, "send")).toBe(false);
    expect(needsNumber({ action: "click" }, "agree")).toBe(false);
    expect(needsNumber({ action: "click" }, "unknown")).toBe(false);
    expect(needsNumber({ action: "press", text: "f13" }, "unknown")).toBe(true);
    expect(needsNumber({ action: "press", text: "tab" }, null)).toBe(false);
  });

  it("classifies review mode decisions and effects", () => {
    expect(reviewLevel({})).toBe("matters");
    expect(reviewLevel({ reviewMode: "all" })).toBe("all");
    expect(reviewLevel({ reviewMode: "never" })).toBe("never");
    expect(reviewLevel({ reviewMode: "bogus" })).toBe("matters");
    expect(classifyEffect("pay")).toBe("pay");
    expect(classifyEffect("none")).toBe("none");
    expect(classifyEffect(undefined)).toBe("none");
    expect(classifyEffect("bogus" as any)).toBe("none");

    const unknownClick = classifyRisk(
      { action: "click", x: 10, y: 10, effect: "none" },
      { item: { role: "button", name: "Save" } },
      { reviewMode: "all" }
    );
    expect(unknownClick).toMatchObject({
      kind: null,
      strict: false,
      declaredEffect: "none",
      requiresReview: true,
      reason: "none",
    });

    const harmlessClickMatters = classifyRisk(
      { action: "click", x: 10, y: 10, effect: "none" },
      { item: { role: "button", name: "Save" } },
      { reviewMode: "matters" }
    );
    expect(harmlessClickMatters.requiresReview).toBe(false);

    const payClick = classifyRisk(
      { action: "click", x: 10, y: 10, effect: "none" },
      { item: { role: "button", name: "Pay now" } },
      { reviewMode: "matters" }
    );
    expect(payClick).toMatchObject({
      kind: "pay",
      strict: true,
      requiresReview: true,
      reason: "pay",
    });

    expect(
      classifyRisk(
        { action: "click", x: 10, y: 10, effect: "none" },
        { item: { role: "button", name: "Pay now" } },
        { reviewMode: "never" }
      ).requiresReview
    ).toBe(false);
    expect(
      classifyRisk(
        { action: "click", x: 10, y: 10, effect: "none" },
        { item: { role: "button", name: "Pay now" } },
        { reviewMode: "matters", forceReview: true }
      ).requiresReview
    ).toBe(true);
    expect(
      classifyRisk(
        { action: "scroll", dy: 100, effect: "none" },
        {},
        { reviewMode: "all" }
      ).requiresReview
    ).toBe(false);
    expect(
      classifyRisk(
        { action: "type", text: "hello", effect: "none" },
        {},
        { reviewMode: "all" }
      ).requiresReview
    ).toBe(true);
    expect(
      classifyRisk(
        { action: "press", text: "tab", effect: "none" },
        {},
        { reviewMode: "all" }
      ).requiresReview
    ).toBe(false);
    expect(
      classifyRisk(
        { action: "press", text: "enter", effect: "none" },
        {},
        { reviewMode: "matters" }
      )
    ).toMatchObject({ kind: "unknown", strict: true, requiresReview: true });
  });

  it("maps risk kinds to control risk, guard effects and approval", () => {
    expect(openSkyRiskToControlRisk(null)).toBe("guarded");
    for (const kind of ["pay", "delete", "run", "send", "record", "move", "agree", "unknown"] as const) {
      expect(openSkyRiskToControlRisk(kind), kind).toBe("os");
    }
    expect(openSkyRiskToGuardEffect(null)).toBe("read");
    expect(openSkyRiskToGuardEffect("record")).toBe("media");
    expect(openSkyRiskToGuardEffect("agree")).toBe("actuate");
    expect(openSkyRiskToGuardEffect("move")).toBe("actuate");
    expect(openSkyRiskToGuardEffect("pay")).toBe("input");
    expect(openSkyRiskToGuardEffect("unknown")).toBe("input");

    const harmless = classifyRisk(
      { action: "click", x: 1, y: 1, effect: "none" },
      { item: { role: "button", name: "Save" } },
      { reviewMode: "never" }
    );
    expect(openSkyRiskRequiresApproval(harmless)).toBe(false);
    const reviewOnly = classifyRisk(
      { action: "type", text: "a", effect: "none" },
      {},
      { reviewMode: "all" }
    );
    expect(openSkyRiskRequiresApproval(reviewOnly)).toBe(true);
    const risky = classifyRisk(
      { action: "wait", effect: "delete" },
      {},
      { reviewMode: "never" }
    );
    expect(openSkyRiskRequiresApproval(risky)).toBe(true);
    expect(openSkyRiskSummary(risky)).toBe("delete");
    expect(openSkyRiskSummary(harmless)).toBe("no listed effect");
  });
});
