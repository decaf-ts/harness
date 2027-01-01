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

  it("[C30] the prompt and project marks read at 4.5:1 or more in both themes", () => {
    const toLinear = (channel: number): number =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    const fromLinear = (channel: number): number =>
      channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;
    const channels = (hex: string): number[] =>
      [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
    const toOklab = (hex: string): number[] => {
      const [r, g, b] = channels(hex).map(toLinear);
      const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
      const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
      const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
      return [
        0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
      ];
    };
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
    // color-mix(in oklch, base pct%, white|black) as the palette utilities draw it.
    const mix = (base: string, pct: number, towards: "white" | "black"): string => {
      const share = pct / 100;
      const lab = toOklab(base).map((value) => value * share);
      return fromOklab([
        lab[0] + (towards === "white" ? 1 : 0) * (1 - share),
        lab[1],
        lab[2],
      ]);
    };
    const luminance = (hex: string): number => {
      const [r, g, b] = channels(hex).map(toLinear);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (left: string, right: string): number => {
      const [low, high] = [luminance(left), luminance(right)].sort((x, y) => x - y);
      return (high + 0.05) / (low + 0.05);
    };
    const palette: Record<string, { base: string; pct: number; towards: "white" | "black" }> = {
      "primary-100": { base: "#5b2ecc", pct: 20, towards: "white" },
      "primary-900": { base: "#5b2ecc", pct: 30, towards: "black" },
      "secondary-light-100": { base: "#2563eb", pct: 20, towards: "white" },
      "secondary-light-900": { base: "#2563eb", pct: 30, towards: "black" },
    };
    const prompt = harnessPromptStudioVariablePopoverTheme.promptMark;
    const project = harnessPromptStudioVariablePopoverTheme.projectMark;
    expect(prompt).not.toBe(project);
    for (const theme of ["light", "dark"] as const) {
      const prefix = theme === "dark" ? "dark:" : "";
      for (const slot of [prompt, project]) {
        const tokens = slot.split(/\s+/).filter(Boolean);
        const bgToken = tokens.find((token) => token.startsWith(`${prefix}bg-`));
        const textToken = tokens.find((token) => token.startsWith(`${prefix}text-`));
        expect(bgToken, `${theme} ${slot} background`).toBeDefined();
        expect(textToken, `${theme} ${slot} text`).toBeDefined();
        const bg = palette[bgToken!.slice(`${prefix}bg-`.length)];
        const ink = palette[textToken!.slice(`${prefix}text-`.length)];
        expect(bg, `${theme} ${slot} background token`).toBeDefined();
        expect(ink, `${theme} ${slot} text token`).toBeDefined();
        const ratio = contrast(
          mix(bg.base, bg.pct, bg.towards),
          mix(ink.base, ink.pct, ink.towards)
        );
        expect(ratio, `${theme} ${slot}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
