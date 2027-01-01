import { TestBed } from "@angular/core/testing";
import { Router, UrlTree, provideRouter } from "@angular/router";
import { setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessNoticesService,
} from "@decaf-ts/harness-core/ui/shell";
import { applyPluginStatuses } from "@decaf-ts/harness-core/ui/shell";
import { afterEach, describe, expect, it } from "vitest";
import { PLUGIN_PATHS } from "../app.config";
import { promptStudioGuard } from "./prompt-studio.guard";

describe("prompt studio guard", () => {
  afterEach(() => setActivePlugins(null));

  function configure(enabled: boolean, ready: Promise<void> = Promise.resolve()): void {
    applyPluginStatuses([
      { id: "prompt-studio", name: "@decaf-ts/harness-prompt-studio", enabled },
      { id: "board", name: "@decaf-ts/harness-board", enabled: true },
    ] as never);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DcfHarnessNoticesService, useValue: { ready } },
      ],
    });
  }

  function run(): Promise<true | UrlTree> {
    return TestBed.runInInjectionContext(() =>
      promptStudioGuard({} as never, {} as never)
    ) as Promise<true | UrlTree>;
  }

  it("leads to Home while the plugin is off, once the first plugin list arrives [C71]", async () => {
    let resolveReady: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => (resolveReady = resolve));
    configure(false, ready);
    const pending = run();
    let settled = false;
    void pending.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    resolveReady();
    const guarded = await pending;
    expect(TestBed.inject(Router).serializeUrl(guarded as UrlTree)).toBe("/home");
  });

  it("opens the page while the plugin is on and its path names the plugin [C71] [C72]", async () => {
    configure(true);
    const guard = await run();
    expect(guard).toBe(true);
    expect(PLUGIN_PATHS["studio/prompts"]).toBe("prompt-studio");
  });

  it("maps studio/prompts to the prompt-studio plugin [C72]", () => {
    expect(PLUGIN_PATHS["studio/prompts"]).toBe("prompt-studio");
    expect(PLUGIN_PATHS["orchestration"]).toBe("board");
  });
});
