import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import {
  ElementRef,
  isSignal,
  signal,
  type WritableSignal,
} from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { TranslateModule } from "@ngx-translate/core";
import { GENUI_LIMITS } from "../../../shared/genui/runtime/limits";
import { GenuiBlockState } from "../../helpers/render-context";
import { repairSchedule } from "../../../shared/genui/schedule-data";
import type { GenuiNode } from "../../helpers/types/node";
import { DcfHarnessGenUiBlockComponent } from '@decaf-ts/harness-genui/ui';
import { DcfHarnessGenUiScheduleComponent } from "./schedule.component";
import { genuiScheduleTheme } from "./theme";

function state(): GenuiBlockState {
  const value = new GenuiBlockState();
  value.configure(
    { items: [] },
    { sessionId: "s", blockId: "b", specId: "1" },
    new Set()
  );
  return value;
}

function mount(
  raw: Record<string, unknown>,
  blockState = state()
): ComponentFixture<DcfHarnessGenUiScheduleComponent> {
  const node = repairSchedule(raw) as GenuiNode;
  expect(node).not.toBeNull();
  const fixture = TestBed.createComponent(DcfHarnessGenUiScheduleComponent);
  fixture.componentRef.setInput("node", node);
  fixture.componentRef.setInput("state", blockState);
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function mountRaw(
  raw: Record<string, unknown>,
  blockState = state()
): ComponentFixture<DcfHarnessGenUiScheduleComponent> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiScheduleComponent);
  fixture.componentRef.setInput("node", raw as unknown as GenuiNode);
  fixture.componentRef.setInput("state", blockState);
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function root(fixture: ComponentFixture<DcfHarnessGenUiScheduleComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function cssVar(element: Element | null, name: string): string {
  return (element as HTMLElement | null)?.style.getPropertyValue(name) ?? "";
}

let mediaDark: WritableSignal<boolean>;

/** Media-service stub: records the dark signal and toggles the class on the host. */
function mediaProvider(): { provide: unknown; useValue: unknown } {
  mediaDark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: mediaDark,
      toggleClass: (
        host: ElementRef<HTMLElement>,
        name: string,
        enabled: boolean
      ) => host.nativeElement.classList.toggle(name, enabled),
    },
  };
}

function hasSlot(element: Element | null, slot: string): boolean {
  const tokens = slot.split(" ").filter(Boolean);
  return element !== null && tokens.every((token) => element.classList.contains(token));
}

function eventHost(
  fixture: ComponentFixture<DcfHarnessGenUiScheduleComponent>,
  label: string
): HTMLElement {
  const hosts = Array.from(
    root(fixture).querySelectorAll<HTMLElement>("[data-genui-schedule-event]")
  );
  const match = hosts.find(
    (host) => host.querySelector("button")?.getAttribute("aria-label") === label
  );
  expect(match, `event ${label}`).toBeDefined();
  return match!;
}function expectSlotRendered(
  fixture: ComponentFixture<DcfHarnessGenUiScheduleComponent>,
  slot: string,
  label: string
): void {
  const tokens = slot.split(" ").filter(Boolean);
  const match = Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll("*")
  ).find((node) => tokens.every((token) => node.classList.contains(token)));
  expect(match, `slot ${label} (${slot}) is not rendered`).not.toBeUndefined();
}

const WEEK_SPEC = {
  type: "schedule",
  title: "Class timetable",
  axis: { start: "08:00", end: "12:00" },
  rows: [
    {
      group: "Monday",
      items: [
        {
          label: "Lab",
          start: "09:00",
          end: "10:00",
          hint: "Room 204",
          tone: "accent",
          action: "open-lab",
        },
        { label: "Overlap", start: "09:30", end: "10:30" },
      ],
    },
    { group: "Tuesday", items: [] },
    {
      label: "Standalone",
      start: "08:00",
      end: "08:30",
      action: "open-standalone",
    },
  ],
};

describe("DcfHarnessGenUiScheduleComponent", () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessGenUiScheduleComponent, TranslateModule.forRoot()],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        mediaProvider(),
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("renders a week board with axis/row headings and per-event geometry", () => {
    const fixture = mount(WEEK_SPEC);
    const figure = root(fixture).querySelector("[data-genui-schedule]");
    expect(figure).not.toBeNull();
    expect(figure?.getAttribute("data-view")).toBe("week");
    expect(
      root(fixture).querySelector('[data-slot="schedule-title"]')?.textContent?.trim()
    ).toBe("Class timetable");

    const headings = Array.from(
      root(fixture).querySelectorAll('[data-slot="schedule-heading"]')
    ).map((node) => node.textContent?.trim());
    expect(headings).toEqual(
      expect.arrayContaining(["Time", "Monday", "Tuesday"])
    );
    const ticks = Array.from(
      root(fixture).querySelectorAll('[data-slot="schedule-tick"]')
    ).map((node) => node.textContent?.trim());
    expect(ticks).toContain("08:00");
    expect(ticks).toContain("12:00");

    const lab = eventHost(fixture, "Lab, Monday, 09:00–10:00");
    // 09:00 is 25% into the 08:00-12:00 axis; a one-hour event is 25% long.
    expect(cssVar(lab, "--start")).toBe("25%");
    expect(cssVar(lab, "--length")).toBe("25%");
    expect(cssVar(lab, "--track")).toBe("0");
    expect(cssVar(lab, "--track-width")).toBe("50%");
    expect(lab.getAttribute("data-tone")).toBe("accent");

    const second = eventHost(fixture, "Overlap, Monday, 09:30–10:30");
    expect(cssVar(second, "--track")).toBe("1");
    expect(cssVar(second, "--track-start")).toBe("50%");

    const standalone = eventHost(fixture, "Standalone, 08:00–08:30");
    expect(cssVar(standalone, "--start")).toBe("0%");
    expect(cssVar(standalone, "--length")).toBe("12.5%");
    expect(
      standalone.querySelector(".dcf-genui-schedule-time-only")
    ).not.toBeNull();
    expect(lab.querySelector(".dcf-genui-schedule-time-only")).toBeNull();
    expect(lab.querySelector(".dcf-genui-schedule-time")).not.toBeNull();
  });

  it("renders a timeline view against a single shared clock lane", () => {
    const fixture = mount({ ...WEEK_SPEC, view: "timeline" });
    expect(
      root(fixture)
        .querySelector("[data-genui-schedule]")
        ?.getAttribute("data-view")
    ).toBe("timeline");
    expect(
      root(fixture).querySelector("[data-genui-schedule-event] button")
    ).not.toBeNull();
  });

  it("fires the schedule action payload with group provenance", () => {
    const blockState = state();
    const fired: Array<{ name: string; payload: Record<string, unknown> }> = [];
    blockState.onAction = (name, payload) => fired.push({ name, payload });
    const fixture = mount(WEEK_SPEC, blockState);

    eventHost(fixture, "Lab, Monday, 09:00–10:00").click();
    fixture.detectChanges();

    expect(fired).toEqual([
      {
        name: "open-lab",
        payload: {
          type: "schedule",
          label: "Lab",
          start: "09:00",
          end: "10:00",
          group: "Monday",
        },
      },
    ]);

    eventHost(fixture, "Standalone, 08:00–08:30").click();
    fixture.detectChanges();
    expect(fired[1]).toEqual({
      name: "open-standalone",
      payload: {
        type: "schedule",
        label: "Standalone",
        start: "08:00",
        end: "08:30",
      },
    });
    expect(root(fixture).querySelector('[role="tooltip"]')).toBeNull();
  });

  it("opens a tooltip for an actionless event instead of firing", () => {
    const blockState = state();
    const onAction = vi.fn();
    blockState.onAction = onAction;
    const fixture = mount(WEEK_SPEC, blockState);

    const overlapHost = eventHost(fixture, "Overlap, Monday, 09:30–10:30");
    const overlap = overlapHost.querySelector("button") as HTMLButtonElement;
    expect(overlap.getAttribute("aria-expanded")).toBe("false");
    overlapHost.click();
    fixture.detectChanges();

    expect(onAction).not.toHaveBeenCalled();
    const tooltip = root(fixture).querySelector('[role="tooltip"]');
    expect(tooltip).not.toBeNull();
    expect(tooltip?.textContent).toContain("Overlap");
    expect(tooltip?.textContent).toContain("09:30–10:30");
    expect(overlap.getAttribute("aria-expanded")).toBe("true");

    overlapHost.click();
    fixture.detectChanges();
    expect(root(fixture).querySelector('[role="tooltip"]')).toBeNull();
  });

  it("emits --event-color only for an allowlisted model colour", () => {
    const invalid = mountRaw({
      type: "schedule",
      axis: { start: "08:00", end: "12:00" },
      rows: [
        {
          label: "Unsafe",
          start: "09:00",
          end: "10:00",
          color: "expression(alert(1))",
        },
      ],
    });
    const unsafeEvent = root(invalid).querySelector(
      "[data-genui-schedule-event]"
    ) as HTMLElement;
    expect(unsafeEvent).not.toBeNull();
    expect(cssVar(unsafeEvent, "--event-color")).toBe("");

    const valid = mountRaw({
      type: "schedule",
      axis: { start: "08:00", end: "12:00" },
      rows: [{ label: "Safe", start: "09:00", end: "10:00", color: "#fb923c" }],
    });
    const safeEvent = root(valid).querySelector(
      "[data-genui-schedule-event]"
    ) as HTMLElement;
    expect(cssVar(safeEvent, "--event-color")).toBe("#fb923c");
  });

  it("falls back to the default accent tone for invalid-but-shaped event colours", () => {
    // The default accent tone paints the leading rule and the tint from the
    // palette tokens in both palettes; no literal colour is involved.
    expect(genuiScheduleTheme.tones.accent).toContain(
      "border-s-secondary-light-500"
    );
    expect(genuiScheduleTheme.tones.accent).toContain(
      "bg-secondary-light-500/10"
    );
    expect(genuiScheduleTheme.tones.accent).toContain(
      "dark:border-s-secondary-light-400"
    );
    const invalid = [
      "#abcde",
      "#abcdefa",
      "rgba(1,2,3)",
      "rgb(foo)",
      "hsl(foo)",
      "var(--dcf-x, #abcde)",
      "rgba(0;background:url(https://evil.example/leak.gif)",
      "rgba(0;background-image:evil)",
      "hsl(0;background:red",
    ];
    for (const color of invalid) {
      const fixture = mountRaw({
        type: "schedule",
        axis: { start: "08:00", end: "12:00" },
        rows: [{ label: "Unsafe", start: "09:00", end: "10:00", color }],
      });
      const host = root(fixture).querySelector(
        "[data-genui-schedule-event]"
      ) as HTMLElement;
      const event = host.querySelector("button") as HTMLButtonElement;
      expect(host).not.toBeNull();
      expect(cssVar(host, "--event-color")).toBe("");
      expect(host.getAttribute("data-tone")).toBeNull();
      expect(hasSlot(event, genuiScheduleTheme.event)).toBe(true);
      expect(hasSlot(event, genuiScheduleTheme.tones.accent)).toBe(true);
      expect(event.className).not.toContain("[background:");
      expect(event.textContent).toContain("09:00–10:00");
      expect(event.getAttribute("aria-label")).toContain("Unsafe");
    }
  });

  it("caps rendered rows and group items at the renderer limits", () => {
    const events = Array.from(
      { length: GENUI_LIMITS.maxScheduleRows + 5 },
      (_, index) => ({
        label: `Event ${index}`,
        start: "09:00",
        end: "09:30",
      })
    );
    const rowsFixture = mountRaw({
      type: "schedule",
      axis: { start: "08:00", end: "12:00" },
      rows: events,
    });
    expect(
      root(rowsFixture).querySelectorAll('[data-slot="schedule-row"]')
    ).toHaveLength(GENUI_LIMITS.maxScheduleRows);
    expect(
      root(rowsFixture).querySelectorAll("[data-genui-schedule-event]")
    ).toHaveLength(GENUI_LIMITS.maxScheduleRows);

    const items = Array.from(
      { length: GENUI_LIMITS.maxScheduleItemsPerGroup + 5 },
      (_, index) => ({
        label: `Item ${index}`,
        start: "09:00",
        end: "09:30",
      })
    );
    const groupFixture = mountRaw({
      type: "schedule",
      axis: { start: "08:00", end: "12:00" },
      rows: [{ group: "Oversized", items }],
    });
    expect(
      root(groupFixture).querySelectorAll("[data-genui-schedule-event]")
    ).toHaveLength(GENUI_LIMITS.maxScheduleItemsPerGroup);
  });

  it("renders the empty state when there are no rows", () => {
    const fixture = mount({
      type: "schedule",
      axis: { start: "08:00", end: "12:00" },
      rows: [],
    });
    expect(
      root(fixture).querySelector('[data-slot="schedule-empty"]')?.textContent
    ).toContain("No events scheduled");
    expect(
      root(fixture).querySelector("[data-genui-schedule-event]")
    ).toBeNull();
  });

  it("renders every theme slot through the DOM", () => {
    const fixture = mount(WEEK_SPEC);
    for (const slot of [
      "root",
      "title",
      "shell",
      "viewport",
      "board",
      "axis",
      "ruler",
      "tick",
      "guide",
      "row",
      "heading",
      "track",
      "event",
    ] as const) {
      expectSlotRendered(fixture, genuiScheduleTheme[slot], slot);
    }

    eventHost(fixture, "Overlap, Monday, 09:30–10:30").click();
    fixture.detectChanges();
    expectSlotRendered(fixture, genuiScheduleTheme.tooltip, "tooltip");

    const empty = mount({
      type: "schedule",
      axis: { start: "08:00", end: "12:00" },
      rows: [],
    });
    expectSlotRendered(empty, genuiScheduleTheme.empty, "empty");
  });

  it("exposes the IDecafComponent surface and follows the media service dark palette", () => {
    const fixture = mount(WEEK_SPEC);
    const component = fixture.componentInstance;
    for (const name of [
      "className",
      "uid",
      "locale",
      "refreshing",
      "enableDarkMode",
    ] as const) {
      expect(isSignal(component[name]), name).toBe(true);
    }
    expect(isSignal(component.elementClass)).toBe(true);
    expect(component.uid()).toMatch(/^dcf-genui-schedule-/);

    const figure = root(fixture).querySelector("figure") as HTMLElement;
    expect(hasSlot(figure, genuiScheduleTheme.root)).toBe(true);
    expect(figure.classList.contains("caller-class")).toBe(false);
    fixture.componentRef.setInput("className", "caller-class");
    fixture.detectChanges();
    expect(figure.classList.contains("caller-class")).toBe(true);

    const host = root(fixture);
    expect(host.classList.contains("dcf-palette-dark")).toBe(false);
    mediaDark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains("dcf-palette-dark")).toBe(true);
    fixture.componentRef.setInput("enableDarkMode", false);
    fixture.detectChanges();
    expect(host.classList.contains("dcf-palette-dark")).toBe(false);
  });

  it("dispatches through DcfHarnessGenUiBlockComponent without the fallback text", () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfHarnessGenUiBlockComponent, TranslateModule.forRoot()],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        mediaProvider(),
      ],
    });
    const fixture = TestBed.createComponent(DcfHarnessGenUiBlockComponent);
    fixture.componentRef.setInput("spec", {
      items: [repairSchedule(WEEK_SPEC)],
    });
    fixture.componentRef.setInput("context", {
      sessionId: "s",
      blockId: "b",
      specId: "1",
    });
    fixture.componentRef.setInput("persist", false);
    fixture.detectChanges();
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector("[data-genui-schedule]")).not.toBeNull();
    expect(element.textContent).not.toContain("Unsupported component");
  });
});
