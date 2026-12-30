/**
 * @module harness-agents/ui/components/notes/spec
 * @summary The notes and handoff window over the real section: the two texts edited and saved together, each with what it does.
 */
import { Component, EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { AgentsLayoutModel } from "../../layout/AgentsLayoutModel";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { fakeAgentsTransport } from "../../testing/fake-transport";
import { editorText, patchRanges, typeInto } from "../../testing/editor";

patchRanges();

const app = appEn as any;
const en = { ...app, settings: { ...app.settings, ...pluginEn.settings }, agents: pluginEn.agents };

@Component({
  standalone: true,
  imports: [DcfRendererComponent],
  template: '<ngx-decaf-renderer [model]="layout" />',
})
class HostComponent {
  readonly layout = new AgentsLayoutModel();
}

let fixture: ComponentFixture<HostComponent>;
let rows: AgentProfileView[];
let transport: Record<string, ReturnType<typeof vi.fn>>;

const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const byId = (id: string): HTMLElement | null => find(`[data-testid="${id}"]`);
const button = (id: string): HTMLButtonElement => byId(id)!.querySelector<HTMLButtonElement>("button")!;
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  fixture.detectChanges();
};

async function mount(): Promise<void> {
  rows = [
    {
      id: "a",
      name: "Alpha",
      persona: "You review.",
      memory: "Old notes",
      model: "",
      toolsMode: "all",
      tools: [],
      revision: 1,
      state: "draft",
      createdAt: 0,
      updatedAt: 0,
    },
  ];
  transport = fakeAgentsTransport(rows);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [HostComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: AGENTS_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(HostComponent);
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(byId("agents-open-notes")).not.toBeNull());
  await settle();
}

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("the notes and handoff window", () => {
  it("C57 edits notes and handoff", async () => {
    await mount();
    expect(byId("agents-notes-value")!.textContent).toContain("1 of 2 texts");
    button("agents-open-notes").click();
    await until(() => expect(byId("agents-notes-memory")).not.toBeNull());
    const modal = byId("agents-notes-modal")!;
    expect(modal.textContent).toContain("Facts the agent must remember. They go after the instructions.");
    expect(modal.textContent).toContain("It goes after the notes.");
    await until(() => expect(byId("agents-notes-memory")!.querySelector(".cm-editor")).not.toBeNull());
    await until(() => expect(byId("agents-notes-handoff")!.querySelector(".cm-editor")).not.toBeNull());
    expect(editorText("agents-notes-memory")).toBe("Old notes");
    expect(editorText("agents-notes-handoff")).toBe("");
    typeInto("agents-notes-memory", "Keep the ticket id in every answer.");
    typeInto("agents-notes-handoff", "Return the answer as JSON.");
    await settle();
    button("agents-notes-save").click();
    await until(() =>
      expect(transport['update']).toHaveBeenCalledExactlyOnceWith(
        "a",
        { memory: "Keep the ticket id in every answer.", handoff: "Return the answer as JSON." },
        {}
      )
    );
    await until(() => expect(byId("agents-notes-memory")).toBeNull());
    await until(() => expect(byId("agents-notes-value")!.textContent).toContain("2 of 2 texts"));
  });

  it("C57 refuses Notes and Handoff over their limits on the screen, in the language of the page", async () => {
    await mount();
    button("agents-open-notes").click();
    await until(() => expect(byId("agents-notes-memory")).not.toBeNull());
    await until(() => expect(byId("agents-notes-memory")!.querySelector(".cm-editor")).not.toBeNull());
    await until(() => expect(byId("agents-notes-handoff")!.querySelector(".cm-editor")).not.toBeNull());
    typeInto("agents-notes-memory", "m".repeat(20001));
    typeInto("agents-notes-handoff", "h".repeat(20001));
    await settle();
    button("agents-notes-save").click();
    await until(() => expect(byId("agents-notes-memory-error")).not.toBeNull());
    expect(byId("agents-notes-memory-error")!.textContent).toContain("Notes must be at most 20000 characters.");
    expect(byId("agents-notes-handoff-error")!.textContent).toContain("Handoff must be at most 20000 characters.");
    expect(transport["update"]).not.toHaveBeenCalled();
    expect(byId("agents-notes-memory")).not.toBeNull();
  });
});