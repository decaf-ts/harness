import { Injectable, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { provideHttpClient } from "@angular/common/http";
import { provideRouter } from "@angular/router";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
} from "@harness/ui";
import {
  WORKSPACE_FILES_TRANSPORT,
  provideWorkspaceFilesTransport,
} from "./workspace-files.transport";
import { DcfHarnessWorkspaceFilesService } from "./workspace-files.client";
import type {
  IWorkspaceFilesTransport,
  WorkspaceFilesListResult,
  WorkspaceFilesWatchHandlers,
} from "../../shared/workspace-files";
import { HarnessWorkspaceFilesTab } from "../components/harness-workspace-files-tab/harness-workspace-files-tab.component";

const BASE = "http://harness.test";

function sseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(frame));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

const unused = (): Promise<never> => Promise.reject(new Error("unused"));

let originalFetch: typeof fetch | undefined;

describe("DcfHarnessWorkspaceFilesService", () => {
  let service: DcfHarnessWorkspaceFilesService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: HARNESS_UI_API_BASE, useValue: BASE },
        { provide: HARNESS_UI_API_TOKEN, useValue: () => "secret-token" },
      ],
    });
    service = TestBed.inject(DcfHarnessWorkspaceFilesService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    globalThis.fetch = originalFetch as typeof fetch;
    TestBed.resetTestingModule();
  });

  it("C39 the default client authenticates every request and can be replaced", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), init });
        return sseResponse([
          "event: ready\ndata: {}\n\n",
          'event: change\ndata: {"dirs":["src"]}\n\n',
        ]);
      }
    );
    Object.defineProperty(globalThis, "fetch", {
      value: fetchMock,
      configurable: true,
      writable: true,
    });

    const ready = vi.fn();
    const changed = vi.fn();
    await service.watch("w1", [".", "src"], {
      onReady: ready,
      onChange: changed,
    });
    expect(calls[0].url).toBe(
      `${BASE}/workspaces/w1/files/changes?dir=.&dir=src`
    );
    const streamHeaders = calls[0].init?.headers as Record<string, string>;
    expect(streamHeaders["Authorization"]).toBe("Bearer secret-token");
    expect(streamHeaders["Accept"]).toBe("text/event-stream");
    expect(ready).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith(["src"]);

    const searchPromise = service.search("w1", {
      query: "app",
      exclude: ["node_modules", "src/gen"],
      hidden: false,
      gitignore: true,
    });
    const searchReq = httpMock.expectOne(
      (request) => request.url === `${BASE}/workspaces/w1/files/search`
    );
    expect(searchReq.request.method).toBe("GET");
    expect(searchReq.request.headers.get("Authorization")).toBe(
      "Bearer secret-token"
    );
    expect(searchReq.request.params.get("q")).toBe("app");
    expect(searchReq.request.params.getAll("exclude")).toEqual([
      "node_modules",
      "src/gen",
    ]);
    expect(searchReq.request.params.get("hidden")).toBe("false");
    expect(searchReq.request.params.get("gitignore")).toBe("true");
    searchReq.flush({
      query: "app",
      matches: [{ path: "src/app.ts", type: "file" }],
      count: 1,
      truncated: false,
      incomplete: false,
    });
    expect((await searchPromise).count).toBe(1);

    const downloadPromise = service.download("w1", "src/a.ts");
    const downloadReq = httpMock.expectOne(
      (request) => request.url === `${BASE}/workspaces/w1/files/download`
    );
    expect(downloadReq.request.headers.get("Authorization")).toBe(
      "Bearer secret-token"
    );
    expect(downloadReq.request.params.get("path")).toBe("src/a.ts");
    downloadReq.flush(new Blob(["content"]));
    expect((await downloadPromise).size).toBeGreaterThan(0);

    const revealPromise = service.reveal("w1", "src/a.ts");
    const revealReq = httpMock.expectOne(`${BASE}/files/open`);
    expect(revealReq.request.method).toBe("POST");
    expect(revealReq.request.body).toEqual({
      workspaceId: "w1",
      path: "src/a.ts",
      action: "reveal",
    });
    expect(revealReq.request.headers.get("Authorization")).toBe(
      "Bearer secret-token"
    );
    revealReq.flush({ opened: true, path: "src/a.ts", action: "reveal" });
    await revealPromise;

    const launchPromise = service.launch("w1", "code", "src/a.ts");
    const launchReq = httpMock.expectOne(`${BASE}/open-with/launch-path`);
    expect(launchReq.request.body).toEqual({
      workspaceId: "w1",
      appId: "code",
      path: "src/a.ts",
    });
    expect(launchReq.request.headers.get("Authorization")).toBe(
      "Bearer secret-token"
    );
    launchReq.flush({ opened: true, appId: "code", appName: "Code" });
    await launchPromise;

    const appsPromise = service.apps();
    const appsReq = httpMock.expectOne(`${BASE}/open-with/apps`);
    expect(appsReq.request.headers.get("Authorization")).toBe(
      "Bearer secret-token"
    );
    appsReq.flush({ apps: [] });
    expect((await appsPromise).apps).toEqual([]);

    const listPromise = service.list("w1", ".");
    const listReq = httpMock.expectOne(
      (request) =>
        request.url === `${BASE}/workspaces/w1/files/list` &&
        request.params.get("path") === "."
    );
    listReq.flush({
      path: ".",
      depth: 1,
      entries: [{ name: "src", path: "src", type: "directory" }],
      truncated: false,
    });
    expect((await listPromise).entries[0].name).toBe("src");
  });

  it("C39 the content, mutation, git and settings routes follow the doors", async () => {
    const cases: Array<[() => Promise<unknown>, string, string, unknown?]> = [
      [() => service.tree("w 1", "."), "GET", "/workspaces/w%201/files/tree?path=."],
      [() => service.content("w1", "a"), "GET", "/workspaces/w1/files/content?path=a"],
      [() => service.page("w1", "a", 5), "GET", "/workspaces/w1/files/content/page?path=a&offset=5"],
      [() => service.save("w1", "a", "x", "v"), "PUT", "/workspaces/w1/files/content?path=a&version=v"],
      [() => service.create("w1", "a", "file"), "POST", "/workspaces/w1/files/create", { path: "a", kind: "file" }],
      [() => service.rename("w1", "a", "b"), "POST", "/workspaces/w1/files/rename", { path: "a", name: "b" }],
      [() => service.remove("w1", "a"), "POST", "/workspaces/w1/files/delete", { path: "a" }],
      [() => service.upload("w1", "a", new Blob(["x"]), false), "POST", "/workspaces/w1/files/upload?path=a&replace=false"],
      [() => service.openDefault("w1", "a"), "POST", "/files/open", { workspaceId: "w1", path: "a", action: "open" }],
      [() => service.gitStatus("w1"), "GET", "/workspaces/w1/git/marks"],
      [() => service.gitLines("w1", "a"), "GET", "/workspaces/w1/git/lines?path=a"],
      [() => service.gitBlame("w1", "a", 2), "GET", "/workspaces/w1/git/blame?path=a&line=2"],
      [() => service.quotes("s 1").catch(() => undefined), "GET", "/files/sessions/s%201/quotes"],
      [() => service.saveQuotes("s1", []), "PUT", "/files/sessions/s1/quotes", { quotes: [] }],
      [() => service.settings(), "GET", "/files/settings"],
      [() => service.saveSetting({ field: "gitGutter", value: false }), "PUT", "/files/settings", { field: "gitGutter", value: false }],
    ];
    for (const [call, method, url, body] of cases) {
      const answer = call();
      const request = httpMock.expectOne(`${BASE}${url}`);
      expect(request.request.method).toBe(method);
      expect(request.request.headers.get("Authorization")).toBe("Bearer secret-token");
      if (body) expect(request.request.body).toEqual(body);
      request.flush({});
      await answer;
    }
  });

  it("C39 provideWorkspaceFilesTransport makes the component use Fake", async () => {
    const listCalls: string[] = [];
    @Injectable()
    class FakeTransport implements IWorkspaceFilesTransport {
      async list(workspaceId: string, path: string): Promise<WorkspaceFilesListResult> {
        listCalls.push(`${workspaceId}:${path}`);
        return {
          path,
          entries: [{ name: "src", path: "src", type: "directory" }],
          truncated: false,
        };
      }
      async read() {
        return {
          path: "",
          offset: 1,
          limit: 0,
          totalLines: 0,
          totalBytes: 0,
          text: "",
          eof: true,
          truncated: false,
        };
      }
      async blob() {
        return new Blob();
      }
      async search() {
        return { query: "", matches: [], count: 0, truncated: false, incomplete: false };
      }
      async watch(
        _workspaceId: string,
        _dirs: readonly string[],
        _handlers: WorkspaceFilesWatchHandlers,
        signal?: AbortSignal
      ): Promise<void> {
        await new Promise<void>((resolve) => {
          signal?.addEventListener("abort", () => resolve(), { once: true });
        });
      }
      async download() {
        return new Blob();
      }
      async reveal() {
        return { opened: true as const, path: "", action: "reveal" as const };
      }
      async launch() {
        return { opened: true as const, appId: "", appName: "" };
      }
      async tree(workspaceId: string, path: string) {
        const { entries, truncated } = await this.list(workspaceId, path);
        return { path, truncated, entries: entries.map((item) => ({ ...item, type: "directory" as const, hidden: false })) };
      }
      content = unused;
      page = unused;
      save = unused;
      create = unused;
      rename = unused;
      remove = unused;
      upload = unused;
      openDefault = unused;
      gitStatus = unused;
      gitLines = unused;
      gitBlame = unused;
      settings = unused;
      saveSetting = unused;
    }

    const mediaDark = signal(false);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [HarnessWorkspaceFilesTab],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideWorkspaceFilesTransport(FakeTransport),
        { provide: HARNESS_UI_API_BASE, useValue: BASE },
        provideTranslateService(),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: mediaDark,
            toggleClass: () => undefined,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(HarnessWorkspaceFilesTab);
    fixture.componentRef.setInput("workspaceId", "w1");
    fixture.detectChanges();
    await vi.waitFor(() => {
      expect(listCalls).toContain("w1:.");
    });
    expect(TestBed.inject(WORKSPACE_FILES_TRANSPORT)).toBeInstanceOf(FakeTransport);
    fixture.destroy();
  });
});
