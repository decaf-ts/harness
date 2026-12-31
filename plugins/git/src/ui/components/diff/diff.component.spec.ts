import { TestBed } from "@angular/core/testing";
import { TranslateModule, provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import en from "../../i18n/en.json";
import { fakeTransport } from "../../testing/fake-transport";
import { DcfHarnessGitDiffComponent } from "./diff.component";
import { harnessGitDiffTheme } from "./theme";
import { DcfHarnessComposerInsertService } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessGitCommentsService } from "../../helpers/comments.service";

describe("DcfHarnessGitDiffComponent", () => {
  it("C23 a fold between hunks loads its lines or says unavailable", async () => {
    const lines = Array.from({ length: 12 }, (_value, index) => `line${index + 1}`);
    const transport = fakeTransport();
    transport.diff.mockResolvedValue({
      diff: ["diff --git a/a.ts b/a.ts", "--- a/a.ts", "+++ b/a.ts", "@@ -10 +10 @@", "-old", "+line10"].join("\n"),
    });
    transport.show.mockResolvedValue({ content: lines.join("\n") });
    transport.file.mockResolvedValue({ kind: "text", content: lines.join("\n"), size: 1 });
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitDiffComponent, TranslateModule.forRoot()],
    }).compileComponents();
    const fixture = TestBed.createComponent(DcfHarnessGitDiffComponent);
    const root = fixture.nativeElement as HTMLElement;
    const until = (assert: () => void) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        assert();
      });
    const fold = () => root.querySelector('[data-testid="git-diff-fold"]') as HTMLButtonElement;
    fixture.componentRef.setInput("transport", transport);
    fixture.componentRef.setInput("workspaceId", "w1");
    fixture.componentRef.setInput("diff", { kind: "worktree", path: "a.ts", staged: false });
    await until(() => expect(fold()).toBeTruthy());
    fold().click();
    await until(() => expect(root.textContent).toContain("line3"));
    fold().click();
    await until(() => expect(root.textContent).not.toContain("line3"));

    transport.show.mockResolvedValue({ content: null } as never);
    transport.file.mockResolvedValue({ kind: "binary", size: 1 } as never);
    fixture.componentRef.setInput("diff", { kind: "worktree", path: "b.ts", staged: false });
    await until(() => expect(fold()?.disabled).toBe(false));
    fold().click();
    await until(() => expect(fold().textContent).toContain("foldUnavailable"));
  });

  it("draws a blank line that is alone on one side of a hunk", async () => {
    const transport = fakeTransport();
    const patch = (hunk: string[]) => ["diff --git a/a.ts b/a.ts", "--- a/a.ts", "+++ b/a.ts", ...hunk].join("\n");
    transport.diff.mockResolvedValue({ diff: patch(["@@ -1 +1 @@", "-", "+x"]) });
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitDiffComponent, TranslateModule.forRoot()],
    }).compileComponents();
    const fixture = TestBed.createComponent(DcfHarnessGitDiffComponent);
    const kinds = () =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[data-slot="line"]')).map((line) =>
        line.getAttribute("data-line-kind")
      );
    const until = (assert: () => void) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        assert();
      });
    fixture.componentRef.setInput("transport", transport);
    fixture.componentRef.setInput("workspaceId", "w1");
    fixture.componentRef.setInput("diff", { kind: "worktree", path: "a.ts", staged: false });
    await until(() => expect(kinds()).toEqual(["removed", "added"]));

    transport.diff.mockResolvedValue({ diff: patch(["@@ -0,0 +1 @@", "+"]) });
    fixture.componentRef.setInput("diff", { kind: "worktree", path: "b.ts", staged: false });
    await until(() => expect(kinds()).toEqual(["added"]));
  });

  it("applies the saved redaction choice, and a choice made on the page wins over a late one", async () => {
    const transport = fakeTransport();
    const answers: ((config: unknown) => void)[] = [];
    transport.config.mockImplementation((() => new Promise((resolve) => answers.push(resolve))) as never);
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitDiffComponent, TranslateModule.forRoot()],
    }).compileComponents();
    const op = { id: "1", callId: "c1", kind: "write", path: "a.ts", time: 0, running: false, isError: false, content: "password: hunter2" };
    const saved = { autoIsolate: false, autoBaseline: "current", worktreesHome: "/w", redactDiff: false };
    const mount = () => {
      const fixture = TestBed.createComponent(DcfHarnessGitDiffComponent);
      fixture.componentRef.setInput("transport", transport);
      fixture.componentRef.setInput("workspaceId", "w1");
      fixture.componentRef.setInput("target", { kind: "op", op });
      return fixture;
    };
    const text = (fixture: ReturnType<typeof mount>) => (fixture.nativeElement as HTMLElement).textContent;
    const until = (fixture: ReturnType<typeof mount>, assert: () => void) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        assert();
      });

    const first = mount();
    await until(first, () => expect(answers).toHaveLength(1));
    expect(text(first)).not.toContain("hunter2");
    answers[0](saved);
    await until(first, () => expect(text(first)).toContain("hunter2"));

    const second = mount();
    await until(second, () => expect(answers).toHaveLength(2));
    const toggle = (second.nativeElement as HTMLElement).querySelector('[data-testid="git-diff-redaction"]') as HTMLElement;
    const press = () => (toggle.querySelector("button") ?? toggle).click();
    press();
    press();
    answers[1](saved);
    await second.whenStable();
    second.detectChanges();
    expect(text(second)).not.toContain("hunter2");
  });

  it("says that an untracked binary file is binary", async () => {
    const transport = fakeTransport();
    transport.diff.mockResolvedValue({ diff: "" });
    transport.file.mockResolvedValue({ kind: "binary", size: 4 } as never);
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitDiffComponent, TranslateModule.forRoot()],
    }).compileComponents();
    const fixture = TestBed.createComponent(DcfHarnessGitDiffComponent);
    fixture.componentRef.setInput("transport", transport);
    fixture.componentRef.setInput("workspaceId", "w1");
    fixture.componentRef.setInput("diff", { kind: "worktree", path: "a.bin", staged: false, untracked: true });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain("harness.git.diff.binary");
    });
  });

  it("says that an untracked file is too large instead of calling it binary", async () => {
    const transport = fakeTransport();
    transport.diff.mockResolvedValue({ diff: "" });
    transport.file.mockResolvedValue({ kind: "too-large", size: 9e6 } as never);
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitDiffComponent, TranslateModule.forRoot()],
    }).compileComponents();
    const fixture = TestBed.createComponent(DcfHarnessGitDiffComponent);
    fixture.componentRef.setInput("transport", transport);
    fixture.componentRef.setInput("workspaceId", "w1");
    fixture.componentRef.setInput("diff", { kind: "worktree", path: "big.log", staged: false, untracked: true });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain("harness.git.diff.tooLarge");
    });
  });

  it("shows the short hash of a commit once in the header", async () => {
    const transport = fakeTransport();
    transport.diff.mockResolvedValue({ diff: "" });
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitDiffComponent, TranslateModule.forRoot()],
    }).compileComponents();
    const fixture = TestBed.createComponent(DcfHarnessGitDiffComponent);
    fixture.componentRef.setInput("transport", transport);
    fixture.componentRef.setInput("workspaceId", "w1");
    fixture.componentRef.setInput("target", {
      kind: "git",
      ref: { kind: "commit", hash: "abc1234", hashFull: "abc1234def", subject: "add a thing" },
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      const header = (fixture.nativeElement as HTMLElement).textContent ?? "";
      expect(header).toContain("add a thing");
      expect(header.split("abc1234")).toHaveLength(2);
    });
  });

  it("keeps room for the file name among the header controls", () => {
    // Widths are not laid out here: the class that stops the name from shrinking to nothing.
    expect(harnessGitDiffTheme.title).toContain("min-w-32");
  });

  it("reads the Markdown a patch wrote", async () => {
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitDiffComponent, TranslateModule.forRoot()],
    }).compileComponents();
    const fixture = TestBed.createComponent(DcfHarnessGitDiffComponent);
    const op = {
      id: "1",
      callId: "1",
      kind: "edit",
      path: "notes.md",
      time: 0,
      running: false,
      isError: false,
      patch: "*** Add File: notes.md\n+Patched words",
    };
    fixture.componentRef.setInput("transport", fakeTransport());
    fixture.componentRef.setInput("workspaceId", "w1");
    fixture.componentRef.setInput("target", { kind: "op", op });
    const root = fixture.nativeElement as HTMLElement;
    const reading = () =>
      Array.from(root.querySelectorAll("ngx-decaf-button")).find((button) =>
        button.textContent?.includes("harness.git.diff.reading")
      );
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(reading()).toBeTruthy();
    });
    (reading()!.querySelector("button") ?? (reading() as HTMLElement)).click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="harness-file-preview-markdown"]')?.textContent).toContain(
        "Patched words"
      );
    });
  });
});


describe("DcfHarnessGitDiffComponent embedded", () => {
  const patch = [
    "diff --git a/src/a.ts b/src/a.ts",
    "--- a/src/a.ts",
    "+++ b/src/a.ts",
    "@@ -10,2 +20,2 @@",
    " keep",
    "-old",
    "+new",
    "@@ -50,2 +60,2 @@",
    " end",
    "-old2",
    "+new2",
  ].join("\n");

  async function setup(transport: ReturnType<typeof fakeTransport>, extra: Record<string, unknown> = {}) {
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitDiffComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
    const fixture = TestBed.createComponent(DcfHarnessGitDiffComponent);
    fixture.componentRef.setInput("transport", transport);
    fixture.componentRef.setInput("workspaceId", "w1");
    fixture.componentRef.setInput("embedded", { path: "src/a.ts", staged: false, comments: true, wrap: true, ...extra });
    fixture.componentRef.setInput("height", 300);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const until = (assert: () => void) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        assert();
      });
    return { fixture, root, until };
  }

  it("[GP-C23] an embedded diff draws folds and both line numbers", async () => {
    const transport = fakeTransport();
    transport.diff.mockResolvedValue({ diff: patch });
    const { root, until } = await setup(transport);
    await until(() => expect(root.querySelector('[data-testid="git-fold"]')).toBeTruthy());
    const equal = root.querySelector<HTMLElement>('[data-slot="line"][data-line-kind="equal"]')!;
    expect(equal.textContent).toContain("10");
    expect(equal.textContent).toContain("20");
    expect(root.textContent).toContain("11");
    expect(root.textContent).toContain("21");
    const fold = Array.from(root.querySelectorAll<HTMLElement>('[data-testid="git-fold"]')).find((element) =>
      element.textContent?.includes("38")
    )!;
    expect(fold).toBeTruthy();
    expect(fold.querySelector('[data-testid="git-fold-up"]')).toBeTruthy();
    expect(fold.querySelector('[data-testid="git-fold-down"]')).toBeTruthy();
    expect(fold.textContent).toContain("unchanged lines");
  });

  it("draws no duplicate file header in an embedded diff and keeps the file open", async () => {
    const transport = fakeTransport();
    transport.diff.mockResolvedValue({ diff: patch });
    const { root, until } = await setup(transport);
    await until(() => expect(root.querySelector('[data-testid="git-fold"]')).toBeTruthy());
    const file = root.querySelector('[data-testid="git-diff-file"]') as HTMLElement;
    expect(file.querySelector(":scope > button")).toBeNull();
    expect(file.textContent).not.toContain("src/a.ts");
    expect(root.querySelectorAll('[data-slot="line"]').length).toBeGreaterThan(0);
  });

  it("[GP-F1] draws the embedded fold controls with the kit button", async () => {
    const transport = fakeTransport();
    transport.diff.mockResolvedValue({ diff: patch });
    const { root, until } = await setup(transport);
    await until(() => expect(root.querySelector('[data-testid="git-fold"]')).toBeTruthy());
    const fold = Array.from(root.querySelectorAll<HTMLElement>('[data-testid="git-fold"]')).find(
      (element) => element.querySelector('[data-testid="git-fold-up"]') && element.querySelector('[data-testid="git-fold-down"]')
    )!;
    for (const id of ["git-fold-up", "git-fold-text", "git-fold-down"]) {
      const control = fold.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      expect(control).toBeTruthy();
      expect(control?.tagName.toLowerCase()).toBe("ngx-decaf-button");
      expect(control?.querySelector("button")).toBeTruthy();
    }
    for (const id of ["git-fold-up", "git-fold-down"]) {
      const host = fold.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      for (const name of ["inline-flex", "size-5", "shrink-0"]) {
        expect(host.classList.contains(name)).toBe(true);
      }
    }
    const text = fold.querySelector<HTMLElement>('[data-testid="git-fold-text"]')!;
    for (const name of ["block", "min-w-0", "flex-1"]) {
      expect(text.classList.contains(name)).toBe(true);
    }
  });

  it("[GP-C24] a fold arrow reveals 20 lines on its side and its text reveals all", async () => {
    const lines = Array.from({ length: 80 }, (_value, index) => `line${index + 1}`);
    const transport = fakeTransport();
    transport.diff.mockResolvedValue({ diff: patch });
    transport.show.mockResolvedValue({ content: lines.join("\n") });
    transport.file.mockResolvedValue({ kind: "text", content: lines.join("\n"), size: 1 });
    const { root, until } = await setup(transport);
    const target = () =>
      Array.from(root.querySelectorAll<HTMLElement>('[data-testid="git-fold"]')).find(
        (element) => element.querySelector('[data-testid="git-fold-up"]') && element.querySelector('[data-testid="git-fold-down"]')
      );
    await until(() => expect(target()?.textContent).toContain("38 unchanged lines"));
    const count = () => root.querySelectorAll('[data-slot="line"]').length;
    const before = count();
    (target()!.querySelector('[data-testid="git-fold-up"]') as HTMLElement).click();
    await until(() => expect(target()?.textContent).toContain("18 unchanged lines"));
    const afterTop = count();
    expect(afterTop).toBeGreaterThan(before);
    (target()!.querySelector('[data-testid="git-fold-text"]') as HTMLElement).click();
    await until(() => expect(target()).toBeUndefined());
    expect(count()).toBeGreaterThan(afterTop);
  });

  it("[GP-C40] the line plus opens one box and Escape closes it and returns focus", async () => {
    const transport = fakeTransport();
    transport.diff.mockResolvedValue({ diff: patch });
    const { fixture, root, until } = await setup(transport);
    await until(() => expect(root.querySelector('[data-testid="artifact-diff-action-current-21"]')).toBeTruthy());
    const action = root.querySelector<HTMLElement>('[data-testid="artifact-diff-action-current-21"]')!;
    action.click();
    fixture.detectChanges();
    await until(() => expect(root.querySelector('[data-testid="git-comment-box"]')).toBeTruthy());
    const box = root.querySelector<HTMLElement>('[data-testid="git-comment-box"]')!;
    expect(box.textContent).toContain("Line 21");
    expect(box.querySelector('[data-testid="git-comment-next"]')).toBeTruthy();
    expect(box.querySelector('[data-testid="git-comment-send"]')).toBeTruthy();
    const field = box.querySelector<HTMLTextAreaElement>('[data-testid="git-comment-text"] textarea')!;
    field.focus();
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    fixture.detectChanges();
    await until(() => expect(root.querySelector('[data-testid="git-comment-box"]')).toBeNull());
    await until(() => expect(document.activeElement).toBe(action.querySelector("button")));
  });

  it("[GP-C46] shift-click, Shift+Enter and Shift+Space extend a comment to a range on one side", async () => {
    const transport = fakeTransport();
    transport.diff.mockResolvedValue({ diff: patch });
    const { fixture, root, until } = await setup(transport);
    const composer = TestBed.inject(DcfHarnessComposerInsertService);
    const comments = TestBed.inject(DcfHarnessGitCommentsService);
    comments.clear();
    const sent: string[] = [];
    const dispose = composer.registerSubmit(async (text) => {
      sent.push(text);
    });
    const label = () => root.querySelector('[data-testid="git-comment-label"]')?.textContent?.trim();
    const press = (id: string, shiftKey = false) => {
      const host = root.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      (host.querySelector("button") ?? host).dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey })
      );
      fixture.detectChanges();
    };
    const selected = () => Array.from(root.querySelectorAll<HTMLElement>('[data-line-selected="true"]'));
    const fill = (text: string) => {
      const field = root.querySelector<HTMLTextAreaElement>('[data-testid="git-comment-text"] textarea')!;
      field.value = text;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      fixture.detectChanges();
    };
    await until(() => expect(root.querySelector('[data-testid="artifact-diff-action-current-20"]')).toBeTruthy());
    press("artifact-diff-action-current-20");
    await until(() => expect(label()).toBe("Line 20"));
    press("artifact-diff-action-current-21", true);
    await until(() => expect(label()).toBe("Lines 20–21"));
    expect(selected()).toHaveLength(2);
    expect(selected().every((line) => line.classList.contains("ring-1"))).toBe(true);
    fill("fix range");
    press("git-comment-send");
    await until(() => expect(sent).toEqual(["`src/a.ts` lines 20-21: fix range"]));
    await until(() => expect(root.querySelector('[data-testid="git-comment-box"]')).toBeNull());

    press("artifact-diff-action-current-20");
    await until(() => expect(root.querySelector('[data-testid="git-comment-box"]')).toBeTruthy());
    const nextButton = root.querySelector<HTMLElement>('[data-testid="artifact-diff-action-current-21"] button')!;
    nextButton.focus();
    nextButton.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true, cancelable: true }));
    fixture.detectChanges();
    await until(() => expect(label()).toBe("Lines 20–21"));
    fill("range note");
    press("git-comment-next");
    await until(() => expect(composer.readReferences("").length).toBe(1));
    const chip = composer.readReferences("")[0].reference;
    expect(chip.text).toBe("`src/a.ts` lines 20-21: range note");
    expect(chip.rows[0].name).toBe("Lines 20–21");
    chip.removeRow(0);
    expect(composer.readReferences("")).toEqual([]);

    press("artifact-diff-action-previous-11");
    await until(() => expect(label()).toBe("Line 11 (removed)"));
    press("artifact-diff-action-current-21", true);
    await until(() => expect(label()).toBe("Line 21"));
    expect(selected()).toHaveLength(1);
    const otherSide = root.querySelector<HTMLElement>('[data-testid="artifact-diff-action-current-20"] button')!;
    otherSide.focus();
    otherSide.dispatchEvent(new KeyboardEvent("keydown", { key: " ", shiftKey: true, bubbles: true, cancelable: true }));
    fixture.detectChanges();
    await until(() => expect(label()).toBe("Lines 20–21"));
    dispose();
  });

  it("[GP-C41] Send submits the path, line and text and the pencil adds a removable comment chip", async () => {
    const transport = fakeTransport();
    transport.diff.mockResolvedValue({ diff: patch });
    const { fixture, root, until } = await setup(transport);
    const composer = TestBed.inject(DcfHarnessComposerInsertService);
    const comments = TestBed.inject(DcfHarnessGitCommentsService);
    comments.clear();
    const sent: string[] = [];
    const dispose = composer.registerSubmit(async (text) => {
      sent.push(text);
    });
    await until(() => expect(root.querySelector('[data-testid="artifact-diff-action-current-21"]')).toBeTruthy());
    (root.querySelector('[data-testid="artifact-diff-action-current-21"]') as HTMLElement).click();
    fixture.detectChanges();
    await until(() => expect(root.querySelector('[data-testid="git-comment-text"]')).toBeTruthy());
    let field = root.querySelector<HTMLTextAreaElement>('[data-testid="git-comment-text"] textarea')!;
    field.value = "fix me";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    (root.querySelector('[data-testid="git-comment-send"]') as HTMLElement).click();
    fixture.detectChanges();
    await until(() => expect(sent).toEqual(["`src/a.ts` line 21: fix me"]));
    await until(() => expect(root.querySelector('[data-testid="git-comment-box"]')).toBeNull());
    dispose();
    expect(composer.canSubmit()).toBe(false);

    (root.querySelector('[data-testid="artifact-diff-action-current-21"]') as HTMLElement).click();
    fixture.detectChanges();
    await until(() => expect(root.querySelector('[data-testid="git-comment-text"]')).toBeTruthy());
    field = root.querySelector<HTMLTextAreaElement>('[data-testid="git-comment-text"] textarea')!;
    field.value = "next message";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    (root.querySelector('[data-testid="git-comment-next"]') as HTMLElement).click();
    fixture.detectChanges();
    await until(() => expect(composer.readReferences("").length).toBe(1));
    const chip = composer.readReferences("")[0].reference;
    expect(chip.label).toBe("Comments on changes (1)");
    expect(chip.text).toBe("`src/a.ts` line 21: next message");
    expect(chip.rows[0].name).toBe("Line 21");
    chip.removeRow(0);
    expect(composer.readReferences("")).toEqual([]);
    expect(comments.comments()).toEqual([]);
  });
});
