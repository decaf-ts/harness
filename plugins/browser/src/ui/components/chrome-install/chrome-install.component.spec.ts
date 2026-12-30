/**
 * @module harness-browser/ui/components/chrome-install/chrome-install.component.spec
 * @description Unit and accessibility coverage for {@link DcfHarnessBrowserChromeInstallComponent}.
 */
import { ElementRef, signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { TranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import type { Mock } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import type {
  IBrowserInstallEvent,
  IBrowserInstallFeed,
  IBrowserInstallFeedHandlers,
  IBrowserNoChromeInfo,
} from "../../../shared/protocol.js";
import { BROWSER_INSTALL_FEED } from "../../transport/install-feed.js";
import { DcfHarnessBrowserChromeInstallComponent } from "./chrome-install.component.js";
import { harnessBrowserChromeInstallTheme } from "./theme.js";

const INFO: IBrowserNoChromeInfo = {
  state: "no-chrome",
  platform: "linux",
  arch: "x64",
  searched: [],
  install: {
    commands: ["first command", "second command"],
    note: "",
    download: {
      browser: "Chrome for Testing",
      version: "158.0.8127.18",
      url: "https://cdn.playwright.dev/chrome.zip",
      maxBytes: 1024 ** 3,
    },
  },
};

class TestInstallFeed implements IBrowserInstallFeed {
  handlers: IBrowserInstallFeedHandlers | undefined;
  readonly start = vi.fn((handlers: IBrowserInstallFeedHandlers) => {
    this.handlers = handlers;
  });
  readonly cancel = vi.fn();
  readonly close = vi.fn();
}

describe("DcfHarnessBrowserChromeInstallComponent", () => {
  const dark = signal(false);
  let feed: TestInstallFeed;
  let createFeed: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<DcfHarnessBrowserChromeInstallComponent>;
  let ready: Mock<() => void>;

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const find = (id: string): HTMLElement | null => root().querySelector(`[data-testid="${id}"]`);
  const button = (id: string): HTMLButtonElement => find(id)!.querySelector("button")!;
  const click = (id: string): void => {
    button(id).click();
    fixture.detectChanges();
  };
  const receive = (event: Omit<IBrowserInstallEvent, "t">): void => {
    feed.handlers!.onEvent({ t: "install", ...event });
    fixture.detectChanges();
  };
  const expectSlot = (classes: string): void => {
    const tokens = classes.split(/\s+/).filter(Boolean);
    const rendered = Array.from(root().querySelectorAll("*")).some((element) =>
      tokens.every((token) => element.classList.contains(token))
    );
    expect(rendered, `theme slot classes: ${classes}`).toBe(true);
  };

  beforeEach(() => {
    feed = new TestInstallFeed();
    createFeed = vi.fn(() => feed);
    ready = vi.fn<() => void>();
    TestBed.configureTestingModule({
      providers: [
        { provide: BROWSER_INSTALL_FEED, useValue: createFeed },
        { provide: HARNESS_UPDATES, useValue: { observe: vi.fn(() => () => undefined) } },
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: dark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
              host.nativeElement.classList.toggle(name, enabled),
          },
        },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string) => key,
            get: (key: string, params?: Record<string, unknown>) =>
              of(params ? `${key} ${Object.values(params).join(" ")}` : key),
            getCurrentLang: () => "en",
            getFallbackLang: () => "en",
            onLangChange: of({ lang: "en" }),
            onTranslationChange: of({}),
            onDefaultLangChange: of({}),
            onFallbackLangChange: of({}),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(DcfHarnessBrowserChromeInstallComponent);
    fixture.componentInstance.readyEvent.subscribe(ready);
    fixture.componentRef.setInput("info", INFO);
    fixture.componentRef.setInput("apiBaseUrl", "http://harness.test");
    document.body.append(root());
    fixture.detectChanges();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    root().remove();
    dark.set(false);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("[C69] offers the download and the manual commands, and requests nothing by itself", () => {
    expect(find("browser-download-confirmation")?.textContent).toContain(
      "Chrome for Testing 158.0.8127.18 cdn.playwright.dev 1 GB"
    );
    expect(button("browser-download-chrome").disabled).toBe(false);
    expect(button("browser-download-cancel").disabled).toBe(true);
    const advanced = find("browser-advanced") as HTMLDetailsElement;
    expect(advanced.open).toBe(false);
    expect(Array.from(advanced.querySelectorAll("code")).map((code) => code.textContent)).toEqual(
      INFO.install.commands
    );
    expect(advanced.querySelectorAll('[data-testid="browser-copy-command"]')).toHaveLength(2);
    expect(advanced.textContent).toContain("browser.install.pathHint");
    expect(createFeed).not.toHaveBeenCalled();
    for (const slot of [
      "root",
      "icon",
      "title",
      "text",
      "actions",
      "download",
      "cancel",
      "advanced",
      "summary",
      "fold",
      "command",
      "code",
      "copy",
    ] as const) {
      expectSlot(harnessBrowserChromeInstallTheme[slot]);
    }
  });

  it("[C69] follows the install and reports ready once", () => {
    button("browser-download-chrome").focus();
    click("browser-download-chrome");
    expect(createFeed).toHaveBeenCalledWith(
      expect.objectContaining({
        baseUrl: "http://harness.test",
        token: undefined,
        updates: expect.objectContaining({ observe: expect.any(Function) }),
      })
    );
    expect(feed.start).toHaveBeenCalledTimes(1);
    expect(button("browser-download-chrome").disabled).toBe(true);
    expect(document.activeElement).toBe(button("browser-download-cancel"));
    receive({ state: "downloading", progress: 0.5 });
    expect(find("browser-install-status")?.getAttribute("role")).toBe("status");
    expect(find("browser-install-status")?.textContent).toContain("browser.install.state.downloading");
    expect(root().querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("50");
    expectSlot(harnessBrowserChromeInstallTheme.progress);
    expectSlot(harnessBrowserChromeInstallTheme.status);
    click("browser-download-cancel");
    expect(feed.cancel).toHaveBeenCalledTimes(1);
    receive({ state: "ready" });
    expect(ready).toHaveBeenCalledTimes(1);
    expect(find("browser-install-progress")).toBeNull();
  });

  it("shows a failure as an alert, with a retry", () => {
    click("browser-download-chrome");
    receive({ state: "failed", code: "install-too-large" });
    expect(find("browser-install-failure")?.getAttribute("role")).toBe("alert");
    expect(find("browser-install-failure")?.textContent).toContain("browser.install.failure.tooLarge");
    expectSlot(harnessBrowserChromeInstallTheme.failure);
    expect(button("browser-download-chrome").textContent).toContain("browser.retry");
    click("browser-download-chrome");
    expect(feed.start).toHaveBeenCalledTimes(2);
    expect(find("browser-install-failure")).toBeNull();
  });

  it("leaves the libraries command to the user and waits for a new check", () => {
    button("browser-download-chrome").focus();
    click("browser-download-chrome");
    receive({
      state: "installing-deps",
      deps: { status: "running", command: "pkexec run", manualCommand: "sudo run" },
    });
    const libraries = find("browser-install-libraries")!;
    expectSlot(harnessBrowserChromeInstallTheme.libraries);
    expect(libraries.querySelector("code")?.textContent).toBe("pkexec run");
    expect(libraries.querySelector('[data-testid="browser-copy-command"]')).toBeNull();
    receive({ state: "ready", deps: { status: "declined", manualCommand: "sudo run" } });
    expect(find("browser-install-libraries")?.querySelector("code")?.textContent).toBe("sudo run");
    expect(find("browser-install-libraries")?.querySelector('[data-testid="browser-copy-command"]')).toBeTruthy();
    expect(root().querySelector("h2")?.textContent).toContain("browser.install.librariesTitle");
    expect(find("browser-download-confirmation")).toBeNull();
    expect(root().querySelector("input")).toBeNull();
    expect(ready).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button("browser-check-again"));
    click("browser-check-again");
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it("says that there is nothing to download, and keeps the manual commands", () => {
    const install = { commands: INFO.install.commands, note: "" };
    fixture.componentRef.setInput("info", { ...INFO, install });
    fixture.detectChanges();
    expect(root().textContent).toContain("browser.install.unavailable");
    expect(find("browser-download-chrome")).toBeNull();
    expect(find("browser-advanced")).toBeTruthy();
  });

  it("copies a command and says so only when it worked", async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    click("browser-copy-command");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(find("browser-copy-status")?.textContent).toContain("browser.install.copied");
    });
    expect(writeText).toHaveBeenCalledWith("first command");
    expect(button("browser-copy-command").getAttribute("aria-label")).toBe("browser.install.copy: first command");
  });

  it("names its section, follows the dark palette and releases the feed", () => {
    fixture.componentRef.setInput("className", "extra");
    dark.set(true);
    fixture.detectChanges();
    const section = find("browser-chrome-install")!;
    expect(root().querySelector(`[id="${section.getAttribute("aria-labelledby")}"]`)?.tagName).toBe("H2");
    expect(section.classList.contains("extra")).toBe(true);
    expect(root().classList.contains("dcf-palette-dark")).toBe(true);
    expect(root().querySelectorAll('[aria-hidden="true"] button, button[aria-hidden="true"]')).toHaveLength(0);
    click("browser-download-chrome");
    fixture.destroy();
    expect(feed.close).toHaveBeenCalled();
    expect(feed.cancel).not.toHaveBeenCalled();
  });
});
