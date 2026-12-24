/**
 * @module harness-git/ui/components/commit-rows/spec
 * @summary The commit rows drawn alone over their inputs.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it } from "vitest";
import type { GitGraphEntry } from "../../../shared/index";
import en from "../../i18n/en.json";
import { DcfHarnessGitCommitRowsComponent } from "./commit-rows.component";

let fixture: ComponentFixture<DcfHarnessGitCommitRowsComponent> | undefined;

function entry(overrides: Partial<GitGraphEntry> = {}): GitGraphEntry {
  return {
    hash: "0000000",
    hashFull: "0000000000000000000000000000000000000000",
    parents: [],
    subject: "subject",
    message: "subject",
    author: "author",
    authorTime: Math.floor(Date.now() / 1000),
    refs: [],
    ...overrides,
  };
}

function mount(
  entries: GitGraphEntry[],
  inputs: { selected?: string; currentBranch?: string; label?: string } = {}
): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessGitCommitRowsComponent);
  fixture.componentRef.setInput("entries", entries);
  if (inputs.selected !== undefined) fixture.componentRef.setInput("selected", inputs.selected);
  if (inputs.currentBranch !== undefined) fixture.componentRef.setInput("currentBranch", inputs.currentBranch);
  if (inputs.label !== undefined) fixture.componentRef.setInput("label", inputs.label);
  fixture.detectChanges();
}

const rows = (): HTMLButtonElement[] =>
  Array.from((fixture!.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[data-testid="git-commit-row"]'));

const rails = (): SVGSVGElement[] =>
  Array.from((fixture!.nativeElement as HTMLElement).querySelectorAll<SVGSVGElement>('[data-testid="git-commit-row"] svg'));

afterEach(() => {
  fixture?.destroy();
  fixture = undefined;
  document.body.replaceChildren();
});

describe("DcfHarnessGitCommitRowsComponent", () => {
  it("C13 lists the commits and emits the one pressed", () => {
    const child = entry({
      hash: "abc1234",
      hashFull: "abc1234def",
      subject: "child commit",
      author: "ana",
      parents: ["def5678abc"],
    });
    const parent = entry({
      hash: "def5678",
      hashFull: "def5678abc",
      subject: "parent commit",
      author: "bia",
      authorTime: child.authorTime - 60,
    });
    mount([child, parent], { selected: child.hashFull, label: "Commits" });

    const root = fixture!.nativeElement as HTMLElement;
    const list = root.querySelector('[role="list"]')!;
    expect(list.getAttribute("aria-label")).toBe("Commits");
    const items = Array.from(root.querySelectorAll('[role="listitem"]'));
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain(child.hash);
    expect(items[0].textContent).toContain(child.subject);
    expect(items[0].textContent).toContain(child.author);
    expect(items[1].textContent).toContain(parent.hash);
    expect(items[1].textContent).toContain(parent.subject);
    expect(items[1].textContent).toContain(parent.author);

    expect(rows()[0].getAttribute("aria-pressed")).toBe("true");
    expect(rows()[1].getAttribute("aria-pressed")).toBe("false");

    const picked: GitGraphEntry[] = [];
    fixture!.componentInstance.pick.subscribe((value) => picked.push(value));
    rows()[1].click();
    expect(picked).toEqual([parent]);

    fixture!.componentRef.setInput("selected", parent.hashFull);
    fixture!.detectChanges();
    expect(rows()[0].getAttribute("aria-pressed")).toBe("false");
    expect(rows()[1].getAttribute("aria-pressed")).toBe("true");
  });

  it("C14 names the refs", () => {
    const at = Math.floor(Date.now() / 1000);
    const merged = entry({
      hash: "1111111",
      hashFull: "1111111aaa",
      subject: "release",
      authorTime: at - 60,
      refs: ["HEAD -> main", "tag: v1"],
    });
    const detached = entry({
      hash: "2222222",
      hashFull: "2222222bbb",
      subject: "detached",
      authorTime: at - 120,
      refs: ["HEAD"],
    });
    const tagged = entry({
      hash: "3333333",
      hashFull: "3333333ccc",
      subject: "older",
      authorTime: at - 180,
      refs: ["tag: v2"],
    });
    mount([merged, detached, tagged], { currentBranch: "main" });

    const [first, second, third] = rows();
    expect(first.textContent).toContain("main");
    expect(first.textContent).toContain("v1");
    expect(first.textContent).not.toContain("HEAD");
    expect(first.textContent).not.toContain("tag:");
    const current = Array.from(first.querySelectorAll("[data-current]"));
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain("main");

    expect(second.textContent).not.toContain("HEAD");
    expect(second.querySelectorAll("[data-current]")).toHaveLength(0);

    expect(third.textContent).toContain("v2");
    expect(third.textContent).not.toContain("tag:");
    expect(third.querySelectorAll("[data-current]")).toHaveLength(0);
  });

  it("C15 gives every row the same rails and an age", () => {
    const at = Math.floor(Date.now() / 1000);
    const tenDaysAgo = at - 10 * 86400;
    const head = entry({
      hash: "aaaaaaa",
      hashFull: "aaaaaaa111",
      subject: "head",
      authorTime: at - 60,
      parents: ["bbbbbbb222"],
    });
    const base = entry({
      hash: "bbbbbbb",
      hashFull: "bbbbbbb222",
      subject: "base",
      authorTime: tenDaysAgo,
    });
    mount([head, base]);
    expect(rails().map((rail) => rail.getAttribute("width"))).toEqual(["28", "28"]);

    const date = new Date(tenDaysAgo * 1000);
    const pad = (value: number): string => String(value).padStart(2, "0");
    const expected = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    expect(rows()[1].textContent).toContain(expected);
    expect(rows()[1].textContent).not.toContain("harness.git.time");

    const merge = entry({
      hash: "1000000",
      hashFull: "1000000aaa",
      subject: "merge",
      authorTime: at - 60,
      parents: ["2000000bbb", "3000000ccc"],
    });
    const left = entry({
      hash: "2000000",
      hashFull: "2000000bbb",
      subject: "left",
      authorTime: at - 120,
    });
    const right = entry({
      hash: "3000000",
      hashFull: "3000000ccc",
      subject: "right",
      authorTime: at - 180,
    });
    mount([merge, left, right]);
    const widths = rails().map((rail) => Number(rail.getAttribute("width")));
    expect(widths).toHaveLength(3);
    for (const width of widths) expect(width).toBeGreaterThan(28);
    expect(new Set(widths).size).toBe(1);
  });
});
