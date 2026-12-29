/**
 * @module app/pages/orchestration/OrchestrationPage.spec
 * @summary The parts of the orchestration page, as the engine draws them from its model.
 */
import "@angular/compiler";
import { NgxRenderingEngine } from "@decaf-ts/for-angular";
import { describe, expect, it } from "vitest";
import { OrchestrationPage } from "./OrchestrationPage";

interface INode {
  tag: string;
  props: Record<string, unknown>;
  children?: INode[];
}

function tree(): INode {
  return (
    NgxRenderingEngine.instance() as unknown as {
      toFieldDefinition(value: object, globals: object): INode;
    }
  ).toFieldDefinition(new OrchestrationPage(), {});
}

function flatten(node: INode): INode[] {
  return [node, ...(node.children ?? []).flatMap(flatten)];
}

describe("OrchestrationPage", () => {
  it("draws the chat and the views in one body", () => {
    const nodes = flatten(tree());
    const panes = nodes.find((node) => node.tag === "ngx-decaf-harness-workspaces-panes");
    const views = nodes.find((node) => node.tag === "ngx-decaf-harness-board-views");
    expect(panes?.props["col"]).toBe(2);
    expect(views?.props["col"]).toBe(3);
    const body = nodes.find((node) =>
      node.children?.some((child) => child.tag === "ngx-decaf-harness-workspaces-panes")
    );
    expect(body?.tag).toBe("ngx-decaf-section");
    expect(body?.children?.map((child) => child.tag)).toEqual([
      "ngx-decaf-harness-workspaces-panes",
      "ngx-decaf-harness-board-views",
    ]);
    expect(body?.props["cols"]).toBe(5);
  });

  it("draws the parts of its map in order", () => {
    const nodes = flatten(tree());
    const drawn = nodes.filter((node) =>
      [
        "ngx-decaf-card-title",
        "ngx-decaf-button",
        "ngx-decaf-select",
        "ngx-decaf-harness-workspaces-panes",
        "ngx-decaf-harness-board-views",
      ].includes(node.tag)
    );
    expect(drawn.map((node) => node.tag)).toEqual([
      "ngx-decaf-card-title",
      "ngx-decaf-button",
      "ngx-decaf-button",
      "ngx-decaf-select",
      "ngx-decaf-harness-workspaces-panes",
      "ngx-decaf-harness-board-views",
    ]);
    expect(drawn[0].props["content"]).toBe("harness.board.topbar.title");
    expect(drawn[1].props["label"]).toBe("harness.board.topbar.openWorkspace");
    expect(drawn[2].props["label"]).toBe("harness.board.topbar.new");
    expect(drawn[3].props["placeholder"]).toBe("harness.board.topbar.teamPlaceholder");
  });
});
