/**
 * @module harness-agents/ui/components/tree/graph/spec
 * @summary The editable graph selects a place, moves it among its siblings and edits its label and instructions.
 */
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { DcfHarnessConfirmService } from "@decaf-ts/harness-core/ui/common";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { agentHierarchyNodeView, agentHierarchyView, agentProfileView } from "@harness/testing/harness-fixtures";
import { harnessRoot, settleFixture } from "@harness/testing/harness-ui-testing";
import { DcfHarnessAgentsTreeGraphComponent } from "./graph.component";

const en = {
  ...(appEn as any),
  agents: (pluginEn as any).agents,
};

const VIEW = agentHierarchyView({
  id: "h-1",
  name: "Team one",
  rootAgentId: "agent-root",
  nodes: [
    agentHierarchyNodeView({ id: "n-root", hierarchyId: "h-1", agentProfileId: "agent-root", depth: 0, order: 0 }),
    agentHierarchyNodeView({ id: "n-alpha", hierarchyId: "h-1", agentProfileId: "agent-alpha", parentNodeId: "n-root", depth: 1, order: 0 }),
    agentHierarchyNodeView({ id: "n-beta", hierarchyId: "h-1", agentProfileId: "agent-beta", parentNodeId: "n-root", depth: 1, order: 1 }),
  ],
});

const AGENTS = [
  agentProfileView({ id: "agent-root", name: "Orchestrator" }),
  agentProfileView({ id: "agent-alpha", name: "Researcher" }),
  agentProfileView({ id: "agent-gamma", name: "Reviewer" }),
  agentProfileView({ id: "agent-beta", name: "Writer" }),
];

let fixture: ComponentFixture<DcfHarnessAgentsTreeGraphComponent> | undefined;
let confirmDiscard: ReturnType<typeof vi.fn>;

afterEach(() => {
  fixture?.destroy();
  fixture = undefined;
  document.body.replaceChildren();
  TestBed.resetTestingModule();
});

function mount(view = VIEW): ComponentFixture<DcfHarnessAgentsTreeGraphComponent> {
  confirmDiscard = vi.fn(async () => true);
  TestBed.configureTestingModule({
    imports: [DcfHarnessAgentsTreeGraphComponent],
    providers: [provideTranslateService(), { provide: DcfHarnessConfirmService, useValue: { discard: confirmDiscard } }],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessAgentsTreeGraphComponent);
  fixture.componentRef.setInput("hierarchy", view);
  fixture.componentRef.setInput("agents", AGENTS);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  return fixture;
}

describe("the editable team graph", () => {
  it("asks before leaving an editor with changes and closes it only after the save", async () => {
    const host = mount();
    const root = harnessRoot(host);
    const beta = root.querySelector<HTMLElement>('[data-testid="hierarchy-node"][data-node-id="n-beta"]')!;
    const alpha = root.querySelector<HTMLElement>('[data-testid="hierarchy-node"][data-node-id="n-alpha"]')!;
    beta.click();
    await settleFixture(host);
    root.querySelector<HTMLButtonElement>('[data-testid="hierarchy-node-instructions"] button')!.click();
    await settleFixture(host);
    const label = root.querySelector<HTMLInputElement>('[data-testid="hierarchy-node-label-input"][data-node-id="n-beta"] input')!;
    label.value = "Beta place";
    label.dispatchEvent(new Event("input", { bubbles: true }));
    host.detectChanges();

    confirmDiscard.mockResolvedValueOnce(false);
    alpha.click();
    await settleFixture(host);
    expect(confirmDiscard).toHaveBeenCalledTimes(1);
    expect(beta.getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector('[data-testid="hierarchy-node-label-input"][data-node-id="n-beta"] input')).not.toBeNull();

    confirmDiscard.mockResolvedValueOnce(true);
    alpha.click();
    await settleFixture(host);
    expect(confirmDiscard).toHaveBeenCalledTimes(2);
    expect(alpha.getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector('[data-testid="hierarchy-node-label-input"][data-node-id="n-beta"]')).toBeNull();
  });

  it("moves the selection and focus with the tree arrow keys", async () => {
    const deep = agentHierarchyView({
      id: "h-1",
      name: "Team one",
      rootAgentId: "agent-root",
      nodes: [
        agentHierarchyNodeView({ id: "n-root", hierarchyId: "h-1", agentProfileId: "agent-root", depth: 0, order: 0 }),
        agentHierarchyNodeView({ id: "n-alpha", hierarchyId: "h-1", agentProfileId: "agent-alpha", parentNodeId: "n-root", depth: 1, order: 0 }),
        agentHierarchyNodeView({ id: "n-gamma", hierarchyId: "h-1", agentProfileId: "agent-gamma", parentNodeId: "n-alpha", depth: 2, order: 0 }),
        agentHierarchyNodeView({ id: "n-beta", hierarchyId: "h-1", agentProfileId: "agent-beta", parentNodeId: "n-root", depth: 1, order: 1 }),
      ],
    });
    const host = mount(deep);
    const root = harnessRoot(host);
    const item = (id: string): HTMLElement =>
      root.querySelector<HTMLElement>(`[data-testid="hierarchy-node"][data-node-id="${id}"]`)!;
    const press = async (element: HTMLElement, key: string): Promise<void> => {
      element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      await settleFixture(host);
    };
    const selected = (): HTMLElement => {
      const selectedItem = root.querySelector<HTMLElement>('[role="treeitem"][aria-selected="true"]')!;
      expect(document.activeElement).toBe(selectedItem);
      return selectedItem;
    };

    item("n-root").focus();
    expect(document.activeElement).toBe(item("n-root"));
    await press(item("n-root"), "ArrowRight");
    expect(selected().getAttribute("data-node-id")).toBe("n-alpha");
    await press(item("n-alpha"), "ArrowRight");
    expect(selected().getAttribute("data-node-id")).toBe("n-gamma");
    await press(item("n-gamma"), "ArrowDown");
    expect(selected().getAttribute("data-node-id")).toBe("n-beta");
    await press(item("n-beta"), "ArrowUp");
    expect(selected().getAttribute("data-node-id")).toBe("n-gamma");
    await press(item("n-gamma"), "ArrowLeft");
    expect(selected().getAttribute("data-node-id")).toBe("n-alpha");
    await press(item("n-alpha"), "ArrowLeft");
    expect(selected().getAttribute("data-node-id")).toBe("n-root");
    await press(item("n-root"), "End");
    expect(selected().getAttribute("data-node-id")).toBe("n-beta");
    await press(item("n-beta"), "Home");
    expect(selected().getAttribute("data-node-id")).toBe("n-root");
  });

  it("selects a place, moves it among its siblings and saves its label and instructions", async () => {
    const host = mount();
    const root = harnessRoot(host);
    const beta = root.querySelector<HTMLElement>('[data-testid="hierarchy-node"][data-node-id="n-beta"]')!;
    beta.click();
    await settleFixture(host);
    expect(root.querySelector('[data-testid="hierarchy-node-panel"]')?.textContent).toContain("Writer");

    const reorder = vi.fn();
    const save = vi.fn();
    host.componentInstance.reorder.subscribe(reorder);
    host.componentInstance.nodeSaved.subscribe(save);
    root.querySelector<HTMLButtonElement>('[data-testid="hierarchy-node-up"] button')!.click();
    expect(reorder).toHaveBeenCalledWith({ parentNodeId: "n-root", nodeIds: ["n-beta", "n-alpha"] });

    root.querySelector<HTMLButtonElement>('[data-testid="hierarchy-node-instructions"] button')!.click();
    await settleFixture(host);
    const label = root.querySelector<HTMLInputElement>('[data-testid="hierarchy-node-label-input"][data-node-id="n-beta"] input')!;
    const instructions = root.querySelector<HTMLTextAreaElement>(
      '[data-testid="hierarchy-node-instructions-input"][data-node-id="n-beta"] textarea'
    )!;
    label.value = "Beta place";
    label.dispatchEvent(new Event("input", { bubbles: true }));
    instructions.value = "Write short.";
    instructions.dispatchEvent(new Event("input", { bubbles: true }));
    host.detectChanges();
    root.querySelector<HTMLButtonElement>('[data-testid="hierarchy-node-save"] button')!.click();
    expect(save).toHaveBeenCalledWith({
      nodeId: "n-beta",
      body: { instructions: "Write short.", label: "Beta place" },
    });
  });
});
