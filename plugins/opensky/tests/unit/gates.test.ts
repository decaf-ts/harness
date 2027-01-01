import "reflect-metadata";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  ControlError,
  checkSurfaceAvailability,
  type ControlSurfaceDescriptor,
} from "@decaf-ts/integrations/control";
import {
  DESKTOP_PRIVILEGE_MODE,
  DESKTOP_SURFACE_DESCRIPTOR,
  OPENSKY_FORBIDDEN_CONFIG_KEYS,
  assertDesktopHostGates,
  assertSafeOpenSkyConfig,
  checkDesktopHostAvailability,
  isTruthyFlag,
  resolveOpenSkyDeployment,
} from "../../src/index.js";
import { captureThrow } from "./support.js";

const fsState = vi.hoisted(() => ({ dockerenv: false }));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    existsSync: (path: unknown) => {
      if (path === "/.dockerenv") return fsState.dockerenv;
      return actual.existsSync(path as never);
    },
  };
});

describe("resolveOpenSkyDeployment", () => {
  beforeAll(() => {
    fsState.dockerenv = false;
  });

  it("prefers explicit and environment deployment values over host detection", () => {
    expect(
      resolveOpenSkyDeployment({
        deployment: " LOCAL ",
        environment: { CI: "true", HARNESS__DEPLOYMENT: "remote" },
      })
    ).toBe("local");
    fsState.dockerenv = true;
    expect(
      resolveOpenSkyDeployment({
        deployment: "local",
        environment: {},
      })
    ).toBe("local");
    expect(
      resolveOpenSkyDeployment({
        environment: { HARNESS__OPENSKY__DEPLOYMENT: " Local " },
      })
    ).toBe("local");
    expect(
      resolveOpenSkyDeployment({ environment: { HARNESS__DEPLOYMENT: "local" } })
    ).toBe("local");
  });

  it("classifies CI, container, remote env and /.dockerenv as non-local", () => {
    fsState.dockerenv = false;
    expect(resolveOpenSkyDeployment({ environment: { CI: "true" } })).toBe("ci");
    expect(
      resolveOpenSkyDeployment({ environment: { GITHUB_ACTIONS: "true" } })
    ).toBe("ci");
    expect(
      resolveOpenSkyDeployment({ environment: { GITLAB_CI: "1" } })
    ).toBe("ci");
    expect(
      resolveOpenSkyDeployment({ environment: { CIRCLECI: "yes" } })
    ).toBe("ci");
    expect(
      resolveOpenSkyDeployment({ environment: { TRAVIS: "on" } })
    ).toBe("ci");
    expect(
      resolveOpenSkyDeployment({ environment: { JENKINS_URL: "https://ci" } })
    ).toBe("ci");
    expect(
      resolveOpenSkyDeployment({ environment: { BUILDKITE: "true" } })
    ).toBe("ci");
    expect(resolveOpenSkyDeployment({ environment: { TF_BUILD: "True" } })).toBe(
      "ci"
    );

    expect(
      resolveOpenSkyDeployment({
        environment: { KUBERNETES_SERVICE_HOST: "10.0.0.1" },
      })
    ).toBe("container");
    expect(
      resolveOpenSkyDeployment({ environment: { DOCKER_CONTAINER: "1" } })
    ).toBe("container");
    expect(
      resolveOpenSkyDeployment({ environment: { CONTAINER: "yes" } })
    ).toBe("container");
    expect(
      resolveOpenSkyDeployment({
        environment: { HARNESS__OPENSKY__CONTAINER: "true" },
      })
    ).toBe("container");
    expect(
      resolveOpenSkyDeployment({ environment: { container: "docker" } })
    ).toBe("container");

    fsState.dockerenv = false;
    expect(
      resolveOpenSkyDeployment({ environment: { HARNESS__REMOTE: "true" } })
    ).toBe("remote");
    expect(
      resolveOpenSkyDeployment({
        environment: { HARNESS__OPENSKY__REMOTE: "true" },
      })
    ).toBe("remote");
    expect(
      resolveOpenSkyDeployment({ environment: { HARNESS__HOST__REMOTE: "1" } })
    ).toBe("remote");

    expect(resolveOpenSkyDeployment({ environment: {} })).toBe("local");
    fsState.dockerenv = true;
    expect(resolveOpenSkyDeployment({ environment: {} })).toBe("container");
  });

  it("recognizes truthy publication flags", () => {
    for (const value of [true, "1", "true", "YES", "on", "enabled"]) {
      expect(isTruthyFlag(value), `${String(value)} truthy`).toBe(true);
    }
    for (const value of [false, "0", "false", "no", "off", "", undefined, null]) {
      expect(isTruthyFlag(value), `${String(value)} falsey`).toBe(false);
    }
  });
});

describe("assertSafeOpenSkyConfig enforces the no-elevation / no-disable rules", () => {
  it("rejects every forbidden elevation, bypass and seam-disabling key", () => {
    expect(OPENSKY_FORBIDDEN_CONFIG_KEYS).toEqual([
      "elevate",
      "elevated",
      "elevation",
      "runAsAdmin",
      "requireAdmin",
      "admin",
      "disableApprovals",
      "skipApproval",
      "bypassApproval",
      "allowWithoutApproval",
      "disableSeams",
      "disableTenantIsolation",
      "allowUnscreenedFallback",
      "fallbackToInput",
      "fallbackToScreenshot",
    ]);
    for (const key of OPENSKY_FORBIDDEN_CONFIG_KEYS) {
      for (const value of [true, "true", "1", "yes", "on", "enabled"]) {
        const failure = captureThrow(() =>
          assertSafeOpenSkyConfig({ [key]: value })
        );
        expect(failure, `${key}=${String(value)}`).toBeInstanceOf(ControlError);
        expect(failure.controlCode, `${key} code`).toBe("POLICY_DENIED");
        expect(failure.details, `${key} details`).toMatchObject({
          field: key,
          privilegeMode: "same-user",
        });
      }
    }
  });

  it("matches forbidden keys case-insensitively and rejects any non-false value", () => {
    for (const key of ["ELEVATE", "runAsAdmin".toUpperCase(), "BypassApproval"]) {
      const failure = captureThrow(() =>
        assertSafeOpenSkyConfig({ [key]: true })
      );
      expect(failure, key).toBeInstanceOf(ControlError);
      expect(failure.controlCode, key).toBe("POLICY_DENIED");
    }
    for (const value of ["maybe", "allow", 1, {}, [], true]) {
      const failure = captureThrow(() =>
        assertSafeOpenSkyConfig({ Elevate: value })
      );
      expect(failure, JSON.stringify(value)).toBeInstanceOf(ControlError);
      expect(failure.controlCode).toBe("POLICY_DENIED");
    }
    for (const value of [false, "", "0", "false", "off", "disabled", null]) {
      expect(
        () => assertSafeOpenSkyConfig({ elevate: value }),
        JSON.stringify(value)
      ).not.toThrow();
    }
  });

  it("rejects disabled approvals and non-same-user privilege modes", () => {
    for (const approvals of [false, "true", "yes", 1, null]) {
      const disabled = captureThrow(() =>
        assertSafeOpenSkyConfig({ approvals })
      );
      expect(disabled, JSON.stringify(approvals)).toBeInstanceOf(ControlError);
      expect(disabled.controlCode).toBe("POLICY_DENIED");
      expect(disabled.details).toMatchObject({ field: "approvals" });
    }

    for (const approvalMode of [null, 1, true, {}, []]) {
      const failure = captureThrow(() =>
        assertSafeOpenSkyConfig({ approvalMode })
      );
      expect(failure, JSON.stringify(approvalMode)).toBeInstanceOf(ControlError);
      expect(failure.controlCode).toBe("POLICY_DENIED");
      expect(failure.details?.field).toBe("approvalMode");
    }
    for (const privilegeMode of [null, 1, true, {}, []]) {
      const failure = captureThrow(() =>
        assertSafeOpenSkyConfig({ privilegeMode })
      );
      expect(failure, JSON.stringify(privilegeMode)).toBeInstanceOf(
        ControlError
      );
      expect(failure.controlCode).toBe("POLICY_DENIED");
      expect(failure.details?.field).toBe("privilegeMode");
    }

    for (const mode of ["off", "none", "disabled", "bypass", "never", " OFF "]) {
      const failure = captureThrow(() =>
        assertSafeOpenSkyConfig({ approvalMode: mode })
      );
      expect(failure.controlCode, `approvalMode=${mode}`).toBe("POLICY_DENIED");
      expect(failure.details?.field).toBe("approvalMode");
    }

    for (const mode of ["admin", "root", "elevated", "system"]) {
      const failure = captureThrow(() =>
        assertSafeOpenSkyConfig({ privilegeMode: mode })
      );
      expect(failure.controlCode, `privilegeMode=${mode}`).toBe("POLICY_DENIED");
      expect(failure.details?.field).toBe("privilegeMode");
    }
    expect(DESKTOP_PRIVILEGE_MODE).toBe("same-user");
  });

  it("accepts safe defaults and non-elevated settings", () => {
    expect(() => assertSafeOpenSkyConfig(undefined)).not.toThrow();
    expect(() => assertSafeOpenSkyConfig("not-an-object")).not.toThrow();
    expect(() =>
      assertSafeOpenSkyConfig({
        elevate: false,
        admin: false,
        disableApprovals: false,
        approvals: true,
        approvalMode: "required",
        privilegeMode: "same-user",
        approvalSurface: "host",
      })
    ).not.toThrow();
    for (const mode of ["same-user", "same_user", "sameuser", "user"]) {
      expect(() =>
        assertSafeOpenSkyConfig({ privilegeMode: mode })
      ).not.toThrow();
    }
  });
});

describe("desktop host gates fail closed with stable control errors", () => {
  it("requires a local deployment", () => {
    for (const deployment of [undefined, "ci", "container", "remote"]) {
      const issue = checkDesktopHostAvailability({
        ...(deployment !== undefined ? { deployment } : {}),
        available: true,
        desktopSession: true,
      });
      expect(issue, `deployment=${String(deployment)}`).toMatchObject({
        code: "LOCAL_DEPLOYMENT_REQUIRED",
        details: { surface: "desktop", deployment: deployment ?? null },
      });
    }
  });

  it("requires an available runner, a local device and a live desktop session", () => {
    expect(
      checkDesktopHostAvailability({
        deployment: "local",
        available: false,
        desktopSession: true,
      })
    ).toEqual({
      code: "CAPABILITY_UNAVAILABLE",
      message: "OpenSky desktop runner is unavailable",
      details: { provider: "opensky" },
    });

    expect(
      checkDesktopHostAvailability({
        deployment: "local",
        available: true,
        desktopSession: true,
        localDevice: false,
      })
    ).toEqual({
      code: "LOCAL_DEPLOYMENT_REQUIRED",
      message: "desktop requires a local device runner",
      details: { surface: "desktop", localDevice: false },
    });

    expect(
      checkDesktopHostAvailability({
        deployment: "local",
        available: true,
        desktopSession: false,
      })
    ).toEqual({
      code: "DESKTOP_SESSION_REQUIRED",
      message: "surface desktop requires a live desktop session",
      details: { surface: "desktop" },
    });

    expect(
      checkDesktopHostAvailability({
        deployment: "local",
        available: true,
        desktopSession: true,
      })
    ).toBeUndefined();
  });

  it("throws shared ControlError instances carrying the stable codes", () => {
    const cases: Array<
      [Parameters<typeof assertDesktopHostGates>[0], string]
    > = [
      [{ deployment: "ci", available: true, desktopSession: true }, "LOCAL_DEPLOYMENT_REQUIRED"],
      [{ deployment: "local", available: false, desktopSession: true }, "CAPABILITY_UNAVAILABLE"],
      [{ deployment: "local", available: true, desktopSession: false }, "DESKTOP_SESSION_REQUIRED"],
    ];
    for (const [input, code] of cases) {
      const failure = captureThrow(() => assertDesktopHostGates(input));
      expect(failure, code).toBeInstanceOf(ControlError);
      expect(failure.name, code).toBe("ControlError");
      expect(failure.controlCode, code).toBe(code);
      expect(failure.errorCode, code).toBe(code);
      expect(failure.toInfo().code, code).toBe(code);
      if (code === "CAPABILITY_UNAVAILABLE") {
        expect(failure.details?.provider, code).toBe("opensky");
      } else {
        expect(failure.details?.surface, code).toBe("desktop");
      }
    }
  });

  it("uses the shared availability helper for the descriptor gates", () => {
    expect(
      checkSurfaceAvailability(DESKTOP_SURFACE_DESCRIPTOR, {
        deployment: "ci",
        desktopSession: true,
      })?.code
    ).toBe("LOCAL_DEPLOYMENT_REQUIRED");
    expect(
      checkSurfaceAvailability(DESKTOP_SURFACE_DESCRIPTOR, {
        deployment: "local",
        desktopSession: false,
      })?.code
    ).toBe("DESKTOP_SESSION_REQUIRED");
    expect(
      checkSurfaceAvailability(DESKTOP_SURFACE_DESCRIPTOR, {
        deployment: "local",
        desktopSession: true,
      })
    ).toBeUndefined();

    const nonDesktop: ControlSurfaceDescriptor = {
      id: "app-surface",
      title: "App",
      version: 1,
      ops: {},
      events: {},
    };
    expect(
      checkSurfaceAvailability(nonDesktop, {
        deployment: "local",
        desktopSession: false,
      })
    ).toBeUndefined();
  });
});
