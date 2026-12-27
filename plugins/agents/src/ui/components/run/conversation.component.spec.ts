/**
 * @module harness-agents/ui/components/run/conversation/spec
 * @summary The conversation panel draws messages by role, tool calls and delegation markers.
 */
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, describe, expect, it } from "vitest";
import pluginEn from "../../i18n/en.json";
import { harnessRoot } from "@harness/testing/harness-ui-testing";
import { DcfHarnessAgentsRunConversationComponent } from "./conversation.component";

const en = { ...(appEn as any), agents: (pluginEn as any).agents };

let fixture: ComponentFixture<DcfHarnessAgentsRunConversationComponent> | undefined;

afterEach(() => {
  fixture?.destroy();
  fixture = undefined;
  document.body.replaceChildren();
  TestBed.resetTestingModule();
});

describe("the run conversation panel", () => {
  it("draws a message, a tool call and a delegation marker", () => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessAgentsRunConversationComponent],
      providers: [provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.use("en");
    fixture = TestBed.createComponent(DcfHarnessAgentsRunConversationComponent);
    fixture.componentRef.setInput("transcript", [
      { id: "s:1", kind: "message", role: "user", text: "Summarise" },
      { id: "s:2", kind: "tool-call", name: "shell", text: "ls" },
      { id: "s:3", kind: "delegation", text: "Researcher" },
    ]);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();

    const root = harnessRoot(fixture);
    expect(root.querySelector('[data-testid="agentic-message"]')?.textContent).toContain("Summarise");
    expect(root.querySelector('[data-testid="agentic-tool-call"]')?.textContent).toContain("shell");
    expect(root.querySelector('[data-testid="agentic-delegation-marker"]')?.textContent).toContain("Researcher");
  });
});
