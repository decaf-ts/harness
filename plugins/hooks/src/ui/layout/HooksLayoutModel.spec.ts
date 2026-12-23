/**
 * @module harness-hooks/ui/layout/HooksLayoutModel.spec
 * @summary The hooks screen drawn for real from its layout model, on the address and token of the application.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser } from "@decaf-ts/for-angular";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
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
  it("draws the title over one frame with the rows, asked for with the address and token of the application", async () => {
    const answers: Record<string, unknown> = {
      "/plugins": [{ id: "hooks", name: "@decaf-ts/harness-hooks", enabled: true }],
      "/hooks/entries": {
        projects: [],
        legacy: [],
        entries: [{ id: "h1", event: "Stop", command: "echo done", dialect: "claude-code", enabled: false }],
      },
      "/hooks/sources": { sources: [], settings: { enabled: true } },
    };
    const send = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      async (url) => new Response(JSON.stringify(answers[url.replace("http://api", "")] ?? {}))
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
    }, 4000);
    await settle();

    expect(send.mock.calls[0][0]).toBe("http://api/plugins");
    expect(send.mock.calls[0][1]?.headers).toMatchObject({ Authorization: "Bearer secret" });
    const frames = [...document.querySelectorAll("section.border")];
    expect(frames).toHaveLength(1);
    expect(frames[0].textContent).toContain("echo done");
    expect(document.querySelector('[role="heading"][aria-level="1"]')!.textContent).toContain("Hooks");
    expect(document.body.textContent).not.toContain("settings.");
  });
});
