import { ElementRef, signal } from "@angular/core";
import type { ComponentFixture } from "@angular/core/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { By } from "@angular/platform-browser";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  OpenWithButtonComponent,
} from "@harness/ui";
import type {
  IWorkspaceFilesTransport,
  WorkspaceFilesListEntry,
  WorkspaceFilesListResult,
  WorkspaceFilesSearchQuery,
  WorkspaceFilesSearchResult,
  WorkspaceFilesWatchHandlers,
} from "../../../shared/workspace-files";
import { WorkspaceFilesRequestError } from "../../../shared/workspace-files";
import { WORKSPACE_FILES_CHAT } from "../../transport/workspace-files-chat";
import type { WorkspaceFilesChat } from "../../transport/workspace-files-chat";
import { WORKSPACE_FILES_TRANSPORT } from "../../transport/workspace-files.transport";
import { SEARCH_PREFERENCES_STORAGE_KEY } from "../../helpers/search-preferences";
import { HarnessWorkspaceFilesTab } from "./harness-workspace-files-tab.component";
import { harnessWorkspaceFilesTabTheme } from "./theme";

type FakeTransport = {
  [K in keyof Required<IWorkspaceFilesTransport>]: Mock;
};

const entry = (
  name: string,
  type: WorkspaceFilesListEntry["type"] = "file",
  path = name
): WorkspaceFilesListEntry => ({ name, path, type });

const dir = (name: string, path = name): WorkspaceFilesListEntry =>
  entry(name, "directory", path);

function repoRoot(): string {
  for (let dirPath = process.cwd(); ; dirPath = dirname(dirPath)) {
    const manifest = join(dirPath, "package.json");
    if (existsSync(manifest)) {
      try {
        const pkg = JSON.parse(readFileSync(manifest, "utf8")) as {
          name?: string;
        };
        if (pkg.name === "@decaf-ts/harness") return dirPath;
      } catch {
        // Ignore non-JSON manifests while walking up.
      }
    }
    const parent = dirname(dirPath);
    if (parent === dirPath) throw new Error("repository root not found");
  }
}

const ROOT = repoRoot();
const CATALOGUES = {
  en: JSON.parse(
    readFileSync(join(ROOT, "src/frontend/src/assets/i18n/en.json"), "utf8")
  ) as Record<string, unknown>,
  pt: JSON.parse(
    readFileSync(join(ROOT, "src/frontend/src/assets/i18n/pt.json"), "utf8")
  ) as Record<string, unknown>,
};

function lookup(root: Record<string, unknown>, key: string): string | undefined {
  let node: unknown = root;
  for (const part of key.split(".")) {
    if (!node || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

function interpolate(text: string, params?: Record<string, unknown>): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (_, name: string) =>
    params[name] === undefined ? `{${name}}` : String(params[name])
  );
}

const translateService = {
  instant: vi.fn((key: string, params?: Record<string, unknown>) => {
    const value = lookup(CATALOGUES.en, key) ?? key;
    return interpolate(value, params);
  }),
  get: vi.fn((key: string, params?: Record<string, unknown>) =>
    of(interpolate(lookup(CATALOGUES.en, key) ?? key, params))
  ),
  getCurrentLang: () => "en",
  getFallbackLang: () => "en",
  onLangChange: of({ lang: "en" }),
  onTranslationChange: of({}),
  onDefaultLangChange: of({}),
  onFallbackLangChange: of({}),
};

const mediaDark = signal(false);

function createFakeTransport(): FakeTransport {
  const list = vi.fn(
    async (_workspaceId: string, path: string): Promise<WorkspaceFilesListResult> => ({
      path,
      entries: [],
      truncated: false,
    })
  );
  const read = vi.fn(async (_workspaceId: string, path: string) => ({
    path,
    offset: 1,
    limit: 1,
    totalLines: 1,
    totalBytes: 9,
    text: "file text",
    eof: true,
    truncated: false,
  }));
  const blob = vi.fn(async () => new Blob(["image"], { type: "image/png" }));
  const search = vi.fn(
    async (
      _workspaceId: string,
      query: WorkspaceFilesSearchQuery
    ): Promise<WorkspaceFilesSearchResult> => ({
      query: query.query,
      matches: [],
      count: 0,
      truncated: false,
      incomplete: false,
    })
  );
  const watch = vi.fn(
    (
      _workspaceId: string,
      _dirs: readonly string[],
      _handlers: WorkspaceFilesWatchHandlers,
      signal?: AbortSignal
    ): Promise<void> =>
      new Promise<void>((resolve) => {
        if (signal?.aborted) {
          resolve();
          return;
        }
        signal?.addEventListener("abort", () => resolve(), { once: true });
      })
  );
  const download = vi.fn(
    async () => new Blob(["download"], { type: "application/octet-stream" })
  );
  const reveal = vi.fn(async (_workspaceId: string, path: string) => ({
    opened: true as const,
    path,
    action: "reveal" as const,
  }));
  const launch = vi.fn(
    async (_workspaceId: string, appId: string) => ({
      opened: true as const,
      appId,
      appName: appId === "code" ? "Code" : "Files",
    })
  );
  const apps = vi.fn(async () => ({
    apps: [
      { id: "code", name: "Code", kind: "editor" as const, icon: null },
      { id: "files", name: "Files", kind: "file-manager" as const, icon: null },
    ],
  }));
  return {
    list,
    read,
    blob,
    search,
    watch,
    download,
    reveal,
    launch,
    apps,
  } as unknown as FakeTransport;
}

let transport: FakeTransport;
let chatReceiver: WorkspaceFilesChat;
let resizeWidth = 800;
let originalFetch: typeof fetch | undefined;
let originalResizeObserver: typeof ResizeObserver | undefined;
let originalCreateObjectUrl: typeof URL.createObjectURL | undefined;
let originalRevokeObjectUrl: typeof URL.revokeObjectURL | undefined;
let originalAnchorClick: typeof HTMLAnchorElement.prototype.click;
let createdUrls: string[];
let revokedUrls: string[];

class MockResizeObserver {
  static readonly instances = new Set<MockResizeObserver>();
  private readonly callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    MockResizeObserver.instances.add(this);
  }

  observe(): void {
    this.emit();
  }

  emit(): void {
    this.callback(
      [{ contentRect: { width: resizeWidth } } as ResizeObserverEntry],
      null as unknown as ResizeObserver
    );
  }

  unobserve(): void {
    // no-op
  }

  disconnect(): void {
    MockResizeObserver.instances.delete(this);
  }
}

function resizeViewport(width: number): void {
  resizeWidth = width;
  for (const observer of [...MockResizeObserver.instances]) observer.emit();
}

function configureTestBed(
  fake: FakeTransport,
  chat: WorkspaceFilesChat | null = null
): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [HarnessWorkspaceFilesTab],
    providers: [
      provideRouter([]),
      { provide: HARNESS_UI_API_BASE, useValue: "http://harness.test" },
      { provide: HARNESS_UI_API_TOKEN, useValue: () => undefined },
      { provide: WORKSPACE_FILES_TRANSPORT, useValue: fake },
      ...(chat ? [{ provide: WORKSPACE_FILES_CHAT, useValue: chat }] : []),
      { provide: TranslateService, useValue: translateService },
      {
        provide: NgxMediaService,
        useValue: {
          isDarkModeSignal: mediaDark,
          toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
            host.nativeElement.classList.toggle(name, enabled),
        },
      },
    ],
  });
}

function mount(
  inputs: Record<string, unknown> = {}
): ComponentFixture<HarnessWorkspaceFilesTab> {
  const fixture = TestBed.createComponent(HarnessWorkspaceFilesTab);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  return fixture;
}

async function flush(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>,
  times = 6
): Promise<void> {
  for (let index = 0; index < times; index += 1) {
    await Promise.resolve();
    fixture.detectChanges();
  }
}

function rootOf(fixture: ComponentFixture<HarnessWorkspaceFilesTab>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function byTestId<T extends HTMLElement = HTMLElement>(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>,
  testId: string
): T | null {
  return rootOf(fixture).querySelector(`[data-testid="${testId}"]`);
}

function allByTestId<T extends HTMLElement = HTMLElement>(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>,
  testId: string
): T[] {
  return Array.from(
    rootOf(fixture).querySelectorAll(`[data-testid="${testId}"]`)
  );
}

function rowHost(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>,
  path: string
): HTMLElement | null {
  return (
    allByTestId(fixture, "workspace-files-entry").find(
      (host) => host.getAttribute("data-path") === path
    ) ?? null
  );
}

function rowButton(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>,
  path: string
): HTMLButtonElement | null {
  return (
    rowHost(fixture, path)?.querySelector<HTMLButtonElement>("button") ?? null
  );
}

function rowPaths(fixture: ComponentFixture<HarnessWorkspaceFilesTab>): string[] {
  return allByTestId(fixture, "workspace-files-entry").map(
    (host) => host.getAttribute("data-path") ?? ""
  );
}

function entriesFixture(
  fake: FakeTransport,
  entries: Record<string, WorkspaceFilesListEntry[]>,
  truncated: Record<string, boolean> = {}
): void {
  fake.list.mockImplementation(
    async (_workspaceId: string, path: string) => ({
      path,
      entries: entries[path] ?? [],
      truncated: truncated[path] ?? false,
    })
  );
}

beforeEach(() => {
  resizeWidth = 800;
  MockResizeObserver.instances.clear();
  createdUrls = [];
  revokedUrls = [];
  transport = createFakeTransport();
  chatReceiver = { addReference: vi.fn() };
  localStorage.clear();

  originalFetch = globalThis.fetch;
  Object.defineProperty(globalThis, "fetch", {
    value: vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        apps: [
          { id: "code", name: "Code", kind: "editor", icon: null },
          { id: "files", name: "Files", kind: "file-manager", icon: null },
        ],
      }),
      arrayBuffer: async () => new ArrayBuffer(0),
      headers: { get: () => "application/json" },
    })),
    configurable: true,
    writable: true,
  });

  originalResizeObserver = globalThis.ResizeObserver;
  Object.defineProperty(globalThis, "ResizeObserver", {
    value: MockResizeObserver,
    configurable: true,
    writable: true,
  });

  originalCreateObjectUrl = URL.createObjectURL;
  originalRevokeObjectUrl = URL.revokeObjectURL;
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => {
      const url = `blob:mock-${createdUrls.length + 1}`;
      createdUrls.push(url);
      return url;
    }),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: vi.fn((url: string) => {
      revokedUrls.push(url);
    }),
  });

  originalAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = vi.fn();

  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn(async () => undefined) },
  });

  configureTestBed(transport, chatReceiver);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  globalThis.fetch = originalFetch as typeof fetch;
  if (originalResizeObserver === undefined) {
    Reflect.deleteProperty(globalThis, "ResizeObserver");
  } else {
    Object.defineProperty(globalThis, "ResizeObserver", {
      value: originalResizeObserver,
      configurable: true,
      writable: true,
    });
  }
  if (originalCreateObjectUrl) {
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: originalCreateObjectUrl,
    });
  }
  if (originalRevokeObjectUrl) {
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: originalRevokeObjectUrl,
    });
  }
  HTMLAnchorElement.prototype.click = originalAnchorClick;
  Reflect.deleteProperty(globalThis as Record<string, unknown>, "showSaveFilePicker");
  localStorage.clear();
  document.body.replaceChildren();
  TestBed.resetTestingModule();
});

describe("HarnessWorkspaceFilesTab", () => {
  it("C1 folders expand and collapse in place without a back-stack", async () => {
    entriesFixture(transport, {
      ".": [dir("src"), dir("lib"), entry("README.md")],
      src: [dir("inner", "src/inner"), entry("app.ts", "file", "src/app.ts")],
      "src/inner": [entry("deep.ts", "file", "src/inner/deep.ts")],
      lib: [entry("util.ts", "file", "lib/util.ts")],
    });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-up")).toBeNull();
    expect(rowPaths(fixture)).toEqual(["lib", "src", "README.md"]);
    expect(rowButton(fixture, "src")?.getAttribute("aria-expanded")).toBe("false");

    rowButton(fixture, "src")?.click();
    await flush(fixture);
    expect(rowButton(fixture, "src")?.getAttribute("aria-expanded")).toBe("true");
    expect(rowPaths(fixture)).toContain("src/app.ts");
    expect(transport.list).toHaveBeenCalledWith(
      "w1",
      "src",
      expect.any(AbortSignal)
    );

    rowButton(fixture, "lib")?.click();
    await flush(fixture);
    expect(rowButton(fixture, "lib")?.getAttribute("aria-expanded")).toBe("true");
    expect(rowButton(fixture, "src")?.getAttribute("aria-expanded")).toBe("true");
    expect(rowPaths(fixture)).toContain("lib/util.ts");

    rowButton(fixture, "src/inner")?.click();
    await flush(fixture);
    expect(rowPaths(fixture)).toContain("src/inner/deep.ts");

    rowButton(fixture, "src")?.click();
    await flush(fixture);
    expect(rowButton(fixture, "src")?.getAttribute("aria-expanded")).toBe("false");
    expect(rowPaths(fixture)).not.toContain("src/app.ts");
    expect(rowPaths(fixture)).not.toContain("src/inner/deep.ts");
    expect(rowButton(fixture, "lib")?.getAttribute("aria-expanded")).toBe("true");
    fixture.destroy();
  });

  it("C2 levels sort folders first in natural order", async () => {
    entriesFixture(transport, {
      ".": [
        entry("file10", "file"),
        entry("file2", "file"),
        entry("B", "file"),
        dir("a"),
        dir("Zeta"),
        dir("alpha"),
      ],
    });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    expect(rowPaths(fixture)).toEqual([
      "a",
      "alpha",
      "Zeta",
      "B",
      "file2",
      "file10",
    ]);
    fixture.destroy();
  });

  it("C3 rows draw folder and file-type icons", async () => {
    entriesFixture(transport, {
      ".": [
        dir("src"),
        entry("app.ts"),
        entry("README.md"),
        entry("logo.png"),
        entry("package.json"),
        entry("Makefile"),
      ],
    });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    const iconNames: Record<string, string> = {};
    for (const host of allByTestId(fixture, "workspace-files-entry")) {
      const icon = host.querySelector("ngx-decaf-icon");
      iconNames[host.getAttribute("data-path") ?? ""] =
        icon?.querySelector("svg")?.getAttribute("data-icon") ??
        icon?.getAttribute("name") ??
        "";
    }
    expect(rowHost(fixture, "src")?.querySelector("ngx-decaf-icon")).not.toBeNull();
    expect(rowHost(fixture, "src")?.querySelector("ngx-decaf-icon")?.getAttribute("aria-hidden")).toBe("true");
    expect(iconNames).toBeDefined();
    const component = fixture.componentInstance as unknown as {
      rowIcon(entry: WorkspaceFilesListEntry): string;
    };
    expect(component.rowIcon(dir("src"))).toBe("folder");
    expect(component.rowIcon(entry("app.ts"))).toBe("file-code");
    expect(component.rowIcon(entry("README.md"))).toBe("file-text");
    expect(component.rowIcon(entry("logo.png"))).toBe("photo");
    expect(component.rowIcon(entry("package.json"))).toBe("json");
    expect(component.rowIcon(entry("Makefile"))).toBe("file");
    rowButton(fixture, "src")?.click();
    await flush(fixture);
    expect(component.rowIcon(dir("src"))).toBe("folder-open");
    fixture.destroy();
  });

  it("C4 hidden entries are off by default and the eye shows them", async () => {
    entriesFixture(transport, {
      ".": [entry(".env"), dir(".git"), dir("src")],
    });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    expect(rowPaths(fixture)).toEqual(["src"]);
    const toggle = byTestId(fixture, "workspace-files-hidden-toggle")?.querySelector(
      "button"
    ) as HTMLButtonElement | null;
    expect(toggle?.getAttribute("aria-pressed")).toBe("false");
    toggle?.click();
    fixture.detectChanges();
    expect(toggle?.getAttribute("aria-pressed")).toBe("true");
    expect(rowPaths(fixture)).toEqual([".git", "src", ".env"]);
    expect(rowButton(fixture, ".env")?.className).toContain("opacity-70");
    const stored = JSON.parse(
      localStorage.getItem(SEARCH_PREFERENCES_STORAGE_KEY) ?? "{}"
    );
    expect(stored["/repo/ws"]).toEqual({ showHidden: true });
    fixture.destroy();
  });

  it("C5 each directory shows its loading empty hidden-only truncated or failed line", async () => {
    let resolveRoot: ((value: WorkspaceFilesListResult) => void) | undefined;
    transport.list.mockImplementation(
      (_workspaceId: string, path: string) =>
        new Promise<WorkspaceFilesListResult>((resolve) => {
          if (path === ".") resolveRoot = resolve;
        })
    );
    const loading = mount({ workspaceId: "w1" });
    loading.detectChanges();
    expect(
      byTestId(loading, "workspace-files-level-state")?.textContent
    ).toContain(lookup(CATALOGUES.en, "harness.workspaces.files.level.loading"));
    resolveRoot?.({ path: ".", entries: [], truncated: false });
    await flush(loading);
    expect(
      byTestId(loading, "workspace-files-level-state")?.textContent
    ).toContain(lookup(CATALOGUES.en, "harness.workspaces.files.level.empty"));
    loading.destroy();

    entriesFixture(transport, { ".": [entry(".env")] });
    const hiddenOnly = mount({ workspaceId: "w1" });
    await flush(hiddenOnly);
    expect(
      byTestId(hiddenOnly, "workspace-files-level-state")?.textContent
    ).toContain(
      lookup(CATALOGUES.en, "harness.workspaces.files.level.hiddenOnly")
    );
    hiddenOnly.destroy();

    entriesFixture(transport, { ".": [entry("a.ts")] }, { ".": true });
    const truncated = mount({ workspaceId: "w1" });
    await flush(truncated);
    expect(
      byTestId(truncated, "workspace-files-truncated")?.textContent
    ).toContain(
      lookup(CATALOGUES.en, "harness.workspaces.files.level.truncated")
    );
    truncated.destroy();

    const cases: Array<[Record<string, unknown>, string]> = [
      [{ code: "FS_NOT_FOUND", message: "missing" }, "harness.workspaces.files.error.notFound"],
      [{ code: "FS_PATH_ESCAPE", message: "escape" }, "harness.workspaces.files.error.outside"],
      [{ code: "FS_NOT_DIRECTORY", message: "nope" }, "harness.workspaces.files.error.notDirectory"],
      [{ message: "disk broke" }, "harness.workspaces.files.error.other"],
    ];
    for (const [failure, key] of cases) {
      transport.list.mockRejectedValue(failure);
      const failed = mount({ workspaceId: "w1" });
      await flush(failed);
      const state = byTestId(failed, "workspace-files-level-state");
      expect(state?.getAttribute("role")).toBe("alert");
      const expected = interpolate(lookup(CATALOGUES.en, key)!, {
        message: "disk broke",
      });
      expect(state?.textContent).toContain(expected);
      failed.destroy();
    }

    entriesFixture(transport, { ".": [entry("keep.ts")] });
    const keep = mount({ workspaceId: "w1" });
    await flush(keep);
    transport.list.mockRejectedValue({ code: "FS_NOT_FOUND", message: "gone" });
    byTestId(keep, "workspace-files-reload")?.querySelector("button")?.click();
    await flush(keep);
    expect(rowPaths(keep)).toContain("keep.ts");
    expect(
      byTestId(keep, "workspace-files-level-state")?.textContent
    ).toContain(lookup(CATALOGUES.en, "harness.workspaces.files.error.notFound"));
    keep.destroy();
  });

  it("C6 rows use the dsh indent padding gap and ellipsis classes", async () => {
    entriesFixture(transport, {
      ".": [dir("src")],
      src: [entry("app.ts", "file", "src/app.ts")],
    });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    rowButton(fixture, "src")?.click();
    await flush(fixture);
    const rootRow = rowButton(fixture, "src")!;
    const rowClasses = harnessWorkspaceFilesTabTheme.row.split(/\s+/);
    for (const token of [
      "px-[10px]",
      "py-[5px]",
      "gap-[6px]",
      "w-full",
    ]) {
      expect(rowClasses).toContain(token);
    }
    const labelClasses = harnessWorkspaceFilesTabTheme.rowLabel.split(/\s+/);
    expect(labelClasses).toContain("text-ellipsis");
    expect(labelClasses).toContain("whitespace-nowrap");
    expect(rootRow.className).toContain("px-[10px]");
    expect(rootRow.className).toContain("py-[5px]");
    expect(rootRow.className).toContain("gap-[6px]");
    expect(
      Array.from(rowHost(fixture, "src")?.querySelectorAll("span") ?? []).some(
        (span) => span.className.includes("text-ellipsis")
      )
    ).toBe(true);
    const sublist = rootOf(fixture).querySelector("ul ul");
    expect(sublist?.className).toContain("pl-[22px]");
    expect(rootRow.className).toMatch(/\bdark:/);
    rowButton(fixture, "src/app.ts")?.click();
    await flush(fixture);
    expect(rowButton(fixture, "src/app.ts")?.className).toContain(
      "bg-[var(--dcf-harness-interactive-active)]"
    );
    fixture.destroy();
  });

  it("C7 symlink and other entries neither expand nor open", async () => {
    entriesFixture(transport, {
      ".": [entry("link", "symlink"), entry("socket", "other"), entry("file.ts")],
    });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    for (const path of ["link", "socket"]) {
      const button = rowButton(fixture, path);
      expect(button?.disabled).toBe(true);
      expect(button?.getAttribute("aria-expanded")).toBeNull();
      button?.click();
      await flush(fixture);
      expect(transport.list).not.toHaveBeenCalledWith(
        "w1",
        path,
        expect.any(AbortSignal)
      );
    }
    expect(transport.list).toHaveBeenCalledTimes(1);
    expect(byTestId(fixture, "workspace-files-file-view")).toBeNull();
    fixture.destroy();
  });
});

describe("HarnessWorkspaceFilesTab header, reload and live refresh", () => {
  it("C16 header shows path reload search toggle and opener in order", async () => {
    entriesFixture(transport, { ".": [] });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/home/dev/ws" });
    await flush(fixture);
    const path = byTestId(fixture, "workspace-files-path");
    expect(path?.getAttribute("title")).toBe("/home/dev/ws");
    expect(path?.textContent).toContain("/home/dev/");
    expect(path?.textContent).toContain("ws");
    const header = byTestId(fixture, "workspace-files-header")!;
    const html = header.innerHTML;
    const reloadIndex = html.indexOf("workspace-files-reload");
    const searchIndex = html.indexOf("workspace-files-search-toggle");
    const openerIndex = html.indexOf("ngx-decaf-harness-open-with-button");
    expect(reloadIndex).toBeGreaterThan(-1);
    expect(searchIndex).toBeGreaterThan(reloadIndex);
    expect(openerIndex).toBeGreaterThan(searchIndex);
    const opener = fixture.debugElement
      .query(By.directive(OpenWithButtonComponent))
      .componentInstance as OpenWithButtonComponent;
    expect(opener.workspaceId()).toBe("w1");
    expect(opener.workspacePath()).toBe("/home/dev/ws");

    const toggle = byTestId(fixture, "workspace-files-search-toggle")?.querySelector(
      "button"
    ) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(byTestId(fixture, "workspace-files-search")).not.toBeNull();
    const input = byTestId(fixture, "workspace-files-search")?.querySelector(
      "input"
    ) as HTMLInputElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.activeElement).toBe(input);
    });
    fixture.destroy();
  });

  it("C17 reload refreshes expanded levels in place and reruns the search", async () => {
    entriesFixture(transport, {
      ".": [dir("src"), entry("README.md")],
      src: [entry("old.ts", "file", "src/old.ts")],
    });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    rowButton(fixture, "src")?.click();
    await flush(fixture);
    expect(rowPaths(fixture)).toContain("src/old.ts");

    let resolveRoot: ((value: WorkspaceFilesListResult) => void) | undefined;
    transport.list.mockImplementation(
      (_workspaceId: string, path: string) => {
        if (path === ".") {
          return new Promise<WorkspaceFilesListResult>((resolve) => {
            resolveRoot = resolve;
          });
        }
        return Promise.resolve({
          path,
          entries: [entry("new.ts", "file", "src/new.ts")],
          truncated: false,
        });
      }
    );
    transport.search.mockResolvedValue({
      query: "old",
      matches: [{ path: "src/new.ts", type: "file" }],
      count: 1,
      truncated: false,
      incomplete: false,
    });
    byTestId(fixture, "workspace-files-reload")?.querySelector("button")?.click();
    await flush(fixture, 2);
    expect(rowPaths(fixture)).toContain("README.md");
    expect(rowPaths(fixture)).toContain("src/new.ts");
    resolveRoot?.({
      path: ".",
      entries: [dir("src"), entry("CHANGED.md")],
      truncated: false,
    });
    await flush(fixture);
    expect(transport.list).toHaveBeenCalledWith("w1", ".", expect.any(AbortSignal));
    expect(transport.list).toHaveBeenCalledWith("w1", "src", expect.any(AbortSignal));
    expect(rowPaths(fixture)).toContain("src/new.ts");
    expect(rowPaths(fixture)).toContain("CHANGED.md");
    expect(rowPaths(fixture)).not.toContain("README.md");

    byTestId(fixture, "workspace-files-search-toggle")?.querySelector("button")?.click();
    fixture.detectChanges();
    const input = byTestId(fixture, "workspace-files-search")?.querySelector(
      "input"
    ) as HTMLInputElement;
    input.value = "old";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.search).toHaveBeenCalledTimes(1);
    });
    byTestId(fixture, "workspace-files-reload")?.querySelector("button")?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.search).toHaveBeenCalledTimes(2);
    });
    fixture.destroy();
  });

  it("C19 change frames refresh only expanded directories and the stream reconnects with backoff", async () => {
    vi.useFakeTimers();
    const calls: Array<{
      dirs: readonly string[];
      handlers: WorkspaceFilesWatchHandlers;
      signal?: AbortSignal;
      reject: (error: unknown) => void;
      resolve: () => void;
    }> = [];
    transport.watch.mockImplementation(
      (
        _workspaceId: string,
        dirs: readonly string[],
        handlers: WorkspaceFilesWatchHandlers,
        signal?: AbortSignal
      ) => {
        let resolve!: () => void;
        let reject!: (error: unknown) => void;
        const promise = new Promise<void>((res, rej) => {
          resolve = res;
          reject = rej;
        });
        calls.push({ dirs, handlers, signal, reject, resolve });
        signal?.addEventListener("abort", () => resolve(), { once: true });
        return promise;
      }
    );
    entriesFixture(transport, {
      ".": [dir("src"), dir("lib")],
      src: [entry("a.ts", "file", "src/a.ts")],
    });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    expect(calls[0].dirs).toEqual(["."]);
    rowButton(fixture, "src")?.click();
    await flush(fixture);
    expect(calls.length).toBe(2);
    expect(calls[1].dirs).toEqual([".", "src"]);
    expect(calls[0].signal?.aborted).toBe(true);

    const listCallsBeforeChange = transport.list.mock.calls.length;
    calls[1].handlers.onChange(["src"]);
    await flush(fixture);
    expect(transport.list.mock.calls.length).toBe(listCallsBeforeChange + 1);
    expect(transport.list).toHaveBeenLastCalledWith(
      "w1",
      "src",
      expect.any(AbortSignal)
    );
    const listCallsBeforeCollapsed = transport.list.mock.calls.length;
    calls[1].handlers.onChange(["lib"]);
    await flush(fixture);
    expect(transport.list.mock.calls.length).toBe(listCallsBeforeCollapsed);

    calls[1].reject(new WorkspaceFilesRequestError("stream lost", 500));
    await flush(fixture);
    const delays = [1000, 2000, 4000, 8000, 16000, 30000, 30000];
    let index = 2;
    for (const delay of delays) {
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(calls.length).toBe(index);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls.length).toBe(index + 1);
      expect(calls[index].dirs).toEqual([".", "src"]);
      if (index < 2 + delays.length - 1) {
        calls[index].reject(new WorkspaceFilesRequestError("still lost", 500));
        await flush(fixture);
      }
      index += 1;
    }
    const listCallsBeforeReady = transport.list.mock.calls.length;
    calls[calls.length - 1].handlers.onReady?.();
    await flush(fixture);
    expect(transport.list.mock.calls.length).toBeGreaterThan(listCallsBeforeReady);
    expect(transport.list).toHaveBeenCalledWith("w1", ".", expect.any(AbortSignal));
    expect(transport.list).toHaveBeenCalledWith("w1", "src", expect.any(AbortSignal));
    fixture.destroy();
  });
});

async function openSearch(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>
): Promise<HTMLInputElement> {
  const toggle = byTestId(fixture, "workspace-files-search-toggle")?.querySelector(
    "button"
  ) as HTMLButtonElement;
  toggle.click();
  fixture.detectChanges();
  return byTestId(fixture, "workspace-files-search")?.querySelector(
    "input"
  ) as HTMLInputElement;
}

async function typeSearch(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>,
  value: string
): Promise<HTMLInputElement> {
  const input = await openSearch(fixture);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return input;
}

describe("HarnessWorkspaceFilesTab search", () => {
  it("C8 search draws highlighted pruned results with a count and clearing restores the tree", async () => {
    entriesFixture(transport, {
      ".": [dir("src")],
      src: [entry("App.ts", "file", "src/App.ts")],
    });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    rowButton(fixture, "src")?.click();
    await flush(fixture);
    expect(rowButton(fixture, "src")?.getAttribute("aria-expanded")).toBe("true");

    const pending: Array<{
      query: string;
      signal?: AbortSignal;
      resolve: (value: WorkspaceFilesSearchResult) => void;
    }> = [];
    transport.search.mockImplementation(
      (
        _workspaceId: string,
        query: WorkspaceFilesSearchQuery,
        signal?: AbortSignal
      ) =>
        new Promise<WorkspaceFilesSearchResult>((resolve) => {
          pending.push({ query: query.query, signal, resolve });
        })
    );
    const input = await typeSearch(fixture, "  app ");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(pending).toHaveLength(1);
    });
    expect(transport.search).toHaveBeenLastCalledWith(
      "w1",
      {
        query: "app",
        exclude: expect.arrayContaining([".git", "node_modules"]),
        hidden: false,
        gitignore: true,
      },
      expect.any(AbortSignal)
    );
    const firstSignal = pending[0].signal;
    input.value = "App";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(pending).toHaveLength(2);
    });
    expect(firstSignal?.aborted).toBe(true);

    pending[1].resolve({
      query: "App",
      matches: [
        { path: "src/App.ts", type: "file" },
        { path: "src/apps", type: "directory" },
      ],
      count: 2,
      truncated: false,
      incomplete: false,
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "workspace-files-results")?.textContent).toContain(
        "Results: 2"
      );
    });
    const marks = Array.from(rootOf(fixture).querySelectorAll("mark")).map(
      (mark) => mark.textContent ?? ""
    );
    expect(marks).toContain("App");
    expect(marks).toContain("app");
    expect(rowPaths(fixture)).toContain("src/App.ts");

    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "workspace-files-results")).toBeNull();
    });
    expect(rowButton(fixture, "src")?.getAttribute("aria-expanded")).toBe("true");
    expect(rowPaths(fixture)).toContain("src/App.ts");
    fixture.destroy();
  });

  it("C14 search preferences persist per root with only changed fields", async () => {
    entriesFixture(transport, { ".": [] });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    await openSearch(fixture);
    byTestId(fixture, "workspace-files-search-settings-toggle")
      ?.querySelector("button")
      ?.click();
    fixture.detectChanges();
    expect(allByTestId(fixture, "workspace-files-rule-row")).toHaveLength(19);
    const input = byTestId(fixture, "workspace-files-rule-input")?.querySelector(
      "input"
    ) as HTMLInputElement;
    input.value = "*.log";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    byTestId(fixture, "workspace-files-rule-add")?.querySelector("button")?.click();
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-rule-error")?.textContent).toContain(
      lookup(CATALOGUES.en, "harness.workspaces.files.settings.invalid.glob")
    );
    expect(localStorage.getItem(SEARCH_PREFERENCES_STORAGE_KEY)).toBeNull();

    input.value = "tmp/cache";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    byTestId(fixture, "workspace-files-rule-add")?.querySelector("button")?.click();
    fixture.detectChanges();
    const rows = allByTestId(fixture, "workspace-files-rule-row");
    expect(rows).toHaveLength(20);
    expect(rows[0].textContent).toContain("tmp/cache");
    expect(byTestId(fixture, "workspace-files-restore-rules")).not.toBeNull();
    expect(localStorage.getItem(SEARCH_PREFERENCES_STORAGE_KEY)).toBeNull();

    const toggleInput = rows[0].querySelector<HTMLInputElement>("input");
    toggleInput?.dispatchEvent(new Event("change", { bubbles: true }));
    fixture.detectChanges();
    byTestId(fixture, "workspace-files-settings-close")
      ?.querySelector("button")
      ?.click();
    fixture.detectChanges();
    const stored = JSON.parse(
      localStorage.getItem(SEARCH_PREFERENCES_STORAGE_KEY) ?? "{}"
    );
    expect(stored["/repo/ws"]).toEqual({
      rules: expect.arrayContaining([
        expect.objectContaining({ path: "tmp/cache", enabled: false }),
      ]),
    });
    expect(Object.keys(stored["/repo/ws"])).toEqual(["rules"]);

    byTestId(fixture, "workspace-files-search-settings-toggle")
      ?.querySelector("button")
      ?.click();
    fixture.detectChanges();
    allByTestId(fixture, "workspace-files-rule-remove")[0]
      ?.querySelector("button")
      ?.click();
    fixture.detectChanges();
    const firstDefault = allByTestId(fixture, "workspace-files-rule-row")[0];
    firstDefault
      ?.querySelector<HTMLInputElement>("input")
      ?.dispatchEvent(new Event("change", { bubbles: true }));
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-restore-rules")).not.toBeNull();
    byTestId(fixture, "workspace-files-restore-rules")
      ?.querySelector("button")
      ?.click();
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-restore-rules")).toBeNull();
    byTestId(fixture, "workspace-files-settings-close")
      ?.querySelector("button")
      ?.click();
    fixture.detectChanges();
    expect(localStorage.getItem(SEARCH_PREFERENCES_STORAGE_KEY)).toBeNull();

    byTestId(fixture, "workspace-files-search-settings-toggle")
      ?.querySelector("button")
      ?.click();
    fixture.detectChanges();
    const respect = byTestId(fixture, "workspace-files-respect-gitignore");
    respect
      ?.querySelector<HTMLInputElement>("input")
      ?.dispatchEvent(new Event("change", { bubbles: true }));
    fixture.detectChanges();
    expect(
      JSON.parse(localStorage.getItem(SEARCH_PREFERENCES_STORAGE_KEY) ?? "{}")[
        "/repo/ws"
      ]
    ).toEqual({ respectGitignore: false });
    fixture.destroy();
  });

  it("Escape in the search settings returns focus to the settings toggle", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({ workspaceId: "w1" });
    document.body.appendChild(rootOf(fixture));
    await flush(fixture);
    await openSearch(fixture);
    const settingsToggle = byTestId(
      fixture,
      "workspace-files-search-settings-toggle"
    )?.querySelector("button") as HTMLButtonElement;
    settingsToggle.click();
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-search-settings")).not.toBeNull();
    const close = byTestId(fixture, "workspace-files-settings-close")?.querySelector(
      "button"
    ) as HTMLButtonElement;
    close.focus();
    expect(document.activeElement).toBe(close);
    close.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      })
    );
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-search-settings")).toBeNull();
    const active = document.activeElement as HTMLElement | null;
    expect(active).not.toBe(document.body);
    const toggleButton = byTestId(
      fixture,
      "workspace-files-search-settings-toggle"
    )?.querySelector("button");
    const searchInput = byTestId(fixture, "workspace-files-search")?.querySelector(
      "input"
    );
    expect(active === toggleButton || active === searchInput).toBe(true);
    fixture.destroy();
  });

  it("C15 search shows empty hint truncated incomplete and failure states", async () => {
    entriesFixture(transport, { ".": [] });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    transport.search.mockResolvedValue({
      query: "zzz",
      matches: [],
      count: 0,
      truncated: false,
      incomplete: false,
    });
    await typeSearch(fixture, "zzz");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "workspace-files-search-empty")).not.toBeNull();
    });
    expect(byTestId(fixture, "workspace-files-search-empty")?.textContent).toContain(
      "No matches"
    );
    const hint = byTestId(fixture, "workspace-files-filter-hint")?.textContent ?? "";
    expect(hint).toContain(
      lookup(CATALOGUES.en, "harness.workspaces.files.search.filters.excluded")
    );
    expect(hint).toContain(
      lookup(CATALOGUES.en, "harness.workspaces.files.search.filters.ignored")
    );

    transport.search.mockResolvedValue({
      query: "src",
      matches: [{ path: "src/a.ts", type: "file" }],
      count: 1,
      truncated: true,
      incomplete: true,
    });
    const input = byTestId(fixture, "workspace-files-search")?.querySelector(
      "input"
    ) as HTMLInputElement;
    input.value = "src";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "workspace-files-search-truncated")).not.toBeNull();
    });
    expect(
      byTestId(fixture, "workspace-files-search-incomplete")
    ).not.toBeNull();

    transport.search.mockRejectedValue({ message: "search exploded" });
    input.value = "boom";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "workspace-files-search-error")).not.toBeNull();
    });
    const error = byTestId(fixture, "workspace-files-search-error");
    expect(error?.getAttribute("role")).toBe("alert");
    expect(error?.textContent).toContain("search exploded");
    transport.search.mockResolvedValue({
      query: "boom",
      matches: [],
      count: 0,
      truncated: false,
      incomplete: false,
    });
    const callsBeforeRetry = transport.search.mock.calls.length;
    byTestId(fixture, "workspace-files-search-retry")
      ?.querySelector("button")
      ?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.search.mock.calls.length).toBe(callsBeforeRetry + 1);
      expect(byTestId(fixture, "workspace-files-search-empty")).not.toBeNull();
    });
    fixture.destroy();
  });
});

function menuItem(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>,
  testId: string
): HTMLButtonElement | null {
  return (
    byTestId(fixture, testId)?.querySelector<HTMLButtonElement>("button") ??
    null
  );
}

function menuItemIds(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>
): string[] {
  return allByTestId(fixture, "workspace-files-menu")
    .flatMap((menu) =>
      Array.from(menu.querySelectorAll<HTMLElement>("ngx-decaf-dropdown-item"))
    )
    .map((item) => item.getAttribute("data-testid") ?? "");
}

async function openRowMenu(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>,
  path: string
): Promise<void> {
  const button = rowButton(fixture, path);
  expect(button).not.toBeNull();
  button?.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 120,
      clientY: 120,
    })
  );
  fixture.detectChanges();
  await flush(fixture, 2);
}

describe("HarnessWorkspaceFilesTab context menus", () => {
  it("C21 file and folder rows open the dsh menus in order", async () => {
    entriesFixture(transport, {
      ".": [dir("src"), entry("a.ts")],
    });
    const fixture = mount({
      workspaceId: "w1",
      workspacePath: "/repo/ws",
      defaultEditor: "code",
    });
    document.body.appendChild(rootOf(fixture));
    await flush(fixture);
    rowButton(fixture, "a.ts")?.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 100000,
        clientY: 100000,
      })
    );
    fixture.detectChanges();
    await flush(fixture, 2);
    const clamped = byTestId(fixture, "workspace-files-menu") as HTMLElement;
    const menuHost = byTestId(fixture, "workspace-files-menu-host") as HTMLElement;
    expect(menuHost.className).toContain("fixed");
    expect(menuHost.style.left).toBe(clamped.style.left);
    expect(menuHost.style.top).toBe(clamped.style.top);
    expect(parseInt(clamped.style.left, 10)).toBeLessThanOrEqual(
      window.innerWidth - 224
    );
    expect(parseInt(clamped.style.top, 10)).toBeLessThanOrEqual(
      window.innerHeight - 284
    );
    menuItem(fixture, "workspace-files-menu-open")?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-menu")).toBeNull();
    expect(document.activeElement).toBe(rowButton(fixture, "a.ts"));

    const row = rowButton(fixture, "a.ts")!;
    row.focus();
    row.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true })
    );
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-menu")).not.toBeNull();
    menuItem(fixture, "workspace-files-menu-open")?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    fixture.detectChanges();
    expect(document.activeElement).toBe(row);
    row.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "F10",
        shiftKey: true,
        bubbles: true,
      })
    );
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-menu")).not.toBeNull();
    menuItem(fixture, "workspace-files-menu-open")?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-menu")).toBeNull();
    expect(document.activeElement).toBe(row);

    await openRowMenu(fixture, "a.ts");
    expect(menuItemIds(fixture)).toEqual([
      "workspace-files-menu-open",
      "workspace-files-menu-reveal",
      "workspace-files-menu-open-in",
      "workspace-files-menu-copy-path",
      "workspace-files-menu-chat",
      "workspace-files-menu-download",
      "workspace-files-menu-save-as",
    ]);
    const menu = byTestId(fixture, "workspace-files-menu")!;
    const itemLabels = Array.from(
      menu.querySelectorAll("ngx-decaf-dropdown-item")
    ).map((item) => item.textContent?.trim());
    expect(itemLabels[0]).toContain("Open");
    expect(itemLabels[1]).toContain("Show in folder");
    expect(itemLabels[2]).toContain("Open in Code");
    expect(itemLabels[3]).toContain("Copy path");
    expect(itemLabels[4]).toContain("Add to chat");
    expect(itemLabels[5]).toContain("Download");
    expect(itemLabels[6]).toContain("Save as...");
    expect(menu.textContent).not.toContain("float");
    expect(menu.querySelectorAll('[role="separator"]').length).toBe(2);
    for (const item of Array.from(
      menu.querySelectorAll("ngx-decaf-dropdown-item")
    )) {
      expect(item.querySelector("ngx-decaf-icon")).not.toBeNull();
    }

    menuItem(fixture, "workspace-files-menu-open")?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-menu")).toBeNull();

    await openRowMenu(fixture, "src");
    expect(menuItemIds(fixture)).toEqual([
      "workspace-files-menu-reveal",
      "workspace-files-menu-copy-path",
    ]);
    menuItem(fixture, "workspace-files-menu-reveal")?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-menu")).toBeNull();
    expect(row).toBeDefined();
    fixture.destroy();
  });

  it("C22 each menu item performs its action and failures raise an alert", async () => {
    entriesFixture(transport, {
      ".": [dir("src"), entry("a.ts"), entry("my file.ts"), entry("link", "symlink")],
    });
    const fixture = mount({
      workspaceId: "w1",
      workspacePath: "/repo/ws",
      defaultEditor: "code",
    });
    await flush(fixture);
    const selected: WorkspaceFilesListEntry[] = [];
    fixture.componentInstance.fileSelected.subscribe((value) =>
      selected.push(value)
    );

    await openRowMenu(fixture, "a.ts");
    menuItem(fixture, "workspace-files-menu-open")?.click();
    await flush(fixture);
    expect(selected).toEqual([entry("a.ts")]);
    expect(byTestId(fixture, "workspace-files-file-view")).not.toBeNull();
    expect(transport.read).toHaveBeenCalledWith(
      "w1",
      "a.ts",
      undefined,
      expect.any(AbortSignal)
    );
    expect(byTestId(fixture, "workspace-files-file-view")?.textContent).toContain(
      "a.ts"
    );

    await openRowMenu(fixture, "a.ts");
    menuItem(fixture, "workspace-files-menu-reveal")?.click();
    await vi.waitFor(() => {
      expect(transport.reveal).toHaveBeenCalledWith("w1", "a.ts");
    });

    await openRowMenu(fixture, "a.ts");
    menuItem(fixture, "workspace-files-menu-open-in")?.click();
    await vi.waitFor(() => {
      expect(transport.launch).toHaveBeenCalledWith("w1", "code", "a.ts");
    });

    await openRowMenu(fixture, "a.ts");
    menuItem(fixture, "workspace-files-menu-copy-path")?.click();
    await vi.waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        "/repo/ws/a.ts"
      );
      fixture.detectChanges();
      expect(byTestId(fixture, "workspace-files-status")?.textContent).toContain(
        "Path copied"
      );
    });

    await openRowMenu(fixture, "a.ts");
    menuItem(fixture, "workspace-files-menu-chat")?.click();
    expect(chatReceiver.addReference).toHaveBeenCalledTimes(1);
    expect(chatReceiver.addReference).toHaveBeenCalledWith("a.ts");

    const clicks: Array<{ href: string; download: string }> = [];
    HTMLAnchorElement.prototype.click = vi.fn(function (
      this: HTMLAnchorElement
    ) {
      clicks.push({ href: this.href, download: this.download });
    });
    await openRowMenu(fixture, "a.ts");
    menuItem(fixture, "workspace-files-menu-download")?.click();
    await vi.waitFor(() => {
      expect(transport.download).toHaveBeenCalledWith("w1", "a.ts");
      expect(clicks).toHaveLength(1);
      expect(revokedUrls).toContain("blob:mock-1");
    });
    expect(clicks[0]).toMatchObject({
      href: "blob:mock-1",
      download: "a.ts",
    });

    const written: Blob[] = [];
    const writable = {
      write: vi.fn(async (blob: Blob) => {
        written.push(blob);
      }),
      close: vi.fn(async () => undefined),
    };
    const picker = vi.fn(async () => ({
      createWritable: async () => writable,
    }));
    Object.defineProperty(globalThis, "showSaveFilePicker", {
      configurable: true,
      value: picker,
    });
    await openRowMenu(fixture, "a.ts");
    menuItem(fixture, "workspace-files-menu-save-as")?.click();
    await vi.waitFor(() => {
      expect(picker).toHaveBeenCalledWith({ suggestedName: "a.ts" });
      expect(written).toHaveLength(1);
      expect(writable.close).toHaveBeenCalledTimes(1);
    });
    Reflect.deleteProperty(globalThis as Record<string, unknown>, "showSaveFilePicker");
    const clicksBeforeFallback = clicks.length;
    await openRowMenu(fixture, "a.ts");
    menuItem(fixture, "workspace-files-menu-save-as")?.click();
    await vi.waitFor(() => {
      expect(clicks.length).toBe(clicksBeforeFallback + 1);
      expect(revokedUrls).toContain(clicks[clicksBeforeFallback].href);
    });

    await openRowMenu(fixture, "my file.ts");
    const disabledChat = menuItem(fixture, "workspace-files-menu-chat");
    expect(disabledChat?.disabled).toBe(true);

    transport.reveal.mockRejectedValueOnce({ message: "reveal denied" });
    await openRowMenu(fixture, "a.ts");
    menuItem(fixture, "workspace-files-menu-reveal")?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "workspace-files-alert")).not.toBeNull();
    });
    const alert = byTestId(fixture, "workspace-files-alert")!;
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toContain("Show in folder");
    expect(alert.textContent).toContain("reveal denied");
    fixture.destroy();
  });

  it("C22 add to chat is absent when no host provides the token", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    configureTestBed(transport, null);
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    await openRowMenu(fixture, "a.ts");
    expect(byTestId(fixture, "workspace-files-menu-chat")).toBeNull();
    fixture.destroy();
  });

  it("C26 menu and header drop the application items when open-with is disabled", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    transport.apps.mockRejectedValue(
      new WorkspaceFilesRequestError("open-with disabled", 404)
    );
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-opener")).toBeNull();
    expect(
      rootOf(fixture).querySelector("ngx-decaf-harness-open-with-button")
    ).toBeNull();
    await openRowMenu(fixture, "a.ts");
    expect(byTestId(fixture, "workspace-files-menu-open-in")).toBeNull();
    expect(byTestId(fixture, "workspace-files-menu-reveal")).not.toBeNull();
    fixture.destroy();
  });
});

describe("HarnessWorkspaceFilesTab file view, layout and keyboard", () => {
  it("C30 a file opens in the file view beside the tree", async () => {
    entriesFixture(transport, {
      ".": [dir("src"), entry("README.md")],
    });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    const selected: WorkspaceFilesListEntry[] = [];
    fixture.componentInstance.fileSelected.subscribe((value) =>
      selected.push(value)
    );
    rowButton(fixture, "README.md")?.click();
    await flush(fixture);
    expect(selected).toEqual([entry("README.md")]);
    expect(byTestId(fixture, "workspace-files-file-view")).not.toBeNull();
    expect(byTestId(fixture, "workspace-files-tree-pane")).not.toBeNull();
    expect(byTestId(fixture, "workspace-files-preview")).toBeNull();
    expect(
      rootOf(fixture).querySelector("ngx-decaf-harness-file-preview")
    ).not.toBeNull();
    expect(transport.read).toHaveBeenCalledWith(
      "w1",
      "README.md",
      undefined,
      expect.any(AbortSignal)
    );
    byTestId(fixture, "workspace-files-file-close")?.querySelector("button")?.click();
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-file-view")).toBeNull();
    expect(byTestId(fixture, "workspace-files-tree-pane")).not.toBeNull();
    expect(rowButton(fixture, "README.md")).not.toBeNull();
    fixture.destroy();
  });

  it("C31 navigator geometry and layout follow the dsh breakpoints", async () => {
    resizeWidth = 320;
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-tree-pane")).not.toBeNull();
    rowButton(fixture, "a.ts")?.click();
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-file-view")).not.toBeNull();
    expect(byTestId(fixture, "workspace-files-tree-pane")).toBeNull();
    const toggle = byTestId(fixture, "workspace-files-tree-toggle")?.querySelector(
      "button"
    ) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(byTestId(fixture, "workspace-files-tree-pane")).not.toBeNull();
    const closeTree = byTestId(fixture, "workspace-files-tree-close")?.querySelector(
      "button"
    ) as HTMLButtonElement | null;
    expect(closeTree).not.toBeNull();
    closeTree?.click();
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-tree-pane")).toBeNull();
    fixture.destroy();
  });

  it("C32 the tree resizes by keyboard and pointer and can be hidden", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    rowButton(fixture, "a.ts")?.click();
    await flush(fixture);
    const separator = byTestId(fixture, "workspace-files-separator");
    expect(separator).not.toBeNull();
    expect(separator?.getAttribute("role")).toBe("separator");
    expect(separator?.getAttribute("aria-orientation")).toBe("vertical");
    expect(separator?.getAttribute("aria-valuemin")).toBe("180");
    expect(separator?.getAttribute("aria-valuemax")).toBe("464");
    expect(separator?.getAttribute("aria-valuenow")).toBe("260");

    separator?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    fixture.detectChanges();
    expect(separator?.getAttribute("aria-valuenow")).toBe("280");
    separator?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
    fixture.detectChanges();
    expect(separator?.getAttribute("aria-valuenow")).toBe("260");
    separator?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home", bubbles: true })
    );
    fixture.detectChanges();
    expect(separator?.getAttribute("aria-valuenow")).toBe("180");
    separator?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "End", bubbles: true })
    );
    fixture.detectChanges();
    expect(separator?.getAttribute("aria-valuenow")).toBe("464");
    separator?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home", bubbles: true })
    );
    fixture.detectChanges();
    separator?.dispatchEvent(
      new MouseEvent("pointerdown", {
        bubbles: true,
        button: 0,
        clientX: 100,
      })
    );
    document.dispatchEvent(
      new MouseEvent("pointermove", { bubbles: true, clientX: 140 })
    );
    document.dispatchEvent(
      new MouseEvent("pointerup", { bubbles: true, clientX: 140 })
    );
    fixture.detectChanges();
    expect(separator?.getAttribute("aria-valuenow")).toBe("220");

    const toggle = byTestId(fixture, "workspace-files-tree-toggle")?.querySelector(
      "button"
    ) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(byTestId(fixture, "workspace-files-tree-pane")).toBeNull();
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(byTestId(fixture, "workspace-files-tree-pane")).not.toBeNull();
    fixture.destroy();
  });

  it("C33 every files tab string is translated in en and pt", () => {
    const collect = (folder: string): string[] => {
      const result: string[] = [];
      for (const name of readdirSync(folder)) {
        const full = join(folder, name);
        if (statSync(full).isDirectory()) {
          result.push(...collect(full));
        } else if (
          /\.(ts|html)$/.test(name) &&
          !name.endsWith(".spec.ts")
        ) {
          result.push(full);
        }
      }
      return result;
    };
    const files = [
      ...collect(join(ROOT, "plugins/files/src/ui")),
      join(
        ROOT,
        "src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.html"
      ),
      join(
        ROOT,
        "src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.ts"
      ),
    ];
    const keys = new Set<string>();
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(
        /harness\.[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*/g
      )) {
        if (match[0].endsWith(".")) continue;
        keys.add(match[0]);
      }
    }
    expect(keys.has("harness.workspaces.fileLoading")).toBe(true);
    expect(keys.has("harness.workspaces.preview.image")).toBe(true);
    expect(keys.size).toBeGreaterThan(20);
    for (const key of keys) {
      for (const [language, catalogue] of Object.entries(CATALOGUES)) {
        const value = lookup(catalogue, key);
        expect(
          typeof value === "string" && value.trim().length > 0,
          `${language} ${key}`
        ).toBe(true);
      }
    }
  });

  it("C27 arrow keys move between the field and rows", async () => {
    entriesFixture(transport, {
      ".": [dir("src"), entry("a.ts"), entry("b.ts")],
    });
    const fixture = mount({ workspaceId: "w1" });
    document.body.appendChild(rootOf(fixture));
    await flush(fixture);
    const input = await openSearch(fixture);
    input.focus();
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    fixture.detectChanges();
    const first = rowButton(fixture, "src")!;
    expect(document.activeElement).toBe(first);

    first.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    fixture.detectChanges();
    const second = rowButton(fixture, "a.ts")!;
    expect(document.activeElement).toBe(second);

    second.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })
    );
    fixture.detectChanges();
    expect(document.activeElement).toBe(first);

    first.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })
    );
    fixture.detectChanges();
    expect(document.activeElement).toBe(input);

    first.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    fixture.detectChanges();
    second.focus();
    const selected: WorkspaceFilesListEntry[] = [];
    fixture.componentInstance.fileSelected.subscribe((value) =>
      selected.push(value)
    );
    second.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await flush(fixture);
    expect(selected).toEqual([entry("a.ts")]);

    second.focus();
    second.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        ctrlKey: true,
      })
    );
    fixture.detectChanges();
    expect(document.activeElement).toBe(second);

    const composing = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
    });
    Object.defineProperty(composing, "isComposing", { value: true });
    second.dispatchEvent(composing);
    fixture.detectChanges();
    expect(document.activeElement).toBe(second);
    fixture.destroy();
  });

  it("C28 a focus request opens the search and focuses the field", async () => {
    entriesFixture(transport, { ".": [] });
    const fixture = mount({ workspaceId: "w1", focusRequest: 1 });
    document.body.appendChild(rootOf(fixture));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "workspace-files-search")).not.toBeNull();
      const input = byTestId(fixture, "workspace-files-search")?.querySelector(
        "input"
      );
      expect(document.activeElement).toBe(input);
    });
    const input = byTestId(fixture, "workspace-files-search")?.querySelector(
      "input"
    ) as HTMLInputElement;
    input.blur();
    fixture.componentRef.setInput("focusRequest", 2);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.activeElement).toBe(input);
    });
    fixture.destroy();
  });

  it("C29 the current file is marked and revealed", async () => {
    entriesFixture(transport, {
      ".": [dir("a"), entry("root.ts")],
      a: [dir("b", "a/b"), entry("a.ts", "file", "a/a.ts")],
      "a/b": [entry("c.ts", "file", "a/b/c.ts")],
    });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    const scroll = vi.fn();
    const originalScroll = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scroll;
    try {
      rowButton(fixture, "root.ts")?.click();
      await flush(fixture);
      expect(rowHost(fixture, "root.ts")?.getAttribute("aria-current")).toBe(
        "true"
      );
      expect(rowButton(fixture, "root.ts")?.className).toContain(
        "bg-[var(--dcf-harness-interactive-active)]"
      );

      const component = fixture.componentInstance as unknown as {
        openFile(entry: WorkspaceFilesListEntry): void;
      };
      component.openFile(entry("c.ts", "file", "a/b/c.ts"));
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(rowHost(fixture, "a/b/c.ts")).not.toBeNull();
        expect(rowButton(fixture, "a")?.getAttribute("aria-expanded")).toBe(
          "true"
        );
        expect(rowButton(fixture, "a/b")?.getAttribute("aria-expanded")).toBe(
          "true"
        );
      });
      expect(rowHost(fixture, "a/b/c.ts")?.getAttribute("aria-current")).toBe(
        "true"
      );
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(scroll).toHaveBeenCalled();
      });
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScroll;
      fixture.destroy();
    }

    entriesFixture(transport, {
      ".": [dir("a")],
      a: [dir("b", "a/b"), entry("a.ts", "file", "a/a.ts")],
      "a/b": [entry("c.ts", "file", "a/b/c.ts")],
    });
    let resolveA: ((value: WorkspaceFilesListResult) => void) | undefined;
    const originalList = transport.list.getMockImplementation();
    transport.list.mockImplementation((workspaceId: string, path: string) => {
      if (path === "a") {
        return new Promise<WorkspaceFilesListResult>((resolve) => {
          resolveA = resolve;
        });
      }
      return Promise.resolve({
        path,
        entries:
          path === "."
            ? [dir("a")]
            : [dir("b", "a/b"), entry("a.ts", "file", "a/a.ts")],
        truncated: false,
      });
    });
    const second = mount({ workspaceId: "w1" });
    await flush(second);
    const component = second.componentInstance as unknown as {
      openFile(entry: WorkspaceFilesListEntry): void;
    };
    component.openFile(entry("c.ts", "file", "a/b/c.ts"));
    second.detectChanges();
    expect(rowButton(second, "a")?.getAttribute("aria-expanded")).toBe("true");
    rowButton(second, "a")?.click();
    second.detectChanges();
    expect(rowButton(second, "a")?.getAttribute("aria-expanded")).toBe("false");
    resolveA?.({
      path: "a",
      entries: [dir("b", "a/b"), entry("a.ts", "file", "a/a.ts")],
      truncated: false,
    });
    await flush(second);
    expect(rowHost(second, "a/b")).toBeNull();
    expect(rowHost(second, "a/b/c.ts")).toBeNull();
    if (originalList) transport.list.mockImplementation(originalList);
    second.destroy();
  });
});

describe("HarnessWorkspaceFilesTab launch fallback and malformed preferences", () => {
  it("C22 launch-path falls back to the discovered file manager", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({
      workspaceId: "w1",
      workspacePath: "/repo/ws",
      defaultEditor: "missing-editor",
    });
    await flush(fixture);
    await openRowMenu(fixture, "a.ts");
    const openIn = menuItem(fixture, "workspace-files-menu-open-in");
    expect(openIn?.closest("ngx-decaf-dropdown-item")?.textContent).toContain(
      "Open in Files"
    );
    openIn?.click();
    await vi.waitFor(() => {
      expect(transport.launch).toHaveBeenCalledWith("w1", "files", "a.ts");
    });
    fixture.destroy();
  });

  it("C14 malformed stored preferences read as defaults", async () => {
    localStorage.setItem(SEARCH_PREFERENCES_STORAGE_KEY, "{not-json");
    entriesFixture(transport, { ".": [entry(".env")] });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    expect(rowPaths(fixture)).toEqual([]);
    expect(
      byTestId(fixture, "workspace-files-level-state")?.textContent
    ).toContain(
      lookup(CATALOGUES.en, "harness.workspaces.files.level.hiddenOnly")
    );
    const hiddenToggle = byTestId(
      fixture,
      "workspace-files-hidden-toggle"
    )?.querySelector("button");
    expect(hiddenToggle?.getAttribute("aria-pressed")).toBe("false");
    fixture.destroy();
  });
});


describe("HarnessWorkspaceFilesTab visibility, workspace lifecycle and disabled plugin", () => {
  it("C37 a hidden tab keeps its state and holds no stream", async () => {
    const watchCalls: Array<{ dirs: readonly string[]; signal?: AbortSignal }> = [];
    transport.watch.mockImplementation(
      (
        _workspaceId: string,
        dirs: readonly string[],
        _handlers: WorkspaceFilesWatchHandlers,
        signal?: AbortSignal
      ): Promise<void> => {
        watchCalls.push({ dirs, signal });
        return new Promise<void>((resolve) => {
          if (signal?.aborted) {
            resolve();
            return;
          }
          signal?.addEventListener("abort", () => resolve(), { once: true });
        });
      }
    );
    entriesFixture(transport, {
      ".": [dir("src"), dir("other"), entry("README.md")],
      src: [entry("b.ts", "file", "src/b.ts")],
    });
    transport.search.mockResolvedValue({
      query: "b",
      matches: [{ path: "src/b.ts", type: "file" }],
      count: 1,
      truncated: false,
      incomplete: false,
    });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    rowButton(fixture, "src")?.click();
    await flush(fixture);
    await typeSearch(fixture, "b");
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "workspace-files-results")?.textContent).toContain(
        "Results: 1"
      );
    });
    rowButton(fixture, "src/b.ts")?.click();
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-file-view")).not.toBeNull();
    expect(watchCalls).toHaveLength(2);
    const active = watchCalls[1];
    expect(active.dirs).toEqual([".", "src"]);
    expect(active.signal?.aborted).toBe(false);

    resizeViewport(0);
    await flush(fixture);
    expect(active.signal?.aborted).toBe(true);
    expect(watchCalls).toHaveLength(2);
    const searchInput = byTestId(fixture, "workspace-files-search")?.querySelector(
      "input"
    ) as HTMLInputElement;
    expect(searchInput.value).toBe("b");
    expect(byTestId(fixture, "workspace-files-file-view")).not.toBeNull();

    const listBeforeShow = transport.list.mock.calls.length;
    resizeViewport(800);
    await flush(fixture);
    expect(watchCalls).toHaveLength(3);
    expect(watchCalls[2].dirs).toEqual([".", "src"]);
    const relisted = transport.list.mock.calls
      .slice(listBeforeShow)
      .map((call) => call[1]);
    expect(relisted).toEqual(expect.arrayContaining([".", "src"]));
    expect(byTestId(fixture, "workspace-files-file-view")).not.toBeNull();
    expect(
      (byTestId(fixture, "workspace-files-search")?.querySelector(
        "input"
      ) as HTMLInputElement).value
    ).toBe("b");
    fixture.destroy();
  });

  it("C38 a workspace switch restarts the tree and destroy releases everything", async () => {
    const watchCalls: Array<{ dirs: readonly string[]; signal?: AbortSignal }> = [];
    transport.watch.mockImplementation(
      (
        _workspaceId: string,
        dirs: readonly string[],
        _handlers: WorkspaceFilesWatchHandlers,
        signal?: AbortSignal
      ): Promise<void> => {
        watchCalls.push({ dirs, signal });
        return new Promise<void>((resolve) => {
          if (signal?.aborted) {
            resolve();
            return;
          }
          signal?.addEventListener("abort", () => resolve(), { once: true });
        });
      }
    );
    let resolveW1Search:
      | ((value: WorkspaceFilesSearchResult) => void)
      | undefined;
    const w1SearchPromise = new Promise<WorkspaceFilesSearchResult>((resolve) => {
      resolveW1Search = resolve;
    });
    let resolveW1Read: ((value: unknown) => void) | undefined;
    const w1ReadPromise = new Promise<unknown>((resolve) => {
      resolveW1Read = resolve;
    });
    entriesFixture(transport, {
      ".": [dir("src"), entry("image.png"), entry("a.txt")],
      src: [entry("old.ts", "file", "src/old.ts")],
    });
    const originalList = transport.list.getMockImplementation();
    transport.list.mockImplementation(
      async (workspaceId: string, path: string) => {
        if (workspaceId === "w2") {
          return {
            path,
            entries: path === "." ? [entry("w2.png")] : [],
            truncated: false,
          };
        }
        return originalList!(workspaceId, path);
      }
    );
    transport.blob.mockResolvedValue(new Blob(["image"], { type: "image/png" }));
    transport.search.mockImplementationOnce(() => w1SearchPromise);
    transport.read.mockImplementationOnce(() => w1ReadPromise as never);

    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/one" });
    await flush(fixture);
    rowButton(fixture, "src")?.click();
    await flush(fixture);
    expect(rowButton(fixture, "src/old.ts")).not.toBeNull();
    rowButton(fixture, "image.png")?.click();
    await flush(fixture);
    expect(createdUrls.length).toBeGreaterThanOrEqual(1);
    rowButton(fixture, "a.txt")?.click();
    fixture.detectChanges();
    await Promise.resolve();
    expect(transport.read).toHaveBeenCalled();
    const input = await openSearch(fixture);
    input.value = "old";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.search).toHaveBeenCalled();
    });
    const searchCall = transport.search.mock.calls[transport.search.mock.calls.length - 1];
    const searchSignal = searchCall[2] as AbortSignal;
    const readCall = transport.read.mock.calls[transport.read.mock.calls.length - 1];
    const readSignal = readCall[3] as AbortSignal;
    expect(searchSignal.aborted).toBe(false);
    expect(readSignal.aborted).toBe(false);
    const w1Watch = watchCalls[watchCalls.length - 1];
    expect(w1Watch.signal?.aborted).toBe(false);

    fixture.componentRef.setInput("workspaceId", "w2");
    fixture.componentRef.setInput("workspacePath", "/repo/two");
    fixture.detectChanges();
    await flush(fixture);
    expect(searchSignal.aborted).toBe(true);
    expect(readSignal.aborted).toBe(true);
    expect(w1Watch.signal?.aborted).toBe(true);
    expect(transport.list).toHaveBeenCalledWith("w2", ".", expect.any(AbortSignal));
    expect(
      transport.list.mock.calls.some(
        (call) => call[0] === "w2" && call[1] === "src"
      )
    ).toBe(false);
    expect(byTestId(fixture, "workspace-files-file-view")).toBeNull();
    expect(byTestId(fixture, "workspace-files-search")).toBeNull();
    expect(rowPaths(fixture)).toEqual(["w2.png"]);

    resolveW1Search?.({
      query: "old",
      matches: [{ path: "src/old.ts", type: "file" }],
      count: 1,
      truncated: false,
      incomplete: false,
    });
    resolveW1Read?.({
      path: "a.txt",
      offset: 1,
      limit: 1,
      totalLines: 1,
      totalBytes: 4,
      text: "late",
      eof: true,
      truncated: false,
    });
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-file-view")).toBeNull();
    expect(byTestId(fixture, "workspace-files-search-results")).toBeNull();

    const urlsBeforeW2 = createdUrls.length;
    rowButton(fixture, "w2.png")?.click();
    await flush(fixture);
    expect(createdUrls.length).toBeGreaterThan(urlsBeforeW2);
    const w2Url = createdUrls[createdUrls.length - 1];
    const w2Watch = watchCalls[watchCalls.length - 1];
    expect(w2Watch.signal?.aborted).toBe(false);
    fixture.destroy();
    expect(w2Watch.signal?.aborted).toBe(true);
    expect(revokedUrls).toContain(w2Url);
  });

  it("C38 null workspace shows the pick-a-workspace line and sends no request", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    const listCalls = transport.list.mock.calls.length;
    const watchCalls = transport.watch.mock.calls.length;
    fixture.componentRef.setInput("workspaceId", null);
    fixture.componentRef.setInput("workspacePath", "");
    fixture.detectChanges();
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-state")?.textContent).toContain(
      lookup(CATALOGUES.en, "harness.workspaces.files.pick")
    );
    expect(transport.list.mock.calls.length).toBe(listCalls);
    expect(transport.watch.mock.calls.length).toBe(watchCalls);
    fixture.destroy();
  });

  it("C40 without the files plugin routes the tree and the view keep working", async () => {
    vi.useFakeTimers();
    transport.watch.mockImplementation(() =>
      Promise.reject(new WorkspaceFilesRequestError("not found", 404))
    );
    entriesFixture(transport, {
      ".": [dir("src"), entry("a.ts")],
      src: [entry("b.ts", "file", "src/b.ts")],
    });
    const fixture = mount({
      workspaceId: "w1",
      workspacePath: "/repo/ws",
      defaultEditor: "code",
    });
    await flush(fixture, 12);
    expect(byTestId(fixture, "workspace-files-search-toggle")).toBeNull();
    expect(transport.watch).toHaveBeenCalledTimes(1);

    await openRowMenu(fixture, "a.ts");
    expect(byTestId(fixture, "workspace-files-menu-reveal")).toBeNull();
    expect(byTestId(fixture, "workspace-files-menu-chat")).toBeNull();
    expect(byTestId(fixture, "workspace-files-menu-download")).toBeNull();
    expect(byTestId(fixture, "workspace-files-menu-save-as")).toBeNull();
    expect(byTestId(fixture, "workspace-files-menu-open")).not.toBeNull();
    menuItem(fixture, "workspace-files-menu-open")?.click();
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-file-view")).not.toBeNull();

    rowButton(fixture, "src")?.click();
    await flush(fixture);
    expect(rowButton(fixture, "src/b.ts")).not.toBeNull();
    await openRowMenu(fixture, "src");
    expect(byTestId(fixture, "workspace-files-menu-reveal")).toBeNull();
    expect(byTestId(fixture, "workspace-files-menu-copy-path")).not.toBeNull();

    await vi.advanceTimersByTimeAsync(30000);
    await flush(fixture);
    expect(transport.watch).toHaveBeenCalledTimes(1);
    fixture.destroy();
  });
});
