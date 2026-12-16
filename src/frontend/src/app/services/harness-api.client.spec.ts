import "@angular/compiler";
import "reflect-metadata";
import { resolveHarnessApiBase } from "./harness-api.client";
import type { HarnessUiEnv } from "../../environments/types";

const ENV_API: HarnessUiEnv["api"] = {
  host: "127.0.0.1:3080",
  protocol: "http",
};

describe("resolveHarnessApiBase", () => {
  it("prefers the HARNESS_API_BASE_URL global, stripping trailing slashes", () => {
    expect(
      resolveHarnessApiBase(
        { HARNESS_API_BASE_URL: "https://override.test:8443///" },
        ENV_API,
      ),
    ).toBe("https://override.test:8443");
  });

  it("builds the base from the generated environment api values", () => {
    expect(resolveHarnessApiBase({}, ENV_API)).toBe("http://127.0.0.1:3080");
    expect(
      resolveHarnessApiBase({}, { host: "api.test:9000", protocol: "https" }),
    ).toBe("https://api.test:9000");
  });

  it("prefers the generated api baseUrl override when set", () => {
    expect(
      resolveHarnessApiBase(
        {},
        {
          host: "ignored.test:1",
          protocol: "http",
          baseUrl: "https://api.test/",
        },
      ),
    ).toBe("https://api.test");
  });

  it("falls back to the loopback default when nothing is configured", () => {
    expect(resolveHarnessApiBase({}, { host: "", protocol: "" })).toBe(
      "http://127.0.0.1:3080",
    );
    expect(
      resolveHarnessApiBase(
        { HARNESS_API_BASE_URL: "///" },
        { host: "", protocol: "" },
      ),
    ).toBe("http://127.0.0.1:3080");
  });
});
