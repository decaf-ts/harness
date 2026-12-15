/**
 * @jest-environment ./tests/unit/client/core/script-realm/jsdom.environment.cjs
 */
import "@angular/compiler";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import {
  BrowserDynamicTestingModule,
  platformBrowserDynamicTesting,
} from "@angular/platform-browser-dynamic/testing";
import { SafeMarkdownComponent } from "../../../../src/client/app/pages/plugins/safe-markdown.component";

const UNSAFE_HREFS = [
  "//evil.example",
  "/\\evil.example",
  "\\evil.example",
  "\\\\evil.example",
  "https://\\evil.example",
  // Policy: only explicit `./` and `../` relative links are rendered; bare
  // relative paths stay plain text.
  "foo.md",
  "docs/guide.md",
  "javascript:alert",
  "data:text/html,hello",
] as const;

const SAFE_HREFS = [
  "/local",
  "./",
  "../",
  "./foo.md",
  "../docs/guide.md",
  "https://example.com",
  "mailto:user@example.com",
  "#anchor",
] as const;

beforeAll(() => {
  TestBed.initTestEnvironment(
    BrowserDynamicTestingModule,
    platformBrowserDynamicTesting(),
  );
});

afterEach(() => {
  TestBed.resetTestingModule();
});

async function render(source: string): Promise<ComponentFixture<SafeMarkdownComponent>> {
  const fixture = TestBed.createComponent(SafeMarkdownComponent);
  fixture.componentRef.setInput("source", source);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function root(fixture: ComponentFixture<SafeMarkdownComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

describe("SafeMarkdownComponent link sanitizer (SAA-4567 A3)", () => {
  it.each(UNSAFE_HREFS)(
    "leaves the unsafe markdown link [link](%s) as text with no rendered anchor",
    async (href) => {
      const markdown = `[link](${href})`;
      const fixture = await render(markdown);
      const tokens = fixture.componentInstance.inline(markdown);

      expect(tokens.some((token) => token.type === "link")).toBe(false);
      expect(tokens).toEqual([{ type: "text", value: markdown }]);
      expect(root(fixture).querySelectorAll("a")).toHaveLength(0);
      expect(root(fixture).textContent).toContain(markdown);
    },
  );

  it.each(SAFE_HREFS)(
    "renders a safe markdown link for %s with a sanitized anchor target",
    async (href) => {
      const r = await render(`[link](${href})`);
      const anchors = root(r).querySelectorAll("a");

      expect(anchors).toHaveLength(1);
      expect(anchors[0].getAttribute("href")).toBe(href);
      expect(anchors[0].textContent).toBe("link");
      expect(anchors[0].getAttribute("target")).toBe("_blank");
      expect(anchors[0].getAttribute("rel")).toBe("noopener noreferrer");
    },
  );

  it("renders safe and unsafe links in the same markdown document independently", async () => {
    const fixture = await render(
      "[safe](/local) and [unsafe](//evil.example) and [data](data:text/html,hello)",
    );
    const anchors = Array.from(root(fixture).querySelectorAll("a"));

    expect(anchors).toHaveLength(1);
    expect(anchors[0].getAttribute("href")).toBe("/local");
    const text = root(fixture).textContent ?? "";
    expect(text).toContain("[unsafe](//evil.example)");
    expect(text).toContain("[data](data:text/html,hello)");
  });
});
