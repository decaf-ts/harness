/**
 * @module harness-agents/ui/components/teams/new-team/spec
 * @summary The New team window: its fields, the Create button off without the required ones, and the window without agents.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { DcfHarnessAgentsTeamsService } from "../../services/teams.service";
import { fakeTeamsTransport } from "../../testing/teams-transport";
import { DcfHarnessAgentsTeamNewComponent } from "./new-team.component";

let fixture: ComponentFixture<DcfHarnessAgentsTeamNewComponent>;
const byId = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);

async function mount(
  agents = true,
  failAgents = false
): Promise<ReturnType<typeof fakeTeamsTransport>["transport"]> {
  const { transport } = fakeTeamsTransport([], agents ? undefined : []);
  if (failAgents) transport.list.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessAgentsTeamNewComponent],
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
  const state = TestBed.inject(DcfHarnessAgentsTeamsService);
  await state.ensureLoaded();
  fixture = TestBed.createComponent(DcfHarnessAgentsTeamNewComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  state.openNewTeam();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(byId("hierarchy-new-name")).not.toBeNull();
  });
  return transport;
}

beforeEach(() => document.body.replaceChildren());
afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessAgentsTeamNewComponent", () => {
  it("creates a team with the name, the main agent and the bounds", async () => {
    const transport = await mount();
    const create = (): HTMLButtonElement => byId("hierarchy-new-create")!.querySelector<HTMLButtonElement>("button")!;
    expect(create().disabled).toBe(true);
    const name = byId("hierarchy-new-name")!.querySelector<HTMLInputElement>("input")!;
    name.value = "Time novo";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    // The main agent starts empty: the drawing shows "Choose an agent" and Create stays off.
    expect(create().disabled).toBe(true);
    expect(byId("hierarchy-new-root")!.textContent).toContain("Choose an agent");
    byId("hierarchy-new-root")!.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelectorAll('[role="option"]').length).toBeGreaterThan(0);
    });
    [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((entry) => entry.textContent!.trim() === "Arquiteto")!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(create().disabled).toBe(false);
    });
    create().click();
    await vi.waitFor(() =>
      expect(transport.createHierarchy).toHaveBeenCalledWith({
        name: "Time novo",
        description: undefined,
        rootAgentId: "a1",
        maxDepth: 3,
        maxNodes: 32,
      })
    );
    await vi.waitFor(() => expect(byId("hierarchy-new-name")).toBeNull());
  });

  it("says to create an agent first when there is none, and keeps Create off", async () => {
    await mount(false);
    expect(byId("hierarchy-new-no-agents")!.textContent).toContain("Create an agent first.");
    expect(byId("hierarchy-new-create")!.querySelector<HTMLButtonElement>("button")!.disabled).toBe(true);
  });

  it("B10 draws a refused create in the window with its reason and issues", async () => {
    const transport = await mount();
    const name = byId("hierarchy-new-name")!.querySelector<HTMLInputElement>("input")!;
    name.value = "Time novo";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    byId("hierarchy-new-root")!.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelectorAll('[role="option"]').length).toBeGreaterThan(0);
    });
    [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((entry) => entry.textContent!.trim() === "Arquiteto")!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byId("hierarchy-new-create")!.querySelector<HTMLButtonElement>("button")!.disabled).toBe(false);
    });
    const refusal = Object.assign(new Error("A team cannot close a cycle"), {
      status: 422,
      error: { issues: [{ code: "cycle", message: "The team does not close" }] },
    });
    transport.createHierarchy.mockRejectedValueOnce(refusal);
    byId("hierarchy-new-create")!.querySelector<HTMLButtonElement>("button")!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byId("hierarchy-new-error")).not.toBeNull();
    });
    expect(byId("hierarchy-new-error")).not.toBeNull();
    expect(byId("hierarchy-new-issues")!.textContent).toContain("The team does not close");
    expect(byId("hierarchy-new-issues")!.querySelector('[data-issue-code="cycle"]')).not.toBeNull();
    expect(byId("hierarchy-new-modal")!.querySelector('[role="dialog"]')).not.toBeNull();
  });


  it("R2 says the agents could not be read instead of saying to create one first, and Retry reads again", async () => {
    const transport = await mount(true, true);
    expect(byId("hierarchy-new-agents-error")).not.toBeNull();
    expect(byId("hierarchy-new-agents-error")!.textContent).toContain("The server did not answer.");
    expect(byId("hierarchy-new-no-agents")).toBeNull();
    transport.list.mockResolvedValueOnce([] as never);
    byId("hierarchy-new-agents-error")!.querySelector<HTMLButtonElement>("button")!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byId("hierarchy-new-agents-error")).toBeNull();
    });
    expect(transport.list).toHaveBeenCalledTimes(2);
    expect(byId("hierarchy-new-no-agents")).not.toBeNull();
  });

  it("T1 keeps the agent select when the agents are known but their later read failed", async () => {
    const transport = await mount();
    const agents = TestBed.inject(DcfHarnessAgentsService);
    transport.list.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await agents.load();
    const state = TestBed.inject(DcfHarnessAgentsTeamsService);
    await state.reload();
    state.openNewTeam();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byId("hierarchy-new-root")).not.toBeNull();
    });
    expect(byId("hierarchy-new-agents-error")).not.toBeNull();
    expect(byId("hierarchy-new-no-agents")).toBeNull();
  });
});
