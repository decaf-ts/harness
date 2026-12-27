/**
 * @module harness-agents/ui/components/tree/resolved/spec
 * @summary The resolved preview opens the run screen with the team of the address.
 */
import { Component } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, describe, expect, it } from "vitest";
import pluginEn from "../../i18n/en.json";
import { resolvedAgentHierarchy, resolvedHierarchyNode } from "@harness/testing/harness-fixtures";
import { harnessRoot } from "@harness/testing/harness-ui-testing";
import { DcfHarnessAgentsTreeResolvedComponent } from "./resolved.component";

const en = {
  ...(appEn as any),
  agents: (pluginEn as any).agents,
};

const RouteStub = Component({
  selector: "ngx-test-route",
  standalone: true,
  template: "",
})(class {});

let fixture: ComponentFixture<DcfHarnessAgentsTreeResolvedComponent> | undefined;

afterEach(() => {
  fixture?.destroy();
  fixture = undefined;
  document.body.replaceChildren();
  TestBed.resetTestingModule();
});

describe("the resolved team preview", () => {
  it("shows the resolved places and runs the team of the address", async () => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessAgentsTreeResolvedComponent],
      providers: [provideRouter([{ path: "studio/team-run", component: RouteStub }]), provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.use("en");
    fixture = TestBed.createComponent(DcfHarnessAgentsTreeResolvedComponent);
    fixture.componentRef.setInput(
      "resolved",
      resolvedAgentHierarchy({
        hierarchyId: "h-1",
        name: "Team one",
        rootAgentId: "agent-root",
        root: resolvedHierarchyNode({
          nodeId: "n-root",
          agentProfileId: "agent-root",
          name: "Orchestrator",
          depth: 0,
          children: [
            resolvedHierarchyNode({
              nodeId: "n-alpha",
              agentProfileId: "agent-alpha",
              name: "Researcher",
              depth: 1,
            }),
          ],
        }),
      })
    );
    fixture.componentRef.setInput("teamId", "h-1");
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();

    const root = harnessRoot(fixture);
    expect(root.querySelectorAll('[data-testid="hierarchy-resolved-node"]')).toHaveLength(2);
    const run = root.querySelector<HTMLButtonElement>('[data-testid="hierarchy-run"] button')!;
    expect(run).not.toBeNull();
    run.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(TestBed.inject(Router).url).toBe("/studio/team-run?team=h-1");
  });

  it("moves the resolved graph selection and focus with the tree arrow keys", () => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessAgentsTreeResolvedComponent],
      providers: [provideRouter([]), provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.use("en");
    fixture = TestBed.createComponent(DcfHarnessAgentsTreeResolvedComponent);
    fixture.componentRef.setInput(
      "resolved",
      resolvedAgentHierarchy({
        hierarchyId: "h-1",
        name: "Team one",
        rootAgentId: "agent-root",
        root: resolvedHierarchyNode({
          nodeId: "n-root",
          agentProfileId: "agent-root",
          name: "Orchestrator",
          depth: 0,
          children: [
            resolvedHierarchyNode({
              nodeId: "n-alpha",
              agentProfileId: "agent-alpha",
              name: "Researcher",
              depth: 1,
              children: [
                resolvedHierarchyNode({
                  nodeId: "n-gamma",
                  agentProfileId: "agent-gamma",
                  name: "Reviewer",
                  depth: 2,
                }),
              ],
            }),
            resolvedHierarchyNode({
              nodeId: "n-beta",
              agentProfileId: "agent-beta",
              name: "Writer",
              depth: 1,
            }),
          ],
        }),
      })
    );
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const root = harnessRoot(fixture);
    const item = (id: string): HTMLElement =>
      root.querySelector<HTMLElement>(`[data-testid="hierarchy-resolved-node"][data-node-id="${id}"]`)!;
    const press = (element: HTMLElement, key: string): void => {
      element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      fixture!.detectChanges();
    };
    const selected = (): HTMLElement => {
      const selectedItem = root.querySelector<HTMLElement>('[role="treeitem"][aria-selected="true"]')!;
      expect(document.activeElement).toBe(selectedItem);
      return selectedItem;
    };

    root.focus();
    item("n-root").focus();
    expect(document.activeElement).toBe(item("n-root"));
    press(item("n-root"), "ArrowRight");
    expect(selected().getAttribute("data-node-id")).toBe("n-alpha");
    press(item("n-alpha"), "ArrowRight");
    expect(selected().getAttribute("data-node-id")).toBe("n-gamma");
    press(item("n-gamma"), "ArrowDown");
    expect(selected().getAttribute("data-node-id")).toBe("n-beta");
    press(item("n-beta"), "ArrowUp");
    expect(selected().getAttribute("data-node-id")).toBe("n-gamma");
    press(item("n-gamma"), "ArrowLeft");
    expect(selected().getAttribute("data-node-id")).toBe("n-alpha");
    press(item("n-alpha"), "Home");
    expect(selected().getAttribute("data-node-id")).toBe("n-root");
    press(item("n-root"), "End");
    expect(selected().getAttribute("data-node-id")).toBe("n-beta");
  });
});
