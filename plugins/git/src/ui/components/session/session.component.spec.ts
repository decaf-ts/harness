/**
 * @module harness-git/ui/components/session/spec
 * @summary The session side drawn alone over its inputs.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it } from "vitest";
import type { GitFileOp, GitFileOpKind } from "../../helpers/session-operations";
import en from "../../i18n/en.json";
import { DcfHarnessGitSessionComponent } from "./session.component";

let fixture: ComponentFixture<DcfHarnessGitSessionComponent> | undefined;

function op(overrides: Partial<GitFileOp> & { id: string; kind: GitFileOpKind; path: string }): GitFileOp {
  return {
    callId: overrides.id,
    time: Date.now() - 30_000,
    running: false,
    isError: false,
    ...overrides,
  };
}

function mount(operations: GitFileOp[], inputs: { failed?: boolean; selected?: string } = {}): void {
  fixture?.destroy();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessGitSessionComponent);
  fixture.componentRef.setInput("operations", operations);
  if (inputs.failed !== undefined) fixture.componentRef.setInput("failed", inputs.failed);
  if (inputs.selected !== undefined) fixture.componentRef.setInput("selected", inputs.selected);
  fixture.detectChanges();
}

const root = (): HTMLElement => fixture!.nativeElement as HTMLElement;

const rows = (): HTMLButtonElement[] =>
  Array.from(root().querySelectorAll<HTMLButtonElement>('[data-testid="git-session-row"]'));

const filterHost = (kind: string): HTMLElement =>
  root().querySelector<HTMLElement>(`[data-testid="git-session-filter-${kind}"]`)!;

const filterButton = (kind: string): HTMLButtonElement =>
  (filterHost(kind).querySelector("button") ?? filterHost(kind)) as HTMLButtonElement;

afterEach(() => {
  fixture?.destroy();
  fixture = undefined;
  document.body.replaceChildren();
});

describe("DcfHarnessGitSessionComponent", () => {
  it("C16 groups the operations by file with their size", () => {
    const writeA = op({ id: "1", kind: "write", path: "src/a.ts", content: "0123456789" });
    const editB = op({
      id: "2",
      kind: "edit",
      path: "src/b.ts",
      edit: { oldString: "old", newString: "x".repeat(2048) },
    });
    const editA = op({ id: "3", kind: "edit", path: "src/a.ts", edit: { oldString: "x", newString: "yz" } });
    const readC = op({ id: "4", kind: "read", path: "src/c.ts", content: "some read text" });
    const failedD = op({
      id: "5",
      kind: "edit",
      path: "src/d.ts",
      isError: true,
      edit: { oldString: "a", newString: "failed change" },
    });
    const runningE = op({ id: "6", kind: "write", path: "src/e.ts", running: true, content: "abc" });
    mount([writeA, editB, editA, readC, failedD, runningE]);

    const paths = Array.from(root().querySelectorAll("p")).map((path) => path.textContent?.trim());
    expect(paths).toEqual(["src/a.ts", "src/b.ts", "src/c.ts", "src/d.ts", "src/e.ts"]);

    const drawn = rows();
    expect(drawn).toHaveLength(6);

    expect(drawn[0].textContent).toContain("Write");
    expect(drawn[0].textContent).toContain("10 B");
    expect(drawn[1].textContent).toContain("Edit");
    expect(drawn[1].textContent).toContain("2 B");
    expect(drawn[2].textContent).toContain("Edit");
    expect(drawn[2].textContent).toContain("2.0 KB");

    expect(drawn[3].textContent).toContain("Read");
    expect(drawn[3].textContent).not.toMatch(/\d+(\.\d+)? (B|KB)/);

    expect(drawn[4].textContent).toContain("Edit");
    expect(drawn[4].textContent).toContain("error");
    expect(drawn[4].textContent).not.toMatch(/\d+(\.\d+)? (B|KB)/);

    expect(drawn[5].textContent).toContain("Write");
    expect(drawn[5].textContent).toContain("running");
    expect(drawn[5].textContent).toContain("3 B");
  });

  it("C17 filters by kind", () => {
    const write = op({ id: "1", kind: "write", path: "src/a.ts", content: "abc" });
    const editOne = op({ id: "2", kind: "edit", path: "src/b.ts", edit: { oldString: "a", newString: "b" } });
    const editTwo = op({ id: "3", kind: "edit", path: "src/c.ts", edit: { oldString: "a", newString: "b" } });
    const read = op({ id: "4", kind: "read", path: "src/d.ts", content: "text" });
    mount([write, editOne, editTwo, read]);

    expect(filterHost("all").textContent).toContain("All");
    expect(filterHost("all").textContent).not.toMatch(/\d/);
    expect(filterHost("write").textContent).toMatch(/Write\s+1/);
    expect(filterHost("edit").textContent).toMatch(/Edit\s+2/);
    expect(filterHost("read").textContent).toMatch(/Read\s+1/);

    expect(filterButton("all").getAttribute("aria-pressed")).toBe("true");
    expect(filterButton("edit").getAttribute("aria-pressed")).toBe("false");

    filterButton("edit").click();
    fixture!.detectChanges();

    expect(filterButton("edit").getAttribute("aria-pressed")).toBe("true");
    expect(filterButton("all").getAttribute("aria-pressed")).toBe("false");
    expect(filterButton("write").getAttribute("aria-pressed")).toBe("false");
    expect(filterButton("read").getAttribute("aria-pressed")).toBe("false");
    const drawn = rows();
    expect(drawn).toHaveLength(2);
    for (const row of drawn) {
      expect(row.textContent).toContain("Edit");
      expect(row.textContent).not.toContain("Write");
      expect(row.textContent).not.toContain("Read");
    }
  });

  it("C18 tells its states apart and emits the operation pressed", () => {
    mount([], { failed: true });
    const alert = root().querySelector('[role="alert"]');
    expect(alert).toBeTruthy();
    const failedText = alert!.textContent ?? "";
    expect(failedText).toContain("Session file records are unavailable right now");

    mount([]);
    expect(root().querySelector('[role="alert"]')).toBeNull();
    const emptyText = root().textContent ?? "";
    expect(emptyText).toContain("No file operations in this session yet");

    const read = op({ id: "1", kind: "read", path: "src/a.ts", content: "text" });
    const write = op({ id: "2", kind: "write", path: "src/b.ts", content: "abc" });
    mount([read]);
    filterButton("write").click();
    fixture!.detectChanges();
    expect(rows()).toHaveLength(0);
    const filteredText = root().textContent ?? "";
    expect(filteredText).toContain("No operations of this kind");

    expect(new Set([failedText, emptyText, filteredText]).size).toBe(3);

    mount([read, write]);
    const picked: GitFileOp[] = [];
    fixture!.componentInstance.pick.subscribe((value) => picked.push(value));
    rows()[1].click();
    expect(picked).toEqual([write]);
  });
});
