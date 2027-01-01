import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  OPEN_SKY_APPROVAL_EXAMPLES,
  OPEN_SKY_APPROVAL_TIMEOUT_MS,
  OpenSkyApprovalStore,
  approvalLabel,
  approvalPreview,
  assertStepEffect,
  newApprovalNumber,
  numberSaid,
  spokenAnswer,
  spokenButton,
  stableArgs,
} from "../../src/shared/review.js";
import { captureThrow } from "./support.js";

function fixedStore(
  options: {
    now?: () => number;
    numbers?: number[];
  } = {}
) {
  let id = 0;
  const numbers = options.numbers ?? [37, 38, 39, 40, 41, 42];
  const now = options.now ?? (() => 1000);
  return new OpenSkyApprovalStore({
    now,
    idFactory: () => `ap-${++id}`,
    numberFactory: () => numbers.shift() ?? 97,
  });
}

describe("OpenSky approval numbers and spoken answers", () => {
  it("generates two-digit approval numbers excluding examples and multiples of ten", () => {
    expect(OPEN_SKY_APPROVAL_EXAMPLES).toEqual([21, 35]);
    let last: number | undefined;
    for (let index = 0; index < 200; index++) {
      const number = newApprovalNumber(last);
      expect(number).toBeGreaterThanOrEqual(22);
      expect(number).toBeLessThanOrEqual(99);
      expect(number % 10).not.toBe(0);
      expect(OPEN_SKY_APPROVAL_EXAMPLES).not.toContain(number);
      expect(number).not.toBe(last);
      last = number;
    }
  });

  it("parses yes-word number replies", () => {
    expect(numberSaid("allow 23", "allow")).toBe(23);
    expect(numberSaid("allow23", "allow")).toBe(23);
    expect(numberSaid("yes37", "yes")).toBe(37);
    expect(numberSaid("allow", "allow")).toBeNull();
    expect(numberSaid("allow 12", "yes")).toBe(12);
    expect(numberSaid("no", "allow")).toBeUndefined();
    expect(numberSaid("allowance 3", "allow")).toBeUndefined();
  });

  it("decides strict and non-strict spoken approvals", () => {
    const strict = { yes: "allow", no: "no", number: 37, strict: true };
    expect(spokenAnswer("Allow 37", strict)).toBe(true);
    expect(spokenAnswer("allow37", strict)).toBe(true);
    expect(spokenAnswer("Allow 38", strict)).toBeNull();
    expect(spokenAnswer("Allow", strict)).toBeNull();
    expect(spokenAnswer("Allow", { ...strict, strict: false })).toBe(true);
    expect(spokenAnswer("Allow 12", { ...strict, strict: false })).toBeNull();
    expect(spokenAnswer("maybe", strict)).toBeNull();
    expect(spokenAnswer("", strict)).toBeNull();
  });

  it("treats multilingual refusals and stop words as no", () => {
    const options = { yes: "allow", no: "no", number: 37, strict: true };
    for (const phrase of [
      "no",
      "No thanks",
      "cancel",
      "stop",
      "don't",
      "don't do it",
      "don’t do it",
      "Stop listening",
      "취소",
      "아니요",
      "取消",
      "不要",
    ]) {
      expect(spokenAnswer(phrase, options), phrase).toBe(false);
    }
  });

  it("matches preview button labels and dismiss synonyms", () => {
    const buttons = [
      { label: "Allow once", act: "allow" },
      { label: "Deny", act: "dismiss" },
    ];
    expect(spokenButton("allow once", buttons)).toBe(0);
    expect(spokenButton("Allow Once!", buttons)).toBe(0);
    expect(spokenButton("deny", buttons)).toBe(1);
    expect(spokenButton("ok", buttons)).toBe(1);
    expect(spokenButton("okay", buttons)).toBe(1);
    expect(spokenButton("close", buttons)).toBe(1);
    expect(spokenButton("something else", buttons)).toBe(-1);
  });
});

describe("OpenSky approval store", () => {
  it("creates pending records with a 24 second lifetime", () => {
    expect(OPEN_SKY_APPROVAL_TIMEOUT_MS).toBe(24000);
    let now = 1000;
    const store = fixedStore({ now: () => now });
    const record = store.create({
      op: "desktop.input.batch",
      target: "window:1",
      rev: 3,
      args: { b: 2, a: 1 },
      principal: "requester",
    });
    expect(record).toMatchObject({
      id: "ap-1",
      number: 37,
      principal: "requester",
      status: "pending",
      createdAt: 1000,
      expiresAt: 25000,
      consumed: false,
      binding: {
        surface: "desktop",
        op: "desktop.input.batch",
        target: "window:1",
        rev: 3,
        args: { b: 2, a: 1 },
      },
    });
    now = 25000;
    expect(store.get("ap-1")?.status).toBe("pending");
    now = 25001;
    expect(store.get("ap-1")?.status).toBe("expired");
    expect(() => store.approve("ap-1", "human")).toThrow(/Approval expired/);
    expect(() =>
      store.verify(
        "ap-1",
        {
          op: "desktop.input.batch",
          target: "window:1",
          rev: 3,
          args: { a: 1, b: 2 },
        },
        "human"
      )
    ).toThrow(/Approval expired/);
  });

  it("denies self-approval, empty actors and unknown ids", () => {
    const store = fixedStore();
    const record = store.create({
      op: "desktop.app.open",
      target: "desktop",
      rev: 0,
      args: { app: "chrome" },
      principal: "requester",
    });
    expect(() => store.approve(record.id, "requester")).toThrow(
      /Self-approval is not allowed/
    );
    expect(() => store.approve(record.id, "  requester  ")).toThrow(
      /Self-approval is not allowed/
    );
    expect(() => store.approve(record.id, "REQUESTER")).toThrow(
      /Self-approval is not allowed/
    );
    expect(() => store.approve(record.id, "   ")).toThrow(
      /Self-approval is not allowed/
    );
    expect(store.get(record.id)?.status).toBe("pending");
    expect(() => store.approve("missing", "human")).toThrow(
      /Approval was not found/
    );
    expect(() => store.verify("missing", {} as any)).toThrow(
      /Approval was not found/
    );
    expect(() => store.consume("missing")).toThrow(/Approval was not found/);
    expect(() => store.deny("missing")).toThrow(/Approval was not found/);
  });

  it("binds verification to surface, op, target, revision and canonical args", () => {
    const store = fixedStore();
    const record = store.create({
      op: "desktop.window.focus",
      target: "window:1",
      rev: 2,
      args: { b: 2, a: 1 },
      principal: "requester",
    });
    const request = {
      op: "desktop.window.focus",
      target: "window:1",
      rev: 2,
      args: { a: 1, b: 2 },
    };
    expect(() => store.verify(record.id, request)).toThrow(
      /Approval is still pending/
    );
    store.approve(record.id, "human");
    expect(store.verify(record.id, request)).toBe(record);
    expect(store.verify(record.id, request, "other")).toBe(record);

    expect(() =>
      store.verify(record.id, { ...request, surface: "other" })
    ).toThrow(/not bound to this surface/);
    expect(() =>
      store.verify(record.id, { ...request, op: "desktop.window.switch" })
    ).toThrow(/does not match this operation/);
    expect(() =>
      store.verify(record.id, { ...request, target: "window:2" })
    ).toThrow(/does not match this target/);
    expect(() => store.verify(record.id, { ...request, rev: 3 })).toThrow(
      /does not match this revision/
    );
    expect(() =>
      store.verify(record.id, { ...request, args: { a: 1, b: 3 } })
    ).toThrow(/does not match these arguments/);
    expect(() => store.verify(record.id, request, "requester")).toThrow(
      /Self-approval is not allowed/
    );
    expect(() => store.verify(record.id, request, "REQUESTER")).toThrow(
      /Self-approval is not allowed/
    );
    expect(() => store.verify(record.id, request, "   ")).toThrow(
      /Self-approval is not allowed/
    );
  });

  it("approves only pending records", () => {
    const store = fixedStore();
    const record = store.create({
      op: "desktop.app.open",
      target: "desktop",
      rev: 0,
      args: { app: "chrome" },
      principal: "requester",
    });
    store.approve(record.id, "human");
    expect(() => store.approve(record.id, "other")).toThrow(
      /Approval is not pending/
    );

    const denied = store.create({
      op: "desktop.app.open",
      target: "desktop",
      rev: 0,
      args: { app: "chrome" },
      principal: "requester",
    });
    store.deny(denied.id, "human");
    expect(() => store.approve(denied.id, "other")).toThrow(
      /Approval is not pending/
    );
  });

  it("consumes approved records once and refuses reuse everywhere", () => {
    const store = fixedStore();
    const record = store.create({
      op: "desktop.app.open",
      target: "desktop",
      rev: 0,
      args: { app: "chrome" },
      principal: "requester",
    });
    const request = {
      op: "desktop.app.open",
      target: "desktop",
      rev: 0,
      args: { app: "chrome" },
    };
    expect(() => store.consume(record.id)).toThrow(/Approval was not granted/);
    store.approve(record.id, "human");
    const consumed = store.consume(record.id);
    expect(consumed.consumed).toBe(true);
    expect(consumed.status).toBe("consumed");
    expect(() => store.consume(record.id)).toThrow(/already used/);
    expect(() => store.verify(record.id, request)).toThrow(/already used/);
    expect(() => store.approve(record.id, "other")).toThrow(/already used/);
    expect(() => store.deny(record.id, "other")).toThrow(/already used/);
  });

  it("denies records and rejects verifying or consuming denied approvals", () => {
    const store = fixedStore();
    const record = store.create({
      op: "desktop.app.open",
      target: "desktop",
      rev: 0,
      args: { app: "chrome" },
      principal: "requester",
    });
    expect(store.deny(record.id, "human").status).toBe("denied");
    expect(() =>
      store.verify(record.id, {
        op: "desktop.app.open",
        target: "desktop",
        rev: 0,
        args: { app: "chrome" },
      })
    ).toThrow(/Approval was not granted/);
    expect(() => store.consume(record.id)).toThrow(/Approval was not granted/);
  });

  it("normalizes argument order for stable comparisons", () => {
    expect(stableArgs({ b: 1, a: { d: 4, c: 3 } })).toBe(
      '{"a":{"c":3,"d":4},"b":1}'
    );
    expect(stableArgs({ list: [{ b: 1, a: 2 }] })).toBe(
      '{"list":[{"a":2,"b":1}]}'
    );
  });
});

describe("OpenSky approval previews", () => {
  it("labels risky kinds and action-specific prompts", () => {
    expect(
      approvalPreview({ action: "click", x: 1, y: 1, effect: "none" }, { kind: "pay" })
        .title
    ).toBe("Pay for this?");
    expect(
      approvalPreview({ action: "click", x: 1, y: 1, effect: "none" }, { kind: "delete" })
        .title
    ).toBe("Delete this?");
    expect(
      approvalPreview({ action: "click", x: 1, y: 1, effect: "none" }, { kind: "send" })
        .title
    ).toBe("Send this?");
    expect(
      approvalPreview({ action: "click", x: 1, y: 1, effect: "none" }, { kind: "run" })
        .title
    ).toBe("Run this command?");
    expect(
      approvalPreview({ action: "click", x: 1, y: 1, effect: "none" }, { kind: "move" })
        .title
    ).toBe("Move or rename this?");
    expect(
      approvalPreview({ action: "record", seconds: 3 }, {}).title
    ).toBe("Record your screen?");
    expect(
      approvalPreview({ action: "copy_region", x: 0, y: 0, w: 10, h: 10 }, {}).title
    ).toBe("Copy a picture of your screen?");
    expect(
      approvalPreview({ action: "type", text: "hello" }, {}).title
    ).toBe("Type this?");
    expect(
      approvalPreview({ action: "press", text: "enter" }, {}).title
    ).toBe("Press enter?");
    expect(
      approvalPreview(
        { action: "click", x: 1, y: 1, effect: "none" },
        { kind: null, name: "Save" }
      ).title
    ).toBe("Click “Save”?");
    expect(
      approvalPreview({ action: "wait" }, { kind: "mystery" }).title
    ).toBe("Allow this action?");
  });

  it("fills details from app, words, type text and target", () => {
    const preview = approvalPreview(
      { action: "type", text: "secret value" },
      { kind: "unknown", app: "Editor", words: "from field" }
    );
    expect(preview.details).toBe("In Editor.\n“from field”\n“secret value”");
    expect(preview.kind).toBe("unknown");
    expect(preview.target).toBeUndefined();
    const click = approvalPreview(
      { action: "click", x: 1, y: 1, effect: "none" },
      { name: "Save", app: "Editor" }
    );
    expect(click.details).toBe("In Editor.");
    expect(click.target).toBe("Save");
  });

  it("requires effects on steps and normalizes labels", () => {
    expect(() => assertStepEffect({ action: "click" })).toThrow(
      /Step effect is required/
    );
    expect(() => assertStepEffect({ action: "click", effect: "bogus" as any })).toThrow(
      /Step effect is required/
    );
    expect(() => assertStepEffect({ action: "click", effect: "none" })).not.toThrow();
    expect(() => assertStepEffect({ action: "click", effect: "pay" })).not.toThrow();
    expect(approvalLabel("Allow this.")).toBe("Allow this");
    expect(approvalLabel("  Allow this  ")).toBe("Allow this");
    expect(
      captureThrow(() => assertStepEffect({ action: "click" })).message
    ).toMatch(/must be from the effect list/);
  });
});
