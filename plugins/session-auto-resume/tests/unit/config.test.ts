import { describe, expect } from "vitest";
import "reflect-metadata";
import {
  SESSION_AUTO_RESUME_DESCRIPTOR,
  type SessionAutoResumePolicy,
} from "../../src/contracts";
import {
  isSessionAutoResumePolicy,
  normalizeSessionAutoResumeConfig,
  selectStartupPolicy,
} from "../../src/config";

describe("session auto-resume descriptor defaults", () => {
  it("defaults both policies to ask and never resumes automatically", () => {
    expect(SESSION_AUTO_RESUME_DESCRIPTOR.defaults).toEqual({
      policy: "ask",
      unsettledPolicy: "ask",
      settleMs: 60_000,
      concurrency: 2,
      selectionLimit: 10,
    });
    expect(SESSION_AUTO_RESUME_DESCRIPTOR.route).toBe("session-auto-resume");
    expect(SESSION_AUTO_RESUME_DESCRIPTOR.decidePath).toBe("decide");
    expect(SESSION_AUTO_RESUME_DESCRIPTOR.streamPath).toBe("stream");
  });
});

describe("isSessionAutoResumePolicy", () => {
  it("accepts only resume, ask, and off", () => {
    for (const value of ["resume", "ask", "off"]) {
      expect(isSessionAutoResumePolicy(value)).toBe(true);
    }
    for (const value of ["auto", "RESUME", "", undefined, null, 1]) {
      expect(isSessionAutoResumePolicy(value)).toBe(false);
    }
  });
});

describe("normalizeSessionAutoResumeConfig", () => {
  it("returns the descriptor defaults for an empty input", () => {
    expect(normalizeSessionAutoResumeConfig()).toEqual(
      SESSION_AUTO_RESUME_DESCRIPTOR.defaults
    );
  });

  it("falls back to ask for an unsupported policy", () => {
    const config = normalizeSessionAutoResumeConfig({
      policy: "auto" as unknown as SessionAutoResumePolicy,
      unsettledPolicy: "sometimes" as unknown as SessionAutoResumePolicy,
    });
    expect(config.policy).toBe("ask");
    expect(config.unsettledPolicy).toBe("ask");
  });

  it("honours valid policies and numeric overrides", () => {
    const config = normalizeSessionAutoResumeConfig({
      policy: "resume",
      unsettledPolicy: "off",
      settleMs: 0,
      concurrency: 1,
      selectionLimit: 3,
    });
    expect(config).toEqual({
      policy: "resume",
      unsettledPolicy: "off",
      settleMs: 0,
      concurrency: 1,
      selectionLimit: 3,
    });
  });

  it("clamps numeric fields to their safe minimums", () => {
    const config = normalizeSessionAutoResumeConfig({
      settleMs: -1,
      concurrency: 0,
      selectionLimit: -5,
    });
    expect(config.settleMs).toBe(60_000);
    expect(config.concurrency).toBe(2);
    expect(config.selectionLimit).toBe(10);
  });

  it("parses numeric strings and floors decimals", () => {
    const config = normalizeSessionAutoResumeConfig({
      settleMs: "2500.9" as unknown as number,
      concurrency: "3.8" as unknown as number,
      selectionLimit: "4.2" as unknown as number,
    });
    expect(config.settleMs).toBe(2_500);
    expect(config.concurrency).toBe(3);
    expect(config.selectionLimit).toBe(4);
  });
});

describe("selectStartupPolicy", () => {
  it("uses the settled policy after a settled process", () => {
    expect(selectStartupPolicy("settled", "resume", "off", false)).toBe(
      "resume"
    );
    expect(selectStartupPolicy("settled", "ask", "resume", false)).toBe("ask");
    expect(selectStartupPolicy("settled", "off", "resume", false)).toBe("off");
  });

  it("uses the unsettled policy after a crash-loop process", () => {
    expect(selectStartupPolicy("unsettled", "resume", "off", false)).toBe(
      "off"
    );
    expect(selectStartupPolicy("unsettled", "ask", "resume", false)).toBe(
      "resume"
    );
    expect(selectStartupPolicy("unsettled", "off", "ask", false)).toBe("ask");
  });

  it("never turns an undecided session into an automatic resume", () => {
    expect(selectStartupPolicy("settled", "resume", "off", true)).toBe("ask");
    expect(selectStartupPolicy("unsettled", "ask", "resume", true)).toBe("ask");
    expect(selectStartupPolicy("settled", "off", "resume", true)).toBe("off");
    expect(selectStartupPolicy("settled", "ask", "resume", true)).toBe("ask");
  });
});
