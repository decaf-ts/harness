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
import { GENUI_LIMITS } from "../../../../../plugins/gen-ui/src/shared/genui/runtime/limits";
import { GenuiBlockState } from "../../../../../plugins/gen-ui/src/ui/helpers/render-context";
import { repairSchedule } from "../../../../../plugins/gen-ui/src/shared/genui/schedule-data";
import type { GenuiNode } from "../../../../../plugins/gen-ui/src/ui/helpers/types";
import { GenuiGanttComponent } from "./genui-gantt.component";
import { genuiGanttTheme } from "./theme";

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
): ComponentFixture<GenuiGanttComponent> {
  const node = repairSchedule(raw) as GenuiNode;
  expect(node).not.toBeNull();
  const fixture = TestBed.createComponent(GenuiGanttComponent);
  fixture.componentRef.setInput("node", node);
  fixture.componentRef.setInput("state", blockState);
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function mountRaw(
  raw: Record<string, unknown>,
  blockState = state()
): ComponentFixture<GenuiGanttComponent> {
  const fixture = TestBed.createComponent(GenuiGanttComponent);
  fixture.componentRef.setInput("node", raw as unknown as GenuiNode);
  fixture.componentRef.setInput("state", blockState);
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function root(fixture: ComponentFixture<GenuiGanttComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function texts(
  fixture: ComponentFixture<GenuiGanttComponent>,
  selector: string
): string[] {
  return Array.from(root(fixture).querySelectorAll(selector))
    .map((node) => node.textContent?.trim() ?? "")
    .filter((value) => value !== "");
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
  return (
    element !== null &&
    tokens.every((token) => element.classList.contains(token))
  );
}

function barHost(
  fixture: ComponentFixture<GenuiGanttComponent>,
  label: string
): HTMLElement {
  const hosts = Array.from(
    root(fixture).querySelectorAll<HTMLElement>("[data-genui-gantt-bar]")
  );
  const match = hosts.find((host) =>
    host.querySelector("button")?.getAttribute("aria-label")?.startsWith(label)
  );
  expect(match, `bar ${label}`).toBeDefined();
  return match!;
}

function toggleHost(
  fixture: ComponentFixture<GenuiGanttComponent>
): HTMLElement {
  return root(fixture).querySelector(
    "[data-genui-gantt-group-toggle]"
  ) as HTMLElement;
}

function expectSlotRendered(
  fixture: ComponentFixture<GenuiGanttComponent>,
  slot: string,
  label: string
): void {
  const tokens = slot.split(" ").filter(Boolean);
  const match = Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll("*")
  ).find((node) => tokens.every((token) => node.classList.contains(token)));
  expect(match, `slot ${label} (${slot}) is not rendered`).not.toBeUndefined();
}

const CLOCK_SPEC = {
  type: "gantt",
  title: "Morning run",
  axis: { start: "08:00", end: "12:00" },
  now: "10:00",
  nowLabel: "Now-ish",
  rows: [
    {
      label: "Build",
      start: "08:30",
      end: "10:30",
      progress: 50,
      action: "open-build",
    },
  ],
};

const DATE_SPEC = {
  type: "gantt",
  title: "Roadmap",
  axis: { start: "2026-11-01", end: "2026-11-08" },
  rows: [
    {
      group: "Core",
      items: [
        {
          label: "API freeze",
          start: "2026-11-01",
          end: "2026-11-02",
          progress: 100,
          tone: "success",
        },
        {
          label: "QA pass",
          start: "2026-11-03",
          end: "2026-11-04",
          progress: 55,
        },
        {
          label: "GA launch",
          start: "2026-11-06",
          end: "2026-11-06",
          milestone: true,
        },
      ],
    },
    { label: "Standalone", start: "2026-11-05", end: "2026-11-05" },
  ],
};

describe("GenuiGanttComponent", () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [GenuiGanttComponent, TranslateModule.forRoot()],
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

  it("renders a clock axis with ticks, bars and the now marker", () => {
    const fixture = mount(CLOCK_SPEC);
    expect(root(fixture).querySelector("[data-genui-gantt]")).not.toBeNull();
    expect(texts(fixture, '[data-slot="gantt-tick"]')).toEqual(
      expect.arrayContaining(["08:00", "09:00", "10:00", "11:00", "12:00"])
    );

    const bar = root(fixture).querySelector(
      "[data-genui-gantt-bar]"
    ) as HTMLElement;
    expect(bar).not.toBeNull();
    expect(cssVar(bar, "--start")).toBe("12.5%");
    expect(root(fixture).querySelector('[data-slot="gantt-now-dot"]')).not.toBeNull();
    expect(
      root(fixture).querySelector('[data-slot="gantt-now-line"]')
    ).not.toBeNull();
    expect(
      root(fixture).querySelector('[data-slot="summary-now"]')?.textContent
    ).toContain("Now-ish");
    expect(
      root(fixture).querySelector('[data-slot="summary-now"]')?.textContent
    ).toContain("10:00");
  });

  it("renders a date axis with one inclusive day column per day", () => {
    const fixture = mount(DATE_SPEC);
    const columns = Array.from(
      root(fixture).querySelectorAll('[data-slot="gantt-day-label"]')
    ) as HTMLElement[];
    expect(columns).toHaveLength(8);
    expect(columns[0]?.textContent?.trim()).toBe("11/01");
    expect(columns[7]?.textContent?.trim()).toBe("11/08");
    expect(cssVar(columns[0], "--width")).toBe("12.5%");
    // 2026-11-01 is a Sunday, so the first column is a weekend band.
    expect(columns[0]?.getAttribute("data-weekend")).toBe("");
    expect(
      root(fixture).querySelectorAll('[data-slot="gantt-weekend"]').length
    ).toBeGreaterThan(0);
  });

  it("renders a datetime axis", () => {
    const fixture = mount({
      type: "gantt",
      title: "Deploy window",
      axis: { start: "2026-11-03 22:00", end: "2026-11-04 02:00" },
      rows: [
        {
          label: "Cutover",
          start: "2026-11-03 22:30",
          end: "2026-11-04 01:00",
        },
      ],
    });
    expect(root(fixture).querySelector('[data-slot="gantt-day-label"]')).toBeNull();
    expect(texts(fixture, '[data-slot="gantt-tick"]').length).toBeGreaterThan(1);
    expect(
      (
        root(fixture).querySelector('[data-slot="gantt-board"]') as HTMLElement
      ).style.getPropertyValue("--gantt-tick-step")
    ).toBe("5.5em");
    expect(texts(fixture, ".dcf-genui-gantt-time")[0]).toContain("22:30");
  });

  it("renders a milestone diamond and progress fill/tag", () => {
    const fixture = mount(DATE_SPEC);
    expect(root(fixture).querySelector('[data-slot="gantt-diamond"]')).not.toBeNull();
    const milestone = root(fixture).querySelector(
      "[data-genui-gantt-milestone]"
    ) as HTMLElement;
    expect(
      milestone.querySelector("button")?.getAttribute("aria-label")
    ).toContain("GA launch");

    const apiFreeze = barHost(fixture, "API freeze");
    expect(apiFreeze.getAttribute("data-has-progress")).toBe("");
    expect(apiFreeze.querySelector('[data-slot="gantt-bar-progress"]')).toBeNull();
    expect(apiFreeze.textContent).toContain("✓");

    const qaPass = barHost(fixture, "QA pass");
    expect(qaPass.getAttribute("data-partial-progress")).toBe("");
    expect(qaPass.querySelector('[data-slot="gantt-bar-progress"]')).not.toBeNull();
    expect(cssVar(qaPass, "--progress")).toBe("55%");
    expect(qaPass.textContent).toContain("55%");
  });

  it("keeps the group toggle host full-width and the focus-visible hooks on bar and milestone buttons", () => {
    const fixture = mount(DATE_SPEC);
    const toggle = toggleHost(fixture);
    expect(toggle.classList.contains("w-full")).toBe(true);
    expect(toggle.className).toContain("[&>div]:w-full");
    expect(toggle.querySelector("button")?.className).toContain("w-full");

    const barButton = barHost(fixture, "API freeze").querySelector(
      "button"
    ) as HTMLElement;
    expect(hasSlot(barButton, genuiGanttTheme.bar)).toBe(true);
    expect(barButton.classList.contains("group")).toBe(true);
    expect(barButton.className).toContain("focus-visible:outline-2");

    const milestoneButton = root(fixture).querySelector(
      "[data-genui-gantt-milestone] button"
    ) as HTMLElement;
    expect(hasSlot(milestoneButton, genuiGanttTheme.milestone)).toBe(true);
    expect(milestoneButton.classList.contains("group")).toBe(true);
    expect(milestoneButton.className).toContain("focus-visible:outline-2");

    const partialBody = barHost(fixture, "QA pass").querySelector(
      '[data-slot="gantt-bar-body"]'
    ) as HTMLElement;
    expect(hasSlot(partialBody, genuiGanttTheme.barBodyPartial)).toBe(true);
    expect(partialBody.className).toContain("group-hover:brightness-100!");

    const fullBody = barHost(fixture, "API freeze").querySelector(
      '[data-slot="gantt-bar-body"]'
    ) as HTMLElement;
    expect(hasSlot(fullBody, genuiGanttTheme.barBodyPartial)).toBe(false);
  });

  it("keeps the default white ink fallback for safe non-hex model colours", () => {
    for (const color of ["rgb(0, 0, 0)", "var(--dcf-color-secondary)"]) {
      const fixture = mountRaw({
        type: "gantt",
        axis: { start: "2026-11-01", end: "2026-11-08" },
        rows: [{ label: "Ink", start: "2026-11-02", end: "2026-11-03", color }],
      });
      const host = root(fixture).querySelector(
        "[data-genui-gantt-bar]"
      ) as HTMLElement;
      expect(cssVar(host, "--event-color")).toBe(color);
      expect(cssVar(host, "--bar-ink")).toBe("");
      const body = host.querySelector(
        '[data-slot="gantt-bar-body"]'
      ) as HTMLElement;
      expect(hasSlot(body, genuiGanttTheme.barBodyCustom)).toBe(true);
      expect(body.className).toContain(
        "text-[color:var(--bar-ink,var(--dcf-color-contrast-white))]"
      );
    }
  });

  it("collapses a group and reveals a summary bracket", () => {
    const fixture = mount({
      type: "gantt",
      axis: { start: "2026-11-01", end: "2026-11-08" },
      rows: [
        {
          group: "Solo",
          items: [
            { label: "Only task", start: "2026-11-02", end: "2026-11-03" },
          ],
        },
      ],
    });
    expect(
      root(fixture).querySelector('[data-slot="gantt-summary-bracket"]')
    ).toBeNull();
    expect(
      root(fixture).querySelectorAll("[data-genui-gantt-task]")
    ).toHaveLength(1);

    toggleHost(fixture).click();
    fixture.detectChanges();

    expect(
      root(fixture).querySelector('[data-slot="gantt-summary-bracket"]')
    ).not.toBeNull();
    expect(
      root(fixture).querySelectorAll("[data-genui-gantt-task]")
    ).toHaveLength(0);
    expect(
      toggleHost(fixture)
        .querySelector("button")
        ?.getAttribute("aria-expanded")
    ).toBe("false");
  });

  it("renders a custom-axis group without a summary bracket", () => {
    const fixture = mount({
      type: "gantt",
      rows: [
        {
          group: "Nightly",
          axis: { start: "22:00", end: "24:00" },
          now: "23:00",
          items: [
            {
              label: "Nightly run",
              start: "22:30",
              end: "24:00",
              progress: 30,
            },
            { label: "Report", start: "23:00", end: "23:30" },
          ],
        },
      ],
    });
    expect(
      root(fixture).querySelector("[data-custom-axis]")
    ).not.toBeNull();
    expect(
      root(fixture).querySelector('[data-slot="gantt-summary-bracket"]')
    ).toBeNull();
    expect(
      root(fixture).querySelectorAll('[data-slot="gantt-now-line"]').length
    ).toBe(2);
  });

  it("fires the gantt action payload with group provenance", () => {
    const blockState = state();
    const fired: Array<{ name: string; payload: Record<string, unknown> }> = [];
    blockState.onAction = (name, payload) => fired.push({ name, payload });
    const fixture = mount(
      {
        type: "gantt",
        axis: { start: "2026-11-01", end: "2026-11-08" },
        rows: [
          {
            group: "Core",
            items: [
              {
                label: "QA pass",
                start: "2026-11-03",
                end: "2026-11-04",
                action: "open-qa",
              },
            ],
          },
          {
            label: "Solo",
            start: "2026-11-05",
            end: "2026-11-05",
            action: "open-solo",
          },
        ],
      },
      blockState
    );

    barHost(fixture, "QA pass").click();
    barHost(fixture, "Solo").click();
    fixture.detectChanges();

    expect(fired).toEqual([
      {
        name: "open-qa",
        payload: {
          type: "gantt",
          label: "QA pass",
          start: "2026-11-03",
          end: "2026-11-04",
          group: "Core",
        },
      },
      {
        name: "open-solo",
        payload: {
          type: "gantt",
          label: "Solo",
          start: "2026-11-05",
          end: "2026-11-05",
        },
      },
    ]);
  });

  it("emits --event-color only for an allowlisted model colour", () => {
    const invalid = mountRaw({
      type: "gantt",
      axis: { start: "2026-11-01", end: "2026-11-08" },
      rows: [
        {
          label: "Unsafe",
          start: "2026-11-02",
          end: "2026-11-03",
          color: "url(javascript:alert(1))",
        },
      ],
    });
    const unsafeBar = root(invalid).querySelector(
      "[data-genui-gantt-bar]"
    ) as HTMLElement;
    expect(unsafeBar).not.toBeNull();
    expect(cssVar(unsafeBar, "--event-color")).toBe("");
    expect(cssVar(unsafeBar, "--bar-ink")).toBe("");

    const valid = mountRaw({
      type: "gantt",
      axis: { start: "2026-11-01", end: "2026-11-08" },
      rows: [
        {
          label: "Safe",
          start: "2026-11-02",
          end: "2026-11-03",
          color: "#fb923c",
        },
      ],
    });
    const safeBar = root(valid).querySelector(
      "[data-genui-gantt-bar]"
    ) as HTMLElement;
    expect(cssVar(safeBar, "--event-color")).toBe("#fb923c");
    expect(cssVar(safeBar, "--bar-ink")).not.toBe("");
  });

  it("falls back to the default accent tone for invalid-but-shaped event colours", () => {
    // The default accent tone and its bar body ink use palette tokens in both
    // palettes; a model colour only reaches the body through --event-color.
    expect(genuiGanttTheme.fills.accent).toContain("bg-secondary-light-500");
    expect(genuiGanttTheme.barBodyTones.accent).toContain(
      "bg-secondary-light-500"
    );
    expect(genuiGanttTheme.barBodyTones.accent).toContain("text-white");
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
        type: "gantt",
        axis: { start: "2026-11-01", end: "2026-11-08" },
        rows: [
          { label: "Unsafe", start: "2026-11-02", end: "2026-11-03", color },
        ],
      });
      const bar = root(fixture).querySelector(
        "[data-genui-gantt-bar]"
      ) as HTMLElement;
      const button = bar.querySelector("button") as HTMLButtonElement;
      expect(bar).not.toBeNull();
      expect(cssVar(bar, "--event-color")).toBe("");
      expect(bar.getAttribute("data-tone")).toBeNull();
      expect(hasSlot(button, genuiGanttTheme.bar)).toBe(true);
      const body = button.querySelector(
        '[data-slot="gantt-bar-body"]'
      ) as HTMLElement;
      expect(body).not.toBeNull();
      expect(hasSlot(body, genuiGanttTheme.barBody)).toBe(true);
      expect(hasSlot(body, genuiGanttTheme.barBodyTones.accent)).toBe(true);
      expect(body.className).not.toContain("var(--event-color)");
    }
  });

  it("caps rendered rows and group items at the renderer limits", () => {
    const rows = Array.from(
      { length: GENUI_LIMITS.maxScheduleRows + 5 },
      (_, index) => ({
        label: `Task ${index}`,
        start: "2026-11-02",
        end: "2026-11-03",
      })
    );
    const rowsFixture = mountRaw({
      type: "gantt",
      axis: { start: "2026-11-01", end: "2026-11-08" },
      rows,
    });
    expect(
      root(rowsFixture).querySelectorAll("[data-genui-gantt-task]")
    ).toHaveLength(GENUI_LIMITS.maxScheduleRows);

    const items = Array.from(
      { length: GENUI_LIMITS.maxScheduleItemsPerGroup + 5 },
      (_, index) => ({
        label: `Item ${index}`,
        start: "2026-11-02",
        end: "2026-11-03",
      })
    );
    const groupFixture = mountRaw({
      type: "gantt",
      axis: { start: "2026-11-01", end: "2026-11-08" },
      rows: [{ group: "Oversized", items }],
    });
    expect(
      root(groupFixture)
        .querySelector('[data-slot="gantt-group-count"]')
        ?.textContent?.trim()
    ).toBe(String(GENUI_LIMITS.maxScheduleItemsPerGroup));
    expect(
      root(groupFixture).querySelectorAll("[data-genui-gantt-task][data-child]")
    ).toHaveLength(GENUI_LIMITS.maxScheduleItemsPerGroup);
  });

  it("renders the empty state when there are no rows", () => {
    const fixture = mount({
      type: "gantt",
      axis: { start: "08:00", end: "12:00" },
      rows: [],
    });
    expect(
      root(fixture).querySelector('[data-slot="gantt-empty"]')?.textContent
    ).toContain("No tasks scheduled");
  });

  it("renders every theme slot through the DOM", () => {
    const clock = mount(CLOCK_SPEC);
    for (const slot of [
      "root",
      "header",
      "title",
      "summary",
      "summaryNow",
      "shell",
      "viewport",
      "board",
      "ruler",
      "tick",
      "taskRow",
      "taskTime",
      "track",
      "guide",
      "nowLine",
      "nowDot",
      "bar",
      "barBody",
    ] as const) {
      expectSlotRendered(clock, genuiGanttTheme[slot], slot);
    }

    const date = mount(DATE_SPEC);
    for (const slot of [
      "dayLabel",
      "weekend",
      "group",
      "groupToggle",
      "groupCount",
      "barProgress",
      "milestone",
      "diamond",
    ] as const) {
      expectSlotRendered(date, genuiGanttTheme[slot], slot);
    }

    barHost(date, "QA pass").click();
    date.detectChanges();
    expectSlotRendered(date, genuiGanttTheme.tooltip, "tooltip");

    const collapsed = mount(DATE_SPEC);
    toggleHost(collapsed).click();
    collapsed.detectChanges();
    expectSlotRendered(
      collapsed,
      genuiGanttTheme.summaryBracket,
      "summaryBracket"
    );

    const empty = mount({
      type: "gantt",
      axis: { start: "08:00", end: "12:00" },
      rows: [],
    });
    expectSlotRendered(empty, genuiGanttTheme.empty, "empty");
  });

  it("exposes the IDecafComponent surface and follows the media service dark palette", () => {
    const fixture = mount(CLOCK_SPEC);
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
    expect(component.uid()).toMatch(/^dcf-genui-gantt-/);

    const figure = root(fixture).querySelector("figure") as HTMLElement;
    expect(hasSlot(figure, genuiGanttTheme.root)).toBe(true);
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
});
