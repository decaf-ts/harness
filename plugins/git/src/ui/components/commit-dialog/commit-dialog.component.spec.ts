import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import en from "../../i18n/en.json";
import type { GitPanelFile } from "../../helpers/git-panel";
import { fakeTransport } from "../../testing/fake-transport";
import type { DcfHarnessGitCommitDialogComponent as CommitDialog } from "./commit-dialog.component";

type CommitDialogCtor = typeof CommitDialog;

const toastSuccess = vi.fn();

const FILES: GitPanelFile[] = [
  { path: "src/a.ts", letter: "", counts: { additions: 1, deletions: 1 }, xy: "M ", staged: true, signature: ":1:1" },
  { path: "src/b.ts", letter: "", counts: { additions: 2, deletions: 0 }, xy: " M", untracked: false, signature: ":2:0" },
  { path: "new.txt", letter: "U", counts: { additions: 3, deletions: 0 }, xy: "??", untracked: true, signature: "U:3:0" },
];

describe("DcfHarnessGitCommitDialogComponent", () => {
  let DcfHarnessGitCommitDialogComponent: CommitDialogCtor;
  let fixture: ComponentFixture<CommitDialog>;
  let transport: ReturnType<typeof fakeTransport>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const all = (testid: string) => Array.from(root().querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`));
  const one = (testid: string) => all(testid)[0];
  const disabled = (testid: string): boolean => {
    const host = one(testid);
    const control = host?.querySelector<HTMLButtonElement>("button") ?? (host as HTMLButtonElement | undefined);
    return !!control?.disabled;
  };
  const until = (assert: () => void) =>
    vi.waitFor(() => {
      fixture.detectChanges();
      assert();
    });

  beforeAll(async () => {
    ({ DcfHarnessGitCommitDialogComponent } = await import("./commit-dialog.component"));
  });

  beforeEach(async () => {
    transport = fakeTransport();
    // The toast is spied instead of mocking the shared module: the modules of a run are shared
    // between the spec files of a worker, and a module mock would reach the specs that run later.
    vi.spyOn(await import("@decaf-ts/for-angular"), "getNgxToast").mockReturnValue({ success: toastSuccess } as never);
    toastSuccess.mockReset();
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitCommitDialogComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fixture?.destroy();
  });

  async function mount(inputs: Record<string, unknown> = {}): Promise<void> {
    fixture = TestBed.createComponent(DcfHarnessGitCommitDialogComponent);
    const values = {
      open: true,
      workspaceId: "w1",
      transport,
      branch: "main",
      base: { name: "main", hash: "base000" },
      branches: [
        { name: "main", current: true },
        { name: "feature", current: false },
      ],
      files: FILES,
      stagedPaths: ["src/a.ts"],
      commitAiEnabled: true,
      pushState: { branch: "main", remote: "origin", upstream: "origin/main", ahead: 1 },
      ...inputs,
    };
    for (const [name, value] of Object.entries(values)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    await until(() => expect(one("git-commit-body")).toBeTruthy());
  }

  const typeMessage = async (value: string): Promise<void> => {
    const field = one("git-commit-message")!.querySelector("textarea") as HTMLTextAreaElement;
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const toggleInclude = (): void => {
    const input = one("git-commit-include")!.querySelector("input[type=checkbox]") as HTMLInputElement;
    input.click();
    fixture.detectChanges();
  };

  it("[GP-C29] shows branch, totals, message, Generate, unstaged checkbox with count and three actions", async () => {
    await mount();
    expect(one("git-commit-branch")?.textContent).toContain("main");
    expect(one("git-commit-totals")?.textContent).toContain("+6");
    expect(one("git-commit-totals")?.textContent).toContain("−1");
    const field = one("git-commit-message")!.querySelector("textarea") as HTMLTextAreaElement;
    expect(field.placeholder).toBe("Commit message");
    expect(field.rows).toBe(5);
    expect(one("git-commit-generate")).toBeTruthy();
    const include = one("git-commit-include")!.querySelector("input[type=checkbox]") as HTMLInputElement;
    expect(include.checked).toBe(true);
    expect(one("git-commit-include")?.textContent).toContain("Include unstaged changes");
    expect(one("git-commit-file-count")?.textContent?.trim()).toBe("3 files");
    expect(one("git-commit-action")?.textContent).toContain("Commit");
    expect(one("git-commit-action")?.textContent).toContain("Ctrl+⏎");
    expect(one("git-commit-and-push")?.textContent).toContain("Commit and push");
    expect(one("git-commit-push")?.textContent).toContain("Push");
    expect(one("git-commit-dialog")).toBeTruthy();
    expect(one("git-commit-body")!.classList.contains("@container")).toBe(true);
    toggleInclude();
    expect(all("git-commit-file")[0].textContent).toContain("src");
  });

  it("[GP-C30] lists every file when the checkbox is off, adds 100 on scroll and sends the checked paths", async () => {
    const files = Array.from({ length: 105 }, (_value, index) => ({
      path: `f${index}.ts`,
      letter: index === 0 ? "A" : "",
      counts: { additions: 1, deletions: 0 },
      xy: index < 2 ? "A " : " M",
      staged: index < 2,
      signature: `:${index}`,
    }));
    await mount({ files, stagedPaths: ["f0.ts", "f1.ts"] });
    toggleInclude();
    expect(one("git-commit-file-count")?.textContent?.trim()).toBe("2 of 105 files selected");
    expect(all("git-commit-file")).toHaveLength(100);
    const checked = (index: number) =>
      one(`git-commit-file-check-f${index}.ts`)!.querySelector("input[type=checkbox]") as HTMLInputElement;
    expect(checked(0).checked).toBe(true);
    expect(checked(1).checked).toBe(true);
    expect(checked(2).checked).toBe(false);
    const list = one("git-commit-files")!;
    Object.defineProperty(list, "scrollHeight", { value: 400, configurable: true });
    Object.defineProperty(list, "clientHeight", { value: 200, configurable: true });
    list.scrollTop = 190;
    list.dispatchEvent(new Event("scroll"));
    fixture.detectChanges();
    expect(all("git-commit-file")).toHaveLength(105);
    checked(1).click();
    fixture.detectChanges();
    expect(one("git-commit-file-count")?.textContent?.trim()).toBe("1 of 105 files selected");
    await typeMessage("my message");
    one("git-commit-action")!.click();
    await until(() => expect(transport.commit).toHaveBeenCalled());
    expect(transport.commit).toHaveBeenCalledWith("w1", "my message", { repo: undefined, worktree: undefined }, { paths: ["f0.ts"] });
  });

  it("[GP-C31] the actions call commit then push, close with a toast and keep the dialog when push fails", async () => {
    const opened: boolean[] = [];
    const done: string[] = [];
    transport.push.mockResolvedValueOnce({ ok: false, code: "push-refused" });
    fixture = TestBed.createComponent(DcfHarnessGitCommitDialogComponent);
    fixture.componentInstance.openChange.subscribe((open) => opened.push(open));
    fixture.componentInstance.done.subscribe((action) => done.push(action));
    for (const [name, value] of Object.entries({
      open: true,
      workspaceId: "w1",
      transport,
      branch: "main",
      files: FILES,
      stagedPaths: ["src/a.ts"],
      pushState: { branch: "main", remote: "origin", upstream: "origin/main", ahead: 1 },
    })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await until(() => expect(one("git-commit-body")).toBeTruthy());
    await typeMessage("commit and push");
    one("git-commit-and-push")!.click();
    await until(() => expect(one("git-commit-error")).toBeTruthy());
    expect(transport.commit).toHaveBeenCalledWith("w1", "commit and push", { repo: undefined, worktree: undefined }, { includeUnstaged: true });
    expect(transport.push).toHaveBeenCalledWith("w1", { repo: undefined, worktree: undefined });
    expect(one("git-commit-error")?.textContent).toContain("Committed. Push failed: The remote or a hook refused the push.");
    expect(opened.includes(false)).toBe(false);
    expect(done).toEqual([]);
    expect(disabled("git-commit-push")).toBe(false);
    expect(one("git-commit-message")!.querySelector("textarea")!.value).toBe("");
    transport.push.mockResolvedValueOnce({ ok: true });
    one("git-commit-push")!.click();
    await until(() => expect(opened.includes(false)).toBe(true));
    expect(toastSuccess).toHaveBeenCalledWith("Pushed");
    expect(done).toEqual(["push"]);

    await mount();
    await typeMessage("only commit");
    one("git-commit-action")!.click();
    await until(() => expect(fixture.componentInstance.openChange).toBeTruthy());
    await until(() => expect(toastSuccess).toHaveBeenCalledWith("Committed"));
  });

  it("[GP-C32] disables Commit while the message is empty, Generate writes the text and a failure leaves it empty", async () => {
    await mount();
    expect(disabled("git-commit-action")).toBe(true);
    expect(disabled("git-commit-and-push")).toBe(true);
    expect(disabled("git-commit-push")).toBe(false);
    one("git-commit-generate")!.click();
    await until(() => expect((one("git-commit-message")!.querySelector("textarea") as HTMLTextAreaElement).value).toBe("suggested"));
    expect(transport.suggest).toHaveBeenCalledWith("w1", { repo: undefined, worktree: undefined }, { includeUnstaged: true });
    expect(transport.commit).not.toHaveBeenCalled();
    expect(disabled("git-commit-action")).toBe(false);
    fixture.componentRef.setInput("message", "");
    fixture.detectChanges();
    transport.suggest.mockRejectedValueOnce(new Error("provider down"));
    one("git-commit-generate")!.click();
    await until(() => expect(one("git-commit-error")).toBeTruthy());
    expect((one("git-commit-message")!.querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
    expect(one("git-commit-error")?.textContent).toContain("provider down");
    expect(transport.commit).not.toHaveBeenCalled();
    await mount({ commitAiEnabled: false });
    expect(one("git-commit-generate")).toBeUndefined();
  });

  it("[GP-C33] disables the actions while one runs and keeps the dialog open", async () => {
    let release: (() => void) | undefined;
    transport.commit.mockImplementationOnce(
      () => new Promise<void>((resolve) => (release = resolve)) as never
    );
    await mount();
    const opened: boolean[] = [];
    fixture.componentInstance.openChange.subscribe((open) => opened.push(open));
    await typeMessage("slow commit");
    one("git-commit-action")!.click();
    await until(() => expect(transport.commit).toHaveBeenCalled());
    fixture.detectChanges();
    expect(disabled("git-commit-action")).toBe(true);
    expect(disabled("git-commit-and-push")).toBe(true);
    expect(disabled("git-commit-push")).toBe(true);
    expect(one("git-commit-message")!.querySelector("textarea")!.hasAttribute("disabled")).toBe(true);
    const dialog = root().querySelector<HTMLElement>("[role='dialog']") ?? root();
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(opened.includes(false)).toBe(false);
    release?.();
    await until(() => expect(opened.includes(false)).toBe(true));
  });

  it("disables Push with the reason when the push state is blocked", async () => {
    await mount({ pushState: { branch: "HEAD", blocked: "detached" } });
    expect(disabled("git-commit-push")).toBe(true);
    expect(one("git-commit-push")!.getAttribute("title")).toBe("Detached head");
    await mount({ pushState: { branch: "main", blocked: "no-remote" } });
    expect(one("git-commit-push")!.getAttribute("title")).toBe("No remote");
    await mount({ pushState: { branch: "main", remote: "origin", upstream: "origin/main", ahead: 0 } });
    expect(disabled("git-commit-push")).toBe(true);
  });

  it("[GP-F1] draws its actions with the kit button", async () => {
    await mount();
    for (const id of ["git-commit-branch", "git-commit-generate", "git-commit-action", "git-commit-and-push", "git-commit-push"]) {
      expect(one(id)?.tagName.toLowerCase()).toBe("ngx-decaf-button");
      expect(one(id)?.querySelector("button")).toBeTruthy();
    }
    const branch = one("git-commit-branch")!;
    for (const name of ["inline-flex", "h-7", "min-w-0", "max-w-[14rem]", "shrink", "overflow-hidden", "[&>div]:min-w-0"]) {
      expect(branch.classList.contains(name)).toBe(true);
    }
    expect(branch.querySelector("button")!.className).toContain("max-w-full");
    const generate = one("git-commit-generate")!;
    for (const name of ["absolute", "right-1", "top-1", "inline-flex", "size-7"]) {
      expect(generate.classList.contains(name)).toBe(true);
    }
    expect(generate.querySelector("button")!.className).not.toContain("absolute");
    const footer = root().querySelector<HTMLElement>('[data-testid="dialog-footer"]')!;
    expect(footer).toBeTruthy();
    const actions = Array.from(footer.querySelectorAll<HTMLElement>("ngx-decaf-button")).map((host) =>
      host.getAttribute("data-testid")
    );
    expect(actions).toEqual(["git-commit-push", "git-commit-and-push", "git-commit-action"]);
    expect(one("git-commit-action")!.querySelector("button")!.className).toContain("bg-");
  });

  it("commits with Ctrl+Enter from the body and a footer button, once while busy", async () => {
    let release: (() => void) | undefined;
    transport.commit.mockImplementationOnce(
      () => new Promise<void>((resolve) => (release = resolve)) as never
    );
    await mount();
    await typeMessage("keyboard commit");
    const key = (target: EventTarget): void => {
      target.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };
    key(one("git-commit-body")!);
    await until(() => expect(transport.commit).toHaveBeenCalledTimes(1));
    key(one("git-commit-body")!);
    key(one("git-commit-action")!.querySelector("button")!);
    expect(transport.commit).toHaveBeenCalledTimes(1);
    expect(transport.commit).toHaveBeenCalledWith(
      "w1",
      "keyboard commit",
      { repo: undefined, worktree: undefined },
      { includeUnstaged: true }
    );
    release?.();
    await until(() => expect(toastSuccess).toHaveBeenCalledWith("Committed"));

    await mount();
    await typeMessage("footer commit");
    key(one("git-commit-action")!.querySelector("button")!);
    await until(() => expect(transport.commit).toHaveBeenCalledTimes(2));
    expect(transport.commit).toHaveBeenLastCalledWith(
      "w1",
      "footer commit",
      { repo: undefined, worktree: undefined },
      { includeUnstaged: true }
    );
  });

  it("[GP-C29] draws the framed modal header instead of a headless body", async () => {
    await mount();
    expect(one("dialog-header")?.textContent).toContain("Commit");
    expect(root().querySelector('[data-testid="git-commit-body"]')?.closest('[data-testid="dialog-body"]')).toBeTruthy();
    expect(root().querySelector("h2.sr-only")).toBeNull();
    expect(root().querySelector('[data-testid="git-commit-dialog"] .sr-only')).toBeNull();
  });
});
