/**
 * @jest-environment ./tests/unit/client/usage/jsdom-web-streams.environment.cjs
 */
import "@angular/compiler";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  ɵresolveComponentResources as resolveComponentResources,
  ɵSIGNAL,
} from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import {
  BrowserDynamicTestingModule,
  platformBrowserDynamicTesting,
} from "@angular/platform-browser-dynamic/testing";
import { GraphTranslateService } from "@decaf-ts/for-angular/diagrams";
import { HarnessFileTreeComponent } from "../../../../src/client/app/pages/chat/sidebar/file-tree.component";
import { HarnessWorkspaceClient } from "../../../../src/client/app/pages/chat/sidebar/workspace-client";
import type {
  WorkspaceDirectoryResult,
  WorkspaceFileText,
} from "../../../../src/client/app/pages/chat/sidebar/workspace.types";

const COMPONENT_DIR = resolve(
  __dirname,
  "../../../../src/client/app/pages/chat/sidebar",
);

function applySignalInput(instance: object, name: string, value: unknown): void {
  const signal = (instance as Record<string, unknown>)[name] as Record<symbol, unknown>;
  const node = signal[ɵSIGNAL] as {
    applyValueToInputSignal(target: unknown, next: unknown): void;
  };
  node.applyValueToInputSignal(node, value);
}

function directoryResult(
  path: string,
  entries: WorkspaceDirectoryResult["entries"],
): WorkspaceDirectoryResult {
  return { path, depth: 1, entries, truncated: false };
}

function fileText(path: string, text: string): WorkspaceFileText {
  return {
    path,
    offset: 1,
    limit: 200,
    lines: text.split("\n").length,
    text,
    eof: true,
    truncated: false,
    totalLines: text.split("\n").length,
    totalBytes: Buffer.byteLength(text, "utf8"),
  };
}

async function settle(
  fixture: ComponentFixture<HarnessFileTreeComponent>,
): Promise<void> {
  for (let index = 0; index < 3; index += 1) {
    await Promise.resolve();
    TestBed.tick();
    fixture.detectChanges();
  }
}

async function mountTree(): Promise<{
  fixture: ComponentFixture<HarnessFileTreeComponent>;
  listFiles: jest.Mock;
}> {
  const listFiles = jest.fn(
    async (_workspaceId: string, path = ".", _depth = 1) => {
      if (path === ".") {
        return directoryResult(".", [
          { name: "docs", path: "docs", type: "directory" },
          { name: "README.md", path: "README.md", type: "file" },
        ]);
      }
      if (path === "docs") {
        return directoryResult("docs", [
          { name: "guide.md", path: "docs/guide.md", type: "file" },
        ]);
      }
      return directoryResult(path, []);
    },
  );
  const readFile = jest.fn(async (_workspaceId: string, path: string) =>
    fileText(path, `# ${path}\n`),
  );
  TestBed.configureTestingModule({
    imports: [HarnessFileTreeComponent],
    providers: [
      {
        provide: HarnessWorkspaceClient,
        useValue: {
          listFiles,
          readFile,
          readFileBlob: jest.fn(),
        },
      },
      {
        provide: GraphTranslateService,
        useValue: {
          key: jest.fn((_key: string, fallback: string) => fallback),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(HarnessFileTreeComponent);
  applySignalInput(fixture.componentInstance, "workspaceId", "ws-1");
  applySignalInput(fixture.componentInstance, "activeWorkspaceId", "ws-1");
  applySignalInput(fixture.componentInstance, "workspaceTitle", "Demo");
  fixture.detectChanges();
  await settle(fixture);
  return { fixture, listFiles };
}

function treeItems(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>('.harness-file-tree__list li[role="treeitem"]'),
  );
}

function rowFor(root: HTMLElement, title: string): HTMLElement {
  const row = treeItems(root).find((item) =>
    item.querySelector(`.harness-file-tree__main[title="${title}"]`),
  );
  if (!row) throw new Error(`tree row for ${title} not found`);
  return row;
}

beforeAll(async () => {
  TestBed.initTestEnvironment(
    BrowserDynamicTestingModule,
    platformBrowserDynamicTesting(),
  );
  await resolveComponentResources((url) =>
    Promise.resolve(
      readFileSync(resolve(COMPONENT_DIR, url.split("/").pop() ?? ""), "utf8"),
    ),
  );
});

afterEach(() => {
  TestBed.resetTestingModule();
});

describe("HarnessFileTreeComponent accessibility regressions (SAA-4675)", () => {
  it("keeps treeitem semantics on the row <li> and updates aria-expanded/selected there", async () => {
    const { fixture, listFiles } = await mountTree();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector(".harness-file-tree__list")?.getAttribute("role")).toBe(
      "tree",
    );
    expect(treeItems(root)).toHaveLength(2);

    const docsRow = rowFor(root, "docs");
    const docsButton = docsRow.querySelector<HTMLButtonElement>(
      '.harness-file-tree__main[title="docs"]',
    )!;
    expect(docsRow.getAttribute("aria-level")).toBe("1");
    expect(docsRow.getAttribute("aria-expanded")).toBe("false");
    expect(docsRow.getAttribute("aria-selected")).toBe("false");
    expect(docsButton.getAttribute("aria-expanded")).toBeNull();

    docsButton.click();
    await settle(fixture);

    expect(listFiles).toHaveBeenNthCalledWith(1, "ws-1", ".", 1);
    expect(listFiles).toHaveBeenNthCalledWith(2, "ws-1", "docs", 1);
    expect(rowFor(root, "docs").getAttribute("aria-expanded")).toBe("true");
    const guideRow = rowFor(root, "docs/guide.md");
    expect(guideRow.getAttribute("aria-level")).toBe("2");
    expect(guideRow.getAttribute("aria-expanded")).toBeNull();

    const readmeButton = rowFor(root, "README.md").querySelector<HTMLButtonElement>(
      '.harness-file-tree__main[title="README.md"]',
    )!;
    readmeButton.click();
    await settle(fixture);

    expect(rowFor(root, "README.md").getAttribute("aria-selected")).toBe("true");
    expect(rowFor(root, "docs").getAttribute("aria-selected")).toBe("false");
    expect(rowFor(root, "README.md").classList.contains("is-selected")).toBe(true);
  });

  it("gives every .harness-file-tree__action button a 24px target", async () => {
    const { fixture } = await mountTree();
    const root = fixture.nativeElement as HTMLElement;
    const actions = Array.from(
      root.querySelectorAll<HTMLButtonElement>(".harness-file-tree__action"),
    );

    expect(actions).toHaveLength(2);
    for (const action of actions) {
      const style = window.getComputedStyle(action);
      expect(style.width).toBe("24px");
      expect(style.height).toBe("24px");
      expect(style.minWidth).toBe("24px");
      expect(style.minHeight).toBe("24px");
    }
  });
});
