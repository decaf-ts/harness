import "@angular/compiler";
import { signal } from "@angular/core";

const globalRecord = globalThis as unknown as Record<string, unknown>;
if (!globalRecord["window"]) globalRecord["window"] = globalThis;
if (!(globalThis as unknown as { location?: unknown }).location) {
  globalRecord["location"] = {
    href: "http://localhost/",
    origin: "http://localhost",
    protocol: "http:",
    host: "localhost",
    hostname: "localhost",
    pathname: "/",
    search: "",
    hash: "",
  };
}
if (!globalRecord["document"]) {
  globalRecord["document"] = {
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    documentElement: { style: {} },
    createElement: () => ({ style: {}, setAttribute: () => undefined }),
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ChatPage } = require("../../../../src/client/app/pages/chat/chat.page") as {
  ChatPage: typeof import("../../../../src/client/app/pages/chat/chat.page").ChatPage;
};

interface StoredSession {
  sessionId: string;
  title?: string;
  status?: string;
  provider?: string;
  model?: string;
  projectId?: string;
  workspaceId?: string;
}

interface CreatePageOptions {
  query?: Record<string, string | null>;
  sessions?: StoredSession[];
  history?: Record<string, unknown[]>;
  defaultProvider?: { provider: string; model: string } | null;
  customProviders?: Array<Record<string, unknown>>;
  storage?: Map<string, string>;
}

class MemoryStorage {
  readonly values = new Map<string, string>();
  getItem(key: string): string | null {
    return this.values.has(key) ? (this.values.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.values.set(key, String(value));
  }
  removeItem(key: string): void {
    this.values.delete(key);
  }
  clear(): void {
    this.values.clear();
  }
}

function createPage(options: CreatePageOptions = {}) {
  const storage = new MemoryStorage();
  for (const [key, value] of options.storage ?? []) storage.setItem(key, value);
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });

  const sessions = options.sessions ?? [];
  const histories = options.history ?? {};
  const created: Array<Record<string, any>> = [];
  const api = {
    isPluginEnabled: jest.fn(async () => true),
    providerDefault: jest.fn(async () => options.defaultProvider ?? null),
    listCustomProviders: jest.fn(
      async () => options.customProviders ?? [],
    ),
    listSessions: jest.fn(async () => sessions),
    history: jest.fn(async (sessionId: string) => histories[sessionId] ?? []),
    createSession: jest.fn(async (input: Record<string, any>) => {
      created.push(input);
      return {
        sessionId: `created-${created.length}`,
        title: input.title ?? "New conversation",
        provider: input.provider,
        model: input.model,
        projectId: input.projectId,
        workspaceId: input.workspaceId,
        status: "active",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      };
    }),
    ensureSession: jest.fn(async (sessionId: string, title?: string) => {
      const known = sessions.find((session) => session.sessionId === sessionId);
      if (known) return known;
      const workspaceId = sessionId.startsWith("ws-") ? "ws-1" : undefined;
      return {
        sessionId,
        title: title ?? "New conversation",
        provider: "pdm.ai",
        model: "pdm-model",
        ...(workspaceId ? { workspaceId } : {}),
      };
    }),
  };
  const router = { navigate: jest.fn(async () => true) };
  const log = { debug: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const route = {
    snapshot: {
      queryParamMap: {
        get: (key: string) => options.query?.[key] ?? null,
      },
    },
  };

  const page = Object.create(ChatPage.prototype) as any;
  page.api = api;
  page.router = router;
  page.log = log;
  page.route = route;
  page.sessionId = signal<string | null>(null);
  page.sessionTitle = signal("");
  page.sessionProvider = signal("");
  page.sessionModel = signal("");
  page.sessionScope = signal("none");
  page.sessionProjectId = signal("");
  page.sessionWorkspaceId = signal("");
  page.sidebarOpen = signal(false);
  page.providerConfigured = signal<string | null>(null);

  return { page, api, router, log, storage, created };
}

async function flush(turns = 8): Promise<void> {
  for (let index = 0; index < turns; index += 1) {
    await Promise.resolve();
  }
}

describe("ChatPage /chat draft reuse (N9)", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>)["localStorage"];
  });

  it("reuses an empty draft session instead of creating a new row", async () => {
    const { page, api, router, created } = createPage({
      defaultProvider: { provider: "pdm.ai", model: "pdm-model" },
      sessions: [
        {
          sessionId: "draft-1",
          title: "New conversation",
          status: "active",
          provider: "pdm.ai",
          model: "pdm-model",
        },
      ],
      history: { "draft-1": [] },
    });

    await (page as any).createSession();
    await (page as any).createSession();
    await flush();

    expect(api.createSession).not.toHaveBeenCalled();
    expect(created).toHaveLength(0);
    expect(router.navigate).toHaveBeenCalledWith(
      ["/chat", "draft-1"],
      { replaceUrl: true },
    );
    expect(router.navigate).toHaveBeenCalledTimes(2);
  });

  it("creates a new session once the empty draft has events", async () => {
    const { page, api, router } = createPage({
      defaultProvider: { provider: "pdm.ai", model: "pdm-model" },
      sessions: [
        {
          sessionId: "draft-1",
          title: "New conversation",
          status: "active",
          provider: "pdm.ai",
          model: "pdm-model",
        },
      ],
      history: {
        "draft-1": [{ type: "user/message", payload: { content: "hello" } }],
      },
    });

    await (page as any).createSession();

    expect(api.createSession).toHaveBeenCalledTimes(1);
    expect(api.createSession).toHaveBeenCalledWith({
      title: "New conversation",
      provider: "pdm.ai",
      model: "pdm-model",
    });
    expect(router.navigate).toHaveBeenCalledWith(
      ["/chat", "created-1"],
      { replaceUrl: true },
    );
  });

  it("isolates workspace-scoped draft reuse from general and other-workspace drafts", async () => {
    const sessions: StoredSession[] = [
      {
        sessionId: "draft-general",
        title: "New conversation",
        status: "active",
        provider: "pdm.ai",
        model: "pdm-model",
      },
      {
        sessionId: "draft-ws-2",
        title: "New conversation",
        status: "active",
        provider: "pdm.ai",
        model: "pdm-model",
        workspaceId: "ws-2",
      },
    ];

    const first = createPage({
      query: { workspaceId: "ws-1" },
      defaultProvider: { provider: "pdm.ai", model: "pdm-model" },
      sessions,
      history: {
        "draft-general": [],
        "draft-ws-2": [],
      },
    });
    await (first.page as any).createSession();
    expect(first.api.createSession).toHaveBeenCalledWith({
      title: "New conversation",
      provider: "pdm.ai",
      model: "pdm-model",
      workspaceId: "ws-1",
    });
    expect(first.router.navigate).toHaveBeenCalledWith(
      ["/chat", "created-1"],
      { replaceUrl: true },
    );

    const second = createPage({
      query: { workspaceId: "ws-2" },
      defaultProvider: { provider: "pdm.ai", model: "pdm-model" },
      sessions,
      history: {
        "draft-general": [],
        "draft-ws-2": [],
      },
    });
    await (second.page as any).createSession();
    expect(second.api.createSession).not.toHaveBeenCalled();
    expect(second.router.navigate).toHaveBeenCalledWith(
      ["/chat", "draft-ws-2"],
      { replaceUrl: true },
    );
  });

  it("routes unknown paths to /chat through the wildcard redirect", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { routes } = require("../../../../src/client/app/app.routes") as {
      routes: Array<{ path?: string; redirectTo?: string; pathMatch?: string }>;
    };
    const wildcard = routes.find((route) => route.path === "**");

    expect(wildcard).toBeDefined();
    expect(wildcard?.redirectTo).toBe("chat");
    expect(wildcard?.pathMatch).not.toBe("full");
    expect(routes.filter((route) => route.path === "**")).toHaveLength(1);
  });
});

describe("ChatPage explorer preference (N11)", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>)["localStorage"];
  });

  it("defaults workspace-scoped sessions open and general sessions closed", () => {
    const { page } = createPage();

    (page as any).applyExplorerPreference("ws-1");
    expect(page.sidebarOpen()).toBe(true);

    (page as any).applyExplorerPreference(null);
    expect(page.sidebarOpen()).toBe(false);
  });

  it("persists workspace and general preferences across reloads using localStorage keys", async () => {
    const first = createPage();
    first.page.sessionWorkspaceId.set("ws-1");
    (first.page as any).applyExplorerPreference("ws-1");
    expect(first.page.sidebarOpen()).toBe(true);
    first.page.toggleSidebar();
    expect(first.page.sidebarOpen()).toBe(false);
    expect(first.storage.getItem("harness.chat.explorer.workspace.ws-1")).toBe(
      "closed",
    );

    const reloadedWorkspace = createPage({
      storage: new Map([
        ["harness.chat.explorer.workspace.ws-1", "closed"],
      ]),
    });
    reloadedWorkspace.page.sessionWorkspaceId.set("ws-1");
    (reloadedWorkspace.page as any).applyExplorerPreference("ws-1");
    expect(reloadedWorkspace.page.sidebarOpen()).toBe(false);
    reloadedWorkspace.page.toggleSidebar();
    expect(reloadedWorkspace.page.sidebarOpen()).toBe(true);
    expect(
      reloadedWorkspace.storage.getItem("harness.chat.explorer.workspace.ws-1"),
    ).toBe("open");

    const general = createPage();
    general.page.sessionWorkspaceId.set("");
    (general.page as any).applyExplorerPreference(null);
    expect(general.page.sidebarOpen()).toBe(false);
    general.page.toggleSidebar();
    expect(general.page.sidebarOpen()).toBe(true);
    expect(general.storage.getItem("harness.chat.explorer.general")).toBe(
      "open",
    );

    const reloadedGeneral = createPage({
      storage: new Map([["harness.chat.explorer.general", "open"]]),
    });
    reloadedGeneral.page.sessionWorkspaceId.set("");
    (reloadedGeneral.page as any).applyExplorerPreference(null);
    expect(reloadedGeneral.page.sidebarOpen()).toBe(true);
    reloadedGeneral.page.closeSidebar();
    expect(reloadedGeneral.page.sidebarOpen()).toBe(false);
    expect(reloadedGeneral.storage.getItem("harness.chat.explorer.general")).toBe(
      "closed",
    );
  });

  it("re-applies the remembered preference when a workspace session loads", async () => {
    const { page } = createPage({
      storage: new Map([
        ["harness.chat.explorer.workspace.ws-1", "closed"],
      ]),
    });

    await (page as any).loadSession("ws-session-1");

    expect(page.sessionScope()).toBe("workspace");
    expect(page.sessionWorkspaceId()).toBe("ws-1");
    expect(page.sidebarOpen()).toBe(false);
  });
});
