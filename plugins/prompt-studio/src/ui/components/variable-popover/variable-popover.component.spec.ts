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
});
