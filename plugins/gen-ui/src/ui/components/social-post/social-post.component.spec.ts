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
import { readFileSync } from "fs";
import { join } from "path";
import { onTestFinished, vi } from "vitest";
import { GenuiBlockState } from "../../helpers/render-context";
import { X_POST_LIMIT } from "../../helpers/social-text";
import type { GenuiNode } from "../../helpers/types/node";
import { DcfHarnessGenUiBlockComponent } from '@decaf-ts/harness-genui/ui';
import { DcfHarnessGenUiSocialPostComponent } from "./social-post.component";
import { genuiSocialPostTheme } from "./theme";

const STYLESHEET_PATH =
  "../../plugins/gen-ui/src/ui/components/social-post/social-post.component.scss";
const PALETTE_PATH = "../../node_modules/@decaf-ts/for-angular/assets/theme/variables.scss";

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
  node: GenuiNode,
  blockState = state()
): ComponentFixture<DcfHarnessGenUiSocialPostComponent> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiSocialPostComponent);
  fixture.componentRef.setInput("node", node);
  fixture.componentRef.setInput("state", blockState);
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function root(
  fixture: ComponentFixture<DcfHarnessGenUiSocialPostComponent>
): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function counterTexts(
  fixture: ComponentFixture<DcfHarnessGenUiSocialPostComponent>
): string[] {
  return Array.from(root(fixture).querySelectorAll('[role="status"] span')).map(
    (node) => node.textContent?.trim() ?? ""
  );
}

function counters(
  fixture: ComponentFixture<DcfHarnessGenUiSocialPostComponent>
): HTMLElement[] {
  return Array.from(
    root(fixture).querySelectorAll('[role="status"]')
  ) as HTMLElement[];
}

function hasSlot(element: Element | null, slot: string): boolean {
  const tokens = slot.split(" ").filter(Boolean);
  return (
    element !== null &&
    tokens.every((token) => element.classList.contains(token))
  );
}

/** Asserts one element carries every class token of a theme slot. */
function expectSlotRendered(
  fixture: ComponentFixture<DcfHarnessGenUiSocialPostComponent>,
  slot: string,
  label: string
): void {
  const tokens = slot.split(" ").filter(Boolean);
  const match = Array.from(root(fixture).querySelectorAll("*")).find((node) =>
    tokens.every((token) => node.classList.contains(token))
  );
  expect(match, `slot ${label} (${slot}) is not rendered`).not.toBeUndefined();
}

function stylesheet(): string {
  return readFileSync(join(process.cwd(), STYLESHEET_PATH), "utf8");
}

const PALETTE_SOURCE = readFileSync(join(process.cwd(), PALETTE_PATH), "utf8");

/** Resolves a `$dcf-color-*` scalar from the palette source into RGB channels. */
function paletteToken(name: string): number[] {
  const match = new RegExp(
    `\\$dcf-color-${name}:\\s*#([0-9a-f]{6});`,
    "iu"
  ).exec(PALETTE_SOURCE)?.[1];
  expect(match, `palette token --dcf-color-${name}`).toBeDefined();
  const value = Number.parseInt(match!, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const THEME_SOURCE = readFileSync(
  join(process.cwd(), "../../node_modules/@decaf-ts/for-angular/assets/tailwind.theme.css"),
  "utf8"
);

/** The RGB of a `bg-<name>-<shade>` kit class: a palette token mixed with black in oklch. */
function kitShade(fill: string): number[] {
  const match = new RegExp(
    `--color-${fill.slice(3)}: color-mix\\(in oklch, var\\(--dcf-color-([a-z]+), #[0-9a-f]{6}\\) (\\d+)%, black\\);`,
    "iu"
  ).exec(THEME_SOURCE);
  expect(match, `avatar fill ${fill} is not a darkened palette shade`).not.toBeNull();
  const share = Number(match![2]) / 100;
  const linear = paletteToken(match![1]!).map((value) =>
    value <= 10 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4
  );
  // Mixing with black in oklch scales lightness and chroma, which is a scale of the oklab cone roots,
  // hence of linear RGB by the cube of the share.
  return linear.map((value) => {
    const mixed = value * share ** 3;
    return 255 * (mixed <= 0.0031308 ? mixed * 12.92 : 1.055 * mixed ** (1 / 2.4) - 0.055);
  });
}

/** WCAG 2.2 relative luminance (L-267: compute, never eyeball). */
function luminance([r, g, b]: readonly number[]): number {
  return [r, g, b]
    .map((value) => {
      const channel = (value ?? 0) / 255;
      return channel <= 0.03928
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4;
    })
    .reduce(
      (sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index]!,
      0
    );
}

function contrast(a: readonly number[], b: readonly number[]): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter! + 0.05) / (darker! + 0.05);
}

const X_THREAD: GenuiNode = {
  type: "x-post",
  author: {
    name: "Alex Example",
    handle: "@alex",
    verified: true,
    avatar: "https://cdn.example/avatar.png",
  },
  timestamp: "Draft",
  posts: [
    { text: "hello" },
    { text: "https://example.com/a/very/long/path/that/is/shortened" },
    {
      text: "A quoted post",
      quote: { name: "Someone", handle: "@someone", text: "The original." },
    },
  ],
};

const X_REJECTED: GenuiNode = {
  type: "x-post",
  author: { name: "Alex Example" },
  posts: [{ text: "a".repeat(281) }, { text: "b".repeat(281) }],
};

const LINKEDIN_TEXT =
  "Most posts lose the reader before the fold. " +
  "Here is what I changed in how I review drafts, and why the first three lines now get more attention than the rest of the post combined. ".repeat(
    2
  );

const LINKEDIN: GenuiNode = {
  type: "linkedin-post",
  author: { name: "Sam Sample", headline: "Product designer" },
  device: "desktop",
  text: LINKEDIN_TEXT,
  images: ["https://cdn.example/one.png"],
};

describe("DcfHarnessGenUiSocialPostComponent", () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessGenUiSocialPostComponent, TranslateModule.forRoot()],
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

  describe("x-post", () => {
    it("renders one card per post with weighted counters, verified badge and quote block", () => {
      const fixture = mount(X_THREAD);
      expect(
        root(fixture).querySelectorAll("[data-genui-x-post] > div[role=group]")
      ).toHaveLength(3);
      expect(counterTexts(fixture)).toEqual(["5/280", "23/280", "13/280"]);
      const badge = root(fixture).querySelector('ngx-decaf-icon svg[role="img"]');
      expect(badge?.getAttribute("aria-label")).toBeTruthy();
      expect(badge?.querySelector("use")?.getAttribute("href")).toContain(
        "#tabler-rosette-discount-check"
      );
      expect(
        root(fixture).querySelector('[data-slot="x-meta"]')?.textContent
      ).toContain("@alex");
      expect(
        root(fixture).querySelector('[data-slot="x-quote"]')?.textContent
      ).toContain("The original.");
      expect(root(fixture).querySelector('[data-slot="summary"]')).toBeNull();
    });

    it("clamps the model-supplied X post limit to [1, 25000]", () => {
      const withLimit = (
        limit: unknown
      ): ComponentFixture<DcfHarnessGenUiSocialPostComponent> =>
        mount({
          type: "x-post",
          author: { name: "Alex Example" },
          posts: [{ text: "a" }],
          limit,
        } as unknown as GenuiNode);

      expect(withLimit(0).componentInstance.xLimit()).toBe(1);
      expect(withLimit(-50).componentInstance.xLimit()).toBe(1);
      expect(withLimit(Number.NaN).componentInstance.xLimit()).toBe(
        X_POST_LIMIT
      );
      expect(
        withLimit(Number.POSITIVE_INFINITY).componentInstance.xLimit()
      ).toBe(X_POST_LIMIT);
      expect(withLimit(25_001).componentInstance.xLimit()).toBe(25_000);
      expect(withLimit(999_999).componentInstance.xLimit()).toBe(25_000);

      expect(counterTexts(withLimit(0))).toEqual(["1/1"]);
      expect(counterTexts(withLimit(999_999))).toEqual(["1/25000"]);
    });

    it("classifies near, over and invalid posts and shows the thread rejection summary", () => {
      const fixture = mount({
        type: "x-post",
        author: { name: "Alex Example" },
        posts: [
          { text: "a".repeat(260) },
          { text: "a".repeat(281) },
          { text: "a\uFFFEb" },
        ],
      });
      const [near, over, invalid] = counters(fixture);

      expect(near?.getAttribute("data-level")).toBe("near");
      expect(near?.getAttribute("data-valid")).toBe("true");
      expect(near?.textContent).toContain("260/280");

      expect(over?.getAttribute("data-level")).toBe("over");
      expect(over?.getAttribute("data-valid")).toBe("false");
      expect(over?.getAttribute("title")).toContain("over the 280 limit");
      expect(over?.textContent).toContain("-1");

      expect(invalid?.getAttribute("data-level")).toBe("invalid");
      expect(invalid?.getAttribute("title")).toContain(
        "X would reject this post"
      );

      const summary = root(fixture).querySelector('[data-slot="summary"]');
      expect(summary).not.toBeNull();
      expect(summary?.textContent).toContain("X would reject 2");
    });

    it("drops unsafe image and avatar sources", () => {
      const fixture = mount({
        type: "x-post",
        author: { name: "Unsafe User", avatar: "javascript:alert(1)" },
        posts: [
          {
            text: "media",
            images: [
              "javascript:alert(1)",
              "https://cdn.example/ok.png",
              "https://cdn.example/bad\u0001.png",
            ],
          },
        ],
      });
      const images = Array.from(
        root(fixture).querySelectorAll('[data-slot="x-media"] img')
      ) as HTMLImageElement[];
      expect(images).toHaveLength(1);
      expect(images[0]?.getAttribute("src")).toBe("https://cdn.example/ok.png");
      expect(
        root(fixture).querySelector('[data-avatar="image"]')
      ).toBeNull();
      expect(
        root(fixture)
          .querySelector('[data-avatar="initials"]')
          ?.textContent?.trim()
      ).toBe("UU");
    });
  });

  describe("media rounding", () => {
    it("clears the library image radius on attachment media and keeps the avatar override", () => {
      const fixture = mount({
        type: "x-post",
        author: {
          name: "Alex Example",
          avatar: "https://cdn.example/avatar.png",
        },
        posts: [
          { text: "media", images: ["https://cdn.example/one.png"] },
        ],
      });
      const media = root(fixture).querySelector(
        '[data-slot="x-media"] img'
      ) as HTMLImageElement;
      expect(media).not.toBeNull();
      expect(media.className).toContain("object-cover");
      expect(media.className.split(/\s+/)).not.toContain("rounded-xl");
      const avatar = root(fixture).querySelector(
        '[data-avatar="image"] img'
      ) as HTMLImageElement;
      expect(avatar.className).toContain("rounded-full!");

      const linkedIn = mount(LINKEDIN);
      const liMedia = root(linkedIn).querySelector(
        '[data-slot="li-media"] img'
      ) as HTMLImageElement;
      expect(liMedia).not.toBeNull();
      expect(liMedia.className.split(/\s+/)).not.toContain("rounded-xl");
    });
  });

  describe("linkedin-post", () => {
    it("folds a long post on desktop and mobile, and toggles see more / show less", () => {
      const fixture = mount({
        type: "linkedin-post",
        author: { name: "Sam Sample", headline: "Product designer" },
        device: "desktop",
        text: LINKEDIN_TEXT,
      });
      const wrap = root(fixture).querySelector("[data-device]");
      expect(wrap?.getAttribute("data-device")).toBe("desktop");
      expect(
        root(fixture)
          .querySelector("[data-genui-see-more] button")
          ?.textContent?.trim()
      ).toBe("…see more");
      const desktopNote = root(fixture).querySelector(
        '[data-slot="fold-note"]'
      );
      expect(desktopNote?.getAttribute("data-truncated")).toBe("true");
      expect(desktopNote?.textContent).toContain("desktop");

      (
        root(fixture).querySelector(
          "[data-genui-see-more] button"
        ) as HTMLButtonElement
      ).click();
      fixture.detectChanges();
      expect(
        root(fixture)
          .querySelector("[data-genui-see-more] button")
          ?.textContent?.trim()
      ).toBe("show less");
      expect(
        root(fixture).querySelector('[data-slot="li-text"]')?.textContent
      ).toContain("before the fold");

      const mobileButton = Array.from(
        root(fixture).querySelectorAll("[data-genui-device-switch] button")
      ).find(
        (button) => button.textContent?.trim() === "Mobile"
      ) as HTMLButtonElement;
      mobileButton.click();
      fixture.detectChanges();

      expect(
        root(fixture)
          .querySelector("[data-device]")
          ?.getAttribute("data-device")
      ).toBe("mobile");
      expect(
        root(fixture)
          .querySelector("[data-genui-see-more] button")
          ?.textContent?.trim()
      ).toBe("…see more");
      expect(
        root(fixture).querySelector('[data-slot="fold-note"]')?.textContent
      ).toContain("mobile");
    });

    it("shows the over-limit note past LinkedIn's 3000 characters", () => {
      const fixture = mount({
        type: "linkedin-post",
        author: { name: "Sam Sample" },
        text: "a".repeat(3100),
      });
      const over = root(fixture).querySelector(
        '[data-slot="fold-note"][data-level="over"]'
      );
      expect(over).not.toBeNull();
      expect(over?.textContent).toContain("3100 / 3000 characters");
    });

    it("keeps the over-limit note inside the fold-bar wrapper on the AA error ink", () => {
      const fixture = mount({
        type: "linkedin-post",
        author: { name: "Sam Sample" },
        text: "a".repeat(3100),
      });
      const over = root(fixture).querySelector(
        '[data-slot="fold-note"][data-level="over"]'
      );
      expect(over).not.toBeNull();
      expect(
        over?.closest("[data-device]"),
        "over-limit note is outside the fold-bar wrapper"
      ).not.toBeNull();
      expect(hasSlot(over, genuiSocialPostTheme.foldNote)).toBe(true);
      expect(genuiSocialPostTheme.foldNote).toMatch(
        /data-\[level=over\]:text-error-700/
      );
      expect(genuiSocialPostTheme.foldNote).toMatch(
        /data-\[level=over\]:dark:text-error-400/
      );
    });

    it("drops unsafe image and avatar sources", () => {
      const fixture = mount({
        type: "linkedin-post",
        author: { name: "Unsafe User", avatar: "data:image/png;base64,AAAA" },
        text: "Short post.",
        images: ["vbscript:msgbox(1)", "https://cdn.example/ok.png"],
      });
      const images = Array.from(
        root(fixture).querySelectorAll('[data-slot="li-media"] img')
      ) as HTMLImageElement[];
      expect(images).toHaveLength(1);
      expect(images[0]?.getAttribute("src")).toBe("https://cdn.example/ok.png");
      expect(
        root(fixture).querySelector('[data-avatar="image"]')
      ).toBeNull();
    });
  });

  it("keeps every avatar fill at 4.5:1 against the white initials, in both palettes", () => {
    const fixture = mount({
      type: "linkedin-post",
      author: { name: "Avatar 0" },
      text: "hello",
    });
    const component = fixture.componentInstance;
    const fills = new Set<string>();
    for (let index = 0; index < 200 && fills.size < 6; index += 1) {
      const fill = component.avatarBackground({ name: `Avatar ${index}` });
      expect(fill, "avatar fill is a kit background class").toMatch(/^bg-[a-z-]+-\d00$/u);
      fills.add(fill);
    }

    expect(
      fills.size,
      "did not exercise the avatar palette"
    ).toBeGreaterThanOrEqual(6);
    for (const fill of fills) {
      expect(
        contrast(kitShade(fill), [255, 255, 255]),
        `avatar fill ${fill} against white initials`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("renders every theme slot through the DOM", () => {
    const xThread = mount(X_THREAD);
    for (const slot of [
      "root",
      "rootX",
      "xPost",
      "xGutter",
      "avatar",
      "threadLine",
      "xBody",
      "xHeader",
      "xName",
      "verified",
      "xMeta",
      "xText",
      "xQuote",
      "xQuoteText",
      "counter",
      "counterTrack",
      "counterFill",
      "counterText",
      "entity",
    ] as const) {
      expectSlotRendered(xThread, genuiSocialPostTheme[slot], slot);
    }

    const xMedia = mount({
      type: "x-post",
      author: { name: "Alex Example" },
      posts: [{ text: "media", images: ["https://cdn.example/ok.png"] }],
    });
    expectSlotRendered(xMedia, genuiSocialPostTheme.media, "media");
    expectSlotRendered(xMedia, genuiSocialPostTheme.xMedia, "xMedia");

    const rejecting = mount(X_REJECTED);
    expectSlotRendered(rejecting, genuiSocialPostTheme.xFooter, "xFooter");
    expectSlotRendered(rejecting, genuiSocialPostTheme.summary, "summary");

    const linkedIn = mount(LINKEDIN);
    for (const slot of [
      "rootLinkedIn",
      "liWrap",
      "liHeader",
      "liAuthor",
      "liName",
      "liHeadline",
      "liMeta",
      "globe",
      "liText",
      "liInline",
      "seeMore",
      "liMedia",
      "liActions",
      "foldBar",
      "foldNote",
      "deviceSwitch",
    ] as const) {
      expectSlotRendered(linkedIn, genuiSocialPostTheme[slot], slot);
    }
  });

  it("exposes the IDecafComponent surface and follows the media service dark palette", () => {
    const fixture = mount(X_THREAD);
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
    expect(component.uid()).toMatch(/^dcf-genui-social-post-/);

    const article = root(fixture).querySelector("article") as HTMLElement;
    expect(hasSlot(article, genuiSocialPostTheme.root)).toBe(true);
    expect(hasSlot(article, genuiSocialPostTheme.rootX)).toBe(true);
    expect(article.classList.contains("caller-class")).toBe(false);
    fixture.componentRef.setInput("className", "caller-class");
    fixture.detectChanges();
    expect(article.classList.contains("caller-class")).toBe(true);

    const host = root(fixture);
    expect(host.classList.contains("dcf-palette-dark")).toBe(false);
    mediaDark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains("dcf-palette-dark")).toBe(true);
    fixture.componentRef.setInput("enableDarkMode", false);
    fixture.detectChanges();
    expect(host.classList.contains("dcf-palette-dark")).toBe(false);
  });

  it("keeps the stylesheet palette-only, with no token of its own", () => {
    const css = stylesheet();
    expect(css).not.toMatch(/genui-palette|--decaf-|--dcf-static-/);
    expect(css).not.toMatch(/\.(?:dcf-)?genui-/);

    const offPalette = [...css.matchAll(/#[0-9a-fA-F]{3,8}\b/g)]
      .map((match) => match[0].toLowerCase())
      .filter(
        (value) => !["#fff", "#ffffff", "#000", "#000000"].includes(value)
      );
    expect(offPalette, "off-palette hex values").toEqual([]);

    const functional = [...css.matchAll(/(?:rgba?|hsla?)\(([^)]*)\)/g)]
      .map((match) => match[0])
      .filter((value) => {
        const numbers = (value.match(/\d+(?:\.\d+)?/g) ?? [])
          .slice(0, 3)
          .map(Number);
        return !(
          numbers.length === 3 &&
          numbers.every((number) => number === 0 || number === 255)
        );
      });
    expect(functional, "literal functional colours").toEqual([]);
  });

  it("dispatches all four additive kinds without the fallback text", () => {
    TestBed.resetTestingModule();
    // The Gantt observes its size when it draws, some time after it mounts, and jsdom has no ResizeObserver.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      }
    );
    onTestFinished(() => {
      TestBed.resetTestingModule();
      vi.unstubAllGlobals();
    });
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
      items: [
        {
          type: "schedule",
          axis: { start: "08:00", end: "12:00" },
          rows: [{ label: "A", start: "09:00", end: "10:00" }],
        },
        {
          type: "gantt",
          axis: { start: "2026-11-01", end: "2026-11-03" },
          rows: [{ label: "B", start: "2026-11-01", end: "2026-11-02" }],
        },
        X_THREAD,
        {
          type: "linkedin-post",
          author: { name: "Sam Sample" },
          text: "Short post.",
        },
      ],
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
    expect(element.querySelector("[data-genui-gantt]")).not.toBeNull();
    expect(element.querySelector("[data-genui-x-post]")).not.toBeNull();
    expect(element.querySelector("[data-genui-linkedin-post]")).not.toBeNull();
    expect(element.textContent).not.toContain("Unsupported component");
  });
});
