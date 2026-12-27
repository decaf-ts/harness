/**
 * @module harness-core/ui/components/settings/layout-contract.spec
 * @summary How a settings section behaves when it is a layout with the complexity of General: title, tabs, cards of fields of one model and
 * a card of its own. It says what happens today: a test marked `QUIRK` proves a behaviour that is wrong, and its comment says what it
 * should be. What a layout may declare is in `plugins/core/src/ui/slots/layout-contract.spec.ts`; the proposed contract is in
 * `workdocs/ai/analisys/settings-layout-contract.md`.
 */
import { Component, EnvironmentInjector, inject, input } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { hidden, uichild, uielement, uilayout, uimodel } from "@decaf-ts/ui-decorators";
import { DcfCrudFormComponent, DcfRendererComponent, DcfSectionComponent, Dynamic, NgxRenderingEngine, getNgxToast } from "@decaf-ts/for-angular";
import { provideTranslateService } from "@ngx-translate/core";
import { HARNESS_UI_API_BASE } from "../../api/harness-api.service";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessSettingsHandler } from "../../handlers/settings.handler";
import { DcfHarnessSettingsStateService } from "../../services/settings-state.service";
import { DcfHarnessSettingsCardComponent } from "./card/card.component";
import { DcfHarnessSettingsGroupComponent } from "./group/group.component";
import { DcfHarnessSettingsPageComponent } from "./page/page.component";
import { DcfHarnessSettingsTabsComponent } from "./tabs/tabs.component";

const DEFAULTS = { reply: "default", place: "default" };
let stored: Record<string, unknown>;
const load = vi.fn(async () => ({ ...stored }));
const save = vi.fn(async (_api: unknown, values: Record<string, unknown>) => ({ ...Object.assign(stored, values) }));

class ContractHandler extends HarnessSettingsHandler {
  load = load;
  save = save;
}

@uimodel("ngx-decaf-crud-form")
@model()
class ContractSettings extends Model {
  constructor(data?: ModelArg<ContractSettings>) {
    super(data);
    Object.assign(this, DEFAULTS);
  }
  @uielement("ngx-decaf-harness-settings-item", { label: "reply", type: "text" }) reply!: string;
  @uielement("ngx-decaf-harness-settings-item", { label: "place", type: "text" }) place!: string;
}

/** A card with something else than fields. */
@Dynamic()
@Component({
  selector: "contract-card",
  standalone: true,
  imports: [DcfHarnessSettingsCardComponent],
  template: `<ngx-decaf-harness-settings-card [title]="title()">list</ngx-decaf-harness-settings-card>`,
})
class ContractCardComponent {
  readonly title = input("");
}

const fieldsCard = (title: string, ...fields: string[]) => ({ title, fields, settings: ContractSettings, handler: ContractHandler });

@uilayout("ngx-decaf-section", 1, 2, { gap: "medium" })
@model()
class ContractFieldsTab extends Model {
  @uislot(DcfHarnessSettingsGroupComponent, { ...fieldsCard("answer", "reply"), row: 1 }) top!: string;
  @uislot(DcfHarnessSettingsGroupComponent, { ...fieldsCard("place", "place"), row: 2 }) main!: string;
}

@uilayout("ngx-decaf-section", 1)
@model()
class ContractListTab extends Model {
  @uislot(ContractCardComponent, { title: "list" }) main!: string;
}

@uilayout("ngx-decaf-section", 1, 2, { body: "blank", gap: "none" })
@model()
class ContractGeneral extends HarnessLayoutModel {
  static ngxProviders = [DcfSectionComponent, DcfCrudFormComponent];
  @uielement("ngx-decaf-card-title", { content: "title", className: "sr-only", row: 1 }) override top!: string;
  @uislot(DcfHarnessSettingsTabsComponent, {
    tabs: [
      { title: "fields", layout: ContractFieldsTab },
      { title: "list", layout: ContractListTab },
    ],
    row: 2,
  })
  override main!: string;
}

/** Two cards, as a base of the core would have them. */
@uilayout("ngx-decaf-section", 1, 3, { gap: "medium" })
@model()
class ContractCards extends HarnessLayoutModel {
  @uislot(DcfHarnessSettingsGroupComponent, { ...fieldsCard("first", "reply"), row: 1 }) override top!: string;
  @uislot(ContractCardComponent, { title: "second", row: 2 }) override main!: string;
}

let layout: { readonly prototype: Model };

/** The page of the application around a layout. */
@Component({
  imports: [DcfHarnessSettingsPageComponent, DcfRendererComponent],
  template: `<ngx-decaf-harness-settings-page [bare]="true"
    ><ng-template><ngx-decaf-renderer [model]="drawn" /></ng-template
  ></ngx-decaf-harness-settings-page>`,
  providers: [DcfHarnessSettingsStateService],
})
class PageComponent {
  readonly state = inject(DcfHarnessSettingsStateService);
  protected readonly drawn = new (layout as unknown as new () => Model)();
}

let fixture: ComponentFixture<PageComponent>;
const all = <T extends HTMLElement = HTMLElement>(selector: string): T[] => [...document.querySelectorAll<T>(selector)];
const field = (name: string, index = 0): HTMLInputElement => all<HTMLInputElement>(`input[name="${name}"]`)[index]!;
const titles = (): string[] => all('[data-testid="settings-card-title"]').map((title) => title.textContent!.trim());
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
/** Lets what should not happen happen. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

async function open(type: typeof layout, cards: string[], on = true): Promise<void> {
  layout = type;
  fixture = TestBed.createComponent(PageComponent);
  fixture.componentInstance.state.on.set(on);
  fixture.componentInstance.state.switch.set({ busy: false, toggle: () => undefined });
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(titles()).toEqual(cards));
  await settle();
}
function leave(): void {
  fixture.destroy();
  document.body.replaceChildren();
}
async function type(input: HTMLInputElement, value: string): Promise<void> {
  input.value = value;
  for (const event of ["input", "change"]) input.dispatchEvent(new Event(event, { bubbles: true }));
  await settle();
}

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  stored = { reply: "stored", place: "here" };
  consoleError = vi.spyOn(console, "error");
  for (const kind of ["success", "error"] as const) vi.spyOn(getNgxToast(), kind).mockResolvedValue(undefined as never);
  TestBed.configureTestingModule({ providers: [provideTranslateService(), { provide: HARNESS_UI_API_BASE, useValue: "http://x" }] });
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
});
afterEach(() => {
  leave();
  expect(consoleError).not.toHaveBeenCalled();
  consoleError.mockRestore();
  vi.clearAllMocks();
});

const GENERAL = ["answer", "place", "list"];

describe("a settings section as complex as General", () => {
  it("draws each card once, in its tab, and saves once only what changed", async () => {
    await open(ContractGeneral, GENERAL);
    expect(all('[role="tabpanel"]').map((panel) => panel.querySelectorAll(".dcf-card").length)).toEqual([2, 1]);
    expect([field("reply").value, field("place").value]).toEqual(["stored", "here"]);
    await type(field("reply"), "typed");
    expect(save.mock.calls.map(([, values]) => values)).toEqual([{ reply: "typed" }]);
  });

  // Should be: once for each settings of the page, whatever the number of cards.
  it("QUIRK: reads the same settings once for each card of fields", async () => {
    await open(ContractGeneral, GENERAL);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("while the plugin is off draws every field disabled, asks nothing, and has the row of the plugin once, in the first card", async () => {
    await open(ContractGeneral, GENERAL, false);
    await type(field("reply"), "typed");
    expect([field("reply").disabled, field("place").disabled]).toEqual([true, true]);
    expect([load.mock.calls, save.mock.calls]).toEqual([[], []]);
    expect(all('[data-testid="settings-active"]').map((row) => row.closest("ngx-decaf-harness-settings-card"))).toEqual([
      all("ngx-decaf-harness-settings-card")[0],
    ]);
  });

  it("shows a save that failed once, over the tabs, and takes it away when Retry works", async () => {
    await open(ContractGeneral, GENERAL);
    save.mockRejectedValueOnce(new Error("no space"));
    await type(field("reply"), "typed");
    await until(() => expect(all('[role="alert"]')).toHaveLength(1));
    expect(all('[role="alert"]')[0]!.closest('[role="tabpanel"]')).toBeNull();
    all('[role="alert"] button')[0]!.click();
    await until(() => expect(all('[role="alert"]')).toEqual([]));
    expect(stored["reply"]).toBe("typed");
  });

  it("left and opened again, draws the same cards once, with what was saved, and reads as many times as the first", async () => {
    await open(ContractGeneral, GENERAL);
    const first = load.mock.calls.length;
    await type(field("reply"), "typed");
    leave();
    await open(ContractGeneral, GENERAL);
    expect(load.mock.calls).toHaveLength(first * 2);
    expect(all('input[name="reply"]')).toHaveLength(1);
    expect(field("reply").value).toBe("typed");
  });
});

describe("the same fields in two cards", () => {
  @uilayout("ngx-decaf-section", 1, 2, { gap: "medium" })
  @model()
  class ContractTwice extends HarnessLayoutModel {
    @uislot(DcfHarnessSettingsGroupComponent, { ...fieldsCard("one", "reply"), row: 1 }) override top!: string;
    @uislot(DcfHarnessSettingsGroupComponent, { ...fieldsCard("two", "reply"), row: 2 }) override main!: string;
  }

  // Should be: refused, or the same value in both.
  it("QUIRK: save once each, and the other card keeps the old value", async () => {
    await open(ContractTwice, ["one", "two"]);
    await type(field("reply", 0), "typed");
    expect(save).toHaveBeenCalledTimes(1);
    expect(field("reply", 1).value).toBe("stored");
  });
});

describe("a base with cards, as one the core would give", () => {
  it("lets a child change one prop of a card and keep the model, the handler and the title", async () => {
    @model()
    class ContractFieldsChild extends ContractCards {
      @uislot(DcfHarnessSettingsGroupComponent, { fields: ["place"], row: 1 }) override top!: string;
    }
    await open(ContractFieldsChild, ["first", "second"]);
    expect([all('input[name="reply"]').length, field("place").value]).toEqual([0, "here"]);
  });

  it("with its first card emptied, puts the row of the plugin in the next one", async () => {
    @model()
    class ContractEmptied extends ContractCards {
      @hidden() override top!: string;
    }
    await open(ContractEmptied, ["second"]);
    expect(all('[data-testid="settings-active"]')).toHaveLength(1);
    expect(load).not.toHaveBeenCalled();
  });
});

describe("a form model straight in a position", () => {
  @uilayout("ngx-decaf-section", 1)
  @model()
  class ContractBareForm extends HarnessLayoutModel {
    @uichild(ContractSettings.name, "ngx-decaf-crud-form") override main!: string;
  }

  // Should be: the card of fields of the core, `DcfHarnessSettingsGroupComponent`, with the title and the handler the plugin gives.
  it("QUIRK: has no card of the settings and has a button of a new record, and neither reads nor saves", async () => {
    await open(ContractBareForm, []);
    expect(all("ngx-decaf-harness-settings-card")).toEqual([]);
    expect(all('[data-testid="submit-btn"]')).toHaveLength(1);
    expect(field("reply").value).toBe(DEFAULTS.reply);
    await type(field("reply"), "typed");
    expect([load.mock.calls, save.mock.calls]).toEqual([[], []]);
  });
});
