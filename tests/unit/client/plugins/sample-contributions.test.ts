import "@angular/compiler";
import "reflect-metadata";
import {
  DecorationKeys,
  Metadata,
} from "@decaf-ts/decoration";
import { Model } from "@decaf-ts/decorator-validation";
import { UIKeys } from "@decaf-ts/ui-decorators";
import {
  PLUGIN_V1_SLOTS,
  pluginSlotRoot,
} from "../../../../src/client/app/plugins/slot-vocabulary";
import {
  SAMPLE_CONTRIBUTIONS,
  SAMPLE_UION_TRACE,
} from "../../../../src/client/app/plugins/sample-contributions";

const scope = globalThis as unknown as Record<string, unknown>;

function eventsOf(component: unknown): Record<string, () => unknown> {
  const key = Metadata.key(
    UIKeys.REFLECT,
    DecorationKeys.PROPERTIES,
    "message",
    UIKeys.EVENTS,
  );
  return (Metadata.get(component as object, key) ?? {}) as Record<
    string,
    () => unknown
  >;
}

describe("sample contribution set", () => {
  afterEach(() => {
    delete scope["document"];
    SAMPLE_UION_TRACE.clicks = 0;
  });

  it("covers every frozen v1 outlet with one sample", () => {
    const panels = SAMPLE_CONTRIBUTIONS.filter(
      (entry) => entry.contribution.kind === "panel",
    );
    const pages = SAMPLE_CONTRIBUTIONS.filter(
      (entry) => entry.contribution.kind === "page",
    );

    // `pages` is the one outlet served by a page contribution, not a panel.
    expect(panels).toHaveLength(PLUGIN_V1_SLOTS.length - 1);
    expect(pages).toHaveLength(1);

    const slots = panels.map((entry) => {
      const slot = (entry.contribution as { slot: string }).slot;
      return pluginSlotRoot(slot);
    });
    expect(slots).not.toContain(undefined);
    expect(new Set([...slots, "pages"])).toEqual(new Set(PLUGIN_V1_SLOTS));

    const page = pages[0].contribution as { path: string; id: string };
    expect(page.id).toBe("sample-page");
    expect(page.path).toBe("/plugin-demo/sample-page");
  });

  it("maps every sample to its decorated model constructor", () => {
    for (const { component } of SAMPLE_CONTRIBUTIONS) {
      expect(typeof component).toBe("function");
      expect(component.prototype).toBeInstanceOf(Model);
    }
  });

  it("wires the message field through the @uion('handleClick') decorator", () => {
    const styleElement = {
      setAttribute: jest.fn(),
    };
    scope["document"] = { documentElement: styleElement };
    SAMPLE_UION_TRACE.clicks = 0;

    for (const { component } of SAMPLE_CONTRIBUTIONS) {
      const events = eventsOf(component);
      expect(typeof events["handleClick"]).toBe("function");

      // DecafComponent.parseEvents invokes the factory to obtain the handler.
      const handler = events["handleClick"]();
      expect(typeof handler).toBe("function");
      (handler as () => void)();
    }

    expect(SAMPLE_UION_TRACE.clicks).toBe(SAMPLE_CONTRIBUTIONS.length);
    expect(styleElement.setAttribute).toHaveBeenLastCalledWith(
      "data-harness-uion-clicks",
      String(SAMPLE_CONTRIBUTIONS.length),
    );
  });

  it("traces each click independently", () => {
    const styleElement = { setAttribute: jest.fn() };
    scope["document"] = { documentElement: styleElement };
    SAMPLE_UION_TRACE.clicks = 0;

    const events = eventsOf(SAMPLE_CONTRIBUTIONS[0].component);
    const handler = events["handleClick"]() as () => void;

    handler();
    handler();

    expect(SAMPLE_UION_TRACE.clicks).toBe(2);
    expect(styleElement.setAttribute).toHaveBeenLastCalledWith(
      "data-harness-uion-clicks",
      "2",
    );
  });
});
