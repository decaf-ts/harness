import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import type { HarnessHomeState } from "@decaf-ts/harness/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HARNESS_UI_API_BASE } from "../../api/harness-api.service";
import en from "../../i18n/en.json";
import { DcfHarnessHomeRowComponent } from "./home-row.component";
import { harnessHomeRowTheme } from "./theme";

const DEFAULT_HOME = "/home/you/.decaf-harness";

function state(overrides: Partial<HarnessHomeState> = {}): HarnessHomeState {
  return {
    home: DEFAULT_HOME,
    source: "default",
    readOnly: false,
    pending: null,
    restartRequired: false,
    error: null,
    errorPath: null,
    setsAsideEarlier: false,
    defaultHome: DEFAULT_HOME,
    ...overrides,
  };
}

describe("DcfHarnessHomeRowComponent", () => {
  let fixture: ComponentFixture<DcfHarnessHomeRowComponent>;
  let http: HttpTestingController;

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const find = <T extends Element = HTMLElement>(selector: string): T | null =>
    root().querySelector<T>(selector);
  const flushHostDirectory = (): void => {
    for (const request of http.match((candidate) => candidate.url.endsWith("/host/directory/pick"))) {
      request.flush({ available: false });
    }
  };
  const click = (testId: string): void => {
    find<HTMLElement>(`[data-testid="${testId}"] button`)?.click();
    fixture.detectChanges();
    flushHostDirectory();
    fixture.detectChanges();
  };
  const input = (): HTMLInputElement =>
    find<HTMLInputElement>('ngx-decaf-folder-input[data-testid="home-path-input"] input')!;
  const type = (value: string): void => {
    input().value = value;
    input().dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
  };

  async function mount(current: HarnessHomeState, bordered = false): Promise<void> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfHarnessHomeRowComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: HARNESS_UI_API_BASE, useValue: "/api" },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", { home: en.home });
    translate.use("en");
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DcfHarnessHomeRowComponent);
    fixture.componentRef.setInput("bordered", bordered);
    fixture.detectChanges();
    http.expectOne("/api/harness-home").flush(current);
    await fixture.whenStable();
    fixture.detectChanges();
    flushHostDirectory();
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    fixture?.destroy();
    http?.verify();
  });

  it("draws the global folder row closed and open", async () => {
    for (const bordered of [false, true]) {
      if (bordered) {
        fixture?.destroy();
        http?.verify();
      }
      await mount(state(), bordered);
      if (bordered) {
        expect(find('[data-testid="home-label"]')?.textContent?.trim()).toBe("Global folder");
        expect(find('[data-testid="home-description"]')).toBeTruthy();
        expect(find("ngx-decaf-harness-settings-item")).toBeNull();
      } else {
        // Settings look: one settings item of the card, no box of its own.
        expect(find("ngx-decaf-harness-settings-item")).toBeTruthy();
        expect(find('[data-testid="settings-item-label"]')?.textContent?.trim()).toBe("Global folder");
        expect(find('[data-testid="settings-item-helper"]')?.textContent).toContain("restarts");
        expect(find('[data-testid="home-label"]')).toBeNull();
        expect(find('[data-testid="home-description"]')).toBeNull();
        expect(
          Array.from(root().querySelectorAll<HTMLElement>("*")).some((candidate) =>
            harnessHomeRowTheme.root.split(/\s+/).every((token) => candidate.classList.contains(token))
          )
        ).toBe(false);
      }
      expect(find('[data-testid="home-path"]')?.textContent?.trim()).toBe(DEFAULT_HOME);
      expect(find('[data-testid="home-path-input"]')).toBeNull();
      expect(find('[data-testid="home-change"] button')).toBeTruthy();
      const rendered: HTMLElement[] = Array.from(root().querySelectorAll<HTMLElement>("*"));

      click("home-change");
      expect(find('[data-testid="home-path-input"]')).toBeTruthy();
      expect(find('[data-testid="home-path-input"]')?.textContent).toContain("restarts");
      expect(input().value).toBe(DEFAULT_HOME);
      rendered.push(...Array.from(root().querySelectorAll<HTMLElement>("*")));
      for (const [name, slot] of Object.entries(harnessHomeRowTheme)) {
        if (["pairs", "pair", "pairLabel", "helper"].includes(name)) continue;
        if (bordered ? name === "settingsControl" : ["root", "head", "grow", "label", "description", "actions"].includes(name)) {
          continue;
        }
        const tokens = slot.split(/\s+/).filter(Boolean);
        expect(
          rendered.some((candidate) => tokens.every((token) => candidate.classList.contains(token))),
          `theme slot ${name} (bordered=${bordered}): ${slot}`
        ).toBeTruthy();
      }

      click("home-cancel");
      expect(find('[data-testid="home-path-input"]')).toBeNull();
      expect(find('[data-testid="home-path"]')?.textContent?.trim()).toBe(DEFAULT_HOME);
    }
  });

  it("shows the read-only state set by the environment variable", async () => {
    await mount(
      state({
        home: "/custom/from-env",
        source: "env",
        readOnly: true,
      }),
      true
    );
    expect(find('[data-testid="home-path"]')?.textContent?.trim()).toBe("/custom/from-env");
    expect(find('[data-testid="home-readonly"]')?.textContent).toContain("HARNESS__HOME");
    expect(find('[data-testid="home-change"]')).toBeNull();
  });

  it("says that a saved change waits for a restart", async () => {
    await mount(state(), true);
    click("home-change");
    type("/home/you/new-harness-home");
    click("home-save");
    const request = http.expectOne("/api/harness-home");
    expect(request.request.method).toBe("PUT");
    expect(request.request.body).toEqual({ path: "/home/you/new-harness-home" });
    request.flush(
      state({
        pending: "/home/you/new-harness-home",
        restartRequired: true,
      })
    );
    await fixture.whenStable();
    fixture.detectChanges();
    expect(find('[data-testid="home-path"]')?.textContent?.trim()).toBe(DEFAULT_HOME);
    expect(find('[data-testid="home-pending"]')?.textContent?.trim()).toBe("/home/you/new-harness-home");
    expect(find('[data-testid="home-restart"]')?.textContent).toContain("restarts");
    expect(find('[data-testid="home-path-input"]')).toBeNull();
    const rendered = Array.from(root().querySelectorAll<HTMLElement>("*"));
    for (const slot of [harnessHomeRowTheme.pairs, harnessHomeRowTheme.pair, harnessHomeRowTheme.pairLabel, harnessHomeRowTheme.helper]) {
      const tokens = slot.split(/\s+/).filter(Boolean);
      expect(
        rendered.some((candidate) => tokens.every((token) => candidate.classList.contains(token))),
        `theme slot classes: ${slot}`
      ).toBeTruthy();
    }
  });

  it("shows the reason of a refused folder and of a failed copy", async () => {
    await mount(state(), true);
    click("home-change");
    type("/home/you/project/sub");
    click("home-save");
    const refused = http.expectOne("/api/harness-home");
    refused.flush(
      { status: 400, reason: "HARNESS_HOME_INSIDE_WORKSPACE", error: "inside a workspace" },
      { status: 400, statusText: "Bad Request" }
    );
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.detectChanges();
    expect(find('[data-testid="home-path-input"] [role="alert"]')?.textContent).toContain("inside a workspace");
    expect(find('[data-testid="home-path-input"]')).toBeTruthy();

    fixture.destroy();
    http.verify();
    await mount(
      state({
        pending: "/home/you/new-harness-home",
        restartRequired: true,
        error: "HARNESS_HOME_COPY_FAILED",
        errorPath: "/home/you/new-harness-home",
      }),
      true
    );
    expect(find('[data-testid="home-copy-error"]')?.textContent).toContain("Could not switch to");
    expect(find('[data-testid="home-copy-error"]')?.textContent).toContain("/home/you/new-harness-home");
    expect(find('[data-testid="home-copy-error"]')?.textContent).not.toContain("HarnessHomeError");
    expect(find('[data-testid="home-path"]')?.textContent?.trim()).toBe(DEFAULT_HOME);
  });

  it("finding 8: has no Change while loading, shows Try again after a read failure and never sends an empty path", async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfHarnessHomeRowComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: HARNESS_UI_API_BASE, useValue: "/api" },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", { home: en.home });
    translate.use("en");
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DcfHarnessHomeRowComponent);
    fixture.componentRef.setInput("bordered", true);
    fixture.detectChanges();
    expect(find('[data-testid="home-loading"]')).toBeTruthy();
    expect(find('[data-testid="home-change"]')).toBeNull();

    const failed = http.expectOne("/api/harness-home");
    failed.flush({ status: 500, error: "boom" }, { status: 500, statusText: "Error" });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(find('[data-testid="home-load-error"]')).toBeTruthy();
    expect(find('[data-testid="home-change"]')).toBeNull();
    expect(find('[data-testid="home-retry"]')).toBeTruthy();

    click("home-retry");
    const retried = http.expectOne("/api/harness-home");
    retried.flush(state());
    await fixture.whenStable();
    fixture.detectChanges();
    expect(find('[data-testid="home-change"]')).toBeTruthy();

    click("home-change");
    type("   ");
    click("home-save");
    fixture.detectChanges();
    http.expectNone("/api/harness-home");
    expect(find('[data-testid="home-path-input"] [role="alert"]')?.textContent).toContain("Type the folder path");
  });

  it("focus: returns to Change after Save and after Cancel", async () => {
    await mount(state(), true);
    click("home-change");
    type("/home/you/new-harness-home");
    click("home-save");
    const request = http.expectOne("/api/harness-home");
    request.flush(state({ pending: "/home/you/new-harness-home", restartRequired: true }));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(find('[data-testid="home-path-input"]')).toBeNull();
    expect((document.activeElement as HTMLElement | null)?.closest('[data-testid="home-change"]')).toBeTruthy();

    click("home-change");
    click("home-cancel");
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(find('[data-testid="home-path-input"]')).toBeNull();
    expect((document.activeElement as HTMLElement | null)?.closest('[data-testid="home-change"]')).toBeTruthy();
  });

  it("M5 says the older content of an earlier folder is kept beside it", async () => {
    await mount(
      state({
        pending: "/home/you/.decaf-harness",
        restartRequired: true,
        setsAsideEarlier: true,
      }),
      true
    );
    expect(find('[data-testid="home-earlier"]')?.textContent).toContain("previous");
    expect(find('[data-testid="home-earlier"]')?.textContent).toContain("nothing is deleted");
  });

  it("shows Restart now only in the desktop app and restarts the server", async () => {
    const invoke = vi.fn(async () => undefined);
    vi.stubGlobal("HARNESS_DESKTOP", true);
    vi.stubGlobal("__TAURI__", { core: { invoke } });
    await mount(
      state({
        pending: "/home/you/new-harness-home",
        restartRequired: true,
      }),
      true
    );
    expect(find('[data-testid="home-restart"]')?.textContent).toContain("restarts");
    expect(find('[data-testid="home-restart-now"] button')?.textContent).toContain("Restart now");
    click("home-restart-now");
    await fixture.whenStable();
    expect(invoke).toHaveBeenCalledWith("restart_app");

    vi.stubGlobal("HARNESS_DESKTOP", false);
    vi.stubGlobal("__TAURI__", undefined);
    fixture.destroy();
    http.verify();
    await mount(
      state({
        pending: "/home/you/new-harness-home",
        restartRequired: true,
      }),
      false
    );
    expect(find('[data-testid="home-restart"]')?.textContent).toContain("restarts");
    expect(find('[data-testid="home-restart-now"]')).toBeNull();
  });

  it("finding 15: says a typed folder was not saved before leaving the row", async () => {
    await mount(state(), true);
    click("home-change");
    type("/home/you/unsaved-folder");
    const outside = document.createElement("button");
    outside.textContent = "Create and start";
    document.body.appendChild(outside);
    try {
      outside.click();
      fixture.detectChanges();
      fixture.detectChanges();
      expect(find('[data-testid="home-path-input"] [role="alert"]')?.textContent).toContain("not saved");
      expect(find('[data-testid="home-path-input"]')).toBeTruthy();
    } finally {
      outside.remove();
    }
  });
});
