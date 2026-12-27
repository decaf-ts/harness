/**
 * @module harness-agents/ui/components/tree/resolved/spec
 * @summary The resolved preview opens the run screen with the team of the address.
 */
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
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

let fixture: ComponentFixture<DcfHarnessAgentsTreeResolvedComponent> | undefined;

afterEach(() => {
  fixture?.destroy();
  fixture = undefined;
  document.body.replaceChildren();
  TestBed.resetTestingModule();
});

describe("the resolved team preview", () => {
  it("shows the resolved places and runs the team of the address", () => {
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
    const run = root.querySelector<HTMLAnchorElement>('[data-testid="hierarchy-run"] a')!;
    expect(run.getAttribute("href")).toBe("/studio/team-run?team=h-1");
  });
});
