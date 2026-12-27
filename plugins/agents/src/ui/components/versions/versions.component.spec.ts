/**
 * @module harness-agents/ui/components/versions/spec
 * @summary The versions window over the real section: newest first, the one in use marked, the difference with the draft, and Restore changing the draft only.
 */
import { Component, EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import type { AgentProfileVersionView, AgentProfileView } from "@decaf-ts/harness/shared";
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

const draft = (persona: string): AgentProfileView => ({
  id: "a",
  name: "Alpha",
  persona,
  model: "",
  toolsMode: "all",
  tools: [],
  revision: 3,
  publishedRevision: 2,
  state: "changed",
  createdAt: 0,
  updatedAt: 0,
});

const version = (revision: number, persona: string, createdAt: number): AgentProfileVersionView => ({
  id: `a:v${revision}`,
  agentProfileId: "a",
  revision,
  contentHash: `hash${revision}`,
  snapshot: { name: "Alpha", persona, model: "", tools: [] },
  createdAt,
});

let fixture: ComponentFixture<HostComponent>;
let rows: AgentProfileView[];
let transport: Record<string, ReturnType<typeof vi.fn>>;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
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
  rows = [draft("Draft persona")];
  const versions = [version(1, "First persona", 1_000), version(2, "Published persona", 2_000)];
  transport = {
    list: vi.fn(async () => rows.map((row) => ({ ...row }))),
    update: vi.fn(async (id: string, body: Partial<AgentProfileView>) => {
      rows = rows.map((row) => (row.id === id ? { ...row, ...body } : row));
      return { ...rows[0] };
    }),
    create: vi.fn(),
    remove: vi.fn(),
    publish: vi.fn(async () => ({ revision: 4 })),
    versions: vi.fn(async () => versions),
    restore: vi.fn(async (id: string, revision: number) => {
      const chosen = versions.find((entry) => entry.revision === revision)!;
      rows = rows.map((row) => (row.id === id ? { ...row, ...chosen.snapshot, revision: 3, publishedRevision: 2, state: "changed" } : row));
      return { ...rows[0] };
    }),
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
  await until(() => expect(byId("agents-menu")).not.toBeNull());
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

describe("the versions window", () => {
  it("C58 restores to the draft", async () => {
    await mount();
    button("agents-menu").click();
    await until(() => expect(byId("agents-versions")).not.toBeNull());
    find<HTMLElement>('[data-testid="agents-versions"]')!.click();
    await until(() => expect(byId("agents-versions-diff")).not.toBeNull());
    // Newest first, the one in use marked.
    expect(
      all('[data-testid^="agents-version-"]')
        .filter((row) => /^agents-version-\d+$/.test(row.getAttribute("data-testid") ?? ""))
        .map((row) => row.getAttribute("data-testid"))
    ).toEqual([
      "agents-version-2",
      "agents-version-1",
    ]);
    expect(byId("agents-version-2")!.textContent).toContain("In use");
    expect(byId("agents-version-1")!.textContent).not.toContain("In use");
    // The difference from the chosen version (the one in use) to the draft.
    const diff = (): string => byId("agents-versions-diff")!.textContent ?? "";
    expect(diff()).toContain("Published persona");
    expect(diff()).toContain("Draft persona");
    // Choosing another version shows its difference.
    button("agents-version-1").click();
    await settle();
    await until(() => expect(diff()).toContain("First persona"));
    expect(diff()).toContain("Draft persona");

    // Restore copies that content onto the draft; the version in use stays until Publish.
    button("agents-versions-restore").click();
    await until(() => expect(transport['restore']).toHaveBeenCalledExactlyOnceWith("a", 1, {}));
    await until(() => expect(byId("agents-versions-diff")).toBeNull());
    const persona = byId("agents-persona-input")!.querySelector<HTMLTextAreaElement>("textarea")!;
    await until(() => expect(persona.value).toBe("First persona"));
    expect(byId("agents-state")!.textContent).toContain("runs still use version 2");
    expect(transport['publish']).not.toHaveBeenCalled();
  });
});
