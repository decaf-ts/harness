import "reflect-metadata";
import {
  HOST_DESKTOP_SECRET_HEADER,
  decideHostAccess,
} from "../../../../src/backend/server/host/access";
import {
  resolveHostConfig,
  resolveHostMode,
} from "../../../../src/backend/server/host/config";
import { describe, it, expect } from "vitest";

describe("harness host access decision (token, desktop secret and loopback)", () => {
  it("allows a loopback caller when neither a token nor a desktop secret is configured", () => {
    const decision = decideHostAccess(
      { remoteAddress: "127.0.0.1" },
      { mode: "web", token: "", desktopSecret: "" }
    );
    expect(decision).toEqual({ allowed: true });
    expect(
      decideHostAccess(
        { remoteAddress: "::1" },
        { mode: "web", token: "", desktopSecret: "" }
      ).allowed
    ).toBe(true);
  });

  it("fails closed for a non-loopback caller with no configured credential", () => {
    const decision = decideHostAccess(
      { remoteAddress: "10.0.0.7" },
      { mode: "web", token: "", desktopSecret: "" }
    );
    expect(decision.allowed).toBe(false);
    expect(decision.status).toBe(401);
    expect(decision.reason).toContain("HARNESS__HOST__TOKEN");
  });

  it("requires a valid bearer token when HARNESS__HOST__TOKEN is configured", () => {
    const config = { mode: "web" as const, token: "host-token", desktopSecret: "" };

    const missing = decideHostAccess(
      { remoteAddress: "127.0.0.1" },
      config
    );
    expect(missing.allowed).toBe(false);
    expect(missing.status).toBe(401);

    const invalid = decideHostAccess(
      { remoteAddress: "127.0.0.1", authorization: "Bearer wrong-token" },
      config
    );
    expect(invalid.allowed).toBe(false);
    expect(invalid.status).toBe(401);

    const valid = decideHostAccess(
      { remoteAddress: "10.0.0.7", authorization: "Bearer host-token" },
      config
    );
    expect(valid).toEqual({ allowed: true });
  });

  it("requires the desktop secret header while still accepting a valid bearer token", () => {
    const config = {
      mode: "desktop" as const,
      token: "host-token",
      desktopSecret: "desktop-secret",
    };

    const missing = decideHostAccess(
      { remoteAddress: "127.0.0.1" },
      config
    );
    expect(missing.allowed).toBe(false);
    expect(missing.status).toBe(401);
    expect(missing.reason).toContain("desktop session secret");

    const wrongSecret = decideHostAccess(
      { remoteAddress: "127.0.0.1", desktopSecret: "not-the-secret" },
      config
    );
    expect(wrongSecret.allowed).toBe(false);
    expect(wrongSecret.status).toBe(401);

    const correctSecret = decideHostAccess(
      { remoteAddress: "10.0.0.7", desktopSecret: "desktop-secret" },
      config
    );
    expect(correctSecret).toEqual({ allowed: true });

    const bearer = decideHostAccess(
      { remoteAddress: "10.0.0.7", authorization: "Bearer host-token" },
      config
    );
    expect(bearer).toEqual({ allowed: true });
  });

  it("exposes the canonical desktop secret header name", () => {
    expect(HOST_DESKTOP_SECRET_HEADER).toBe("x-harness-desktop-secret");
  });
});

describe("harness host config resolution", () => {
  it("normalizes the host mode and defaults to web", () => {
    expect(resolveHostMode(undefined)).toBe("web");
    expect(resolveHostMode("WEB")).toBe("web");
    expect(resolveHostMode("desktop")).toBe("desktop");
    expect(resolveHostMode(" Desktop ")).toBe("desktop");
    expect(resolveHostMode("kiosk")).toBe("web");
  });

  it("reads mode, token fallbacks, desktop secret and dry-run flags from the environment", () => {
    const config = resolveHostConfig(
      {
        HARNESS__HOST__MODE: "desktop",
        HARNESS__HOST__TOKEN: "",
        HARNESS__AUTH__TOKEN: "auth-token",
        HARNESS__HOST__DESKTOP_SECRET: "desktop-secret",
        HARNESS__HOST__STATIC_ROOT: "/tmp/shell-root",
        HARNESS__HOST__STATIC_INDEX: "app.html",
        HARNESS__HOST__OPEN__DRY_RUN: "yes",
      },
      "/tmp/does-not-exist"
    );
    expect(config.mode).toBe("desktop");
    expect(config.token).toBe("auth-token");
    expect(config.desktopSecret).toBe("desktop-secret");
    expect(config.staticRoot).toBe("/tmp/shell-root");
    expect(config.staticIndex).toBe("app.html");
    expect(config.openDryRun).toBe(true);
  });

  it("accepts the legacy desktop secret and open dry-run spellings", () => {
    const config = resolveHostConfig(
      {
        HARNESS__HOST__DESKTOP__SECRET: "legacy-secret",
        HARNESS__HOST__OPEN_DRY_RUN: "1",
      },
      "/tmp/does-not-exist"
    );
    expect(config.desktopSecret).toBe("legacy-secret");
    expect(config.openDryRun).toBe(true);
    expect(config.staticRoot).toBeUndefined();
    expect(config.staticIndex).toBe("index.html");
  });
});
