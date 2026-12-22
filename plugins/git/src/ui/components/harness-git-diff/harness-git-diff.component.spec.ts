import { TestBed } from "@angular/core/testing";
import { TranslateModule } from "@ngx-translate/core";
import { fakeTransport } from "../../testing/fake-transport";
import { DcfHarnessGitDiffComponent } from "./harness-git-diff.component";
import { harnessGitDiffTheme } from "./theme";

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

