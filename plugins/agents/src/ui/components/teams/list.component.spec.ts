/**
 * @module harness-agents/ui/components/teams/list/spec
 * @summary The teams list: rows of two lines, the search, the empty state and picking a team.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { DcfHarnessAgentsTeamsService } from "../../services/teams.service";
import { fakeTeamsTransport, sampleTeam } from "../../testing/teams-transport";
import { DcfHarnessAgentsTeamListComponent } from "./list.component";

let fixture: ComponentFixture<DcfHarnessAgentsTeamListComponent>;
const byId = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);

async function mount(teams = [sampleTeam()], failFirst = false): Promise<Record<string, ReturnType<typeof vi.fn>>> {
  const { transport } = fakeTeamsTransport(teams);
  if (failFirst) transport["hierarchies"].mockRejectedValueOnce(new TypeError("Failed to fetch"));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessAgentsTeamListComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: AGENTS_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", {
    agents: pluginEn.agents,
    settings: { retry: "Try again", failure: { offline: "The server did not answer." } },
  });
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessAgentsTeamListComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const state = TestBed.inject(DcfHarnessAgentsTeamsService);
  await vi.waitFor(() => expect(state.loading()).toBe(false));
  fixture.detectChanges();
  return transport as unknown as Record<string, ReturnType<typeof vi.fn>>;
}

beforeEach(() => document.body.replaceChildren());
afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessAgentsTeamListComponent", () => {
  it("lists the teams with how many agents each has and searches them", async () => {
    await mount([sampleTeam(), { ...sampleTeam(), id: "t2", name: "Suporte", nodeCount: 3, nodes: [] }]);
    const items = (): HTMLElement[] => [...document.querySelectorAll('[data-testid="hierarchy-item"]')] as HTMLElement[];
    expect(items().map((item) => item.textContent)).toEqual([
      expect.stringContaining("Time de entrega"),
      expect.stringContaining("Suporte"),
    ]);
    expect(items()[0].textContent).toContain("2 agents");
    expect(items()[0].querySelector("button")!.getAttribute("aria-selected")).toBe("true");
    const search = byId("hierarchy-search")!.querySelector<HTMLInputElement>("input")!;
    expect(search.getAttribute("aria-label")).toBe("Search teams");
    search.value = "sup";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(items()).toHaveLength(1));
    expect(items()[0].textContent).toContain("Suporte");
    search.value = "zzz";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(byId("hierarchy-no-match")).not.toBeNull());
  });

  it("shows one empty state with no team and no button inside", async () => {
    await mount([]);
    expect(byId("hierarchy-empty")).not.toBeNull();
    expect(byId("hierarchy-empty")!.querySelector("button")).toBeNull();
  });

  it("B9 shows a read failure in the list, translates no answer and Retry reads again", async () => {
    const transport = await mount([sampleTeam()], true);
    expect(byId("hierarchy-load-error")).not.toBeNull();
    expect(byId("hierarchy-load-error")!.textContent).toContain("The server did not answer.");
    expect(byId("hierarchy-load-error")!.textContent).not.toContain("Failed to fetch");
    byId("hierarchy-load-error")!.querySelector<HTMLButtonElement>("button")!.click();
    await vi.waitFor(() => expect(byId("hierarchy-item")).not.toBeNull());
    expect(transport["hierarchies"]).toHaveBeenCalledTimes(2);
    // A refused change never shows as a failure to read the teams.
    transport["addHierarchyNode"].mockRejectedValueOnce(new Error("place refused"));
    const state = TestBed.inject(DcfHarnessAgentsTeamsService);
    await state.addChild("a3");
    fixture.detectChanges();
    expect(byId("hierarchy-load-error")).toBeNull();
  });

});
