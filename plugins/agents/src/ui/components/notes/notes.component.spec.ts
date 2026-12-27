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
const type = (target: HTMLTextAreaElement, value: string): void => {
  target.value = value;
  target.dispatchEvent(new Event("input", { bubbles: true }));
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
  transport = {
    list: vi.fn(async () => rows.map((row) => ({ ...row }))),
    update: vi.fn(async (id: string, body: Partial<AgentProfileView>) => {
      rows = rows.map((row) => (row.id === id ? { ...row, ...body } : row));
      return { ...rows[0] };
    }),
    create: vi.fn(),
    remove: vi.fn(),
    publish: vi.fn(async () => ({ revision: 2 })),
    versions: vi.fn(async () => []),
    restore: vi.fn(),
    test: vi.fn(),
    tools: vi.fn(async () => []),
    skills: vi.fn(async () => []),
    teams: vi.fn(async () => []),
    settings: vi.fn(),
    saveSettings: vi.fn(),
    approvalAccess: vi.fn(async () => ({ secret: null })),
  };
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
    expect(modal.textContent).toContain("Text added to the system text under Memory:");
    expect(modal.textContent).toContain("under Handoff:");
    const memory = byId("agents-notes-memory")!.querySelector<HTMLTextAreaElement>("textarea")!;
    const handoff = byId("agents-notes-handoff")!.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(memory.value).toBe("Old notes");
    expect(handoff.value).toBe("");
    type(memory, "Keep the ticket id in every answer.");
    type(handoff, "Return the answer as JSON.");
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
});
