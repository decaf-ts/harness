/**
 * @module harness-agents/ui/components/teams/graph/spec
 * @summary The one graph of a team: its nodes, its wires, the line of the model or the instructions and the choice by click and key.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { I18nParser } from "@decaf-ts/for-angular";
import type { TaskView } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_PAGE_UPDATES } from "@decaf-ts/harness-core/ui/common";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { boardColumn, boardView, createFakeHarnessApi, harnessTestProviders, sessionSummary, taskView } from "@harness/testing/harness-ui-testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { DcfHarnessAgentsTeamGraphComponent } from "./graph.component";
import { harnessTeamTheme } from "./theme";
import { sampleTeam, teamAgent } from "../../testing/teams-transport";

let fixture: ComponentFixture<DcfHarnessAgentsTeamGraphComponent>;

function mount(): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessAgentsTeamGraphComponent],
    providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", { agents: pluginEn.agents });
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessAgentsTeamGraphComponent);
  fixture.componentRef.setInput("hierarchy", sampleTeam());
  fixture.componentRef.setInput("agents", [teamAgent("a1", "Arquiteto"), teamAgent("a2", "Redator", { model: "gpt-5" })]);
  fixture.componentRef.setInput("selectedNodeId", "n-root");
  fixture.detectChanges();
}

beforeEach(() => document.body.replaceChildren());
afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
});

describe("DcfHarnessAgentsTeamGraphComponent", () => {
  it("draws the nodes with their model line and the wires of the tree", () => {
    mount();
    const nodes = [...fixture.nativeElement.querySelectorAll('[data-testid="hierarchy-node"]')] as HTMLElement[];
    expect(nodes).toHaveLength(2);
    const root = nodes.find((node) => node.getAttribute("data-node-id") === "n-root")!;
    const child = nodes.find((node) => node.getAttribute("data-node-id") === "n-child")!;
    expect(root.textContent).toContain("Arquiteto");
    expect(root.textContent).toContain("Main");
    expect(child.textContent).toContain("Redator");
    expect(child.textContent).toContain("With team instructions");
    expect(root.getAttribute("aria-selected")).toBe("true");
    expect(fixture.nativeElement.querySelectorAll('[data-testid="hierarchy-edge"]')).toHaveLength(1);
  });

  it("chooses a node by click and by the arrow keys", () => {
    mount();
    const selected: string[] = [];
    fixture.componentInstance.selectNode.subscribe((id) => selected.push(id));
    const child = fixture.nativeElement.querySelector('[data-node-id="n-child"]') as HTMLElement;
    child.click();
    expect(selected).toEqual(["n-child"]);
    const root = fixture.nativeElement.querySelector('[data-node-id="n-root"]') as HTMLElement;
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(selected).toEqual(["n-child", "n-child"]);
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(selected.at(-1)).toBe("n-child");
  });

  it("keeps the wires and the chosen node on contrast tokens in both palettes", () => {
    expect(harnessTeamTheme.graphWire).toContain("stroke-[var(--dcf-harness-fg-muted)]");
    expect(harnessTeamTheme.nodeSelected).toContain("border-[var(--dcf-harness-fg)]!");
    expect(harnessTeamTheme.nodeSelected).toContain("ring-[var(--dcf-harness-fg)]");
    expect(harnessTeamTheme.nodeSelected).not.toContain("border-[var(--dcf-harness-color-brand-primary)]");
    expect(harnessTeamTheme.nodeSelected).not.toContain("ring-[var(--dcf-harness-color-brand-primary)]");
    expect(harnessTeamTheme.node).toContain("bg-[var(--dcf-harness-color-bg-elevated)]");
  });
});

describe("DcfHarnessAgentsTeamGraphComponent as the view Team", () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let listeners: Array<() => void>;
  let updates: { observe: ReturnType<typeof vi.fn> };

  function mountView(options: { task: TaskView[]; running?: boolean } = { task: [] }) {
    TestBed.resetTestingModule();
    api = createFakeHarnessApi();
    listeners = [];
    updates = {
      observe: vi.fn((_name: string, _id: string, callback: () => void) => {
        listeners.push(callback);
        return () => {
          listeners = listeners.filter((entry) => entry !== callback);
        };
      }),
    };
    api.session.mockReturnValue(
      of(
        sessionSummary({
          sessionId: "s1",
          orchestration: { teamId: "t1", worktrees: false },
          running: options.running ?? false,
        })
      )
    );
    api.hierarchy.mockReturnValue(of(sampleTeam()));
    api.agents.mockReturnValue(of([teamAgent("a1", "Arquiteto"), teamAgent("a2", "Redator")]));
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn(
            "in_progress",
            ["in_progress"],
            options.task
          ),
        ])
      )
    );
    TestBed.configureTestingModule({
      imports: [DcfHarnessAgentsTeamGraphComponent],
      providers: [
        provideRouter([]),
        ...harnessTestProviders(api),
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", { agents: pluginEn.agents });
    translate.use("en");
    fixture = TestBed.createComponent(DcfHarnessAgentsTeamGraphComponent);
    fixture.componentRef.setInput("workspaceId", "ws-1");
    fixture.componentRef.setInput("sessionId", "s1");
    fixture.detectChanges();
    return fixture;
  }

  const line = (agentId: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid="team-view-${agentId}"]`);

  it("shows who works and on what, and follows a change", async () => {
    const running = taskView({
      id: "t-2",
      title: "Build the page",
      status: "in_progress",
      agentProfileId: "a2",
      lastActivityAt: Date.now() - 60_000,
      updatedAt: 20,
    });
    const main = taskView({ id: "main", title: "Deliver", status: "in_progress", agentProfileId: "a1" });
    mountView({ task: [running, main], running: true });
    await vi.waitFor(() => expect(line("a2")).not.toBeNull());
    fixture.detectChanges();
    expect(api.session).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('[data-testid="team-view-tree"]')).not.toBeNull();
    expect(line("a1")?.textContent).toContain("Arquiteto");
    expect(line("a1")?.textContent).toContain("Working");
    expect(line("a2")?.textContent).toContain("Redator");
    expect(line("a2")?.textContent).toContain("Build the page");
    expect(line("a2")?.textContent).toContain("Working");
    expect(line("a2")?.textContent).toContain("Last activity");
    expect(line("main")).toBeNull();

    const blocked = taskView({
      id: "t-2",
      title: "Build the page",
      status: "blocked",
      agentProfileId: "a2",
      waiting: { on: "person", who: "person", why: "Needs a choice" },
      updatedAt: 30,
    });
    api.board.mockReturnValue(
      of(boardView([boardColumn("blocked", ["blocked"], [blocked]), boardColumn("in_progress", ["in_progress"], [main])]))
    );
    api.session.mockReturnValue(
      of(sessionSummary({ sessionId: "s1", orchestration: { teamId: "t1", worktrees: false }, running: false }))
    );
    for (const callback of listeners) callback();
    await vi.waitFor(() => expect(line("a2")?.textContent).toContain("Waiting"));
    fixture.detectChanges();
    expect(api.session).toHaveBeenCalledTimes(2);
    expect(line("a2")?.textContent).toContain("Needs a choice");
    expect(line("a1")?.textContent).toContain("Waiting");
  });

  it("its task opens on the board", async () => {
    const running = taskView({
      id: "t-2",
      title: "Build the page",
      status: "in_progress",
      agentProfileId: "a2",
      lastActivityAt: 50,
    });
    mountView({ task: [running], running: true });
    await vi.waitFor(() => expect(line("a2")).not.toBeNull());
    fixture.detectChanges();
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    const button = fixture.nativeElement.querySelector('[data-testid="team-view-task-a2"] button') as HTMLButtonElement;
    expect(button, "task button of a2").toBeTruthy();
    button.click();
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { task: "t-2", view: null },
      queryParamsHandling: "merge",
    });
  });

  it("the view has the parts of its map in order", async () => {
    const running = taskView({
      id: "t-2",
      title: "Build the page",
      status: "in_progress",
      agentProfileId: "a2",
      lastActivityAt: 50,
    });
    mountView({ task: [running], running: true });
    await vi.waitFor(() => expect(line("a2")).not.toBeNull());
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const parts = [...root.querySelectorAll('[data-testid="team-view-tree"], [data-testid="team-view-lines"] [data-testid^="team-view-"]')]
      .map((element) => element.getAttribute("data-testid"))
      .filter((id) => id === "team-view-tree" || id === "team-view-a1" || id === "team-view-a2");
    expect(parts).toEqual(["team-view-tree", "team-view-a1", "team-view-a2"]);
  });
});
