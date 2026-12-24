import "reflect-metadata";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import studioAgentsBundle, {
  AGENTS_PAGE_ID,
  AGENT_INSPECTOR_ID,
  TEAM_RUN_PAGE_ID,
} from "../../../plugins/studio-agents/src/index";
import studioWorkflowsBundle, {
  BLOCK_INSPECTOR_ID,
  WORKFLOWS_PAGE_ID,
} from "../../../plugins/studio-workflows/src/index";
import { describe, it, expect } from "vitest";

interface Contribution {
  kind: string;
  id: string;
  [key: string]: unknown;
}

interface BundleLike {
  name: string;
  register(ctx: unknown): void | Promise<void>;
}

interface Activation {
  effects: Array<() => void>;
  dispose(): void;
}

function activate(
  bundle: BundleLike,
  pluginId: string,
  contributions: ContributionRegistry
): Activation {
  const effects: Array<() => void> = [];
  const ctx = {
    pluginId,
    effect(disposer: () => void): void {
      effects.push(disposer);
    },
    registerContribution(contribution: Contribution): () => void {
      return contributions.register(contribution as never, { pluginId });
    },
  };
  const registered = bundle.register(ctx);
  if (registered instanceof Promise) {
    throw new Error(`bundle ${bundle.name} returned a promise; expected sync`);
  }
  return {
    effects,
    dispose(): void {
      for (const dispose of effects.splice(0).reverse()) dispose();
    },
  };
}

function ids(contributions: Contribution[]): string[] {
  return contributions.map((contribution) => contribution.id).sort();
}

describe("M4 Studio plugin bundles (unit)", () => {
  it("declares the expected bundle names and ids", () => {
    expect(studioAgentsBundle.name).toBe("studio.agents");
    expect(studioWorkflowsBundle.name).toBe("studio.workflows");
    expect(AGENTS_PAGE_ID).toBe("studio.agents");
    expect(AGENT_INSPECTOR_ID).toBe("studio.agent");
    expect(TEAM_RUN_PAGE_ID).toBe("studio.team-run");
    expect(WORKFLOWS_PAGE_ID).toBe("studio.workflows");
    expect(BLOCK_INSPECTOR_ID).toBe("studio.workflow.block");
  });

  it("contributes a page and an inspector tab for each studio bundle", () => {
    const contributions = new ContributionRegistry();

    const agents = activate(studioAgentsBundle, "studio.agents", contributions);
    const workflows = activate(
      studioWorkflowsBundle,
      "studio.workflows",
      contributions
    );

    const pages = contributions.contributionsOfKind("page");
    expect(ids(pages)).toEqual([
      "studio.agents",
      "studio.hierarchy",
      "studio.team-run",
      "studio.workflows",
    ]);
    expect(pages.find((page) => page.id === "studio.agents")).toMatchObject({
      path: "/studio/agents",
      component: "HarnessAgentLibrary",
      order: 30,
    });
    expect(pages.find((page) => page.id === "studio.team-run")).toMatchObject({
      path: "/studio/team-run",
      component: "HarnessAgenticRunPage",
      order: 35,
    });
    expect(pages.find((page) => page.id === "studio.workflows")).toMatchObject({
      path: "/studio/workflows",
      component: "HarnessWorkflowCanvas",
      order: 40,
    });

    const tabs = contributions.contributionsOfKind("inspectorTab");
    expect(ids(tabs)).toEqual(["studio.agent", "studio.workflow.block"]);
    expect(tabs.find((tab) => tab.id === "studio.agent")).toMatchObject({
      component: "HarnessAgentEditor",
      scope: ["agent"],
      order: 30,
    });
    expect(tabs.find((tab) => tab.id === "studio.workflow.block")).toMatchObject({
      component: "HarnessBlockInspector",
      scope: ["workflow"],
      order: 40,
    });

    agents.dispose();
    workflows.dispose();
    expect(contributions.contributions()).toEqual([]);
  });

  it("disposing one bundle removes only its own entries", () => {
    const contributions = new ContributionRegistry();
    const agents = activate(studioAgentsBundle, "studio.agents", contributions);
    const workflows = activate(
      studioWorkflowsBundle,
      "studio.workflows",
      contributions
    );

    agents.dispose();

    expect(ids(contributions.contributionsOfKind("page"))).toEqual([
      "studio.workflows",
    ]);
    expect(ids(contributions.contributionsOfKind("inspectorTab"))).toEqual([
      "studio.workflow.block",
    ]);

    workflows.dispose();
    expect(contributions.contributions()).toEqual([]);
  });

  it("disabling one bundle leaves the other fully intact", () => {
    const contributions = new ContributionRegistry();
    const agents = activate(studioAgentsBundle, "studio.agents", contributions);
    const workflows = activate(
      studioWorkflowsBundle,
      "studio.workflows",
      contributions
    );

    workflows.dispose();

    expect(ids(contributions.contributionsOfKind("page"))).toEqual([
      "studio.agents",
      "studio.hierarchy",
      "studio.team-run",
    ]);
    expect(ids(contributions.contributionsOfKind("inspectorTab"))).toEqual([
      "studio.agent",
    ]);

    agents.dispose();
    expect(contributions.contributions()).toEqual([]);
  });

  it("supports a context that exposes the registry directly", () => {
    const contributions = new ContributionRegistry();
    const effects: Array<() => void> = [];
    const ctx = {
      pluginId: "studio.agents",
      contributions,
      effect(disposer: () => void): void {
        effects.push(disposer);
      },
    };

    studioAgentsBundle.register(ctx);
    expect(ids(contributions.contributionsOfKind("page"))).toEqual([
      "studio.agents",
      "studio.hierarchy",
      "studio.team-run",
    ]);

    for (const dispose of effects.splice(0).reverse()) dispose();
    expect(contributions.contributions()).toEqual([]);
  });

  it("throws when the bundle context cannot register contributions", () => {
    expect(() =>
      studioAgentsBundle.register({
        effect(): void {
          void 0;
        },
      } as never)
    ).toThrow(/cannot register contributions/);
    expect(() =>
      studioWorkflowsBundle.register({
        effect(): void {
          void 0;
        },
      } as never)
    ).toThrow(/cannot register contributions/);
  });
});
