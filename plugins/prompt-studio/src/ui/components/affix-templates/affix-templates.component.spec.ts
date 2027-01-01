/**
 * @module harness-prompt-studio/ui/components/affix-templates/spec
 * @summary Affixation templates: each inline pair and each block marker fills the prefix and
 * suffix it declares, and a disabled component emits nothing.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { type PromptStudioTransport } from "../../transport/client";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import {
  fakePromptStudioTransport,
  promptStudioDatasetView,
  promptStudioItem,
} from "../../testing/fake-transport";
import { DcfHarnessPromptStudioDatasetComponent } from "../dataset/dataset.component";
import { DcfHarnessPromptStudioAffixTemplatesComponent } from "./affix-templates.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioAffixTemplatesComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioAffixTemplatesComponent>;

  const mount = (kind: "inline" | "block"): HTMLElement => {
    fixture = TestBed.createComponent(DcfHarnessPromptStudioAffixTemplatesComponent);
    fixture.componentRef.setInput("kind", kind);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(() => {
    document.body.replaceChildren();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioAffixTemplatesComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  it("[C9] each inline affixation template fills prefix and suffix with its pair", () => {
    const host = mount("inline");
    const picked: Array<{ prefix: string; suffix: string }> = [];
    fixture.componentInstance.pickEvent.subscribe((event) => picked.push(event));
    const expected: Array<[string, string, string]> = [
      ["square", "[", "]"],
      ["double-square", "[[", "]]"],
      ["curly", "{", "}"],
      ["double-curly", "{{", "}}"],
      ["ticks", "'", "'"],
      ["triple-ticks", "'''", "'''"],
      ["quotes", '"', '"'],
      ["triple-quotes", '"""', '"""'],
    ];
    for (const [id, prefix, suffix] of expected) {
      const button = host.querySelector<HTMLButtonElement>(
        `[data-testid="prompt-studio-affix-${id}"] button`
      );
      expect(button, id).not.toBeNull();
      expect(button?.textContent?.trim().length, id).toBeGreaterThan(0);
      button!.click();
      fixture.detectChanges();
      expect(picked[picked.length - 1], id).toEqual({ prefix, suffix });
    }
    expect(picked).toHaveLength(expected.length);
  });

  it("[C10] each block template fills prefix and suffix with its marker on its own line", () => {
    const host = mount("block");
    const picked: Array<{ prefix: string; suffix: string }> = [];
    fixture.componentInstance.pickEvent.subscribe((event) => picked.push(event));
    const expected: Array<[string, string]> = [
      ["dashed", "---"],
      ["double", "==="],
      ["starred", "***"],
      ["quoted", '"""'],
    ];
    for (const [id, marker] of expected) {
      const button = host.querySelector<HTMLButtonElement>(
        `[data-testid="prompt-studio-affix-${id}"] button`
      );
      expect(button, id).not.toBeNull();
      button!.click();
      fixture.detectChanges();
      expect(picked[picked.length - 1], id).toEqual({
        prefix: `${marker}\n`,
        suffix: `\n${marker}`,
      });
    }
    expect(picked).toHaveLength(expected.length);
  });

  it("emits nothing while disabled", () => {
    const host = mount("inline");
    const picked: unknown[] = [];
    fixture.componentInstance.pickEvent.subscribe((event) => picked.push(event));
    fixture.componentRef.setInput("disabled", true);
    fixture.detectChanges();
    const button = host.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-affix-square"] button'
    );
    expect(button?.disabled).toBe(true);
    button!.click();
    expect(picked).toEqual([]);
  });
});

describe("affixation templates on the dataset page", () => {
  let page: ComponentFixture<DcfHarnessPromptStudioDatasetComponent>;
  let transport: ReturnType<typeof fakePromptStudioTransport>;

  const mountPage = async (): Promise<HTMLElement> => {
    TestBed.resetTestingModule();
    transport = fakePromptStudioTransport({
      datasetViews: {
        d1: promptStudioDatasetView({
          id: "d1",
          name: "Tickets",
          prefix: "",
          suffix: "",
          items: [promptStudioItem({ id: "i1", datasetId: "d1", order: 0, text: "greeting" })],
        }),
      },
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioDatasetComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      ],
    });
    NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
    translate();
    page = TestBed.createComponent(DcfHarnessPromptStudioDatasetComponent);
    document.body.appendChild(page.nativeElement);
    page.componentRef.setInput("dataset", await (transport as unknown as PromptStudioTransport).getDataset("d1"));
    page.detectChanges();
    await vi.waitFor(() => {
      page.detectChanges();
      expect(
        (page.nativeElement as HTMLElement).querySelector('[data-testid="prompt-studio-dataset-title"]')
      ).not.toBeNull();
    }, 4000);
    return page.nativeElement as HTMLElement;
  };

  afterEach(() => {
    page?.destroy();
    page = undefined as never;
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("[C9] the dataset page fills prefix and suffix from an inline template and stores them", async () => {
    const host = await mountPage();
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-affix-double-curly"] button')!.click();
    page.detectChanges();
    await vi.waitFor(() => {
      page.detectChanges();
      expect(
        host.querySelector<HTMLInputElement>('[data-testid="prompt-studio-dataset-prefix"] input')!.value
      ).toBe("{{");
    }, 4000);
    expect(
      host.querySelector<HTMLInputElement>('[data-testid="prompt-studio-dataset-suffix"] input')!.value
    ).toBe("}}");
    await vi.waitFor(() => {
      expect(transport["patchDataset"]).toHaveBeenCalledWith(
        "d1",
        expect.objectContaining({ prefix: "{{" })
      );
      expect(transport["patchDataset"]).toHaveBeenCalledWith(
        "d1",
        expect.objectContaining({ suffix: "}}" })
      );
    }, 4000);
    expect(
      host.querySelector('[data-testid="prompt-studio-dataset-preview"]')?.textContent?.trim()
    ).toBe("{{greeting}}");
  });

  it("[C10] the dataset page fills prefix and suffix from a block template and stores them", async () => {
    const host = await mountPage();
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-affix-quoted"] button')!.click();
    page.detectChanges();
    await vi.waitFor(() => {
      expect(transport["patchDataset"]).toHaveBeenCalledWith(
        "d1",
        expect.objectContaining({ prefix: '"""\n' })
      );
      expect(transport["patchDataset"]).toHaveBeenCalledWith(
        "d1",
        expect.objectContaining({ suffix: '\n"""' })
      );
    }, 4000);
    await vi.waitFor(() => {
      page.detectChanges();
      expect(
        host.querySelector('[data-testid="prompt-studio-dataset-preview"]')?.textContent?.trim()
      ).toBe('"""\ngreeting\n"""');
    }, 4000);
  });
});
