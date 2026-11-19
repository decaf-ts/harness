// Shared deterministic harness REST fixture for the files/plugin UI e2e specs.
//
// The fixture host in `harness-fixture-server.mjs` serves the built Angular
// client on one origin. These specs point the client at a *path-prefixed*
// harness API base (`/harness-api`) and intercept every request under it with
// `page.route`, so the specs stay hermetic and also prove that root-relative
// `/files` requests go through `harnessApiBaseInterceptor` rather than the
// static host root.

import type { Page, Route } from "@playwright/test";

export const FIXTURE_ORIGIN = `http://127.0.0.1:${process.env["HARNESS_FIXTURE_PORT"] ?? 4280}`;
export const HARNESS_API_BASE = `${FIXTURE_ORIGIN}/harness-api`;
const API_PATH_PREFIX = "/harness-api";

export const FILES_SETTINGS = {
  enabled: true,
  ignoreFiles: [
    "Thumbs.db",
    { kind: "regex", pattern: "^test-", caseSensitive: false },
  ],
  ignoreFilesConfigured: true,
  workspaceIgnoreFiles: [{ workspace: "/workspace", ignoreFiles: ["tmp"] }],
  ignorePastedMentions: false,
};

export const FILES_SEARCH = {
  files: [
    { path: "/workspace/src/app.ts", relative: "src/app.ts", kind: "file" },
    { path: "/workspace/src/client", relative: "src/client", kind: "dir" },
    { path: "/workspace/README.md", relative: "README.md", kind: "file" },
  ],
  truncated: false,
};

export const WORKFLOW_SETTINGS = {
  potetoDefault: true,
  budget: "500k",
  updatedAt: 1_730_000_000_000,
};

export const PLUGINS = [
  {
    name: "files",
    version: "0.1.0",
    directory: "/plugins/files",
    bundles: ["base", "web-app"],
    enabled: true,
  },
  {
    name: "workflow",
    version: "0.1.0",
    directory: "/plugins/workflow",
    bundles: ["base"],
    enabled: true,
  },
];

export interface HarnessApiMock {
  /** Every request URL sent to the harness API base, in order. */
  readonly requests: URL[];
  /** Requests whose path starts with `/files`. */
  fileRequests(): URL[];
}

export interface HarnessApiMockOptions {
  /** `null` answers `GET /files/settings` with 404 (plugin not mounted). */
  filesSettings?: Record<string, unknown> | null;
  /** `null` answers `GET /workflow/settings` with 404. */
  workflowSettings?: Record<string, unknown> | null;
  filesSearch?: Record<string, unknown> | null;
  /** Delay applied to `GET /files/search` so the loading state is observable. */
  searchDelayMs?: number;
}

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

/**
 * Install the deterministic harness API fixture on one page.
 *
 * Call before `page.goto`. It also injects `HARNESS_API_BASE_URL` so both the
 * app client and the interceptor resolve the path-prefixed base.
 */
export async function mockHarnessApi(
  page: Page,
  options: HarnessApiMockOptions = {},
): Promise<HarnessApiMock> {
  const requests: URL[] = [];
  const filesSettings =
    options.filesSettings === undefined ? FILES_SETTINGS : options.filesSettings;
  const workflowSettings =
    options.workflowSettings === undefined ? WORKFLOW_SETTINGS : options.workflowSettings;
  const filesSearch =
    options.filesSearch === undefined ? FILES_SEARCH : options.filesSearch;

  await page.addInitScript((base) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = base;
  }, HARNESS_API_BASE);

  await page.route("**/harness-api/**", async (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    const path = url.pathname.slice(API_PATH_PREFIX.length);
    const method = route.request().method();

    if (path === "/files/settings" && method === "GET") {
      return filesSettings === null
        ? json(route, 404, { message: "Files plugin is not mounted" })
        : json(route, 200, filesSettings);
    }

    if (path === "/files/search" && method === "GET") {
      if (filesSearch === null) return json(route, 500, { message: "index unavailable" });
      if (options.searchDelayMs) {
        await new Promise((resolve) => setTimeout(resolve, options.searchDelayMs));
      }
      return json(route, 200, filesSearch);
    }

    if (path === "/workflow/settings" && method === "GET") {
      return workflowSettings === null
        ? json(route, 404, { message: "Workflow plugin is not mounted" })
        : json(route, 200, workflowSettings);
    }

    if (path === "/plugins" && method === "GET") return json(route, 200, PLUGINS);

    if (path === "/sessions" && method === "GET") return json(route, 200, []);

    if (path === "/skills" && method === "GET") return json(route, 200, []);

    if (path === "/sessions" && method === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      return json(route, 201, sessionRow(String(body["sessionId"] ?? "at-file-fixture")));
    }

    if (path.startsWith("/sessions/") && path.endsWith("/events")) {
      return json(route, 200, []);
    }

    if (path.startsWith("/sessions/") && method === "GET") {
      return json(route, 200, sessionRow(decodeURIComponent(path.slice("/sessions/".length))));
    }

    if (path.startsWith("/sessions/") && path.endsWith("/messages")) {
      return json(route, 201, { accepted: true });
    }

    if (path === "/settings") {
      return json(route, 200, {
        id: "harness-settings",
        values: { model: "deepseek-chat", guard: "ask", theme: "system", language: "en" },
        updatedAt: new Date().toISOString(),
      });
    }

    if (path === "/events/stream") {
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: "",
      });
    }

    return json(route, 200, {});
  });

  return {
    requests,
    fileRequests: () =>
      requests.filter(
        (url) => url.pathname === `${API_PATH_PREFIX}/files` ||
          url.pathname.startsWith(`${API_PATH_PREFIX}/files/`),
      ),
  };
}

export function sessionRow(sessionId: string): Record<string, unknown> {
  return {
    sessionId,
    title: "Fixture conversation",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    model: "deepseek-chat",
    status: "idle",
  };
}
