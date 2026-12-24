import {
  classifyAddress,
  effectiveLoopbackAllowlist,
  effectivePortOf,
  ipVersion,
  isLoopbackLiteralHost,
  isLoopbackShapedHost,
  parseLoopbackAllowlist,
  urlPolicy,
} from "../../../../plugins/browser/src/shared/url-policy";
import { describe, it, expect } from "vitest";

const resolveNone = async (): Promise<string[]> => [];

describe("browser URL policy helpers", () => {
  it("parses allowlists and folds the always-allowed loopback set", () => {
    const match = parseLoopbackAllowlist("localtest.me, localhost:5174, [::1]:3000");
    expect(match("localtest.me", "8080")).toBe(true);
    expect(match("localhost", "5174")).toBe(true);
    expect(match("localhost", "5175")).toBe(false);
    expect(match("::1", "3000")).toBe(true);
    expect(match("::1", "3001")).toBe(false);
    expect(effectiveLoopbackAllowlist("")).toBe("localhost,127.0.0.1,::1,0.0.0.0");
    expect(effectiveLoopbackAllowlist("localhost,foo.test")).toBe("localhost,foo.test,127.0.0.1,::1,0.0.0.0");
    expect(effectiveLoopbackAllowlist("localhost,127.0.0.1,::1,0.0.0.0")).toBe("localhost,127.0.0.1,::1,0.0.0.0");
  });

  it("classifies addresses and loopback shapes", () => {
    expect(ipVersion("127.0.0.1")).toBe(4);
    expect(ipVersion("::1")).toBe(6);
    expect(ipVersion("example.com")).toBe(0);
    expect(classifyAddress("127.0.0.1").kind).toBe("loopback");
    expect(classifyAddress("169.254.1.2").kind).toBe("link-local");
    expect(classifyAddress("::ffff:127.0.0.1").kind).toBe("loopback");
    expect(classifyAddress("fe80::1").kind).toBe("link-local");
    expect(classifyAddress("8.8.8.8").kind).toBe("other");
    expect(isLoopbackLiteralHost("[::1]")).toBe(true);
    expect(isLoopbackLiteralHost("127.0.0.2")).toBe(true);
    expect(isLoopbackShapedHost("foo.localhost")).toBe(true);
    expect(isLoopbackShapedHost("example.com")).toBe(false);
    expect(effectivePortOf(new URL("https://example.com"))).toBe(443);
    expect(effectivePortOf(new URL("http://example.com:8080"))).toBe(8080);
  });
});

describe("browser URL policy verdicts", () => {
  it("refuses invalid and non-http schemes", async () => {
    expect(await urlPolicy("not a url", "")).toEqual({ ok: false, reason: "invalid" });
    expect(await urlPolicy("file:///etc/passwd", "")).toEqual({ ok: false, reason: "scheme" });
    expect(await urlPolicy("ftp://example.com", "")).toEqual({ ok: false, reason: "scheme" });
  });

  it("allows public hosts and refuses link-local and dns failures", async () => {
    expect(await urlPolicy("https://example.com/a", "", async () => ["93.184.216.34"])).toEqual({
      ok: true,
      url: "https://example.com/a",
    });
    expect(await urlPolicy("https://evil.test", "", async () => ["169.254.169.254"])).toEqual({
      ok: false,
      reason: "link-local",
    });
    expect(await urlPolicy("https://unknown.test", "", resolveNone)).toEqual({ ok: false, reason: "dns" });
    expect(await urlPolicy("https://throws.test", "", async () => Promise.reject(new Error("nxdomain")))).toEqual({
      ok: false,
      reason: "dns",
    });
  });

  it("always allows loopback literals and localhost, but never the harness port", async () => {
    expect(await urlPolicy("http://127.0.0.1:5173", "", undefined, 3480)).toEqual({
      ok: true,
      url: "http://127.0.0.1:5173/",
    });
    expect(await urlPolicy("http://localhost:5173", "", undefined, 3480)).toEqual({
      ok: true,
      url: "http://localhost:5173/",
    });
    expect(await urlPolicy("http://127.0.0.1:3480", "", undefined, 3480)).toEqual({ ok: false, reason: "harness" });
    expect(await urlPolicy("http://localhost:3480", "", undefined, 3480)).toEqual({ ok: false, reason: "harness" });
    expect(await urlPolicy("http://[::1]:3480/x", "", undefined, 3480)).toEqual({ ok: false, reason: "harness" });
  });

  it("allows loopback-resolving names only through the explicit allowlist", async () => {
    const resolver = async (): Promise<string[]> => ["127.0.0.1"];
    expect(await urlPolicy("http://localtest.me:8080", "", resolver)).toEqual({ ok: false, reason: "loopback" });
    expect(await urlPolicy("http://localtest.me:8080", "localtest.me", resolver)).toEqual({
      ok: true,
      url: "http://localtest.me:8080/",
    });
    expect(await urlPolicy("http://localtest.me:8080", "", resolver, 8080)).toEqual({ ok: false, reason: "harness" });
  });
});
