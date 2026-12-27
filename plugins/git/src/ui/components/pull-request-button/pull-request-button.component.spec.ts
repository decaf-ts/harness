import { Component } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { I18nParser } from "@decaf-ts/for-angular";
import { HARNESS_UI_API_BASE } from "@decaf-ts/harness-core/ui/common";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GitPullRequestView } from "../../../shared/index";
import en from "../../i18n/en.json";
import { DcfHarnessGitInfoService } from "../../helpers/info.service";
import { DcfHarnessGitPullRequestStore } from "../../helpers/pull-request.service";
import { FAKE_PULL_REQUEST, FAKE_STATUS, fakeTransport } from "../../testing/fake-transport";
import { GIT_TRANSPORT } from "../../transport/git.transport";
import { DcfHarnessGitChangesSummaryComponent } from "../changes-summary/changes-summary.component";
import { DcfHarnessGitPullRequestButtonComponent } from "./pull-request-button.component";

@Component({
  selector: "test-box-host",
  imports: [DcfHarnessGitChangesSummaryComponent],
  template: `<ngx-decaf-harness-git-changes-summary workspaceId="w1" />`,
})
class BoxHostComponent {}

@Component({
  selector: "test-button-host",
  imports: [DcfHarnessGitPullRequestButtonComponent],
  template: `<ngx-decaf-harness-git-pull-request-button workspaceId="w1" />`,
})
class ButtonHostComponent {}

describe("DcfHarnessGitPullRequestButtonComponent", () => {
  let transport: ReturnType<typeof fakeTransport>;
  let fixture: ComponentFixture<unknown> | undefined;
  let changed: () => void = () => undefined;

  const root = (): HTMLElement => fixture!.nativeElement as HTMLElement;
  const one = (testid: string): HTMLElement | null =>
    root().querySelector<HTMLElement>(`[data-testid="${testid}"]`);
  const until = (assert: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture?.detectChanges();
      assert();
    });

  function mount(host: typeof BoxHostComponent | typeof ButtonHostComponent): void {
    TestBed.configureTestingModule({
      imports: [host],
      providers: [
        DcfHarnessGitInfoService,
        DcfHarnessGitPullRequestStore,
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
        { provide: GIT_TRANSPORT, useValue: transport },
        {
          provide: HARNESS_UPDATES,
          useValue: {
            observe: (_name: string, _id: string, call: () => void) => {
              changed = call;
              call();
              return () => undefined;
            },
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
    fixture = TestBed.createComponent(host);
    fixture.detectChanges();
  }

  /** Drops the previous application and mounts a fresh one with a fresh transport. */
  function start(host: typeof BoxHostComponent | typeof ButtonHostComponent): void {
    fixture?.destroy();
    fixture = undefined;
    TestBed.resetTestingModule();
    transport = fakeTransport();
    mount(host);
  }

  function release(): void {
    fixture?.destroy();
    fixture = undefined;
    TestBed.resetTestingModule();
  }

  afterEach(() => {
    release();
    document.body.innerHTML = "";
  });

  it("PR23 the button follows the state", async () => {
    start(BoxHostComponent);
    await until(() => expect(one("git-pull-request-create")).not.toBeNull());
    expect(one("git-pull-request")!.textContent).toContain("Create PR");

    transport.status.mockResolvedValue({ ...FAKE_STATUS, entries: [] });
    changed();
    await until(() => expect(one("info-clean")).not.toBeNull());
    expect(root().textContent).not.toContain("Files changed");
    expect(one("git-pull-request-create")).not.toBeNull();

    const existing: GitPullRequestView = {
      ...FAKE_PULL_REQUEST,
      existing: { number: 12, url: "https://github.com/o/r/pull/12" },
    };
    transport.pullRequest.mockResolvedValue(existing);
    transport.status.mockResolvedValue({ ...FAKE_STATUS, branch: "feature/x", entries: [] });
    changed();
    await until(() => expect(one("git-pull-request-open")).not.toBeNull());
    const link = one("git-pull-request-open")!;
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("https://github.com/o/r/pull/12");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.textContent!.trim()).toBe("Open PR #12");
    expect(one("git-pull-request-create")).toBeNull();

    // A link on another host than the confirmed one is not a link.
    transport.pullRequest.mockResolvedValue({
      ...FAKE_PULL_REQUEST,
      existing: { number: 13, url: "https://evil.example/o/r/pull/13" },
    });
    transport.status.mockResolvedValue({ ...FAKE_STATUS, branch: "feature/y", entries: [] });
    changed();
    await until(() => expect(one("git-pull-request-open")?.textContent?.trim()).toBe("Open PR #13"));
    expect(one("git-pull-request-open")!.tagName).toBe("SPAN");
    expect(one("git-pull-request-open")!.getAttribute("href")).toBeNull();

    // Refused (403) off this computer: no button.
    release();
    transport = fakeTransport();
    transport.pullRequest.mockRejectedValue(new Error("403"));
    mount(ButtonHostComponent);
    await until(() => expect(transport.pullRequest).toHaveBeenCalled());
    await until(() => expect(one("git-pull-request")).toBeNull());

    // Outside a repository: the group draws nothing, so no button.
    start(BoxHostComponent);
    transport.status.mockResolvedValue({ isRepo: false, repositories: [], entries: [], truncated: false });
    changed();
    await until(() => expect(one("info-changes")).toBeNull());
    expect(one("git-pull-request")).toBeNull();
  });

  it("PR24 reads the state only when the branch moves", async () => {
    start(ButtonHostComponent);
    await until(() => expect(transport.pullRequest).toHaveBeenCalledTimes(1));

    // A change of the changed files alone reads the status but not the pull request.
    transport.status.mockResolvedValue({ ...FAKE_STATUS, entries: [] });
    changed();
    await until(() => expect(transport.status).toHaveBeenCalledTimes(2));
    await until(() => expect(one("git-pull-request")).not.toBeNull());
    expect(transport.pullRequest).toHaveBeenCalledTimes(1);

    transport.status.mockResolvedValue({ ...FAKE_STATUS, branch: "feature/x", entries: [] });
    changed();
    await until(() => expect(transport.pullRequest).toHaveBeenCalledTimes(2));

    transport.status.mockResolvedValue({ ...FAKE_STATUS, branch: "feature/x", ahead: 3, entries: [] });
    changed();
    await until(() => expect(transport.pullRequest).toHaveBeenCalledTimes(3));
  });
});
