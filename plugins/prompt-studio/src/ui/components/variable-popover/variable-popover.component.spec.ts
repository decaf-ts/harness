/**
 * @module harness-prompt-studio/ui/components/variable-popover/spec
 * @summary Variable highlight, popover and completion: prompt and project variables are
 * highlighted distinguishably, `{{` offers names and completes the chosen one, and pointing at,
 * focusing or pressing a variable shows its scope and value and lets it be edited in place.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EditorView } from "@codemirror/view";
import pluginEn from "../../i18n/en.json";
import type { PromptStudioBlock } from "../../../shared/contracts";
import { DcfHarnessPromptStudioBlockComponent } from "../block/block.component";
import {
  DcfHarnessPromptStudioVariablePopoverComponent,
  type IPromptStudioVariableChange,
} from "./variable-popover.component";
import { harnessPromptStudioVariablePopoverTheme } from "./theme";

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

const BLOCK: PromptStudioBlock = {
  id: "b1",
  kind: "text",
  muted: false,
  activeId: "v1",
  variants: [{ id: "v1" }],
};

async function waitEditor(root: HTMLElement): Promise<EditorView> {
  await vi.waitFor(() => {
    expect(root.querySelector('[data-testid="prompt-studio-block-editor-b1"] .cm-editor')).not.toBeNull();
  }, 4000);
  const { EditorView } = await import("@codemirror/view");
  return EditorView.findFromDOM(
    root.querySelector('[data-testid="prompt-studio-block-editor-b1"] .cm-editor') as HTMLElement
  )!;
}

describe("DcfHarnessPromptStudioVariablePopoverComponent", () => {
  it("[C31] shows the scope and value of the variable and saves a new value in place", () => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioVariablePopoverComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    const fixture = TestBed.createComponent(DcfHarnessPromptStudioVariablePopoverComponent);
    fixture.componentRef.setInput("variable", { name: "topic", scope: "project", value: "Archery" });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="prompt-studio-variable-name"]')?.textContent?.trim()).toBe(
      "{{topic}}"
    );
    expect(host.querySelector('[data-testid="prompt-studio-variable-scope"]')?.textContent).toContain(
      "Project"
    );
    expect(
      host.querySelector('[data-testid="prompt-studio-variable-value"]')?.textContent?.trim()
    ).toBe("Archery");
    fixture.componentRef.setInput("editing", true);
    fixture.detectChanges();
    const changes: IPromptStudioVariableChange[] = [];
    fixture.componentInstance.valueChange.subscribe((change) => changes.push(change));
    const input = host.querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-variable-value-input"] input'
    )!;
    input.value = "Basketball";
    input.dispatchEvent(new Event("input"));
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variable-save"] button')!.click();
    expect(changes).toEqual([{ name: "topic", scope: "project", value: "Basketball" }]);
    fixture.destroy();
  });

  it("[N6] offers an override in prompt for a project variable and saves it as prompt scope", () => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioVariablePopoverComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    const fixture = TestBed.createComponent(DcfHarnessPromptStudioVariablePopoverComponent);
    fixture.componentRef.setInput("variable", { name: "place", scope: "project", value: "Lisbon" });
    fixture.componentRef.setInput("editing", true);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const changes: IPromptStudioVariableChange[] = [];
    fixture.componentInstance.valueChange.subscribe((change) => changes.push(change));
    expect(host.querySelector('[data-testid="prompt-studio-variable-scope"]')?.textContent).toContain(
      "Project"
    );
    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variable-override"] button')!
      .click();
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="prompt-studio-variable-scope"]')?.textContent).toContain(
      "Prompt"
    );
    expect(host.querySelector('[data-testid="prompt-studio-variable-override"]')).toBeNull();
    const input = host.querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-variable-value-input"] input'
    )!;
    input.value = "Porto";
    input.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variable-save"] button')!.click();
    expect(changes).toEqual([{ name: "place", scope: "prompt", value: "Porto" }]);
    fixture.destroy();
  });
});

describe("DcfHarnessPromptStudioBlockComponent variables", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioBlockComponent>;

  beforeEach(() => {
    document.body.replaceChildren();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioBlockComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioBlockComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("block", BLOCK);
    fixture.componentRef.setInput("text", "{{topic}} and {{locale}}");
    fixture.componentRef.setInput("promptVariables", { topic: "Prompt value" });
    fixture.componentRef.setInput("projectVariables", { topic: "Project value", locale: "pt-BR" });
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;

  it("[C30] highlights prompt and project variables distinguishably", async () => {
    const view = await waitEditor(host());
    expect(view.state.doc.toString()).toBe("{{topic}} and {{locale}}");
    const tokens = (cls: string): string[] => cls.split(/\s+/).filter(Boolean);
    const findMark = (cls: string): HTMLElement | undefined =>
      [...host().querySelectorAll<HTMLElement>(".cm-content span")].find((el) =>
        tokens(cls).every((token) => el.classList.contains(token))
      );
    await vi.waitFor(() => {
      expect(findMark(harnessPromptStudioVariablePopoverTheme.promptMark)).toBeDefined();
      expect(findMark(harnessPromptStudioVariablePopoverTheme.projectMark)).toBeDefined();
    }, 4000);
    const promptMark = findMark(harnessPromptStudioVariablePopoverTheme.promptMark)!;
    const projectMark = findMark(harnessPromptStudioVariablePopoverTheme.projectMark)!;
    expect(promptMark.textContent).toBe("{{topic}}");
    expect(projectMark.textContent).toBe("{{locale}}");
    expect(harnessPromptStudioVariablePopoverTheme.promptMark).not.toBe(
      harnessPromptStudioVariablePopoverTheme.projectMark
    );
  });

  it("[C27] typing {{ offers prompt and project names and completes the chosen name with }}", async () => {
    fixture.componentRef.setInput("promptVariables", { topic: "T", shared: "P" });
    fixture.componentRef.setInput("projectVariables", { shared: "J", locale: "pt-BR" });
    fixture.componentRef.setInput("text", "");
    fixture.detectChanges();
    const view = await waitEditor(host());
    await vi.waitFor(() => {
      if (view.state.doc.toString() !== "{{") {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: "{{" },
          selection: { anchor: 2 },
        });
      }
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-variable-suggestions"]')).not.toBeNull();
    }, 4000);
    const offers = [...host().querySelectorAll<HTMLElement>('[role="option"]')].map((node) =>
      node.getAttribute("data-testid")
    );
    expect(offers).toContain("prompt-studio-variable-offer-topic");
    expect(offers).toContain("prompt-studio-variable-offer-shared");
    expect(offers).toContain("prompt-studio-variable-offer-locale");
    host()
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variable-offer-topic"] button')!
      .click();
    await vi.waitFor(() => expect(view.state.doc.toString()).toBe("{{topic}}"), 4000);
  });

  it("[C27] offers are pickable with the arrow keys and Enter, and Escape closes them", async () => {
    fixture.componentRef.setInput("promptVariables", { alpha: "A", beta: "B" });
    fixture.componentRef.setInput("projectVariables", { gamma: "G" });
    fixture.componentRef.setInput("text", "");
    fixture.detectChanges();
    const view = await waitEditor(host());
    const press = (key: string): void => {
      view.contentDOM.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
      );
    };
    const offers = (): HTMLElement[] => [
      ...host().querySelectorAll<HTMLElement>('[role="option"]'),
    ];
    await vi.waitFor(() => {
      if (view.state.doc.toString() !== "{{") {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: "{{" },
          selection: { anchor: 2 },
        });
      }
      fixture.detectChanges();
      expect(offers()).toHaveLength(3);
    }, 4000);
    expect(offers().map((node) => node.getAttribute("data-testid"))).toEqual([
      "prompt-studio-variable-offer-alpha",
      "prompt-studio-variable-offer-beta",
      "prompt-studio-variable-offer-gamma",
    ]);
    expect(offers()[0].getAttribute("aria-selected")).toBe("true");
    press("ArrowDown");
    fixture.detectChanges();
    expect(offers()[1].getAttribute("aria-selected")).toBe("true");
    press("ArrowDown");
    press("ArrowDown");
    fixture.detectChanges();
    expect(offers()[0].getAttribute("aria-selected")).toBe("true");
    press("ArrowUp");
    fixture.detectChanges();
    expect(offers()[2].getAttribute("aria-selected")).toBe("true");
    press("Enter");
    fixture.detectChanges();
    expect(view.state.doc.toString()).toBe("{{gamma}}");
    expect(host().querySelector('[data-testid="prompt-studio-variable-suggestions"]')).toBeNull();

    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: "{{" },
      selection: { anchor: 2 },
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(offers()).toHaveLength(3);
    }, 4000);
    press("Escape");
    fixture.detectChanges();
    expect(host().querySelector('[data-testid="prompt-studio-variable-suggestions"]')).toBeNull();
    expect(view.state.doc.toString()).toBe("{{");
  });

  it("[C31] pointing at or focusing a variable shows its scope and value, and pressing it edits the value", async () => {
    const view = await waitEditor(host());
    view.dispatch({ selection: { anchor: 4 } });
    fixture.detectChanges();
    await vi.waitFor(() => {
      expect(host().querySelector('[data-testid="prompt-studio-variable-panel"]')).not.toBeNull();
    }, 4000);
    expect(host().querySelector('[data-testid="prompt-studio-variable-scope"]')?.textContent).toContain(
      "Prompt"
    );
    expect(
      host().querySelector('[data-testid="prompt-studio-variable-value"]')?.textContent?.trim()
    ).toBe("Prompt value");

    (view as unknown as { posAtCoords(coords: { x: number; y: number }): number }).posAtCoords = () => 4;
    view.contentDOM.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 2, clientY: 2 }));
    fixture.detectChanges();
    await vi.waitFor(() => {
      expect(
        host().querySelector('[data-testid="prompt-studio-variable-value-input"] input')
      ).not.toBeNull();
    }, 4000);
    // Leaving the editor toward the value field or the Save button keeps the panel open.
    view.dom.dispatchEvent(new MouseEvent("mouseleave"));
    fixture.detectChanges();
    expect(
      host().querySelector('[data-testid="prompt-studio-variable-value-input"] input')
    ).not.toBeNull();
    const changes: IPromptStudioVariableChange[] = [];
    fixture.componentInstance.variableValueChange.subscribe((change) => changes.push(change));
    const input = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-variable-value-input"] input'
    )!;
    input.value = "Changed here";
    input.dispatchEvent(new Event("input"));
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variable-save"] button')!.click();
    expect(changes).toEqual([{ name: "topic", scope: "prompt", value: "Changed here" }]);
  });

  it("[C30] the prompt and project marks read at 4.5:1 or more in both themes and stand out from the editor surface", () => {
    const toLinear = (channel: number): number =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    const fromLinear = (channel: number): number =>
      channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;
    const channels = (hex: string): number[] =>
      [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
    const fromOklab = (lab: number[]): string => {
      const [L, a, b] = lab;
      const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
      const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
      const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
      return `#${[
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
      ]
        .map((value) =>
          Math.round(Math.min(1, Math.max(0, fromLinear(value))) * 255)
            .toString(16)
            .padStart(2, "0")
        )
        .join("")}`;
    };
    // oklch(L C H) to sRGB, as the harness token catalogue writes it.
    const oklch = (L: number, C: number, H: number): string => {
      const radians = (H * Math.PI) / 180;
      return fromOklab([L, C * Math.cos(radians), C * Math.sin(radians)]);
    };
    const luminance = (hex: string): number => {
      const [r, g, b] = channels(hex).map(toLinear);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (left: string, right: string): number => {
      const [low, high] = [luminance(left), luminance(right)].sort((x, y) => x - y);
      return (high + 0.05) / (low + 0.05);
    };
    // Tailwind palette values the marks use; the editor surface is the white card in light and
    // `--dcf-harness-card-background` (oklch(0.25 0.002 250)) in dark.
    const palette: Record<string, string> = {
      white: "#ffffff",
      "purple-400": "#c084fc",
      "purple-600": "#9333ea",
      "purple-950": "#3b0764",
      "blue-400": "#60a5fa",
      "blue-600": "#2563eb",
      "blue-950": "#172554",
    };
    const surfaces: Record<"light" | "dark", string> = {
      light: "#ffffff",
      dark: oklch(0.25, 0.002, 250),
    };
    const prompt = harnessPromptStudioVariablePopoverTheme.promptMark;
    const project = harnessPromptStudioVariablePopoverTheme.projectMark;
    expect(prompt).not.toBe(project);
    for (const theme of ["light", "dark"] as const) {
      for (const slot of [prompt, project]) {
        const tokens = slot.split(/\s+/).filter(Boolean);
        const findToken = (kind: "bg" | "text"): string | undefined => {
          const plain = tokens.find((token) => token.startsWith(`${kind}-`));
          if (theme === "light") return plain;
          return tokens.find((token) => token.startsWith(`dark:${kind}-`));
        };
        const bgToken = findToken("bg");
        const textToken = findToken("text");
        expect(bgToken, `${theme} ${slot} background`).toBeDefined();
        expect(textToken, `${theme} ${slot} text`).toBeDefined();
        const bg = palette[bgToken!.replace(/^(dark:)?bg-/, "")];
        const ink = palette[textToken!.replace(/^(dark:)?text-/, "")];
        expect(bg, `${theme} ${slot} background token`).toBeDefined();
        expect(ink, `${theme} ${slot} text token`).toBeDefined();
        expect(contrast(bg, ink), `${theme} ${slot} text`).toBeGreaterThanOrEqual(4.5);
        expect(
          contrast(bg, surfaces[theme]),
          `${theme} ${slot} stands out from the surface`
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("[finding 8] follows a saved value and lets another variable be picked while editing", async () => {
    const view = await waitEditor(host());
    const clickAt = (position: number): void => {
      (view as unknown as { posAtCoords(coords: { x: number; y: number }): number }).posAtCoords =
        () => position;
      view.contentDOM.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 2, clientY: 2 }));
      fixture.detectChanges();
    };
    clickAt(4);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-variable-name"]')?.textContent?.trim()).toBe(
        "{{topic}}"
      );
      expect(host().querySelector('[data-testid="prompt-studio-variable-value-input"] input')).not.toBeNull();
    }, 4000);
    const input = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-variable-value-input"] input'
    )!;
    input.value = "Saved value";
    input.dispatchEvent(new Event("input"));
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variable-save"] button')!.click();
    fixture.detectChanges();
    fixture.componentRef.setInput("promptVariables", { topic: "Saved value" });
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-variable-scope"]')?.textContent).toContain(
        "Prompt"
      );
      expect(
        host().querySelector('[data-testid="prompt-studio-variable-value"]')?.textContent?.trim()
      ).toBe("Saved value");
    }, 4000);

    // Pressing the project variable while the prompt value is being edited switches the edit to it.
    clickAt(4);
    clickAt(16);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-variable-name"]')?.textContent?.trim()).toBe(
        "{{locale}}"
      );
      expect(host().querySelector('[data-testid="prompt-studio-variable-scope"]')?.textContent).toContain(
        "Project"
      );
      expect(
        host().querySelector<HTMLInputElement>('[data-testid="prompt-studio-variable-value-input"] input')
          ?.value
      ).toBe("pt-BR");
    }, 4000);
  });
});
