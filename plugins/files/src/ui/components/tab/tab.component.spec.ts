import { ElementRef, signal } from "@angular/core";
import type { ComponentFixture } from "@angular/core/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import type {
  IWorkspaceFilesTransport,
  WorkspaceFilesListEntry,
  WorkspaceFilesListResult,
  WorkspaceFilesSearchQuery,
  WorkspaceFilesSearchResult,
} from "../../../shared/workspace-files";
import { WorkspaceFilesRequestError } from "../../../shared/workspace-files";
import { WORKSPACE_FILES_CHAT } from "../../transport/chat";
import type { WorkspaceFilesChat } from "../../transport/chat";
import { WORKSPACE_FILES_TABS } from "../../transport/tabs";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { WORKSPACE_FILES_TRANSPORT } from "../../transport/workspace.transport";
import { WORKSPACE_FILES_EXTRAS } from "../../transport/extras.transport";
import { SEARCH_PREFERENCES_STORAGE_KEY } from "../../helpers/search-preferences";
import { HarnessWorkspaceFilesTab } from "./tab.component";
import { dropFileBuffer, keepFileBuffer } from "../../helpers/buffers";
import { filesSplitView } from "../../helpers/split-view";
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
type Catalogue = Record<string, unknown>;

const merge = (base: Catalogue, over: Catalogue): Catalogue =>
  Object.entries(over).reduce<Catalogue>(
    (result, [key, value]) => ({
      ...result,
      [key]:
        value && typeof value === "object"
          ? merge((result[key] ?? {}) as Catalogue, value as Catalogue)
          : value,
    }),
    base
  );

/** The catalogue of the application with that of the plugin, as the running application has it. */
const catalogue = (language: "en" | "pt"): Catalogue =>
  merge(
    JSON.parse(readFileSync(join(ROOT, `src/frontend/src/assets/i18n/${language}.json`), "utf8")),
    JSON.parse(readFileSync(join(ROOT, `plugins/files/src/ui/i18n/${language}.json`), "utf8"))
  );

const CATALOGUES = { en: catalogue("en"), pt: catalogue("pt") };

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
  // The tree route answers like the list route unless a case says otherwise.
  const tree = vi.fn((workspaceId: string, path: string, signal?: AbortSignal) =>
    (list as unknown as (...args: unknown[]) => Promise<WorkspaceFilesListResult>)(
      workspaceId,
      path,
      signal
    )
  );
  const settings = vi.fn(async () => ({ pinnedApps: [] as string[] }));
  const saveSetting = vi.fn(async () => ({ pinnedApps: [] as string[] }));
  const openDefault = vi.fn(async (_workspaceId: string, path: string) => ({
    opened: true as const,
    path,
    action: "open" as const,
  }));
  // Off unless a case serves content: the tab then reads through the core route.
  const content = vi.fn(async () => {
    throw new WorkspaceFilesRequestError("not found", 404);
  });
  const create = vi.fn(async (_w: string, path: string, kind: string) => ({ path, kind }));
  const rename = vi.fn(async (_w: string, path: string, name: string) => ({
    path: path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) + name : name,
  }));
  const remove = vi.fn(async (_w: string, path: string) => ({ path }));
  const upload = vi.fn(async (_w: string, path: string) => ({ path, size: 1 }));
  return {
    upload,
    create,
    rename,
    remove,
    content,
    settings,
    saveSetting,
    openDefault,
    list,
    tree,
    read,
    blob,
    search,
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
let originalCreateObjectUrl: PropertyDescriptor | undefined;
let originalRevokeObjectUrl: PropertyDescriptor | undefined;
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

/** Items observed now, each with what the tab gave to be called. */
const observed = new Map<string, () => void>();
const updates = {
  observe: vi.fn((_name: string, id: string, changed: () => void) => {
    observed.set(id, changed);
    return () => void observed.delete(id);
  }),
};
/** Folders observed now, as `workspace:dir`, in the order they started. */
function observedFolders(): string[] {
  return [...observed.keys()].map((id) => (JSON.parse(id) as string[]).join(":"));
}
function folderChanged(dir: string): void {
  observed.get(JSON.stringify(["w1", dir]))?.();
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
      { provide: WORKSPACE_FILES_TRANSPORT, useValue: fake },
      { provide: HARNESS_UPDATES, useValue: updates },
      {
        provide: WORKSPACE_FILES_EXTRAS,
        useValue: {
          list: vi.fn(async () => []),
          file: vi.fn(async () => new Blob([])),
          events: vi.fn(async () => undefined),
          install: vi.fn(),
          cancel: vi.fn(),
          remove: vi.fn(),
        },
      },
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
  times = 14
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

/** Opens the tree beside the open file, which starts closed (AC 215). */
async function showTree(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>
): Promise<void> {
  await flush(fixture, 2);
  if (byTestId(fixture, "workspace-files-tree-pane")) return;
  byTestId(fixture, "workspace-files-tree-toggle")?.querySelector("button")?.click();
  await flush(fixture, 2);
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
  filesSplitView.set(true);
  observed.clear();
  updates.observe.mockClear();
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

  originalCreateObjectUrl = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
  originalRevokeObjectUrl = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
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
  // jsdom has neither: what is not removed stays read-only for the specs that run after this one.
  if (originalCreateObjectUrl) Object.defineProperty(URL, "createObjectURL", originalCreateObjectUrl);
  else Reflect.deleteProperty(URL, "createObjectURL");
  if (originalRevokeObjectUrl) Object.defineProperty(URL, "revokeObjectURL", originalRevokeObjectUrl);
  else Reflect.deleteProperty(URL, "revokeObjectURL");
  HTMLAnchorElement.prototype.click = originalAnchorClick;
  Reflect.deleteProperty(globalThis as Record<string, unknown>, "showSaveFilePicker");
  localStorage.clear();
  document.body.replaceChildren();
  TestBed.resetTestingModule();
});

// jsdom has no layout; CodeMirror measures text ranges.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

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

  it("C2 levels sort by name or type with folders first", async () => {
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
      "file10",
      "file2",
    ]);
    const pick = async (id: string): Promise<void> => {
      byTestId(fixture, "workspace-files-sort")?.querySelector("button")?.click();
      await flush(fixture);
      const item = byTestId(fixture, `workspace-files-sort-menu-${id}`)!;
      (item.querySelector<HTMLElement>("button, ion-item, a, li") ?? item).click();
      await flush(fixture);
    };
    await pick("dirsFirst");
    expect(rowPaths(fixture)).toEqual(["a", "alpha", "B", "file10", "file2", "Zeta"]);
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
        entry("a.pdf"),
        entry("a.xlsx"),
        entry("a.zip"),
      ],
      src: [entry("x.ts", "file", "src/x.ts")],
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
    expect(component.rowIcon(entry("a.pdf"))).toBe("file-type-pdf");
    expect(component.rowIcon(entry("a.xlsx"))).toBe("file-spreadsheet");
    expect(component.rowIcon(entry("a.zip"))).toBe("file-zip");
    expect(rowHost(fixture, "src")?.querySelector('[name="chevron-right"], ngx-decaf-icon')).not.toBeNull();
    rowButton(fixture, "src")?.click();
    await flush(fixture);
    expect(component.rowIcon(dir("src"))).toBe("folder-open");
    fixture.destroy();
  });

  it("C4 hidden entries are always listed and dimmed", async () => {
    entriesFixture(transport, {
      ".": [entry(".env"), dir(".git"), dir("src")],
    });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    expect(rowPaths(fixture)).toEqual([".git", "src", ".env"]);
    expect(rowButton(fixture, ".env")?.className).toContain("opacity-70");
    // The eye is a search option: it never hides a row of the tree.
    byTestId(fixture, "workspace-files-hidden-toggle")?.querySelector("button")?.click();
    await flush(fixture);
    expect(rowPaths(fixture)).toEqual([".git", "src", ".env"]);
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

  it("C6 rows use the row height and indent", async () => {
    entriesFixture(transport, {
      ".": [dir("src")],
      src: [entry("app.ts", "file", "src/app.ts")],
    });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-root")?.textContent).toContain("ws");
    rowButton(fixture, "src")?.click();
    await flush(fixture);
    const rowClasses = harnessWorkspaceFilesTabTheme.row.split(/\s+/);
    const indent =
      "pl-[min(calc(var(--dcf-files-level,0)*22px_+_6px),calc(100cqw_-_168px))]";
    for (const token of ["h-7", "w-full", indent]) {
      expect(rowClasses).toContain(token);
    }
    expect(
      harnessWorkspaceFilesTabTheme.rowWrap.split(/\s+/)
    ).toContain("[container-type:inline-size]");
    expect(
      harnessWorkspaceFilesTabTheme.treeList.split(/\s+/)
    ).toContain("[container-type:inline-size]");
    expect(rowHost(fixture, "src/app.ts")?.style.getPropertyValue("--dcf-files-level")).toBe("2");
    const labelClasses = harnessWorkspaceFilesTabTheme.rowLabel.split(/\s+/);
    expect(labelClasses).toContain("text-ellipsis");
    expect(rowButton(fixture, "src")!.className).toMatch(/\bdark:/);
    rowButton(fixture, "src/app.ts")?.click();
    await showTree(fixture);
    await flush(fixture);
    expect(rowButton(fixture, "src/app.ts")?.className).toContain(
      "bg-[var(--dcf-harness-interactive-active)]"
    );
    fixture.destroy();
  });

  it("C1 folders open after their listing and remember what was open below", async () => {
    entriesFixture(transport, {
      ".": [dir("a"), dir("empty")],
      a: [dir("b", "a/b")],
      "a/b": [entry("c.ts", "file", "a/b/c.ts")],
    });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    rowButton(fixture, "empty")?.click();
    await flush(fixture);
    expect(rowButton(fixture, "empty")?.getAttribute("aria-expanded")).toBe("false");
    rowButton(fixture, "a")?.click();
    await flush(fixture);
    rowButton(fixture, "a/b")?.click();
    await flush(fixture);
    rowButton(fixture, "a")?.click();
    await flush(fixture);
    expect(rowPaths(fixture)).toEqual(["a", "empty"]);
    // A change below a closed folder is not listed again.
    transport.tree.mockClear();
    rowButton(fixture, "a")?.click();
    await flush(fixture);
    expect(rowPaths(fixture)).toContain("a/b/c.ts");
    expect(transport.tree).toHaveBeenCalledWith("w1", "a/b", expect.any(AbortSignal));
    fixture.destroy();
  });

  it("C7 links are marked and a 404 of the tree route falls back to the list", async () => {
    transport.tree.mockRejectedValue(new WorkspaceFilesRequestError("off", 404));
    entriesFixture(transport, {
      ".": [
        { ...dir("linked"), link: true },
        { ...entry("gone"), broken: true },
      ] as unknown as WorkspaceFilesListEntry[],
    });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    expect(transport.list).toHaveBeenCalledWith("w1", ".", expect.any(AbortSignal));
    expect(rowHost(fixture, "linked")?.textContent).toContain(
      lookup(CATALOGUES.en, "harness.workspaces.files.link")
    );
    expect(rowHost(fixture, "gone")?.textContent).toContain(
      lookup(CATALOGUES.en, "harness.workspaces.files.brokenLink")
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
  it("C16 header holds search, rules, sort and refresh in order", async () => {
    entriesFixture(transport, { ".": [] });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/home/dev/ws" });
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-path")).toBeNull();
    expect(
      byTestId(fixture, "workspace-files-root")?.querySelector('[title="/home/dev/ws"]')?.textContent
    ).toBe("ws");
    const html = byTestId(fixture, "workspace-files-header")!.innerHTML;
    const order = [
      'data-testid="workspace-files-search"',
      "workspace-files-search-settings-toggle",
      "workspace-files-sort",
      "workspace-files-reload",
    ].map((mark) => html.indexOf(mark));
    expect(order.every((index) => index > -1)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(rootOf(fixture).querySelector("ngx-decaf-harness-open-in-app-button")).toBeNull();
    expect(byTestId(fixture, "workspace-files-opener")).toBeNull();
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

  it("C25 C19 the tab observes the folders it shows and lists again only a shown one", async () => {
    entriesFixture(transport, {
      ".": [dir("src"), dir("lib")],
      src: [entry("a.ts", "file", "src/a.ts")],
    });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    expect(observedFolders()).toEqual(["w1:."]);
    rowButton(fixture, "src")?.click();
    await flush(fixture);
    expect(observedFolders()).toEqual(["w1:.", "w1:src"]);
    // The root was observed once: opening a folder only adds it.
    expect(updates.observe).toHaveBeenCalledTimes(2);

    const listCallsBeforeChange = transport.list.mock.calls.length;
    folderChanged("src");
    await flush(fixture);
    expect(transport.list.mock.calls.length).toBe(listCallsBeforeChange + 1);
    expect(transport.list).toHaveBeenLastCalledWith(
      "w1",
      "src",
      expect.any(AbortSignal)
    );
    const listCallsBeforeCollapsed = transport.list.mock.calls.length;
    rowButton(fixture, "src")?.click();
    await flush(fixture);
    expect(observedFolders()).toEqual(["w1:."]);
    folderChanged("lib");
    folderChanged("src");
    await flush(fixture);
    expect(transport.list.mock.calls.length).toBe(listCallsBeforeCollapsed);
    fixture.destroy();
  });
});

async function openSearch(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>
): Promise<HTMLInputElement> {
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
    expect(input.getAttribute("aria-label")).toBe(
      lookup(CATALOGUES.en, "harness.workspaces.files.settings.addPlaceholder")
    );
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
  return byTestId<HTMLButtonElement>(fixture, testId) as HTMLButtonElement | null;
}

function menuItemIds(
  fixture: ComponentFixture<HarnessWorkspaceFilesTab>
): string[] {
  return allByTestId(fixture, "workspace-files-menu")
    .flatMap((menu) =>
      Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'))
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
  const ids = (...names: string[]) => names.map((name) => `workspace-files-menu-${name}`);
  const openMount = async () => {
    entriesFixture(transport, {
      ".": [dir("src"), entry("a.ts"), entry("my file.ts")],
    });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    document.body.appendChild(rootOf(fixture));
    await flush(fixture);
    return fixture;
  };
  const openRootMenu = async (fixture: ComponentFixture<HarnessWorkspaceFilesTab>) => {
    byTestId(fixture, "workspace-files-root")?.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true })
    );
    await flush(fixture, 2);
  };
  const pick = async (fixture: ComponentFixture<HarnessWorkspaceFilesTab>, name: string) => {
    menuItem(fixture, `workspace-files-menu-${name}`)?.click();
    await flush(fixture);
  };
  const clickIn = async (fixture: ComponentFixture<HarnessWorkspaceFilesTab>, testId: string) => {
    byTestId(fixture, testId)?.querySelector("button")?.click();
    await flush(fixture);
  };

  it("C21 menus of file folder and root follow the fixed order", async () => {
    const fixture = await openMount();
    await openRowMenu(fixture, "a.ts");
    expect(menuItemIds(fixture)).toEqual(
      ids("open-default", "open-with", "reveal", "download", "open", "chat", "save-as", "copy-relative", "copy-absolute", "rename", "delete")
    );
    menuItem(fixture, "workspace-files-menu-open-default")?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-menu")).toBeNull();
    expect(document.activeElement).toBe(rowButton(fixture, "a.ts"));
    const folder = ids("open-with", "reveal", "chat", "copy-relative", "copy-absolute", "upload", "new-file", "new-folder", "rename", "delete");
    const root = ids("open-with", "reveal", "chat", "copy-relative", "copy-absolute", "upload", "new-file", "new-folder");
    await openRowMenu(fixture, "src");
    expect(menuItemIds(fixture)).toEqual(folder);
    await openRootMenu(fixture);
    expect(menuItemIds(fixture)).toEqual(root);
    fixture.destroy();
  });

  it("C22 each menu item performs its action and failures raise an alert", async () => {
    const fixture = await openMount();
    await openRowMenu(fixture, "a.ts");
    await pick(fixture, "open-default");
    expect(transport.openDefault).toHaveBeenCalledWith("w1", "a.ts");
    await openRowMenu(fixture, "a.ts");
    await pick(fixture, "reveal");
    expect(transport.reveal).toHaveBeenCalledWith("w1", "a.ts");
    await openRowMenu(fixture, "a.ts");
    await pick(fixture, "download");
    expect(transport.download).toHaveBeenCalledWith("w1", "a.ts");
    await openRowMenu(fixture, "a.ts");
    await pick(fixture, "open-with");
    await pick(fixture, "with-code");
    expect(transport.launch).toHaveBeenCalledWith("w1", "code", "a.ts");

    vi.useFakeTimers();
    await openRowMenu(fixture, "a.ts");
    await pick(fixture, "copy-absolute");
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("/repo/ws/a.ts");
    expect(byTestId(fixture, "workspace-files-copied")).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1200);
    fixture.detectChanges();
    expect(byTestId(fixture, "workspace-files-copied")).toBeNull();
    await openRowMenu(fixture, "a.ts");
    await pick(fixture, "copy-relative");
    expect(navigator.clipboard.writeText).toHaveBeenLastCalledWith("a.ts");

    transport.reveal.mockRejectedValueOnce(new Error("no opener"));
    await openRowMenu(fixture, "a.ts");
    await pick(fixture, "reveal");
    expect(byTestId(fixture, "workspace-files-alert")?.textContent).toContain("no opener");
    await clickIn(fixture, "workspace-files-alert-close");
    expect(byTestId(fixture, "workspace-files-alert")).toBeNull();
    fixture.destroy();
  });

  it("C85 the root menu Open with lists and launches every application on the root", async () => {
    const fixture = await openMount();
    await openRootMenu(fixture);
    await pick(fixture, "open-with");
    expect(
      Array.from(
        allByTestId(fixture, "workspace-files-menu")[0].querySelectorAll<HTMLElement>(
          '[data-testid="workspace-files-menu-submenu"] [data-row]'
        )
      ).map((row) => row.getAttribute("data-testid"))
    ).toEqual(["workspace-files-menu-with-code", "workspace-files-menu-with-files"]);
    await pick(fixture, "with-code");
    expect(transport.launch).toHaveBeenCalledWith("w1", "code", ".");
    await openRootMenu(fixture);
    await pick(fixture, "open-with");
    await pick(fixture, "with-files-action");
    expect(transport.saveSetting).toHaveBeenCalledWith({ field: "pinnedApps", value: ["files"] });
    fixture.destroy();
  });

  it("C86 tree rows carry their full name, compact indent and never scroll sideways", async () => {
    const longName =
      "a-very-long-file-name-that-never-fits-inside-the-narrow-tree-panel-of-the-right-side-bar.ts";
    const twiceNested = "deep/inner/deeper";
    entriesFixture(transport, {
      ".": [dir("deep"), entry(longName)],
      deep: [dir("inner", "deep/inner")],
      "deep/inner": [dir("deeper", twiceNested), entry(longName, "file", `deep/inner/${longName}`)],
      [twiceNested]: [entry(longName, "file", `${twiceNested}/${longName}`)],
    });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    rowButton(fixture, "deep")?.click();
    await flush(fixture);
    rowButton(fixture, "deep/inner")?.click();
    await flush(fixture);
    rowButton(fixture, twiceNested)?.click();
    await flush(fixture);
    expect(rowHost(fixture, longName)?.getAttribute("title")).toBe(longName);
    expect(rowHost(fixture, `deep/inner/${longName}`)?.getAttribute("title")).toBe(longName);
    const tokens = harnessWorkspaceFilesTabTheme.rowHost.split(/\s+/).filter(Boolean);
    expect(tokens.length).toBeGreaterThan(0);
    for (const [path, level] of [
      ["deep", "1"],
      ["deep/inner", "2"],
      [twiceNested, "3"],
    ] as const) {
      const host = rowHost(fixture, path);
      expect(host).not.toBeNull();
      for (const token of tokens) expect(host!.classList.contains(token)).toBe(true);
      expect(host!.style.getPropertyValue("--dcf-files-level")).toBe(level);
    }
    const nameRow = harnessWorkspaceFilesTabTheme.nameRow.split(/\s+/);
    expect(nameRow).toContain(
      "pl-[min(calc(var(--dcf-files-level,0)*22px_+_6px),calc(100cqw_-_168px))]"
    );
    expect(byTestId(fixture, "workspace-files-list")?.className).toContain("overflow-x-hidden");
    expect(byTestId(fixture, "workspace-files-list")?.className).toContain("min-w-0");
    transport.search.mockResolvedValue({
      query: "long",
      matches: [{ path: longName, type: "file" }],
      count: 1,
      truncated: false,
      incomplete: false,
    });
    const input = rootOf(fixture).querySelector<HTMLInputElement>(
      '[data-testid="workspace-files-search"] input'
    )!;
    input.value = "long";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "workspace-files-search-results")).not.toBeNull();
    });
    expect(rowHost(fixture, longName)?.getAttribute("title")).toBe(longName);
    expect(byTestId(fixture, "workspace-files-search-results")?.className).toContain("overflow-x-hidden");
    fixture.destroy();
  });

  it("C26 menus drop the applications when open-with is disabled", async () => {
    transport.apps.mockRejectedValue(new WorkspaceFilesRequestError("off", 404));
    const fixture = await openMount();
    await openRowMenu(fixture, "a.ts");
    expect(menuItemIds(fixture)).toEqual(
      ids("open-default", "reveal", "download", "open", "chat", "save-as", "copy-relative", "copy-absolute", "rename", "delete")
    );
    fixture.destroy();
  });

  it("C61 pins stay on the first level and rows add to the chat", async () => {
    const fixture = await openMount();
    await openRowMenu(fixture, "a.ts");
    await pick(fixture, "open-with");
    await pick(fixture, "with-code-action");
    expect(transport.saveSetting).toHaveBeenCalledWith({ field: "pinnedApps", value: ["code"] });
    await openRowMenu(fixture, "src");
    expect(menuItemIds(fixture)[0]).toBe("workspace-files-menu-app-code");

    const chat = (path: string) =>
      rowHost(fixture, path)!.parentElement!.querySelector<HTMLButtonElement>(
        '[data-testid="workspace-files-row-chat"] button'
      )!;
    chat("a.ts").click();
    chat("src").click();
    byTestId(fixture, "workspace-files-root")
      ?.querySelector<HTMLButtonElement>('[data-testid="workspace-files-row-chat"] button')
      ?.click();
    chat("my file.ts").click();
    expect((chatReceiver.addReference as Mock).mock.calls).toEqual([["a.ts"], ["src/"], ["./"], ["my file.ts"]]);
    expect(chat("my file.ts").disabled).toBe(false);

    const addQuote = vi.fn();
    chatReceiver.addQuote = addQuote;
    chat("src").click();
    chat("my file.ts").click();
    expect(addQuote).toHaveBeenNthCalledWith(1, { kind: "folder", path: "src", text: "@src/" });
    expect(addQuote).toHaveBeenNthCalledWith(2, { kind: "file", path: "my file.ts", text: '@"my file.ts"' });
    fixture.destroy();
  });

  it("tells the tabs of a delete in the workspace it was done in, and says unsaved text goes too", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const tabs = { openFile: vi.fn(), moved: vi.fn(), mayRemove: vi.fn(async () => true) };
    TestBed.overrideProvider(WORKSPACE_FILES_TABS, { useValue: tabs });
    let removed!: () => void;
    transport.remove.mockImplementation(() => new Promise<void>((resolve) => (removed = resolve)));
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    const confirm = vi
      .spyOn(fixture.componentInstance as unknown as { confirmDelete(name: string, key: string): Promise<boolean> }, "confirmDelete")
      .mockResolvedValue(true);
    keepFileBuffer("/repo/ws::a.ts", { text: "x", saved: "", version: "v" });
    await openRowMenu(fixture, "a.ts");
    await pick(fixture, "delete");
    expect(confirm).toHaveBeenCalledWith("a.ts", "harness.workspaces.files.deleteUnsavedFileMessage");
    fixture.componentRef.setInput("workspacePath", "/repo/other");
    await flush(fixture, 2);
    removed();
    await flush(fixture);
    expect(tabs.moved).toHaveBeenCalledWith("a.ts", null, { workspaceId: "w1", root: "/repo/ws" });
    dropFileBuffer("/repo/ws::a.ts");
  });

  it("keeps the file opened in place over a remount", async () => {
    transport.content.mockResolvedValue({ path: "src/b.ts", kind: "text", content: "b", version: "v", size: 1, writable: true });
    const saveState = vi.fn();
    const first = mount({ workspaceId: "w1", workspacePath: "/repo/ws", saveState });
    await flush(first);
    first.componentRef.setInput("openRequest", null);
    (first.componentInstance as unknown as { openHere(e: WorkspaceFilesListEntry): void }).openHere({ name: "b.ts", path: "src/b.ts", type: "file" } as WorkspaceFilesListEntry);
    await flush(first);
    expect(saveState).toHaveBeenLastCalledWith({ path: "src/b.ts" });
    first.destroy();
    const second = mount({ workspaceId: "w1", workspacePath: "/repo/ws", savedState: { path: "src/b.ts" }, saveState });
    await flush(second);
    expect((second.componentInstance as unknown as { currentFile(): { path: string } | null }).currentFile()?.path).toBe("src/b.ts");
  });

  it("C66 entries are created renamed and deleted in the tree", async () => {
    const fixture = await openMount();
    const confirm = vi
      .spyOn(fixture.componentInstance as unknown as { confirmDelete(): Promise<boolean> }, "confirmDelete")
      .mockResolvedValue(false);
    const field = () => byTestId<HTMLInputElement>(fixture, "workspace-files-name")!;
    const enter = async (value: string) => {
      field().value = value;
      field().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await flush(fixture);
    };
    await openRowMenu(fixture, "a.ts");
    await pick(fixture, "rename");
    await enter("x/y");
    expect(transport.rename).not.toHaveBeenCalled();
    await enter("b.ts");
    expect(transport.rename).toHaveBeenCalledWith("w1", "a.ts", "b.ts");

    await openRowMenu(fixture, "src");
    await pick(fixture, "new-file");
    await enter("n.ts");
    expect(transport.create).toHaveBeenCalledWith("w1", "src/n.ts", "file");
    await showTree(fixture);

    await openRowMenu(fixture, "a.ts");
    await pick(fixture, "delete");
    expect(transport.remove).not.toHaveBeenCalled();
    confirm.mockResolvedValue(true);
    await openRowMenu(fixture, "a.ts");
    await pick(fixture, "delete");
    expect(transport.remove).toHaveBeenCalledWith("w1", "a.ts");
    fixture.destroy();
  });

  it("C67 uploads ask before replacing", async () => {
    const fixture = await openMount();
    const confirm = vi
      .spyOn(fixture.componentInstance as unknown as { confirmReplace(): Promise<boolean> }, "confirmReplace")
      .mockResolvedValue(true);
    transport.upload.mockRejectedValueOnce(new WorkspaceFilesRequestError("exists", 409));
    const picker = byTestId<HTMLInputElement>(fixture, "workspace-files-picker")!;
    byTestId(fixture, "workspace-files-upload")?.querySelector("button")?.click();
    Object.defineProperty(picker, "files", { configurable: true, value: [new File(["x"], "a.ts")] });
    picker.dispatchEvent(new Event("change"));
    await flush(fixture);
    expect(confirm).toHaveBeenCalledWith("a.ts");
    expect(transport.upload.mock.calls.map((call) => [call[1], call[3]])).toEqual([
      ["a.ts", false],
      ["a.ts", true],
    ]);
    expect(byTestId(fixture, "workspace-files-upload-result")).not.toBeNull();
    fixture.destroy();
  });

  it("C22 add to chat is absent when no host provides the token", async () => {
    configureTestBed(transport);
    const fixture = await openMount();
    expect(byTestId(fixture, "workspace-files-row-chat")).toBeNull();
    fixture.destroy();
  });
});

describe("HarnessWorkspaceFilesTab file view, layout and keyboard", () => {
  it("C30 a file replaces the tree and the tree docks on the right", async () => {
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
    expect(byTestId(fixture, "workspace-files-tree-pane")).toBeNull();
    byTestId(fixture, "workspace-files-tree-toggle")?.querySelector("button")?.click();
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-tree-pane")?.className).toContain("order-last");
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

  it("C31 the tree covers a narrow panel and closes on a choice", async () => {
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
    byTestId(fixture, "workspace-files-tree-toggle")?.querySelector("button")?.click();
    await flush(fixture);
    const separator = byTestId(fixture, "workspace-files-separator");
    expect(separator).not.toBeNull();
    expect(separator?.getAttribute("role")).toBe("separator");
    expect(separator?.getAttribute("aria-orientation")).toBe("vertical");
    expect(separator?.getAttribute("aria-valuemin")).toBe("160");
    expect(separator?.getAttribute("aria-valuemax")).toBe("480");
    expect(separator?.getAttribute("aria-valuenow")).toBe("240");

    separator?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
    fixture.detectChanges();
    expect(separator?.getAttribute("aria-valuenow")).toBe("260");
    separator?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    fixture.detectChanges();
    expect(separator?.getAttribute("aria-valuenow")).toBe("240");
    separator?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home", bubbles: true })
    );
    fixture.detectChanges();
    expect(separator?.getAttribute("aria-valuenow")).toBe("160");
    separator?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "End", bubbles: true })
    );
    fixture.detectChanges();
    expect(separator?.getAttribute("aria-valuenow")).toBe("480");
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
      new MouseEvent("pointermove", { bubbles: true, clientX: 60 })
    );
    document.dispatchEvent(
      new MouseEvent("pointerup", { bubbles: true, clientX: 60 })
    );
    fixture.detectChanges();
    expect(separator?.getAttribute("aria-valuenow")).toBe("200");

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

  it("in the menu a file opens in the right panel, also with open in place on", async () => {
    entriesFixture(transport, { ".": [entry("a.ts"), entry("b.ts")] });
    transport.settings.mockResolvedValue({ pinnedApps: [], openInPlace: true });
    const openFile = vi.fn();
    TestBed.overrideProvider(WORKSPACE_FILES_TABS, { useValue: { openFile } });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws", treeOnly: true });
    await flush(fixture);
    rowButton(fixture, "a.ts")?.click();
    await flush(fixture);
    expect(openFile.mock.calls).toEqual([["a.ts"]]);
    expect(byTestId(fixture, "workspace-files-file-view")).toBeNull();
    expect(rowHost(fixture, "a.ts")?.getAttribute("aria-current")).toBe("true");
    expect(rowHost(fixture, "b.ts")?.getAttribute("aria-current")).toBeNull();
    fixture.destroy();
  });

  it("in the menu the header has the search and one menu", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws", treeOnly: true });
    await flush(fixture);
    const header = byTestId(fixture, "workspace-files-header")!;
    expect(header.querySelector('[data-testid="workspace-files-search"]')).not.toBeNull();
    expect(header.querySelectorAll("ngx-decaf-button")).toHaveLength(1);
    byTestId(fixture, "workspace-files-more")?.querySelector("button")?.click();
    await flush(fixture);
    const rows = allByTestId(fixture, "workspace-files-more-menu").flatMap((menu) =>
      Array.from(menu.querySelectorAll('[role^="menuitem"]'), (row) => row.getAttribute("data-testid"))
    );
    expect(rows).toEqual(
      ["new-file", "new-folder", "copy-path", "hidden", "settings", "sort", "reload", "upload", "upload-folder"].map(
        (id) => `workspace-files-more-menu-${id}`
      )
    );
    fixture.destroy();
  });

  it("in tree mode the tree takes the whole menu: no root row, the name once, the close and the short search", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({
      workspaceId: "w1",
      workspacePath: "/repo/ws",
      treeOnly: true,
      treeTitle: "ws",
    });
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-root")).toBeNull();
    const named = Array.from(rootOf(fixture).querySelectorAll("*")).filter(
      (element) => element.children.length === 0 && element.textContent?.trim() === "ws"
    );
    expect(named).toHaveLength(1);
    const title = byTestId(fixture, "workspace-files-tree-title")!;
    expect(title.textContent).toBe("ws");
    expect(allByTestId(fixture, "workspace-files-tree-title")).toHaveLength(1);
    const header = byTestId(fixture, "workspace-files-header")!;
    expect(header.querySelector('[data-testid="workspace-files-search"]')).not.toBeNull();
    expect(header.querySelector('[placeholder="Search files"]')).not.toBeNull();
    expect(byTestId(fixture, "sessions-list-view-close")).not.toBeNull();
    expect(rowHost(fixture, "a.ts")?.style.getPropertyValue("--dcf-files-level")).toBe("0");
    const closed = vi.fn();
    fixture.componentInstance.closeEvent.subscribe(closed);
    byTestId(fixture, "sessions-list-view-close")?.querySelector("button")?.click();
    expect(closed).toHaveBeenCalledOnce();
    fixture.destroy();
  });

  it("copy path of the tree root copies the absolute folder", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({
      workspaceId: "w1",
      workspacePath: "/repo/ws",
      treeOnly: true,
      treeTitle: "ws",
    });
    await flush(fixture);
    byTestId(fixture, "workspace-files-more")?.querySelector("button")?.click();
    await flush(fixture, 2);
    byTestId(fixture, "workspace-files-more-menu-copy-path")?.click();
    await flush(fixture);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("/repo/ws");
    fixture.destroy();
  });

  it("the menu of the tree creates a file at the root", async () => {
    entriesFixture(transport, { ".": [] });
    const fixture = mount({
      workspaceId: "w1",
      workspacePath: "/repo/ws",
      treeOnly: true,
      treeTitle: "ws",
    });
    await flush(fixture);
    byTestId(fixture, "workspace-files-more")?.querySelector("button")?.click();
    await flush(fixture, 2);
    byTestId(fixture, "workspace-files-more-menu-new-file")?.click();
    await flush(fixture, 2);
    const field = byTestId<HTMLInputElement>(fixture, "workspace-files-name");
    expect(field).not.toBeNull();
    field!.value = "new.ts";
    field!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush(fixture);
    expect(transport.create).toHaveBeenCalledWith("w1", "new.ts", "file");
    fixture.destroy();
  });

  it("the empty area of the tree alone brings the context menu of the root", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({
      workspaceId: "w1",
      workspacePath: "/repo/ws",
      treeOnly: true,
      treeTitle: "ws",
    });
    await flush(fixture);
    byTestId(fixture, "workspace-files-tree-pane")?.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 80, clientY: 80 })
    );
    await flush(fixture, 2);
    expect(menuItemIds(fixture)).toContain("workspace-files-menu-new-file");
    expect(menuItemIds(fixture)).toContain("workspace-files-menu-new-folder");
    fixture.destroy();
  });

  it("the search of the tree alone opens and takes the focus when the view asks for it", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({
      workspaceId: "w1",
      workspacePath: "/repo/ws",
      treeOnly: true,
      treeTitle: "ws",
      focusRequest: "w1",
    });
    await flush(fixture);
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        byTestId(fixture, "workspace-files-search")?.querySelector("input")
      )
    );
    fixture.destroy();
  });

  it("C84 with a host of tabs a file opens in its own tab, and a tab shows what it is asked", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const openFile = vi.fn();
    TestBed.overrideProvider(WORKSPACE_FILES_TABS, { useValue: { openFile } });
    transport.content.mockResolvedValue({ path: "src/b.ts", kind: "text", content: "b", version: "v", size: 1, writable: true });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    rowButton(fixture, "a.ts")?.click();
    await flush(fixture);
    expect(openFile).toHaveBeenCalledWith("a.ts", true);
    expect(byTestId(fixture, "workspace-files-file-view")).toBeNull();
    await openRowMenu(fixture, "a.ts");
    expect(menuItemIds(fixture)).toContain("workspace-files-menu-open-tab");
    expect(menuItemIds(fixture)).not.toContain("workspace-files-menu-open");
    fixture.componentRef.setInput("openRequest", { path: "src/b.ts", token: 1 });
    await flush(fixture);
    expect(byTestId<HTMLInputElement>(fixture, "workspace-files-file-path")?.value).toBe("src/b.ts");
    // One row holds the path, save, refresh and the tree control.
    const bar = byTestId(fixture, "workspace-files-editor-bar")!;
    for (const id of ["file-path", "save", "file-reload", "tree-toggle"]) {
      expect(bar.querySelector(`[data-testid="workspace-files-${id}"]`), id).not.toBeNull();
    }
    expect(allByTestId(fixture, "workspace-files-file-path")).toHaveLength(1);
    fixture.destroy();
  });

  it("C63 a file with content opens in the editor and a binary one is named", async () => {
    entriesFixture(transport, { ".": [entry("a.ts"), entry("b.bin")] });
    transport.content.mockResolvedValue({
      path: "a.ts", kind: "text", content: "x", version: "v1", size: 1, writable: true,
    });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    rowButton(fixture, "a.ts")?.click();
    await flush(fixture);
    expect(rootOf(fixture).querySelector("ngx-decaf-harness-file-editor")).not.toBeNull();
    expect(fixture.componentInstance.canClose()).toBe(true);
    transport.content.mockResolvedValue({ path: "b.bin", kind: "binary", version: "v", size: 1, writable: true });
    byTestId(fixture, "workspace-files-file-close")?.querySelector("button")?.click();
    await flush(fixture);
    rowButton(fixture, "b.bin")?.click();
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-file-notice")).not.toBeNull();
    fixture.destroy();
  });

  it("C68 images pdf and binary files have their view", async () => {
    entriesFixture(transport, { ".": [entry("a.svg"), entry("d.pdf")] });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    rowButton(fixture, "a.svg")?.click();
    await flush(fixture);
    expect(transport.download).toHaveBeenCalledWith("w1", "a.svg", expect.any(AbortSignal));
    expect(transport.read).not.toHaveBeenCalled();
    await showTree(fixture);
    rowButton(fixture, "d.pdf")?.click();
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-pdf")).not.toBeNull();
    await showTree(fixture);
    transport.download.mockRejectedValueOnce(new WorkspaceFilesRequestError("big", 413));
    rowButton(fixture, "a.svg")?.click();
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-file-open-default")).not.toBeNull();
    fixture.destroy();
  });

  it("C62 the path field opens a typed path", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    rowButton(fixture, "a.ts")?.click();
    await flush(fixture);
    const field = byTestId<HTMLInputElement>(fixture, "workspace-files-file-path")!;
    field.value = "typed";
    field.dispatchEvent(new FocusEvent("blur"));
    expect(field.value).toBe("a.ts");
    transport.read.mockRejectedValueOnce(new Error("missing"));
    field.value = "/repo/ws/src/b.ts";
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush(fixture);
    expect(transport.read).toHaveBeenLastCalledWith("w1", "src/b.ts", undefined, expect.any(AbortSignal));
    expect(byTestId(fixture, "workspace-files-file-error")?.textContent).toContain("missing");
    expect(byTestId(fixture, "workspace-files-file-path")).not.toBeNull();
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
        "plugins/core/src/ui/components/harness-file-preview/harness-file-preview.component.html"
      ),
      join(
        ROOT,
        "plugins/core/src/ui/components/harness-file-preview/harness-file-preview.component.ts"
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
    let second = rowButton(fixture, "a.ts")!;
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
    await showTree(fixture);
    const reopened = rowButton(fixture, "a.ts")!;
    second = reopened;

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
    // Restore the own descriptor, not the inherited value: assigning it back leaves a `scrollIntoView`
    // property of its own on HTMLElement.prototype that hides the one later specs put on Element.prototype.
    const ownScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
    HTMLElement.prototype.scrollIntoView = scroll;
    try {
      rowButton(fixture, "root.ts")?.click();
    await showTree(fixture);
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
    await showTree(fixture);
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
      if (ownScroll) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", ownScroll);
      else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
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
    await showTree(second);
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
  it("C14 malformed stored preferences read as defaults", async () => {
    localStorage.setItem(SEARCH_PREFERENCES_STORAGE_KEY, "{not-json");
    entriesFixture(transport, { ".": [entry(".env")] });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    expect(rowPaths(fixture)).toEqual([".env"]);
    const hiddenToggle = byTestId(
      fixture,
      "workspace-files-hidden-toggle"
    )?.querySelector("button");
    expect(hiddenToggle?.getAttribute("aria-pressed")).toBe("false");
    fixture.destroy();
  });
});


describe("HarnessWorkspaceFilesTab visibility, workspace lifecycle and disabled plugin", () => {
  it("C25 C37 a hidden tab keeps its state and observes nothing", async () => {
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
    expect(observedFolders()).toEqual(["w1:.", "w1:src"]);

    resizeViewport(0);
    await flush(fixture);
    expect(observedFolders()).toEqual([]);
    const searchInput = byTestId(fixture, "workspace-files-search")?.querySelector(
      "input"
    ) as HTMLInputElement;
    expect(searchInput.value).toBe("b");
    expect(byTestId(fixture, "workspace-files-file-view")).not.toBeNull();

    const listBeforeShow = transport.list.mock.calls.length;
    resizeViewport(800);
    await flush(fixture);
    expect(observedFolders()).toEqual(["w1:.", "w1:src"]);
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

  it("C25 C38 a workspace switch restarts the tree and destroy releases everything", async () => {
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
    await showTree(fixture);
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
    expect(observedFolders()).toEqual(["w1:.", "w1:src"]);

    fixture.componentRef.setInput("workspaceId", "w2");
    fixture.componentRef.setInput("workspacePath", "/repo/two");
    fixture.detectChanges();
    await flush(fixture);
    expect(searchSignal.aborted).toBe(true);
    expect(readSignal.aborted).toBe(true);
    expect(observedFolders()).toEqual(["w2:."]);
    expect(transport.list).toHaveBeenCalledWith("w2", ".", expect.any(AbortSignal));
    expect(
      transport.list.mock.calls.some(
        (call) => call[0] === "w2" && call[1] === "src"
      )
    ).toBe(false);
    expect(byTestId(fixture, "workspace-files-file-view")).toBeNull();
    expect(
      byTestId(fixture, "workspace-files-search")?.querySelector("input")?.value ?? ""
    ).toBe("");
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
    expect(observedFolders()).toEqual(["w2:."]);
    fixture.destroy();
    expect(observedFolders()).toEqual([]);
    expect(revokedUrls).toContain(w2Url);
  });

  it("C25 C38 null workspace shows the pick-a-workspace line and sends no request", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
    await flush(fixture);
    const listCalls = transport.list.mock.calls.length;
    const observeCalls = updates.observe.mock.calls.length;
    fixture.componentRef.setInput("workspaceId", null);
    fixture.componentRef.setInput("workspacePath", "");
    fixture.detectChanges();
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-state")?.textContent).toContain(
      lookup(CATALOGUES.en, "harness.workspaces.files.pick")
    );
    expect(transport.list.mock.calls.length).toBe(listCalls);
    expect(updates.observe.mock.calls.length).toBe(observeCalls);
    expect(observedFolders()).toEqual([]);
    fixture.destroy();
  });

  it("C25 C40 without the files plugin routes the tree and the view keep working", async () => {
    vi.useFakeTimers();
    transport.tree.mockImplementation(() =>
      Promise.reject(new WorkspaceFilesRequestError("not found", 404))
    );
    entriesFixture(transport, {
      ".": [dir("src"), entry("a.ts")],
      src: [entry("b.ts", "file", "src/b.ts")],
    });
    const fixture = mount({
      workspaceId: "w1",
      workspacePath: "/repo/ws",
    });
    await flush(fixture, 12);
    expect(byTestId(fixture, "workspace-files-search-toggle")).toBeNull();
    expect(observedFolders()).toEqual([]);
    expect(transport.tree).toHaveBeenCalledTimes(1);

    expect(byTestId(fixture, "workspace-files-row-chat")).toBeNull();
    await openRowMenu(fixture, "a.ts");
    expect(menuItemIds(fixture)).toEqual([
      "workspace-files-menu-open",
      "workspace-files-menu-copy-relative",
      "workspace-files-menu-copy-absolute",
    ]);
    rowButton(fixture, "a.ts")?.click();
    await showTree(fixture);
    await flush(fixture);
    expect(byTestId(fixture, "workspace-files-file-view")).not.toBeNull();

    rowButton(fixture, "src")?.click();
    await flush(fixture);
    expect(rowButton(fixture, "src/b.ts")).not.toBeNull();

    await vi.advanceTimersByTimeAsync(30000);
    await flush(fixture);
    expect(observedFolders()).toEqual([]);
    expect(transport.tree).toHaveBeenCalledTimes(1);
    fixture.destroy();
  });

  it("words the notice of a damaged or installing extra by its state", async () => {
    for (const [state, key] of [["damaged", "extra is damaged"], ["installing", "extra is still installing"]] as const) {
      configureTestBed(transport);
      const extras = TestBed.inject(WORKSPACE_FILES_EXTRAS);
      vi.mocked(extras.list).mockResolvedValue([{ id: "word", state }] as never);
      entriesFixture(transport, { ".": [entry("a.docx")] });
      const fixture = mount({ workspaceId: "w1", workspacePath: "/repo/ws" });
      await flush(fixture);
      rowButton(fixture, "a.docx")?.click();
      await flush(fixture);
      expect(byTestId(fixture, "workspace-files-file-missing-extra")?.textContent).toContain(
        key
      );
      fixture.destroy();
    }
  });

  describe("split view", () => {
    const tabsHost = () => {
      const openFile = vi.fn();
      TestBed.overrideProvider(WORKSPACE_FILES_TABS, { useValue: { openFile } });
      entriesFixture(transport, { ".": [entry("a.ts"), entry("b.ts")] });
      return openFile;
    };

    it("opens a file beside the tree", async () => {
      const openFile = tabsHost();
      const fixture = mount({ workspaceId: "w1" });
      await flush(fixture);
      rowButton(fixture, "a.ts")?.click();
      expect(openFile).toHaveBeenCalledWith("a.ts", true);
      filesSplitView.set(false);
      rowButton(fixture, "b.ts")?.click();
      expect(openFile).toHaveBeenLastCalledWith("b.ts", false);
      fixture.destroy();
    });

    it("a file clicked beside a file never makes a third pane", async () => {
      const openFile = tabsHost();
      const fixture = mount({ workspaceId: "w1", openRequest: { path: "a.ts", token: 1 } });
      await flush(fixture);
      await showTree(fixture);
      rowButton(fixture, "b.ts")?.click();
      expect(openFile).toHaveBeenCalledWith("b.ts", false);
      fixture.destroy();
    });

    it("a narrow panel still asks for the side; the host widens the panel or falls back to a tab", async () => {
      const openFile = tabsHost();
      const fixture = mount({ workspaceId: "w1" });
      await flush(fixture);
      resizeViewport(400);
      await flush(fixture);
      rowButton(fixture, "a.ts")?.click();
      expect(openFile).toHaveBeenCalledWith("a.ts", true);
      fixture.componentRef.setInput("split", true);
      rowButton(fixture, "b.ts")?.click();
      expect(openFile).toHaveBeenLastCalledWith("b.ts", true);
      fixture.destroy();
    });

    it("the button joins the panes and splits them again, and the choice is saved", async () => {
      tabsHost();
      const setSplit = vi.fn();
      const fixture = mount({ workspaceId: "w1", openRequest: { path: "a.ts", token: 1 }, setSplit, split: true });
      await flush(fixture);
      const button = () => byTestId(fixture, "workspace-files-split")?.querySelector("button") as HTMLButtonElement;
      expect(button().getAttribute("aria-pressed")).toBe("true");
      button().click();
      expect(setSplit).toHaveBeenLastCalledWith(false);
      expect(filesSplitView()).toBe(false);
      expect(transport.saveSetting).toHaveBeenLastCalledWith({ field: "splitView", value: false });
      fixture.componentRef.setInput("split", false);
      await flush(fixture);
      button().click();
      expect(setSplit).toHaveBeenLastCalledWith(true);
      expect(transport.saveSetting).toHaveBeenLastCalledWith({ field: "splitView", value: true });
      fixture.componentRef.setInput("split", null);
      await flush(fixture);
      expect(button().disabled).toBe(true);
      fixture.destroy();
    });

    it("draws no split button on the tree tab", async () => {
      tabsHost();
      const fixture = mount({ workspaceId: "w1", setSplit: vi.fn(), split: false });
      await flush(fixture);
      expect(byTestId(fixture, "workspace-files-split")).toBeNull();
      fixture.destroy();
    });
  });

  describe("hiddenControls", () => {
    const openTextFile = async (
      hiddenControls: readonly ("path" | "save" | "reload" | "tree")[]
    ): Promise<ComponentFixture<HarnessWorkspaceFilesTab>> => {
      entriesFixture(transport, { ".": [entry("a.ts")] });
      transport.content.mockResolvedValue({
        path: "a.ts",
        kind: "text",
        content: "x",
        version: "v1",
        size: 1,
        writable: true,
      });
      const fixture = mount({
        workspaceId: "w1",
        workspacePath: "/repo/ws",
        hiddenControls,
        openRequest: { path: "a.ts", token: 1 },
      });
      await flush(fixture);
      return fixture;
    };

    it("hides the header, the tree pane, its search and the toggle with 'tree'", async () => {
      const plain = mount({ workspaceId: "w1" });
      await flush(plain);
      for (const id of ["workspace-files-header", "workspace-files-tree-pane", "workspace-files-search"]) {
        expect(byTestId(plain, id), id).not.toBeNull();
      }
      plain.destroy();

      const fixture = await openTextFile(["tree"]);
      for (const id of [
        "workspace-files-header",
        "workspace-files-tree-pane",
        "workspace-files-search",
        "workspace-files-tree-toggle",
      ]) {
        expect(byTestId(fixture, id), id).toBeNull();
      }
      expect(rootOf(fixture).querySelector("ngx-decaf-harness-file-editor")).not.toBeNull();
      fixture.destroy();
    });

    it("draws the spacer instead of the path field with 'path'", async () => {
      const fixture = await openTextFile(["path"]);
      expect(byTestId(fixture, "workspace-files-file-path")).toBeNull();
      const bar = byTestId(fixture, "workspace-files-editor-bar")!;
      const first = bar.firstElementChild as HTMLElement;
      expect(first.tagName).toBe("SPAN");
      expect(first.hasAttribute("data-testid")).toBe(false);
      for (const token of harnessWorkspaceFilesTabTheme.filePathSpacer.split(" ").filter(Boolean)) {
        expect(first.classList.contains(token), token).toBe(true);
      }
      expect(byTestId(fixture, "workspace-files-file-reload")).not.toBeNull();
      fixture.destroy();
    });

    it("hides the reload button with 'reload' and passes hideSave to the editor with 'save'", async () => {
      const fixture = await openTextFile(["reload", "save"]);
      expect(byTestId(fixture, "workspace-files-file-reload")).toBeNull();
      expect(rootOf(fixture).querySelector("ngx-decaf-harness-file-editor")).not.toBeNull();
      expect(byTestId(fixture, "workspace-files-save")).toBeNull();
      expect(byTestId(fixture, "workspace-files-tree-toggle")).not.toBeNull();
      fixture.destroy();

      const full = await openTextFile([]);
      expect(byTestId(full, "workspace-files-file-reload")).not.toBeNull();
      expect(byTestId(full, "workspace-files-save")).not.toBeNull();
      full.destroy();
    });
  });

  it("the file view holds no tooltip that would widen its scroll box", async () => {
    entriesFixture(transport, { ".": [entry("a.ts")] });
    const fixture = mount({ workspaceId: "w1" });
    await flush(fixture);
    rowButton(fixture, "a.ts")?.click();
    await flush(fixture);
    const view = byTestId(fixture, "workspace-files-file-view");
    expect(view).not.toBeNull();
    expect(view?.querySelector("[ngx-decaf-tooltip], .dcf-tooltip")).toBeNull();
    fixture.destroy();
  });
});
