/**
 * @module harness-core/ui/components/plugin-host/plugin-host.component.spec
 * @summary A component of a plugin placed by hand on the body of a page (`@uislot(Component)`): drawn with the
 * injector of its plugin while the plugin is on, not drawn while it is off, and drawn again with the new injector
 * when the plugin turns on with the page open. A component of no plugin is drawn with the injector of the page.
 */
import { Component, EnvironmentInjector, InjectionToken, inject, input } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { DcfRendererComponent, Dynamic, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HarnessPageModel, uislot } from "../../slots/layout-model";
import { setActivePlugins } from "../../plugin/plugin-activity";
import { HarnessPlugin } from "../../plugin/plugin";
import { provideHarnessPlugins } from "../../plugin/provide";

const NOTE = new InjectionToken<string>("NOTE");
const PAGE_VALUE = new InjectionToken<string>("PAGE_VALUE");
let made = 0;

@Dynamic()
@Component({ selector: "ngx-decaf-probe-labeled", standalone: true, template: "[{{ label() }}] {{ note }}" })
class ProbeLabeledComponent {
  readonly label = input("none");
  readonly note = inject(NOTE);
}

@Dynamic()
@Component({ selector: "ngx-decaf-probe-page", standalone: true, template: "page {{ value }}" })
class ProbePageComponent {
  readonly value = inject(PAGE_VALUE);
}

class ProbePlugin extends HarnessPlugin {
  readonly id = "probe";
  override readonly components = ["ngx-decaf-probe-labeled"];
  override readonly providers = [{ provide: NOTE, useFactory: () => `ready-${++made}` }];
}

@uilayout("ngx-decaf-section", 1)
@model()
class ProbePage extends HarnessPageModel {
  constructor(args: ModelArg<ProbePage> = {}) {
    super(args);
  }

  @uislot(ProbeLabeledComponent, { label: "given", ignored: "x" })
  override main!: string;
}

@uilayout("ngx-decaf-section", 1)
@model()
class PlainPage extends HarnessPageModel {
  constructor(args: ModelArg<PlainPage> = {}) {
    super(args);
  }

  @uislot(ProbePageComponent)
  override main!: string;
}

let fixture: ComponentFixture<DcfRendererComponent> | undefined;

async function draw(page: Model): Promise<void> {
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", page);
  for (let turn = 0; turn < 8; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

const text = (selector: string): string | null =>
  document.querySelector<HTMLElement>(selector)?.textContent?.trim() ?? null;

describe("DcfHarnessPluginHostComponent", () => {
  beforeEach(() => {
    made = 0;
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: PAGE_VALUE, useValue: "of the app" },
        provideHarnessPlugins([new ProbePlugin()], true),
      ],
    });
    NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  });

  afterEach(() => {
    fixture?.destroy();
    fixture = undefined;
    document.body.replaceChildren();
    setActivePlugins(null);
    TestBed.resetTestingModule();
  });

  it("draws the component with the injector of its plugin while it is on, nothing while it is off, and it again with the new injector", async () => {
    setActivePlugins(["probe"]);
    TestBed.tick();
    await draw(new ProbePage());
    expect(text("ngx-decaf-probe-labeled")).toBe("[given] ready-1");

    setActivePlugins([]);
    TestBed.tick();
    for (let turn = 0; turn < 4; turn += 1) {
      fixture!.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    expect(document.querySelector("ngx-decaf-probe-labeled")).toBeNull();

    setActivePlugins(["probe"]);
    TestBed.tick();
    for (let turn = 0; turn < 4; turn += 1) {
      fixture!.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    expect(document.querySelector("ngx-decaf-probe-labeled")).not.toBeNull();
    expect(text("ngx-decaf-probe-labeled")).toBe("[given] ready-2");
  });

  it("creates the component with the injector of the page when no plugin declares it", async () => {
    await draw(new PlainPage());
    expect(text("ngx-decaf-probe-page")).toBe("page of the app");
  });
});
