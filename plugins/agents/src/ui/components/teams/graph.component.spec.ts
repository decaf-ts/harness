/**
 * @module harness-agents/ui/components/teams/graph/spec
 * @summary The one graph of a team: its nodes, its wires, the line of the model or the instructions and the choice by click and key.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
