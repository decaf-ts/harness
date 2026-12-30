/**
 * @module harness-agents/ui/components/list/spec
 * @summary The agents list alone, over the real state: its grouping and search, the keyboard of its tabs and its states.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { DcfHarnessAgentsListComponent } from "./list.component";

const app = appEn as any;
const en = {
  ...app,
  settings: { ...app.settings, ...pluginEn.settings },
  agents: pluginEn.agents,
};

const agent = (id: string, name: string, more: Partial<AgentProfileView> = {}): AgentProfileView => ({
  id,
  name,
  persona: "",
  model: "",
  tools: [],
  revision: 1,
  createdAt: 0,
  updatedAt: 0,
  ...more,
});

const AGENTS = [
  agent("ops", "Ops Runner", { role: "Runs work", department: "Design", description: "Handles billing", publishedRevision: 1, revision: 1, state: "published" }),
  agent("impl", "Implementer", { role: "Builds code", department: "Engineering", description: "Ships changes" }),
  agent("rev", "Code Reviewer", { role: "Reviews work", department: "Engineering", description: "Checks code", publishedRevision: 2, revision: 3, state: "changed" }),
  agent("arch", "Architect", { role: "Designs systems", description: "Draws the plan" }),
];

let fixture: ComponentFixture<DcfHarnessAgentsListComponent>;
let transport: Record<string, ReturnType<typeof vi.fn>>;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const byId = (id: string): HTMLElement | null => find(`[data-testid="${id}"]`);
const row = (id: string): HTMLButtonElement | null => find<HTMLButtonElement>(`[data-testid="agents-row-${id}"] button`);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

function mount(list: readonly AgentProfileView[] | Promise<never> = AGENTS): void {
  TestBed.resetTestingModule();
  transport = { list: vi.fn(async () => list as AgentProfileView[]) };
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: AGENTS_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessAgentsListComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
}

const type = async (search: HTMLInputElement, text: string): Promise<void> => {
  search.value = text;
  search.dispatchEvent(new Event("input", { bubbles: true }));
  await until(() => expect(search.value).toBe(text));
};

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessAgentsListComponent", () => {
  it("C44 groups, orders and searches", async () => {
    mount();
    await until(() => expect(row("ops")).not.toBeNull());
    // Groups by department alphabetically, those with none last, by name inside.
    const rowsOnScreen = (): HTMLElement[] =>
      all('[data-testid^="agents-row-"]:not([data-testid="agents-row-state"])');
    expect(rowsOnScreen().map((node) => node.getAttribute("data-testid"))).toEqual([
      "agents-row-ops",
      "agents-row-rev",
      "agents-row-impl",
      "agents-row-arch",
    ]);
    const groups = all('[role="tablist"] > p').map((node) => node.textContent!.trim());
    expect(groups).toEqual(["Design", "Engineering", "No department"]);
    // Initials, name and state of each one; the role left the list for the field.
    expect(row("rev")!.textContent).toContain("CR");
    expect(row("rev")!.textContent).toContain("Code Reviewer");
    expect(row("rev")!.textContent).not.toContain("Reviews work");
    expect(row("rev")!.textContent).toContain("Changes to publish");
    expect(row("ops")!.textContent).toContain("Version 1");
    expect(row("impl")!.textContent).toContain("Draft");
    // The first one of the list is selected.
    expect(row("ops")!.getAttribute("aria-selected")).toBe("true");
    expect(row("impl")!.getAttribute("aria-selected")).toBe("false");

    const search = find<HTMLInputElement>('[data-testid="agents-search"] input')!;
    expect(search.getAttribute("aria-label")).toBe("Search agents");
    const shown = (): string[] =>
      rowsOnScreen().map((node) => node.getAttribute("data-testid")!.replace("agents-row-", ""));
    for (const [text, expected] of [
      ["billing", ["ops"]],
      ["designs systems", ["arch"]],
      ["Engineering", ["rev", "impl"]],
      ["reviewer", ["rev"]],
    ] as const) {
      await type(search, text);
      await until(() => expect(shown()).toEqual([...expected]));
    }
    await type(search, "zzz");
    await until(() => expect(byId("agents-no-match")).not.toBeNull());
    expect(search.value).toBe("zzz");
  });

  it("C45 moves by keyboard", async () => {
    mount();
    await until(() => expect(row("ops")).not.toBeNull());
    const press = async (from: string, key: string, to: string): Promise<void> => {
      row(from)!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      await until(() => expect(document.activeElement).toBe(row(to)));
      for (const id of ["ops", "rev", "impl", "arch"]) {
        expect(row(id)!.getAttribute("aria-selected")).toBe(String(id === to));
        expect(row(id)!.getAttribute("tabindex")).toBe(id === to ? "0" : "-1");
      }
    };
    await press("ops", "ArrowDown", "rev");
    await press("rev", "ArrowRight", "impl");
    await press("impl", "End", "arch");
    await press("arch", "ArrowDown", "ops");
    await press("ops", "ArrowUp", "arch");
    await press("arch", "Home", "ops");
    await press("ops", "ArrowLeft", "arch");
  });

  it("C51 every state has its text", async () => {
    let answer!: (rows: AgentProfileView[]) => void;
    mount(new Promise<never>((resolve) => (answer = resolve as never)));
    expect(byId("agents-loading")).not.toBeNull();
    expect(byId("agents-empty")).toBeNull();
    answer([]);
    await until(() => expect(byId("agents-empty")).not.toBeNull());
    expect(byId("agents-empty")!.textContent).toContain("No agents yet");
    expect(byId("agents-loading")).toBeNull();
    fixture.destroy();
    document.body.replaceChildren();

    mount([]);
    await until(() => expect(byId("agents-empty")).not.toBeNull());

    fixture.destroy();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    transport = { list: vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(AGENTS) };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: AGENTS_TRANSPORT, useValue: transport },
      ],
    });
    TestBed.inject(TranslateService).setTranslation("en", en);
    TestBed.inject(TranslateService).use("en");
    fixture = TestBed.createComponent(DcfHarnessAgentsListComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await until(() => expect(byId("agents-load-error")).not.toBeNull());
    // The browser text of no answer is the translated sentence, and Retry sits at the end of the alert.
    expect(byId("agents-load-error")!.textContent).toContain("The server did not answer.");
    expect(byId("agents-load-error")!.textContent).not.toContain("Failed to fetch");
    byId("agents-load-error")!.querySelector<HTMLButtonElement>("button")!.click();
    await until(() => expect(row("ops")).not.toBeNull());
    expect(byId("agents-load-error")).toBeNull();
    expect(transport['list']).toHaveBeenCalledTimes(2);
    // No avatar field is drawn: initials show in its place.
    expect(find('[name="avatar"]')).toBeNull();
  });

  it("shows a paused agent", async () => {
    mount([
      agent("p", "Paused one", {
        publishedRevision: 1,
        revision: 1,
        state: "published",
        paused: { reason: "resting", since: 5 },
      }),
    ]);
    await until(() => expect(row("p")).not.toBeNull());
    expect(byId("agents-row-state")!.textContent).toContain("Paused");
    expect(byId("agents-row-state")!.textContent).not.toContain("Version 1");
  });
});
