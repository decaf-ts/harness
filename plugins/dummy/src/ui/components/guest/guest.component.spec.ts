import { Component, EnvironmentInjector, InjectionToken, createEnvironmentInjector, inject, type Type } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { registerPanelSlots, registerPluginPanels } from "@decaf-ts/harness-core/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DUMMY_SLOTS } from "../../slots";
import { DcfHarnessDummyGuestComponent } from "./guest.component";

const OWNER = new InjectionToken<string>("owner");

@Component({ template: `<p id="card">{{ owner }}</p>` })
class OtherCardComponent {
  protected readonly owner = inject(OWNER);
}

/** What another plugin writes: this page does not know it. */
const load = vi.fn<() => Promise<Type<unknown>>>();
@panel({ id: "other.card", pluginId: "other", slot: "settings.dummy.card", component: "OtherCard" })
class OtherCard {
  static readonly components = { OtherCard: () => load() };
}

let fixture: ComponentFixture<DcfHarnessDummyGuestComponent>;
let root: HTMLElement;
let removeSlots: () => void;

beforeEach(() => {
  load.mockReset().mockResolvedValue(OtherCardComponent);
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  removeSlots = registerPanelSlots(DUMMY_SLOTS);
  fixture = TestBed.createComponent(DcfHarnessDummyGuestComponent);
  root = fixture.nativeElement as HTMLElement;
  fixture.detectChanges();
});

afterEach(() => {
  fixture.destroy();
  removeSlots();
});

const injector = () => createEnvironmentInjector([{ provide: OWNER, useValue: "other" }], TestBed.inject(EnvironmentInjector));
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  });

it("draws the card of another plugin in the injector of that plugin, and nothing without one or while it is off", async () => {
  expect(root.childElementCount).toBe(0);
  const removeOff = registerPluginPanels([OtherCard], null);
  fixture.detectChanges();
  expect(root.childElementCount).toBe(0);
  removeOff();
  const removeOn = registerPluginPanels([OtherCard], injector());
  await until(() => expect(root.querySelector("#card")?.textContent).toBe("other"));
  removeOn();
  fixture.detectChanges();
  expect(root.childElementCount).toBe(0);
});

it("draws the cards of several plugins by their order", async () => {
  @Component({ selector: "test-last", template: `<p class="ordered">last</p>` })
  class LastComponent {}
  @Component({ selector: "test-first", template: `<p class="ordered">first</p>` })
  class FirstComponent {}
  @panel({ id: "last.card", pluginId: "last", slot: "settings.dummy.card", component: "Last", order: 5 })
  class LastCard {
    static readonly components = { Last: async () => LastComponent };
  }
  @panel({ id: "first.card", pluginId: "first", slot: "settings.dummy.card", component: "First", order: -1 })
  class FirstCard {
    static readonly components = { First: async () => FirstComponent };
  }
  const removals = [LastCard, FirstCard].map((card) => registerPluginPanels([card], injector()));
  await until(() => expect([...root.querySelectorAll(".ordered")].map((card) => card.textContent)).toEqual(["first", "last"]));
  for (const remove of removals) remove();
});

it("says that a card did not load, and asks for it again", async () => {
  load.mockRejectedValueOnce(new Error("offline"));
  @panel({ id: "late.card", pluginId: "other", slot: "settings.dummy.card", component: "LateCard" })
  class LateCard {
    static readonly components = { LateCard: () => load() };
  }
  const remove = registerPluginPanels([LateCard], injector());
  await until(() => expect(root.querySelector('[data-testid="settings-card-error"]')).not.toBeNull());
  root.querySelector<HTMLElement>('[data-testid="settings-card-retry"] button')!.click();
  await until(() => expect(root.querySelector("#card")).not.toBeNull());
  remove();
});
