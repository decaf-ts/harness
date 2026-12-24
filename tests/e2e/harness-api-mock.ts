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

// --- with-ai creator fixture ------------------------------------------------
//
// The real loader identifies a plugin by `package.json#name`, so the creator
// plugin's mocked name must be the exact package name. The plugins page renders
// the creator card whenever an installed plugin name contains `harness-creator`
// and always lists at least one other plugin alongside it here.

export const CREATOR_PLUGIN_NAME = "@decaf-ts/harness-creator";

export const CREATOR_PLUGINS = [
  {
    name: CREATOR_PLUGIN_NAME,
    version: "0.1.0",
    directory: "/plugins/creator",
    bundles: ["base"],
    enabled: true,
  },
  {
    name: "files",
    version: "0.1.0",
    directory: "/plugins/files",
    bundles: ["base", "web-app"],
    enabled: true,
  },
];

/** A key the mocked `/creator/unlock` accepts. Any other key is `WRONG_KEY`. */
export const CREATOR_VALID_KEY = "with-ai-test-key";

/** Skill catalog returned while the with-ai creator is locked. */
export const CREATOR_LOCKED_SKILLS = [
  {
    name: "changelog",
    description: "Keep release notes and changelog entries aligned with merged work.",
    source: "project",
    path: ".harness/skills/changelog/SKILL.md",
  },
];

/** Skill catalog returned after a successful runtime unlock. */
export const CREATOR_UNLOCKED_SKILLS = [
  {
    name: "creator-mode",
    description: "Drive the with-ai creator workflow end to end.",
    source: "creator",
    path: ".harness/skills/creator-mode/SKILL.md",
  },
  {
    name: "harness-provider",
    description: "Configure the with-ai model provider for the harness.",
    source: "creator",
  },
];

/** Deterministic `GET /creator/status` body while locked. */
export const CREATOR_LOCKED_STATUS = {
  unlocked: false,
  provider: null,
  skills: 0,
  revision: 3,
  source: null,
};

/** Deterministic `GET /creator/status` body after a runtime unlock. */
export const CREATOR_UNLOCKED_STATUS = {
  unlocked: true,
  provider: "with-ai",
  skills: CREATOR_UNLOCKED_SKILLS.length,
  revision: 4,
  source: "ui",
};

/** One intercepted harness API request, including its parsed JSON body. */
export interface HarnessApiCall {
  readonly method: string;
  readonly url: URL;
  readonly body: unknown;
}

export interface HarnessApiMock {
  /** Every request URL sent to the harness API base, in order. */
  readonly requests: URL[];
  /** Every intercepted request in order, with method and parsed body. */
  readonly calls: HarnessApiCall[];
  /** Requests whose path starts with `/files`. */
  fileRequests(): URL[];
  /** Requests whose path starts with `/creator`. */
  creatorCalls(): HarnessApiCall[];
  /** `POST /creator/unlock` calls. */
  creatorUnlockCalls(): HarnessApiCall[];
  /** `POST /creator/lock` calls. */
  creatorLockCalls(): HarnessApiCall[];
  /** `GET /skills` calls. */
  skillsRequests(): HarnessApiCall[];
}

export interface HarnessApiMockOptions {
  /** `null` answers `GET /files/settings` with 404 (plugin not mounted). */
  filesSettings?: Record<string, unknown> | null;
  /** `null` answers `GET /workflow/settings` with 404. */
  workflowSettings?: Record<string, unknown> | null;
  filesSearch?: Record<string, unknown> | null;
  /** Delay applied to `GET /files/search` so the loading state is observable. */
  searchDelayMs?: number;
  /** Overrides the installed plugin list (default {@link PLUGINS}). */
  plugins?: Array<Record<string, unknown>>;
  /**
   * `GET /workspaces` rows. When omitted the route falls through to the
   * generic `{}` answer, which the workspace page reads as an empty list.
   */
  workspaces?: Array<Record<string, unknown>>;
  /**
   * `GET /creator/status` result. `null` answers with 404 so the page shows its
   * unavailable state; an object is merged over {@link CREATOR_LOCKED_STATUS}.
   */
  creatorStatus?: Record<string, unknown> | null;
  /** Key accepted by `POST /creator/unlock` (default {@link CREATOR_VALID_KEY}). */
  creatorValidKey?: string;
  /** Status body returned by a successful unlock (over the unlocked default). */
  creatorUnlockedStatus?: Record<string, unknown>;
  /**
   * `GET /creator/requests` rows (defaults to an empty array so the usage
   * creator-mode panel renders its honest empty state).
   */
  creatorRequests?: Array<Record<string, unknown>>;
  /** `GET /skills` catalog while locked (defaults to `[]`). */
  skills?: Array<Record<string, unknown>>;
  /** `GET /skills` catalog after unlock (defaults to {@link skills}). */
  unlockedSkills?: Array<Record<string, unknown>>;
  /**
   * `GET /commands` slash-command descriptors. When omitted the fixture derives
   * one runnable command per enabled plugin so an enabled plugin's command is
   * present and a disabled plugin's command is absent; `null` answers `[]`.
   */
  commands?: Array<Record<string, unknown>> | null;
}

/**
 * Derives the stable plugin id the harness uses for a mocked plugin row.
 * @param plugin the mocked plugin row.
 * @returns the explicit `id`, or the package-name tail without `harness-`.
 */
function mockPluginId(plugin: Record<string, unknown>): string {
  const explicit = plugin["id"];
  if (typeof explicit === "string" && explicit.trim().length) {
    return explicit.trim();
  }
  const name = String(plugin["name"] ?? "");
  const tail = name.includes("/") ? name.slice(name.lastIndexOf("/") + 1) : name;
  return tail.replace(/^harness-/, "");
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
  const calls: HarnessApiCall[] = [];
  const filesSettings =
    options.filesSettings === undefined ? FILES_SETTINGS : options.filesSettings;
  const workflowSettings =
    options.workflowSettings === undefined ? WORKFLOW_SETTINGS : options.workflowSettings;
  const filesSearch =
    options.filesSearch === undefined ? FILES_SEARCH : options.filesSearch;

  const plugins: Array<Record<string, unknown>> = (options.plugins ?? PLUGINS).map(
    (plugin) => ({
      ...plugin,
      bundles: [...((plugin["bundles"] as unknown[]) ?? [])],
    }),
  );

  const skills = options.skills ?? [];
  const unlockedSkills = options.unlockedSkills ?? skills;
  const validKey = options.creatorValidKey ?? CREATOR_VALID_KEY;
  const creatorAvailable = options.creatorStatus !== null;
  let creatorStatus: Record<string, unknown> | null = creatorAvailable
    ? { ...CREATOR_LOCKED_STATUS, ...(options.creatorStatus ?? {}) }
    : null;
  const commandOverride = options.commands;
  const commandDescriptors = (): Array<Record<string, unknown>> => {
    if (commandOverride === null) return [];
    if (commandOverride) return commandOverride.map((entry) => ({ ...entry }));
    return plugins
      .filter((plugin) => plugin["enabled"] !== false)
      .map((plugin) => {
        const pluginId = mockPluginId(plugin);
        return {
          id: `${pluginId}.command`,
          pluginId,
          label: `${pluginId} command`,
          title: `${pluginId} command`,
          description: `Fixture command contributed by ${pluginId}`,
          enabled: true,
          available: true,
        };
      });
  };

  await page.addInitScript((base) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = base;
  }, HARNESS_API_BASE);

  await page.route("**/harness-api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice(API_PATH_PREFIX.length);
    const method = route.request().method();

    let body: unknown;
    if (method !== "GET" && method !== "HEAD") {
      try {
        body = route.request().postDataJSON();
      } catch {
        body = route.request().postData();
      }
    }
    requests.push(url);
    calls.push({ method, url, body });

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

    if (path === "/workspaces" && method === "GET" && options.workspaces) {
      return json(route, 200, options.workspaces);
    }

    if (path === "/plugins" && method === "GET") return json(route, 200, plugins);

    if (path === "/plugins/ui-contributions" && method === "GET") {
      return json(route, 200, {
        catalogRevision: 0,
        panels: [],
        pages: [],
        flow: [],
        theme: [],
        locales: [],
        llmProviders: [],
      });
    }

    const pluginToggle = /^\/plugins\/([^/]+)\/(enable|disable)$/.exec(path);
    if (pluginToggle && method === "POST") {
      const name = decodeURIComponent(pluginToggle[1]);
      const enabled = pluginToggle[2] === "enable";
      const plugin = plugins.find((entry) => entry["name"] === name);
      if (plugin) plugin["enabled"] = enabled;
      return json(route, 200, plugin ?? plugins[0] ?? {});
    }

    if (path === "/commands" && method === "GET") {
      return json(route, 200, commandDescriptors());
    }

    const commandDispatch = /^\/commands\/([^/]+)\/dispatch$/.exec(path);
    if (commandDispatch && method === "POST") {
      const id = decodeURIComponent(commandDispatch[1]);
      const known = commandDescriptors().find((entry) => entry["id"] === id);
      if (!known) {
        return json(route, 404, {
          code: "UnknownCommandError",
          message: `Command "${id}" is not registered`,
        });
      }
      return json(route, 200, {
        commandId: id,
        ...(known["pluginId"] ? { pluginId: known["pluginId"] } : {}),
        result: { echoed: id },
        durationMs: 0,
      });
    }

    if ((path === "/terminal/interactions" || path === "/interactions") && method === "GET") {
      return json(route, 200, []);
    }

    if (path === "/graph/validate" && method === "POST") {
      return json(route, 200, { hasCycle: false, cycle: [] });
    }

    if (path === "/graph" && method === "GET") {
      return json(route, 200, { nodes: [], edges: [], order: [] });
    }

    if (path === "/creator/status" && method === "GET") {
      return creatorStatus === null
        ? json(route, 404, { message: "Creator unlock service is not mounted" })
        : json(route, 200, creatorStatus);
    }

    if (path === "/creator/requests" && method === "GET") {
      return json(route, 200, options.creatorRequests ?? []);
    }

    if (path === "/creator/unlock" && method === "POST") {
      const supplied =
        body && typeof body === "object"
          ? (body as Record<string, unknown>)["key"]
          : undefined;
      if (typeof supplied === "string" && supplied === validKey) {
        creatorStatus = {
          ...CREATOR_UNLOCKED_STATUS,
          skills: unlockedSkills.length,
          revision: Number(creatorStatus?.["revision"] ?? CREATOR_LOCKED_STATUS.revision) + 1,
          ...(options.creatorUnlockedStatus ?? {}),
        };
        return json(route, 200, creatorStatus);
      }
      return json(route, 400, { code: "WRONG_KEY" });
    }

    if (path === "/creator/lock" && method === "POST") {
      creatorStatus = {
        ...CREATOR_LOCKED_STATUS,
        revision: Number(creatorStatus?.["revision"] ?? CREATOR_LOCKED_STATUS.revision) + 1,
      };
      return json(route, 200, creatorStatus);
    }

    if (path === "/sessions" && method === "GET") return json(route, 200, []);

    if (path === "/skills" && method === "GET") {
      return json(route, 200, creatorStatus?.["unlocked"] === true ? unlockedSkills : skills);
    }

    if (path === "/sessions" && method === "POST") {
      const requestBody =
        (body as Record<string, unknown> | undefined) ?? {};
      return json(
        route,
        201,
        sessionRow(String(requestBody["sessionId"] ?? "at-file-fixture")),
      );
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
    calls,
    fileRequests: () =>
      requests.filter(
        (url) => url.pathname === `${API_PATH_PREFIX}/files` ||
          url.pathname.startsWith(`${API_PATH_PREFIX}/files/`),
      ),
    creatorCalls: () =>
      calls.filter(
        (call) =>
          call.url.pathname === `${API_PATH_PREFIX}/creator` ||
          call.url.pathname.startsWith(`${API_PATH_PREFIX}/creator/`),
      ),
    creatorUnlockCalls: () =>
      calls.filter(
        (call) =>
          call.method === "POST" &&
          call.url.pathname === `${API_PATH_PREFIX}/creator/unlock`,
      ),
    creatorLockCalls: () =>
      calls.filter(
        (call) =>
          call.method === "POST" &&
          call.url.pathname === `${API_PATH_PREFIX}/creator/lock`,
      ),
    skillsRequests: () =>
      calls.filter(
        (call) =>
          call.method === "GET" &&
          call.url.pathname === `${API_PATH_PREFIX}/skills`,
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
