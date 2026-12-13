// SAA-3699 verification — chat slash palette (P9-S, SAA-3629).
//
// The page is a decorated Angular component with separate templateUrl files, and
// the harness Jest runner has no ngtsc/JIT template transform. The slash-palette
// behaviour lives entirely in the component class, so it is exercised by running
// the real methods on a real `ChatPage` prototype instance with its injectable
// collaborators and signals supplied directly. The rendered wiring (stable test
// ids, the no-plugins note, both composer modes) is pinned from the real
// template/source in the second describe block.
import "@angular/compiler";
import { computed, signal } from "@angular/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { HarnessCommandDescriptor } from "../../../../src/client/app/services/harness-api.client";

const HARNESS_ROOT = join(__dirname, "../../../..");

// `@decaf-ts/for-angular`'s root barrel marks the rendering engine on `window`
// at import time; the node Jest environment has none. Provide the smallest
// browser global the component modules touch before requiring the page.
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
if (!globalRecord["KeyboardEvent"]) {
  class FakeKeyboardEvent {
    defaultPrevented = false;
    constructor(
      public type: string,
      public init: { key?: string; shiftKey?: boolean } = {},
    ) {}
    get key(): string {
      return this.init.key ?? "";
    }
    get shiftKey(): boolean {
      return this.init.shiftKey ?? false;
    }
    preventDefault(): void {
      this.defaultPrevented = true;
    }
    stopPropagation(): void {
      this.defaultPrevented = true;
    }
  }
  globalRecord["KeyboardEvent"] = FakeKeyboardEvent;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ChatPage } = require("../../../../src/client/app/pages/chat/chat.page") as {
  ChatPage: typeof import("../../../../src/client/app/pages/chat/chat.page").ChatPage;
};

interface FakeChat {
  draft: () => string;
  onDraftInput: jest.Mock;
  cancel: jest.Mock;
}

function command(
  overrides: Partial<HarnessCommandDescriptor> & { id: string },
): HarnessCommandDescriptor {
  return {
    pluginId: "dummy",
    label: overrides.id,
    title: overrides.id,
    enabled: true,
    available: true,
    ...overrides,
  };
}

interface CreatePageOptions {
  listCommands?: () => Promise<HarnessCommandDescriptor[]>;
  dispatchCommand?: (
    id: string,
    body: { sessionId?: string; args?: string },
  ) => Promise<{
    commandId: string;
    pluginId?: string;
    result: unknown;
    durationMs: number;
    sessionId?: string;
  }>;
  sessionId?: string | null;
  draft?: string;
  palette?: {
    move: (delta: number) => void;
    selectActive: () => void;
    filtered: () => unknown[];
  } | null;
}

function createPage(options: CreatePageOptions = {}) {
  const api = {
    listCommands: jest.fn(
      options.listCommands ?? (async () => [] as HarnessCommandDescriptor[]),
    ),
    dispatchCommand: jest.fn(
      options.dispatchCommand ??
        (async (id: string) => ({
          commandId: id,
          pluginId: "dummy",
          result: { ok: true },
          durationMs: 1,
        })),
    ),
  };
  const chat: FakeChat = {
    draft: () => options.draft ?? "",
    onDraftInput: jest.fn(),
    cancel: jest.fn(),
  };
  const log = { error: jest.fn() };
  const router = { navigate: jest.fn(async () => true) };

  const page = Object.create(ChatPage.prototype) as ChatPage & {
    api: typeof api;
    chat: () => FakeChat;
    log: typeof log;
    router: typeof router;
  };
  // Field initializers live in the constructor; assign the signals the slash
  // methods read so the real class methods run against real reactive state.
  const slashCommands = signal([
    { name: "help", description: "Show commands", builtin: true },
    { name: "settings", description: "Open settings", builtin: true },
  ]);
  const slashQuery = signal<string | null>(null);
  const slashPalette = signal(options.palette ?? null);
  page.api = api;
  page.chat = () => chat;
  page.log = log;
  page.router = router;
  page.sessionId = signal(
    options.sessionId === undefined ? "session-1" : options.sessionId,
  );
  page.slashCommands = slashCommands;
  page.slashQuery = slashQuery;
  page.slashPalette = slashPalette as never;
  page.commandResults = signal([]);
  page.commandBusy = signal(false);
  page.commandError = signal(null);
  (page as unknown as { slashOpen: unknown }).slashOpen = computed(
    () => slashQuery() !== null && slashCommands().length > 0,
  );
  (page as unknown as { pluginCommandCount: unknown }).pluginCommandCount =
    computed(() => slashCommands().filter((entry) => !entry.builtin).length);

  return { page, api, chat, router, log, slashCommands };
}

function loadCommands(page: ChatPage): Promise<void> {
  return (
    page as unknown as { loadCommands(): Promise<void> }
  ).loadCommands();
}

function pressKey(
  page: ChatPage,
  key: string,
  shiftKey = false,
): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  page.onComposerKeydown(event);
  return event;
}

describe("ChatPage slash catalog", () => {
  it("appends only enabled and available plugin commands after the built-ins", async () => {
    const { page, api } = createPage({
      listCommands: async () => [
        command({
          id: "dummy.echo",
          label: "Dummy Echo",
          title: "Dummy Echo",
          description: "Echo the trailing arguments back from the dummy plugin.",
        }),
        command({ id: "disabled.cmd", enabled: false }),
        command({ id: "unavailable.cmd", available: false }),
      ],
    });

    await loadCommands(page);

    expect(api.listCommands).toHaveBeenCalledTimes(1);
    const names = page.slashCommands().map((entry) => entry.name);
    expect(names.slice(0, 9)).toEqual([
      "help",
      "clear",
      "new",
      "compact",
      "model",
      "permissions",
      "settings",
      "skills",
      "stop",
    ]);
    expect(names[names.length - 1]).toBe("dummy.echo");
    expect(names).not.toContain("disabled.cmd");
    expect(names).not.toContain("unavailable.cmd");
    const echo = page.slashCommands().find(
      (entry) => entry.id === "dummy.echo",
    );
    expect(echo).toMatchObject({
      name: "dummy.echo",
      pluginId: "dummy",
      description: "Echo the trailing arguments back from the dummy plugin.",
    });
    expect(page.slashCommands().some((entry) => entry.name === "disabled.cmd")).toBe(
      false,
    );
    expect(
      page.slashCommands().some((entry) => entry.name === "unavailable.cmd"),
    ).toBe(false);
    expect(page.pluginCommandCount()).toBe(1);
  });

  it("keeps the built-ins when the catalog request fails", async () => {
    const { page, log } = createPage({
      listCommands: async () => {
        throw new Error("catalog-down");
      },
    });

    await loadCommands(page);

    const names = page.slashCommands().map((entry) => entry.name);
    expect(names).toEqual([
      "help",
      "clear",
      "new",
      "compact",
      "model",
      "permissions",
      "settings",
      "skills",
      "stop",
    ]);
    expect(page.pluginCommandCount()).toBe(0);
    expect(log.error).toHaveBeenCalledTimes(1);
  });

  it("reports an empty plugin catalog while the palette still offers built-ins", async () => {
    const { page } = createPage({ listCommands: async () => [] });

    await loadCommands(page);
    page.onSlashQuery("/");

    expect(page.slashOpen()).toBe(true);
    expect(page.pluginCommandCount()).toBe(0);
  });
});

describe("ChatPage slash selection and dispatch", () => {
  it("runs a built-in command locally without a dispatch", () => {
    const { page, api, chat } = createPage();

    page.onSlashSelect({ name: "help", builtin: true });

    expect(api.dispatchCommand).not.toHaveBeenCalled();
    expect(chat.onDraftInput).toHaveBeenCalledWith("");
    expect(page.commandResults()).toHaveLength(1);
    expect(page.commandResults()[0]).toMatchObject({ name: "help", status: "ok" });
    expect(page.slashQuery()).toBeNull();
  });

  it("dispatches a plugin command with the active session and trailing args, then renders the result", async () => {
    const { page, api, chat } = createPage({
      draft: "/dummy.echo ping the harness",
      dispatchCommand: async () => ({
        commandId: "dummy.echo",
        pluginId: "dummy",
        result: { echo: "ping the harness", plugin: "dummy" },
        durationMs: 3,
        sessionId: "session-1",
      }),
    });

    page.onSlashSelect({
      name: "dummy.echo",
      id: "dummy.echo",
      pluginId: "dummy",
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(api.dispatchCommand).toHaveBeenCalledWith("dummy.echo", {
      sessionId: "session-1",
      args: "ping the harness",
    });
    expect(chat.onDraftInput).toHaveBeenCalledWith("");
    const [result] = page.commandResults();
    expect(result).toMatchObject({ name: "dummy.echo", pluginId: "dummy", status: "ok" });
    expect(JSON.parse(result.result)).toEqual({
      echo: "ping the harness",
      plugin: "dummy",
    });
    expect(page.commandError()).toBeNull();
    expect(page.commandBusy()).toBe(false);
  });

  it("omits the args key when the draft has no trailing text", async () => {
    const { page, api } = createPage({
      draft: "/dummy.echo",
      sessionId: null,
    });

    page.onSlashSelect({ name: "dummy.echo", id: "dummy.echo" });
    await Promise.resolve();
    await Promise.resolve();

    expect(api.dispatchCommand).toHaveBeenCalledWith("dummy.echo", {});
  });

  it("renders a dispatch error through chat-command-error state", async () => {
    const { page } = createPage({
      draft: "/dummy.echo boom",
      dispatchCommand: async () => {
        throw new Error("dummy.echo failed");
      },
    });

    page.onSlashSelect({ name: "dummy.echo", id: "dummy.echo" });
    await Promise.resolve();
    await Promise.resolve();

    expect(page.commandError()).toBe("dummy.echo failed");
    expect(page.commandResults()).toHaveLength(1);
    expect(page.commandResults()[0]).toMatchObject({
      name: "dummy.echo",
      status: "error",
      result: "dummy.echo failed",
    });
    expect(page.commandBusy()).toBe(false);
  });
});

describe("ChatPage composer key forwarding", () => {
  it("moves the palette highlight with the arrow keys in the capture phase", () => {
    const palette = {
      move: jest.fn(),
      selectActive: jest.fn(),
      filtered: () => [{}],
    };
    const { page } = createPage({ palette });
    page.onSlashQuery("/");

    const down = pressKey(page, "ArrowDown");
    const up = pressKey(page, "ArrowUp");

    expect(palette.move).toHaveBeenNthCalledWith(1, 1);
    expect(palette.move).toHaveBeenNthCalledWith(2, -1);
    expect(down.defaultPrevented).toBe(true);
    expect(up.defaultPrevented).toBe(true);
  });

  it("selects the highlighted command on Enter and ignores Shift+Enter", () => {
    const palette = {
      move: jest.fn(),
      selectActive: jest.fn(),
      filtered: () => [{}],
    };
    const { page } = createPage({ palette });
    page.onSlashQuery("/");

    const shiftEnter = pressKey(page, "Enter", true);
    expect(shiftEnter.defaultPrevented).toBe(false);
    expect(palette.selectActive).not.toHaveBeenCalled();

    const enter = pressKey(page, "Enter");
    expect(enter.defaultPrevented).toBe(true);
    expect(palette.selectActive).toHaveBeenCalledTimes(1);
  });

  it("closes the palette on Escape and on Enter with no matches", () => {
    const palette = {
      move: jest.fn(),
      selectActive: jest.fn(),
      filtered: () => [] as unknown[],
    };
    const { page } = createPage({ palette });

    page.onSlashQuery("/nomatch");
    pressKey(page, "Enter");
    expect(page.slashQuery()).toBeNull();

    page.onSlashQuery("/");
    const escape = pressKey(page, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(page.slashQuery()).toBeNull();

    page.onSlashQuery("/");
    page.closeSlash();
    expect(page.slashQuery()).toBeNull();
  });

  it("does nothing while the palette is closed", () => {
    const palette = {
      move: jest.fn(),
      selectActive: jest.fn(),
      filtered: () => [{}],
    };
    const { page } = createPage({ palette });

    const event = pressKey(page, "ArrowDown");

    expect(event.defaultPrevented).toBe(false);
    expect(palette.move).not.toHaveBeenCalled();
  });
});

describe("ChatPage slash palette template contract", () => {
  const html = readFileSync(
    join(HARNESS_ROOT, "src/client/app/pages/chat/chat.page.html"),
    "utf8",
  ).replace(/\s+/g, " ");
  const source = readFileSync(
    join(HARNESS_ROOT, "src/client/app/pages/chat/chat.page.ts"),
    "utf8",
  ).replace(/\s+/g, " ");

  it("renders the palette, stable command test ids, and the empty plugin note", () => {
    expect(html).toContain('data-testid="chat-slash-palette"');
    expect(html).toContain("[commands]=\"slashCommands()\"");
    expect(html).toContain('(select)="onSlashSelect($event)"');
    expect(html).toContain('data-testid="chat-slash-no-plugins"');
    expect(html).toContain('data-testid="chat-command-results"');
    expect(html).toContain("[attr.data-testid]=\"'chat-command-result-' + result.name\"");
    expect(html).toContain('data-testid="chat-command-error"');
  });

  it("wires key forwarding through a native capture listener, not dead Angular bindings", () => {
    expect(html).toContain("(slashQuery)=\"onSlashQuery($event)\"");
    // `(keydown.capture)` resolves "capture" as a key name through
    // KeyEventsPlugin, so it never fires for real keys; SAA-3709 removed it.
    expect(html).not.toContain("keydown.capture");
    expect(html).not.toContain("onComposerKeydown($event)");
    // The constructor registers the capture-phase listener on the page host so
    // Arrow/Enter/Escape reach the palette before the textarea handles them.
    expect(source).toContain('renderer.listen( host.nativeElement, "keydown"');
    expect(source).toContain("onComposerKeydown(event)");
    expect(source).toContain("{ capture: true }");
    expect(html).toContain("<ngx-decaf-at-file-composer");
    expect(html).toContain("<ngx-decaf-dsw-composer-shell");
  });
});
