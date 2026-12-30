import "reflect-metadata";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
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

/** The Studio workflow bundle; the agents plugin no longer announces pages and this file keeps its half. */
describe("M4 Studio plugin bundles (unit)", () => {
  it("declares the expected bundle name and ids", () => {
    expect(studioWorkflowsBundle.name).toBe("studio.workflows");
    expect(WORKFLOWS_PAGE_ID).toBe("studio.workflows");
    expect(BLOCK_INSPECTOR_ID).toBe("studio.workflow.block");
  });

  it("contributes the workflow page and the block inspector tab", () => {
    const contributions = new ContributionRegistry();
    const workflows = activate(
      studioWorkflowsBundle,
      "studio.workflows",
      contributions
    );

    const pages = contributions.contributionsOfKind("page");
    expect(ids(pages)).toEqual(["studio.workflows"]);
    expect(pages.find((page) => page.id === "studio.workflows")).toMatchObject({
      path: "/studio/workflows",
      component: "HarnessWorkflowCanvas",
      order: 40,
    });

    const tabs = contributions.contributionsOfKind("inspectorTab");
    expect(ids(tabs)).toEqual(["studio.workflow.block"]);
    expect(tabs.find((tab) => tab.id === "studio.workflow.block")).toMatchObject({
      component: "HarnessBlockInspector",
      scope: ["workflow"],
      order: 40,
    });

    workflows.dispose();
    expect(contributions.contributions()).toEqual([]);
  });

  it("supports a context that exposes the registry directly", () => {
    const contributions = new ContributionRegistry();
    const effects: Array<() => void> = [];
    const ctx = {
      pluginId: "studio.workflows",
      contributions,
      effect(disposer: () => void): void {
        effects.push(disposer);
      },
    };

    studioWorkflowsBundle.register(ctx);
    expect(ids(contributions.contributionsOfKind("page"))).toEqual([
      "studio.workflows",
    ]);

    for (const dispose of effects.splice(0).reverse()) dispose();
    expect(contributions.contributions()).toEqual([]);
  });

  it("throws when the bundle context cannot register contributions", () => {
    expect(() =>
      studioWorkflowsBundle.register({
        effect(): void {
          void 0;
        },
      } as never)
    ).toThrow(/cannot register contributions/);
  });
});
