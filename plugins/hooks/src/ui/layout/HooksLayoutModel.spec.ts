/**
 * @module harness-hooks/ui/layout/HooksLayoutModel.spec
 * @summary The hooks screen drawn for real from its layout model, on the address and token of the application.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser } from "@decaf-ts/for-angular";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../i18n/en.json";
import { HooksPlugin } from "../plugin";

let fixture: ComponentFixture<DcfRendererComponent>;

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
};

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("hooks section of the settings", () => {
  const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
  const panel = (index: number): HTMLElement => all('[role="tabpanel"]')[index];
  const button = (name: string): HTMLButtonElement =>
    all("button").find((item) => (item.textContent!.trim() || item.getAttribute("aria-label")) === name) as HTMLButtonElement;

  async function open(enabled = true) {
    const answers: Record<string, unknown> = {
      "/plugins": [{ id: "hooks", name: "@decaf-ts/harness-hooks", enabled: true }],
      "/hooks/entries": {
        projects: [{ id: "p1", name: "Demo", root: "/tmp/demo" }],
        legacy: [],
        entries: [
          { id: "h1", event: "Stop", command: "echo done", dialect: "claude-code", enabled: false },
          { id: "h2", event: "Stop", command: "echo two", dialect: "claude-code", enabled: false },
        ],
      },
      "/hooks/sources": { sources: [], settings: { enabled } },
    };
    const send = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      async (url) => new Response(JSON.stringify(answers[url.replace("http://api", "").split("?")[0]] ?? {}))
    );
    vi.stubGlobal("fetch", send);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        provideRouter([]),
        { provide: HARNESS_UI_API_BASE, useValue: "http://api" },
        { provide: HARNESS_UI_API_TOKEN, useValue: () => "secret" },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.use("en");
    const Layout = await new HooksPlugin().layout();
    fixture = TestBed.createComponent(DcfRendererComponent);
    fixture.componentRef.setInput("model", new Layout());
    document.body.appendChild(fixture.nativeElement);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector('[data-testid="hooks-row"]')).not.toBeNull();
      expect(document.querySelector('[data-testid="hooks-timeout"]')).not.toBeNull();
    }, 4000);
    await settle();
    return send;
  }

  it("draws the title line, then the hooks and the settings as tabs, on the address and token of the application", async () => {
    const send = await open();
    expect(send.mock.calls[0][0]).toBe("http://api/plugins");
    expect(send.mock.calls[0][1]?.headers).toMatchObject({ Authorization: "Bearer secret" });

    const title = document.querySelector('[role="heading"][aria-level="1"]')!;
    expect(title.textContent).toContain("Hooks");
    for (const part of [title, button("Refresh hooks"), button("New")]) expect(part.closest('[role="tabpanel"]')).toBeNull();
    expect(all('[role="tab"]').map((tab) => tab.textContent!.trim())).toEqual(["Hooks", "Settings"]);
    expect(all('[role="tab"]')[0].getAttribute("aria-selected")).toBe("true");
    expect(all('[role="tabpanel"]')).toHaveLength(2);

    expect(panel(0).querySelector('[role="combobox"][aria-label="Scope"]')).not.toBeNull();
    expect(panel(0).querySelector("ngx-decaf-card-description")!.textContent!.trim()).toBe("Hooks 2");
    expect(panel(0).querySelectorAll('.dcf-card ion-list [data-testid="hooks-row"]')).toHaveLength(2);
    expect(panel(1).querySelector('.dcf-card [data-testid="hooks-timeout"]')).not.toBeNull();
    expect(all("section.border")).toHaveLength(0);
    expect(document.body.textContent).not.toContain("settings.hooks");
  });

  it("filters from the search, opens the new window and picks a project", async () => {
    const send = await open();
    const search = document.querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(search.getAttribute("aria-label")).toBe("Filter hooks");
    search.value = "two";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    expect(all('[data-testid="hooks-row"]')).toHaveLength(1);

    button("New").click();
    await settle();
    expect(document.querySelector('[data-testid="hooks-command"]')).not.toBeNull();
    button("Cancel").click();
    await settle();

    panel(0).querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    all('[role="option"]').find((option) => option.textContent!.trim() === "Demo")!.click();
    await settle();
    expect(send.mock.calls.some(([url]) => url.includes("p1"))).toBe(true);
    expect(document.querySelector('[data-testid="hooks-file"]')).not.toBeNull();
  });

  it("keeps what was typed in the settings when the list turns the hooks on", async () => {
    await open(false);
    const enabled = (): boolean => panel(1).querySelector<HTMLInputElement>('[data-testid="hooks-enabled"] input')!.checked;
    expect(enabled()).toBe(false);
    const timeout = panel(1).querySelector<HTMLInputElement>('[data-testid="hooks-timeout"] input')!;
    timeout.value = "42";
    timeout.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    all('[role="tab"]')[1].click();
    all('[role="tab"]')[0].click();
    button("Turn hooks on").click();
    await settle();
    expect(enabled()).toBe(true);
    expect(panel(1).querySelector<HTMLInputElement>('[data-testid="hooks-timeout"] input')!.value).toBe("42");
  });
});
