import {
  ApplicationRef,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  createEnvironmentInjector,
  inject,
  signal,
} from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { getNgxToast, I18nParser } from "@decaf-ts/for-angular";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_UI_API_BASE, HARNESS_WORKSPACE_PAGE } from "@decaf-ts/harness-core/ui/common";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GIT_PULL_REQUEST_BLOCKING_CODES,
  GIT_PULL_REQUEST_CODES,
  type GitPullRequestCode,
  type GitPullRequestCreateResult,
  type GitPullRequestView,
} from "../../../shared/index";
import en from "../../i18n/en.json";
import pt from "../../i18n/pt.json";
import { DcfHarnessGitInfoService } from "../../helpers/info.service";
import { DcfHarnessGitPullRequestStore } from "../../helpers/pull-request.service";
import { FAKE_PULL_REQUEST, fakeTransport } from "../../testing/fake-transport";
import { GIT_TRANSPORT } from "../../transport/git.transport";
import { DcfHarnessGitPullRequestButtonComponent } from "../pull-request-button/pull-request-button.component";

interface CodeCatalogue {
  readonly code: Record<string, string>;
  readonly command: Record<string, string>;
  readonly unknown: string;
  readonly result: Record<string, string>;
  readonly dialog: Record<string, unknown>;
}

const enPr = (en as unknown as { harness: { git: { pullRequest: CodeCatalogue } } }).harness.git.pullRequest;
const ptPr = (pt as unknown as { harness: { git: { pullRequest: CodeCatalogue } } }).harness.git.pullRequest;

const READY: GitPullRequestView = {
  ...FAKE_PULL_REQUEST,
  uncommitted: 2,
  title: "Initial title",
  description: "Initial description",
  push: {
    total: 3,
    commits: [
      { hash: "a".repeat(40), subject: "first commit" },
      { hash: "b".repeat(40), subject: "second commit" },
      { hash: "c".repeat(40), subject: "third commit" },
    ],
  },
};

const EXISTING: GitPullRequestView = {
  ...READY,
  existing: { number: 12, url: "https://github.com/o/r/pull/12" },
};

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

@Component({
  selector: "test-info-box-host",
  imports: [DcfHarnessGitPullRequestButtonComponent],
  template: `
    <button
      type="button"
      data-testid="info-icon"
      [attr.aria-controls]="boxOpen() ? 'info-box' : null"
      (click)="boxOpen.set(true)"
    >
      info
    </button>
    @if (boxOpen()) {
      <div role="dialog" id="info-box" tabindex="-1" data-testid="info-box">
        <ngx-decaf-harness-git-pull-request-button workspaceId="w1" />
      </div>
    }
  `,
})
class InfoBoxHostComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly boxOpen = signal(true);

  constructor() {
    document.addEventListener("focusin", this.handleFocusIn);
    inject(DestroyRef).onDestroy(() => document.removeEventListener("focusin", this.handleFocusIn));
  }

  private readonly handleFocusIn = (event: FocusEvent): void => {
    const target = event.target as Node | null;
    if (target && !this.host.nativeElement.contains(target)) this.boxOpen.set(false);
  };
}

describe("DcfHarnessGitPullRequestComponent", () => {
  let transport: ReturnType<typeof fakeTransport>;
  let fixture: ComponentFixture<unknown> | undefined;
  let workspace: { activeWorkspaceId: ReturnType<typeof signal<string | null>>; activeSessionId: ReturnType<typeof signal<string | null>> };

  const body = (): HTMLElement => document.body;
  const one = (testid: string): HTMLElement | null =>
    body().querySelector<HTMLElement>(`[data-testid="${testid}"]`);
  const text = (el: HTMLElement | null | undefined): string =>
    (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const tick = (): void => {
    fixture?.detectChanges();
    TestBed.inject(ApplicationRef).tick();
  };
  const until = async (assert: () => void): Promise<void> => {
    await vi.waitFor(() => {
      tick();
      assert();
    });
  };
  const control = (testid: string): HTMLInputElement | HTMLTextAreaElement => {
    const host = one(testid)!;
    return (host.matches("input,textarea") ? host : host.querySelector("input,textarea")) as
      | HTMLInputElement
      | HTMLTextAreaElement;
  };
  const nativeButton = (testid: string): HTMLButtonElement => {
    const host = one(testid)!;
    return (host.matches("button") ? host : host.querySelector("button")) as HTMLButtonElement;
  };
  const press = (testid: string): void => {
    nativeButton(testid).click();
    tick();
  };
  const typeInto = (testid: string, value: string): void => {
    const input = control(testid);
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    tick();
  };
  const leave = (testid: string): void => {
    control(testid).dispatchEvent(new Event("change", { bubbles: true }));
    tick();
  };
  const buttonDisabled = (testid: string): boolean => nativeButton(testid).disabled;

  function configure(options: { workspace?: boolean; imports?: unknown[] } = {}): void {
    TestBed.configureTestingModule({
      ...(options.imports ? { imports: options.imports as never[] } : {}),
      providers: [
        DcfHarnessGitPullRequestStore,
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
        { provide: GIT_TRANSPORT, useValue: transport },
        DcfHarnessGitInfoService,
        {
          provide: HARNESS_UPDATES,
          useValue: {
            observe: (_name: string, _id: string, call: () => void) => {
              call();
              return () => undefined;
            },
          },
        },
        ...(options.workspace ? [{ provide: HARNESS_WORKSPACE_PAGE, useValue: workspace }] : []),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setTranslation("pt", pt);
    translate.setDefaultLang("en");
    translate.use("en");
  }

  async function open(view: GitPullRequestView, options: { workspace?: boolean } = {}): Promise<DcfHarnessGitPullRequestStore> {
    transport.pullRequest.mockResolvedValue(view);
    configure(options);
    const store = TestBed.inject(DcfHarnessGitPullRequestStore);
    store.enter("w1");
    await store.open();
    await until(() => expect(one("git-pr-dialog")).not.toBeNull());
    return store;
  }

  function close(): void {
    TestBed.inject(DcfHarnessGitPullRequestStore).close();
    tick();
  }

  function reset(): void {
    fixture?.destroy();
    fixture = undefined;
    TestBed.resetTestingModule();
    transport = fakeTransport();
    workspace = { activeWorkspaceId: signal<string | null>("w1"), activeSessionId: signal<string | null>("s1") };
    document.body.innerHTML = "";
  }

  afterEach(() => {
    reset();
  });

  it("PR25 opens outside the box and gives the focus back", async () => {
    transport = fakeTransport();
    fixture = undefined;
    workspace = { activeWorkspaceId: signal<string | null>("w1"), activeSessionId: signal<string | null>("s1") };
    configure({ imports: [InfoBoxHostComponent] });
    transport.pullRequest.mockResolvedValue(READY);
    fixture = TestBed.createComponent(InfoBoxHostComponent);
    fixture.detectChanges();
    await until(() => expect(one("git-pull-request-create")).not.toBeNull());
    const icon = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="info-icon"]')!;

    // Two clicks in the same tick open one dialog only.
    const create = nativeButton("git-pull-request-create");
    create.click();
    create.click();
    await until(() => expect(one("git-pr-dialog")).not.toBeNull());
    expect(document.querySelectorAll("ngx-decaf-harness-git-pull-request")).toHaveLength(1);
    const host = document.querySelector<HTMLElement>("ngx-decaf-harness-git-pull-request")!;
    expect(fixture.nativeElement.contains(host)).toBe(false);
    expect(document.body.contains(host)).toBe(true);

    // The focus goes into the dialog; the box closes by itself and the dialog stays.
    await until(() => expect(host.contains(document.activeElement)).toBe(true));
    await until(() => expect(one("info-box")).toBeNull());
    expect(one("git-pr-dialog")).not.toBeNull();

    // Escape closes only the dialog and gives the focus to the control whose aria-controls is the box.
    (document.activeElement as HTMLElement).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
    );
    await until(() => expect(one("git-pr-dialog")).toBeNull());
    expect(document.querySelector("ngx-decaf-harness-git-pull-request")).toBeNull();
    expect(document.activeElement).toBe(icon);

    // Cancel does the same.
    icon.click();
    fixture.detectChanges();
    await until(() => expect(one("git-pull-request-create")).not.toBeNull());
    nativeButton("git-pull-request-create").click();
    await until(() => expect(one("git-pr-cancel")).not.toBeNull());
    press("git-pr-cancel");
    await until(() => expect(one("git-pr-dialog")).toBeNull());
    expect(document.activeElement).toBe(icon);
  });

  it("PR25 removes the dialog when the plugin is turned off", async () => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
        { provide: GIT_TRANSPORT, useValue: transport },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
    const plugin = createEnvironmentInjector([DcfHarnessGitPullRequestStore], TestBed.inject(EnvironmentInjector));
    const store = plugin.get(DcfHarnessGitPullRequestStore);
    store.enter("w1");
    await store.open();
    await until(() => expect(one("git-pr-dialog")).not.toBeNull());
    plugin.destroy();
    await until(() => expect(one("git-pr-dialog")).toBeNull());
    expect(document.querySelector("ngx-decaf-harness-git-pull-request")).toBeNull();
  });

  it("PR26 says what is missing and what to do", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const commands: Partial<Record<GitPullRequestCode, string>> = {
      "no-remote": enPr.command["noRemote"],
      "remote-not-github": enPr.command["ghLogin"].replace("{host}", "github.com"),
      "gh-signed-out": enPr.command["ghLogin"].replace("{host}", "github.com"),
      "repository-not-found": enPr.command["ghStatus"],
      behind: enPr.command["gitPull"],
    };
    transport = fakeTransport();
    transport.pullRequest.mockResolvedValue({ ...READY, blocked: "gh-missing" });
    configure();
    const store = TestBed.inject(DcfHarnessGitPullRequestStore);
    let first = true;
    for (const code of GIT_PULL_REQUEST_BLOCKING_CODES) {
      transport.pullRequest.mockResolvedValue({ ...READY, blocked: code });
      if (first) {
        store.enter("w1");
        await store.open();
        first = false;
      } else {
        store.enter("w1");
        await store.open();
      }
      await until(() => expect(one("git-pr-blocked-text")).not.toBeNull());
      expect(text(one("git-pr-blocked-text"))).toBe(enPr.code[code]);
      expect(one("git-pr-title")).toBeNull();
      const expected = commands[code] ?? null;
      const command = one("git-pr-command");
      if (expected) {
        expect(text(command)).toBe(expected);
        writeText.mockClear();
        press("git-pr-copy");
        await until(() => expect(writeText).toHaveBeenCalledWith(expected));
        await until(() => expect(one("git-pr-copied")).not.toBeNull());
      } else {
        expect(command).toBeNull();
        expect(one("git-pr-copy")).toBeNull();
      }
      close();
      await until(() => expect(one("git-pr-dialog")).toBeNull());
    }

    // The command needs a host: without one there is nothing to copy.
    transport.pullRequest.mockResolvedValue({ ...READY, blocked: "remote-not-github", host: undefined });
    store.enter("w1");
    await store.open();
    await until(() => expect(one("git-pr-blocked-text")).not.toBeNull());
    expect(one("git-pr-command")).toBeNull();
    close();

    // An unknown code falls back to a general text.
    transport.pullRequest.mockResolvedValue({ ...READY, blocked: "future-code" as GitPullRequestCode });
    store.enter("w1");
    await store.open();
    await until(() => expect(one("git-pr-blocked-text")).not.toBeNull());
    expect(text(one("git-pr-blocked-text"))).toBe(enPr.unknown);
    close();

    // "Check again" reads again and shows the form when the state is ready.
    transport.pullRequest.mockClear();
    transport.pullRequest.mockResolvedValueOnce({ ...READY, blocked: "gh-signed-out" });
    transport.pullRequest.mockResolvedValue(READY);
    store.enter("w1");
    await store.open();
    await until(() => expect(one("git-pr-command")).not.toBeNull());
    press("git-pr-check-again");
    await until(() => expect(one("git-pr-title")).not.toBeNull());
    await until(() => expect(document.activeElement).toBe(control("git-pr-base")));
    expect(transport.pullRequest).toHaveBeenCalledTimes(2);
  });

  it("PR27 sends what the person saw and typed", async () => {
    transport = fakeTransport();
    const store = await open(READY);
    await until(() => expect(one("git-pr-title")).not.toBeNull());
    expect(text(one("git-pr-host"))).toBe("github.com");
    expect(text(one("git-pr-repository"))).toBe("o/r");
    expect(text(one("git-pr-branch"))).toBe("feature/x");
    expect(text(one("git-pr-uncommitted"))).toBe("2");
    expect(control("git-pr-base").value).toBe("main");
    expect(text(one("git-pr-commits-total"))).toBe("Commits to push: 3");
    expect(one("git-pr-commits")!.querySelectorAll("li").length).toBe(3);
    expect(text(one("git-pr-confirm"))).toBe("Push 3 commits and create PR");
    await until(() => expect(control("git-pr-title").value).toBe("Initial title"));
    expect(control("git-pr-description").value).toBe("Initial description");

    typeInto("git-pr-title", "New title");
    typeInto("git-pr-description", "New description");
    const draft = one("git-pr-draft")!.querySelector<HTMLInputElement>("input")!;
    draft.checked = true;
    draft.dispatchEvent(new Event("change", { bubbles: true }));
    tick();

    // While the base is read the confirm button is off.
    const baseRead = deferred<GitPullRequestView>();
    transport.pullRequest.mockReturnValueOnce(baseRead.promise);
    typeInto("git-pr-base", "develop");
    leave("git-pr-base");
    await until(() => expect(buttonDisabled("git-pr-confirm")).toBe(true));
    baseRead.resolve({ ...READY, base: "develop" });
    await until(() => expect(buttonDisabled("git-pr-confirm")).toBe(false));

    // Confirming sends the fields shown and typed; a second click while sending sends nothing.
    const sent = deferred<GitPullRequestCreateResult>();
    transport.createPullRequest.mockReturnValueOnce(sent.promise);
    press("git-pr-confirm");
    await until(() => expect(transport.createPullRequest).toHaveBeenCalledTimes(1));
    expect(transport.createPullRequest).toHaveBeenCalledWith("w1", {
      host: "github.com",
      remote: "origin",
      repository: "o/r",
      baseRepository: "o/r",
      branch: "feature/x",
      base: "develop",
      head: FAKE_PULL_REQUEST.head,
      remoteHead: null,
      title: "New title",
      description: "New description",
      draft: true,
    });
    await until(() => expect(buttonDisabled("git-pr-confirm")).toBe(true));
    expect(text(one("git-pr-confirm"))).toBe("Sending…");
    press("git-pr-confirm");
    expect(transport.createPullRequest).toHaveBeenCalledTimes(1);
    transport.pullRequest.mockResolvedValue(EXISTING);
    sent.resolve({ ok: true, number: 12, url: EXISTING.existing!.url, created: true });
    await until(() => expect(one("git-pr-created")).not.toBeNull());
    expect(store.workspaceId()).toBe("w1");
    close();

    // A base that is not there says so at its field and keeps the texts.
    transport.pullRequest.mockResolvedValue(READY);
    store.enter("w1");
    await store.open();
    await until(() => expect(control("git-pr-title").value).toBe("Initial title"));
    typeInto("git-pr-title", "Keep title");
    typeInto("git-pr-description", "Keep description");
    transport.pullRequest.mockResolvedValue({ ...READY, base: "missing", blocked: "base-not-found" });
    typeInto("git-pr-base", "missing");
    leave("git-pr-base");
    await until(() => expect(one("git-pr-base-error")).not.toBeNull());
    expect(text(one("git-pr-base-error"))).toBe(enPr.code["base-not-found"]);
    const baseInput = control("git-pr-base");
    expect(baseInput.getAttribute("aria-describedby")).toContain(one("git-pr-base-error")!.id);
    expect(control("git-pr-title").value).toBe("Keep title");
    expect(control("git-pr-description").value).toBe("Keep description");
    expect(buttonDisabled("git-pr-confirm")).toBe(true);
    close();

    // An empty title keeps the confirm button off.
    transport.pullRequest.mockResolvedValue(READY);
    store.enter("w1");
    await store.open();
    await until(() => expect(control("git-pr-title").value).toBe("Initial title"));
    typeInto("git-pr-title", "");
    await until(() => expect(buttonDisabled("git-pr-confirm")).toBe(true));
    close();

    // The confirm label says what the push is: a branch with no commit, and nothing to push.
    transport.pullRequest.mockResolvedValue({ ...READY, push: { total: 0, commits: [] } });
    store.enter("w1");
    await store.open();
    await until(() => expect(text(one("git-pr-confirm"))).toBe("Push the branch and create PR"));
    close();
    const noPush: GitPullRequestView = { ...READY };
    delete noPush.push;
    transport.pullRequest.mockResolvedValue(noPush);
    store.enter("w1");
    await store.open();
    await until(() => expect(text(one("git-pr-confirm"))).toBe("Create PR"));
    close();
  });

  it("PR27 a base that does not serve says so at its field and keeps the form", async () => {
    transport = fakeTransport();
    await open(READY);
    await until(() => expect(control("git-pr-title").value).toBe("Initial title"));
    typeInto("git-pr-title", "Keep title");
    typeInto("git-pr-description", "Keep description");
    let index = 0;
    for (const code of GIT_PULL_REQUEST_BLOCKING_CODES) {
      const badBase = `base-${index++}`;
      transport.pullRequest.mockResolvedValue({ ...READY, base: badBase, blocked: code });
      typeInto("git-pr-base", badBase);
      leave("git-pr-base");
      await until(() => expect(text(one("git-pr-base-error"))).toBe(enPr.code[code]));
      expect(one("git-pr-title")).not.toBeNull();
      expect(control("git-pr-title").value).toBe("Keep title");
      expect(control("git-pr-description").value).toBe("Keep description");
      expect(one("git-pr-base")).not.toBeNull();
      expect(one("git-pr-check-again")).toBeNull();
      expect(buttonDisabled("git-pr-confirm")).toBe(true);
    }
    transport.pullRequest.mockResolvedValue(READY);
    typeInto("git-pr-base", "main");
    leave("git-pr-base");
    await until(() => expect(one("git-pr-base-error")).toBeNull());
    await until(() => expect(buttonDisabled("git-pr-confirm")).toBe(false));
  });

  it("PR27 typing a base reads once when the person stops or leaves the field", async () => {
    transport = fakeTransport();
    await open(READY);
    await until(() => expect(one("git-pr-title")).not.toBeNull());
    expect(transport.pullRequest).toHaveBeenCalledTimes(1);
    transport.pullRequest.mockResolvedValue({ ...READY, base: "develop" });
    for (const prefix of ["d", "de", "dev", "deve", "devel", "develo", "develop"]) {
      typeInto("git-pr-base", prefix);
    }
    expect(transport.pullRequest).toHaveBeenCalledTimes(1);
    await until(() => expect(transport.pullRequest).toHaveBeenCalledTimes(2));
    expect(transport.pullRequest).toHaveBeenLastCalledWith("w1", "develop");

    transport.pullRequest.mockResolvedValue(READY);
    typeInto("git-pr-base", "m");
    typeInto("git-pr-base", "main");
    leave("git-pr-base");
    await until(() => expect(transport.pullRequest).toHaveBeenCalledTimes(3));
    await new Promise((resolve) => setTimeout(resolve, 500));
    tick();
    expect(transport.pullRequest).toHaveBeenCalledTimes(3);
  });

  it("PR27 a failed base read is not an invalid base and keeps the confirm off", async () => {
    transport = fakeTransport();
    await open(READY);
    await until(() => expect(control("git-pr-title").value).toBe("Initial title"));
    typeInto("git-pr-title", "Keep title");
    typeInto("git-pr-description", "Keep description");
    transport.pullRequest.mockRejectedValue(new Error("500"));
    typeInto("git-pr-base", "develop");
    leave("git-pr-base");
    await until(() => expect(one("git-pr-form-error")).not.toBeNull());
    expect(text(one("git-pr-form-error"))).toBe("The state could not be read. Try again.");
    expect(one("git-pr-base-error")).toBeNull();
    expect(buttonDisabled("git-pr-confirm")).toBe(true);
    expect(control("git-pr-title").value).toBe("Keep title");
    expect(control("git-pr-description").value).toBe("Keep description");

    transport.pullRequest.mockClear();
    typeInto("git-pr-base", "bad name");
    leave("git-pr-base");
    await until(() => expect(text(one("git-pr-base-error"))).toBe("The base branch is not valid. Enter a branch name that exists on GitHub."));
    expect(transport.pullRequest).not.toHaveBeenCalled();
    expect(buttonDisabled("git-pr-confirm")).toBe(true);
  });

  it("PR28 tells the result and drops late answers", async () => {
    transport = fakeTransport();
    const toast = vi.spyOn(getNgxToast(), "success").mockResolvedValue(undefined);
    const store = await open(READY, { workspace: true });
    await until(() => expect(one("git-pr-title")).not.toBeNull());

    // Created: the link is shown and the box reads the state again.
    transport.pullRequest.mockResolvedValue(EXISTING);
    transport.createPullRequest.mockResolvedValue({
      ok: true,
      number: 12,
      url: "https://github.com/o/r/pull/12",
      created: true,
    });
    press("git-pr-confirm");
    await until(() => expect(one("git-pr-result-link")).not.toBeNull());
    expect(text(one("git-pr-result-link"))).toBe("Open PR #12");
    expect(one("git-pr-result-link")!.getAttribute("target")).toBe("_blank");
    expect(one("git-pr-result-link")!.getAttribute("rel")).toBe("noopener noreferrer");
    await until(() => expect(document.activeElement).toBe(one("git-pr-result-link")));
    await until(() => expect(store.view()?.existing?.number).toBe(12));
    close();

    // Already there (created: false): the dialog says it exists; a link on another host is not a link.
    transport.pullRequest.mockResolvedValue(READY);
    store.enter("w1");
    await store.open();
    await until(() => expect(control("git-pr-title").value).toBe("Initial title"));
    transport.createPullRequest.mockResolvedValue({
      ok: true,
      number: 12,
      url: "https://evil.example/o/r/pull/12",
      created: false,
    });
    press("git-pr-confirm");
    await until(() => expect(one("git-pr-created")).not.toBeNull());
    expect(text(one("git-pr-created"))).toContain("Pull request #12 already exists.");
    expect(text(one("git-pr-created"))).not.toContain("created.");
    expect(one("git-pr-result-link")!.tagName).toBe("SPAN");
    expect(one("git-pr-result-link")!.getAttribute("href")).toBeNull();
    close();

    // A refusal with pushed says why and that the commits already left, and keeps the texts.
    transport.pullRequest.mockResolvedValue(READY);
    store.enter("w1");
    await store.open();
    await until(() => expect(control("git-pr-title").value).toBe("Initial title"));
    typeInto("git-pr-title", "Kept title");
    const pullsBefore = transport.pullRequest.mock.calls.length;
    transport.createPullRequest.mockResolvedValue({ ok: false, code: "push-refused", pushed: true });
    press("git-pr-confirm");
    await until(() => expect(one("git-pr-error")).not.toBeNull());
    expect(text(one("git-pr-error"))).toContain(enPr.code["push-refused"]);
    expect(text(one("git-pr-error"))).toContain("The commits were already pushed.");
    expect(control("git-pr-title").value).toBe("Kept title");
    await until(() => expect(transport.pullRequest.mock.calls.length).toBeGreaterThan(pullsBefore));
    close();

    // changed: the new state is shown and the person is asked again.
    transport.pullRequest.mockResolvedValueOnce(READY);
    transport.pullRequest.mockResolvedValue({
      ...READY,
      push: {
        total: 2,
        commits: [
          { hash: "b".repeat(40), subject: "second commit" },
          { hash: "c".repeat(40), subject: "third commit" },
        ],
      },
    });
    store.enter("w1");
    await store.open();
    await until(() => expect(control("git-pr-title").value).toBe("Initial title"));
    transport.createPullRequest.mockClear();
    transport.createPullRequest.mockResolvedValueOnce({ ok: false, code: "changed", pushed: false });
    press("git-pr-confirm");
    await until(() => expect(one("git-pr-changed")).not.toBeNull());
    expect(text(one("git-pr-changed"))).toBe(enPr.code["changed"]);
    await until(() => expect(text(one("git-pr-confirm"))).toBe("Push 2 commits and create PR"));
    expect(buttonDisabled("git-pr-confirm")).toBe(false);
    transport.createPullRequest.mockResolvedValueOnce({
      ok: true,
      number: 12,
      url: "https://github.com/o/r/pull/12",
      created: true,
    });
    press("git-pr-confirm");
    await until(() => expect(transport.createPullRequest).toHaveBeenCalledTimes(2));
    await until(() => expect(one("git-pr-created")).not.toBeNull());
    close();

    // Generate fills both fields; absent with the setting off.
    transport.pullRequest.mockResolvedValue(READY);
    transport.suggestInfo.mockResolvedValue({ enabled: true, available: true });
    transport.suggestPullRequest.mockResolvedValue({
      title: "Generated title",
      description: "Generated description",
      provider: "p",
      model: "m",
    });
    store.enter("w1");
    await store.open();
    await until(() => expect(one("git-pr-generate")).not.toBeNull());
    press("git-pr-generate");
    await until(() => expect(control("git-pr-title").value).toBe("Generated title"));
    expect(control("git-pr-description").value).toBe("Generated description");
    expect(transport.suggestPullRequest).toHaveBeenCalledWith("w1", {
      from: READY.from,
      head: READY.head,
      description: "Initial description",
    });
    close();
    transport.suggestInfo.mockResolvedValue({ enabled: false, available: true });
    store.enter("w1");
    await store.open();
    await until(() => expect(one("git-pr-title")).not.toBeNull());
    expect(one("git-pr-generate")).toBeNull();
    close();

    // Another conversation closes the dialog; a late answer touches nothing and the creation is told.
    transport.pullRequest.mockResolvedValue(READY);
    store.enter("w1");
    await store.open();
    await until(() => expect(control("git-pr-title").value).toBe("Initial title"));
    const late = deferred<GitPullRequestCreateResult>();
    transport.createPullRequest.mockReturnValueOnce(late.promise);
    press("git-pr-confirm");
    await until(() => expect(transport.createPullRequest.mock.calls.length).toBeGreaterThan(0));
    workspace.activeSessionId.set("s2");
    await until(() => expect(one("git-pr-dialog")).toBeNull());
    toast.mockClear();
    late.resolve({ ok: true, number: 12, url: "https://github.com/o/r/pull/12", created: true });
    await until(() => expect(toast).toHaveBeenCalledWith("Pull request #12 created."));
    expect(one("git-pr-dialog")).toBeNull();
    expect(one("git-pr-created")).toBeNull();
  });

  it("PR29 every state has a text and every field a name", async () => {
    transport = fakeTransport();
    const store = await open(READY);
    await until(() => expect(one("git-pr-title")).not.toBeNull());

    const labelled = (testid: string, expected: string): void => {
      const field = control(testid);
      expect(field.id).not.toBe("");
      const label = body().querySelector<HTMLLabelElement>(`label[for="${field.id}"]`);
      expect(label).not.toBeNull();
      expect(text(label)).toBe(expected);
    };
    labelled("git-pr-base", "Base branch");
    labelled("git-pr-title", "Title");
    labelled("git-pr-description", "Description");
    const draft = one("git-pr-draft")!.querySelector<HTMLInputElement>("input")!;
    expect(draft.id).not.toBe("");
    expect(text(body().querySelector<HTMLLabelElement>(`label[for="${draft.id}"]`))).toBe("Create as draft");

    // An error is tied to its field.
    typeInto("git-pr-title", "x".repeat(257));
    await until(() => expect(one("git-pr-title-error")).not.toBeNull());
    expect(text(one("git-pr-title-error"))).toBe("The title can have at most 256 characters.");
    expect(one("git-pr-title-error")!.getAttribute("role")).toBe("alert");
    expect(control("git-pr-title").getAttribute("aria-describedby")).toContain(one("git-pr-title-error")!.id);

    // The result is announced.
    transport.pullRequest.mockResolvedValue(EXISTING);
    transport.createPullRequest.mockResolvedValue({
      ok: true,
      number: 12,
      url: "https://github.com/o/r/pull/12",
      created: true,
    });
    typeInto("git-pr-title", "A title");
    await until(() => expect(buttonDisabled("git-pr-confirm")).toBe(false));
    press("git-pr-confirm");
    await until(() => expect(one("git-pr-created")).not.toBeNull());
    expect(one("git-pr-created")!.getAttribute("role")).toBe("status");
    expect(text(one("git-pr-created"))).toContain("Pull request #12 created.");
    close();

    // en and pt have the same keys and every code has a text.
    expect(keysOf(en)).toEqual(keysOf(pt));
    for (const code of GIT_PULL_REQUEST_CODES) {
      expect(enPr.code[code], code).toBeTruthy();
      expect(ptPr.code[code], code).toBeTruthy();
    }
    expect(store.workspaceId()).toBe("w1");
  });
});

function keysOf(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object") return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    keysOf(child, prefix ? `${prefix}.${key}` : key)
  );
}
