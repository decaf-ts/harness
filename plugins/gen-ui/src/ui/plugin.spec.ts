/**
 * @module harness-genui/ui/plugin.spec
 * @description What the genui form sends.
 */
import "reflect-metadata";
import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { DcfHarnessChatMessageComponent } from "@decaf-ts/harness-chat/ui";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { TranslateModule } from "@ngx-translate/core";
import { provideGenui } from "./helpers/genui.config";
import { GenuiPlugin } from "./plugin";

describe("genui settings section", () => {
  it("sends a cleared fence section as the default, and neither the id nor the switch", async () => {
    const send = vi.fn(async (_url: string, init?: RequestInit) => new Response(init?.body as string));
    vi.stubGlobal("fetch", send);
    await new GenuiPlugin().saveSettings({ baseUrl: "http://x" }, { id: "genui", enabled: true, fenceSection: null });
    expect(JSON.parse(send.mock.calls[0][1]!.body as string)).toEqual({ fenceSection: "full" });
    vi.unstubAllGlobals();
  });
});

describe("the chat with the genui plugin turned off", () => {
  afterEach(() => setActivePlugins(null));

  // The message imports the fence renderer itself, as on `refactoring`: the switch of the plugin does not reach it.
  it("GU42: a decaf-ui fence of a message is still drawn as a block", async () => {
    setActivePlugins([]);
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatMessageComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideGenui({ autoRelay: false }),
        provideHarnessPlugins([new GenuiPlugin()], true),
        { provide: NgxMediaService, useValue: { isDarkModeSignal: signal(false), toggleClass: () => undefined } },
      ],
    });
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(DcfHarnessChatMessageComponent);
    const text = ['Status:', '```decaf-ui', '{"items":[{"type":"callout","content":"still drawn"}]}', '```'].join("\n");
    fixture.componentRef.setInput("role", "assistant");
    fixture.componentRef.setInput("sessionId", "session-off");
    fixture.componentRef.setInput("parts", [{ id: "p1", kind: "text", text }]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;

    const fence = html.querySelector('[data-slot="text"] ngx-decaf-harness-gen-ui-fence');
    expect(fence?.querySelector("ngx-decaf-harness-gen-ui-block ngx-decaf-alert")?.textContent).toContain("still drawn");
    expect(html.textContent).not.toContain("decaf-ui");
  });
});
