import { validate } from "@decaf-ts/decorator-validation";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginHandler } from "../handlers/LoginHandler";
import { resolveHarnessApiToken, setHarnessApiToken } from "../services/harness-api.client";
import { LoginForm } from "./LoginForm";

describe("LoginForm", () => {
  afterEach(() => {
    setHarnessApiToken(undefined);
    vi.restoreAllMocks();
  });

  it("accepts a lowercase-only access token", () => {
    expect(validate(new LoginForm({ token: "lowercaseonly" }), false)).toBeUndefined();
  });

  it("still requires the token", () => {
    expect(validate(new LoginForm({}), false)).toHaveProperty("token");
  });

  it("stores the token and opens the home page on submit", async () => {
    const navigateByUrl = vi.fn(async () => true);
    const handler = new LoginHandler();
    await handler.handle(
      {},
      { token: "  lowercaseonly  " },
      { router: { navigateByUrl } }
    );
    expect(resolveHarnessApiToken()).toBe("lowercaseonly");
    expect(navigateByUrl).toHaveBeenCalledWith("/home");
  });

  it("reads a stored token after the global is cleared", () => {
    setHarnessApiToken("saved-token");
    const scope = globalThis as unknown as Record<string, unknown>;
    delete scope["HARNESS_API_TOKEN"];
    expect(resolveHarnessApiToken()).toBe("saved-token");
    setHarnessApiToken(undefined);
    expect(resolveHarnessApiToken()).toBeUndefined();
  });
});
