/**
 * @module app/services/page-slots.contract.spec
 * @description What the application does with the regions of a routed page (`HarnessPageModel`), today. A test marked `QUIRK` proves a
 * behaviour that is wrong, and its comment says what it should be. See `workdocs/ai/analisys/settings-layout-contract.md`.
 */
import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { model } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { HarnessPageModel, SLOT_REGISTRY, SlotRegistry, uislot } from "@decaf-ts/harness-core/ui/slots";
import { NEVER } from "rxjs";
import { expect, it, vi } from "vitest";
import { MenuService } from "./menu.service";
import { PageSlotsService } from "./page-slots.service";

@Component({ selector: "contract-base-region", template: "" })
class BaseRegionComponent {}
@Component({ selector: "contract-child-region", template: "" })
class ChildRegionComponent {}

/** Opens a page and gives what the application mounts in the two kinds of region: `footer` takes one part, `right` a list. */
function openPage(modelName: string): { open: () => void; mounted: () => Record<string, unknown[]>; resizable: () => boolean | undefined } {
  const registry = new SlotRegistry();
  registry.declare("shell.footer", { kind: "single" }, "spec");
  registry.declare("shell.right", { kind: "list" }, "spec");
  const setResizableMenu = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: SLOT_REGISTRY, useValue: registry },
      { provide: MenuService, useValue: { setResizableMenu } },
      { provide: Router, useValue: { events: NEVER, url: "/page", routerState: { snapshot: { root: { data: { modelName }, children: [] } } } } },
    ],
  });
  const service = TestBed.inject(PageSlotsService) as unknown as { registerActivePage(): void };
  return {
    // What the end of a navigation calls; straight, so that what it throws is seen.
    open: () => service.registerActivePage(),
    mounted: () =>
      Object.fromEntries(["footer", "right"].map((name) => [name, registry.entries(`shell.${name}`).map(({ component }) => component)])),
    resizable: () => setResizableMenu.mock.calls.at(-1)?.[0] as boolean | undefined,
  };
}

@uilayout("ngx-decaf-section", 1)
@model()
class ResizableRegionPage extends HarnessPageModel {
  static readonly shell = { resizableMenu: true };
  @uislot(BaseRegionComponent) override footer!: string;
}

it("tells the shell the page's option to resize the side menu, and only pages that ask get it", () => {
  const page = openPage(ResizableRegionPage.name);
  page.open();
  expect(page.resizable()).toBe(true);
  TestBed.resetTestingModule();
  const other = openPage(ContractRegionBase.name);
  other.open();
  expect(other.resizable()).toBeUndefined();
});

@uilayout("ngx-decaf-section", 1)
@model()
class ContractRegionBase extends HarnessPageModel {
  @uislot(BaseRegionComponent) override footer!: string;
  @uislot(BaseRegionComponent) override right!: string;
}

// Should be: only the part of the child.
it("QUIRK: a child page that fills a list region of its base has both parts mounted", () => {
  @model()
  class ContractRightChild extends ContractRegionBase {
    @uislot(ChildRegionComponent) override right!: string;
  }
  const page = openPage(ContractRightChild.name);
  page.open();
  expect(page.mounted()).toEqual({ footer: [BaseRegionComponent], right: [BaseRegionComponent, ChildRegionComponent] });
});

// Should be: the part of the child, and no error.
it("QUIRK: a child page that fills a single region of its base keeps the part of the base and throws when it is opened", () => {
  @model()
  class ContractFooterChild extends ContractRegionBase {
    @uislot(ChildRegionComponent) override footer!: string;
  }
  const page = openPage(ContractFooterChild.name);
  expect(page.open).toThrow("already has a registration at priority 0");
  expect(page.mounted()["footer"]).toEqual([BaseRegionComponent]);
});
