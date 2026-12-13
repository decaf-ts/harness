// SAA-3552: route gating for the Phase-2 plugin-contributed screens.
//
// `pluginRouteGuard` is the only thing standing between a disabled plugin and
// its stale route: it must allow when at least one required capability is
// enabled, redirect to `/chat` when none are, and fail closed if the plugin
// listing cannot be read. The guard uses `inject(...)`, so each case runs in a
// plain Angular injector with a fake api client and router — no TestBed, no
// template compilation.
import "@angular/compiler";
import "reflect-metadata";
import { Injector, runInInjectionContext } from "@angular/core";
import { Router } from "@angular/router";
import {
  pluginRouteGuard,
  pluginSatisfies,
} from "../../../../src/client/app/plugins/plugin-route.guard";
import { routes } from "../../../../src/client/app/app.routes";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import type { HarnessPluginStatus } from "../../../../src/client/app/services/harness-api.client";

function plugin(
  name: string,
  enabled = true,
  error: string | null = null,
): HarnessPluginStatus {
  return {
    name,
    version: "0.1.0",
    directory: `/plugins/${name}`,
    bundles: ["base", "web-app"],
    enabled,
    error,
  } as HarnessPluginStatus;
}

function runGuard(
  required: readonly string[],
  plugins: () => Promise<HarnessPluginStatus[]>,
) {
  const api = { plugins: jest.fn(plugins) };
  const router = {
    createUrlTree: jest.fn((commands: unknown[]) => ({ tree: commands })),
  };
  const injector = Injector.create({
    providers: [
      { provide: HarnessApiClient, useValue: api },
      { provide: Router, useValue: router },
    ],
  });
  const guard = pluginRouteGuard(required);
  const result = runInInjectionContext(injector, () =>
    guard({} as never, {} as never),
  );
  return { result: Promise.resolve(result), api, router };
}

describe("pluginSatisfies", () => {
  it("matches a short id against a scoped package name", () => {
    expect(pluginSatisfies(["@decaf-ts/harness-board"], "harness-board")).toBe(
      true,
    );
  });

  it("matches the exact short name among enabled plugins", () => {
    expect(
      pluginSatisfies(
        ["@decaf-ts/harness-terminal", "@decaf-ts/harness-board-jira"],
        "harness-board-jira",
      ),
    ).toBe(true);
  });

  it("is false when no enabled name matches the token", () => {
    expect(pluginSatisfies(["@decaf-ts/harness-files"], "harness-board")).toBe(
      false,
    );
    expect(pluginSatisfies([], "harness-board")).toBe(false);
  });

  it("does not match a plugin whose name merely starts with the token", () => {
    // Prefix-collision regression: `harness-board-github` / `harness-board-jira`
    // are separate plugins and must not satisfy the `harness-board` requirement.
    expect(
      pluginSatisfies(["@decaf-ts/harness-board-github"], "harness-board"),
    ).toBe(false);
    expect(
      pluginSatisfies(["@decaf-ts/harness-board-jira"], "harness-board"),
    ).toBe(false);
    expect(pluginSatisfies(["@decaf-ts/harness-board-github"], "board")).toBe(
      false,
    );
    expect(
      pluginSatisfies(
        ["@decaf-ts/harness-board-github", "@decaf-ts/harness-board-jira"],
        "harness-board",
      ),
    ).toBe(false);
    // The real board plugin still satisfies both its scoped and short tokens.
    expect(pluginSatisfies(["@decaf-ts/harness-board"], "board")).toBe(true);
    expect(pluginSatisfies(["@decaf-ts/harness-board"], "harness-board")).toBe(
      true,
    );
  });
});

describe("pluginRouteGuard", () => {
  it("allows a core route with no requirements without reading plugins", async () => {
    const { result, api } = runGuard([], async () => []);

    await expect(result).resolves.toBe(true);
    expect(api.plugins).not.toHaveBeenCalled();
  });

  it("allows when the required plugin is enabled", async () => {
    const { result, router } = runGuard(["harness-board"], async () => [
      plugin("@decaf-ts/harness-board", true),
    ]);

    await expect(result).resolves.toBe(true);
    expect(router.createUrlTree).not.toHaveBeenCalled();
  });

  it("allows when any one of several required plugins is enabled", async () => {
    const { result } = runGuard(
      ["harness-extensions-marketplace", "harness-board-jira"],
      async () => [
        plugin("@decaf-ts/harness-extensions-marketplace", false),
        plugin("@decaf-ts/harness-board-jira", true),
      ],
    );

    await expect(result).resolves.toBe(true);
  });

  it("redirects to /chat when the plugin is installed but disabled", async () => {
    const { result, router } = runGuard(["harness-board"], async () => [
      plugin("@decaf-ts/harness-board", false),
    ]);

    await expect(result).resolves.toEqual({ tree: ["/chat"] });
    expect(router.createUrlTree).toHaveBeenCalledWith(["/chat"]);
  });

  it("redirects a board route when only a board prefix plugin is enabled", async () => {
    const { result, router } = runGuard(["harness-board"], async () => [
      plugin("@decaf-ts/harness-board-github", true),
      plugin("@decaf-ts/harness-board-jira", true),
    ]);

    await expect(result).resolves.toEqual({ tree: ["/chat"] });
    expect(router.createUrlTree).toHaveBeenCalledWith(["/chat"]);
  });

  it("redirects to /chat when none of the required plugins are enabled", async () => {
    const { result } = runGuard(
      ["harness-studio-agents", "harness-studio-workflows"],
      async () => [
        plugin("@decaf-ts/harness-studio-agents", false),
        plugin("@decaf-ts/harness-files", true),
      ],
    );

    await expect(result).resolves.toEqual({ tree: ["/chat"] });
  });

  it("does not count an enabled plugin that failed to load", async () => {
    const { result, router } = runGuard(["harness-board"], async () => [
      plugin("@decaf-ts/harness-board", true, "manifest invalid"),
    ]);

    await expect(result).resolves.toEqual({ tree: ["/chat"] });
    expect(router.createUrlTree).toHaveBeenCalledWith(["/chat"]);
  });

  it("fails closed to /chat when the plugin list request rejects", async () => {
    const { result, router } = runGuard(["harness-integrations"], async () => {
      throw new Error("network down");
    });

    await expect(result).resolves.toEqual({ tree: ["/chat"] });
    expect(router.createUrlTree).toHaveBeenCalledWith(["/chat"]);
  });
});

describe("plugin route table wiring", () => {
  function route(path: string) {
    return routes.find((entry) => entry.path === path);
  }

  it("gates every Phase-2 plugin-contributed screen", () => {
    for (const path of [
      "board",
      "board/:taskId",
      "graph",
      "studio",
      "providers",
      "runners",
      "usage",
      "integrations",
      "evals",
      "extensions",
      "extensions/:extensionId",
      "creator",
      "inbox",
      "audit",
      "terminal",
    ]) {
      expect({ path, guarded: route(path)?.canActivate?.length ?? 0 }).toEqual({
        path,
        guarded: 1,
      });
    }
  });

  it("leaves core chat and plugin-management routes ungated", () => {
    for (const path of ["chat", "chat/:sessionId", "settings", "plugins"]) {
      expect(route(path)?.canActivate).toBeUndefined();
    }
  });

  it("redirects unknown paths to /chat", () => {
    expect(route("**")).toMatchObject({ redirectTo: "chat" });
  });
});
