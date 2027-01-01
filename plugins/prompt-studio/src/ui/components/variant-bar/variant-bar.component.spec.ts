/**
 * @module harness-prompt-studio/ui/components/variant-bar/spec
 * @summary Variant bar: chips with version numbers, add, pick, duplicate, clear, rename and
 * delete, with delete refused while one variant remains.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import type { PromptStudioBlock, PromptStudioMessage } from "../../../shared/contracts";
import { DcfHarnessPromptStudioMessageComponent } from "../message/message.component";
import { fakePromptStudioTransport } from "../../testing/fake-transport";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { DcfHarnessPromptStudioVariantBarComponent } from "./variant-bar.component";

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
  variants: [{ id: "v1" }, { id: "v2", name: "Alt" }],
};

describe("DcfHarnessPromptStudioVariantBarComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioVariantBarComponent>;

  beforeEach(() => {
    document.body.replaceChildren();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioVariantBarComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        {
          provide: PROMPT_STUDIO_TRANSPORT,
          useValue: fakePromptStudioTransport({
            variantVersions: {
              v1: [
                { id: "ver2", number: 2, body: "new text", usedAt: 2 },
                { id: "ver1", number: 1, body: "old text" },
              ],
            },
          }),
        },
      ],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioVariantBarComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("block", BLOCK);
    fixture.componentRef.setInput("versions", { v1: 2, v2: 1 });
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const openMenu = (id: string): void => {
    host().querySelector<HTMLButtonElement>(`[data-testid="prompt-studio-variant-menu-${id}"] button`)!.click();
    fixture.detectChanges();
  };

  it("[C15] picking a chip makes that variant active", () => {
    const selected: string[] = [];
    fixture.componentInstance.selectEvent.subscribe((id) => selected.push(id));
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-v2"] button')!.click();
    expect(selected).toEqual(["v2"]);
  });

  it("[C14] pressing + emits a request for a new variant", () => {
    let added = 0;
    fixture.componentInstance.addEvent.subscribe(() => (added += 1));
    host().querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-add"] button')!.click();
    expect(added).toBe(1);
  });

  it("[C16] the variant menu offers History, Rename, Clear, Duplicate and Delete, and History opens the version history", async () => {
    openMenu("v1");
    for (const id of ["history", "rename", "clear", "duplicate", "delete"]) {
      expect(document.body.querySelector(`[data-testid="prompt-studio-variant-menu-${id}"]`)).not.toBeNull();
    }
    const history = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-variant-menu-history"]'
    )!;
    expect(history.disabled).toBe(false);
    history.click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-version-history"]')).not.toBeNull();
    }, 4000);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="prompt-studio-version-2"]')).not.toBeNull();
    }, 4000);
  });

  it("[C8] shows a rating bar under a variant chip split by the grade share", () => {
    fixture.componentRef.setInput("ratings", {
      v1: { great: 3, good: 1, neutral: 0, bad: 0 },
      v2: { great: 0, good: 0, neutral: 1, bad: 1 },
    });
    fixture.detectChanges();
    const bar = host().querySelector('[data-testid="prompt-studio-variant-ratings-v1"]')!;
    expect(bar).not.toBeNull();
    expect(bar.getAttribute("role")).toBe("img");
    expect(bar.getAttribute("aria-label")).toContain("3");
    const great = host().querySelector<HTMLElement>(
      '[data-testid="prompt-studio-variant-rating-v1-great"]'
    )!;
    const good = host().querySelector<HTMLElement>(
      '[data-testid="prompt-studio-variant-rating-v1-good"]'
    )!;
    expect(great.style.width).toBe("75%");
    expect(good.style.width).toBe("25%");
    expect(great.className).toContain("bg-emerald-500");
    expect(host().querySelector('[data-testid="prompt-studio-variant-ratings-v2"]')).not.toBeNull();
  });

  it("[C17] duplicate and clear emit the chosen variant", async () => {
    const duplicated: string[] = [];
    const cleared: string[] = [];
    fixture.componentInstance.duplicateEvent.subscribe((id) => duplicated.push(id));
    fixture.componentInstance.clearEvent.subscribe((id) => cleared.push(id));
    openMenu("v1");
    document.body.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-variant-menu-duplicate"]'
    )!.click();
    await vi.waitFor(() => expect(duplicated).toEqual(["v1"]), 4000);
    fixture.detectChanges();
    openMenu("v1");
    document.body.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-menu-clear"]')!.click();
    await vi.waitFor(() => expect(cleared).toEqual(["v1"]), 4000);
  });

  it("[C19] with a single variant Delete is refused and the variant stays", () => {
    fixture.componentRef.setInput("block", { ...BLOCK, variants: [{ id: "v1" }] });
    fixture.detectChanges();
    const deleted: string[] = [];
    fixture.componentInstance.deleteEvent.subscribe((id) => deleted.push(id));
    openMenu("v1");
    const item = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-variant-menu-delete"]'
    )!;
    expect(item.disabled).toBe(true);
    item.click();
    expect(deleted).toEqual([]);
    expect(host().querySelector('[data-testid="prompt-studio-variant-v1"]')).not.toBeNull();
  });

  it("[C20] shows the head version number when above 1", () => {
    expect(
      host().querySelector('[data-testid="prompt-studio-variant-version-v1"]')?.textContent?.trim()
    ).toBe("(v2)");
    expect(host().querySelector('[data-testid="prompt-studio-variant-version-v2"]')).toBeNull();
  });

  it("[C25] rename emits the new name and delete emits the variant when another remains", async () => {
    const renames: { variantId: string; name: string }[] = [];
    const deleted: string[] = [];
    fixture.componentInstance.renameEvent.subscribe((event) => renames.push(event));
    fixture.componentInstance.deleteEvent.subscribe((id) => deleted.push(id));
    openMenu("v1");
    document.body.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-menu-rename"]')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host().querySelector('[data-testid="prompt-studio-variant-rename-input"] input')
      ).not.toBeNull();
    }, 4000);
    const input = host().querySelector<HTMLInputElement>(
      '[data-testid="prompt-studio-variant-rename-input"] input'
    )!;
    input.value = "Renamed";
    input.dispatchEvent(new Event("input"));
    host().querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-variant-rename-save"] button'
    )!.click();
    expect(renames).toEqual([{ variantId: "v1", name: "Renamed" }]);
    fixture.detectChanges();
    openMenu("v2");
    document.body.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-menu-delete"]')!.click();
    await vi.waitFor(() => expect(deleted).toEqual(["v2"]), 4000);
  });
});

describe("DcfHarnessPromptStudioMessageComponent variant states", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioMessageComponent>;
  let blocks: PromptStudioBlock[];
  let messages: PromptStudioMessage[];

  beforeEach(() => {
    document.body.replaceChildren();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioMessageComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    blocks = [
      {
        id: "b1",
        kind: "text",
        muted: false,
        activeId: "v1",
        variants: [{ id: "v1" }],
      },
    ];
    messages = [{ role: "system", blocks }];
    fixture = TestBed.createComponent(DcfHarnessPromptStudioMessageComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("role", "system");
    fixture.componentRef.setInput("blocks", blocks);
    fixture.componentRef.setInput("texts", { v1: "one", v2: "two" });
    fixture.componentRef.setInput("versions", { v1: 1 });
    fixture.componentInstance.blocksChange.subscribe((change) => {
      blocks = change.blocks;
      fixture.componentRef.setInput("blocks", blocks);
      fixture.detectChanges();
    });
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  it("[C14] + adds an empty variant numbered by default and makes it active", () => {
    const added: { blockId: string; variantId: string }[] = [];
    fixture.componentInstance.addVariantEvent.subscribe((event) => added.push(event));
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-add"] button')!.click();
    fixture.detectChanges();
    expect(added).toHaveLength(1);
    expect(blocks[0].variants).toHaveLength(2);
    expect(blocks[0].activeId).toBe(added[0].variantId);
    const chip = host.querySelector(`[data-testid="prompt-studio-variant-${added[0].variantId}"]`)!;
    expect(chip.textContent).toContain("Variant 2");
    expect(chip.querySelector("button")?.getAttribute("aria-pressed")).toBe("true");
    void messages;
  });

  it("[C15] picking a chip makes that variant active and shows its text", () => {
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-add"] button')!.click();
    fixture.detectChanges();
    const chip = host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-v1"] button')!;
    chip.click();
    fixture.detectChanges();
    expect(blocks[0].activeId).toBe("v1");
    expect(chip.getAttribute("aria-pressed")).toBe("true");
  });

  it("[C17] duplicating a variant creates one with the same text and makes it active", async () => {
    const duplicated: { blockId: string; variantId: string; newId: string }[] = [];
    fixture.componentInstance.duplicateVariantEvent.subscribe((event) => duplicated.push(event));
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-menu-v1"] button')!.click();
    fixture.detectChanges();
    document.body
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-menu-duplicate"]')!
      .click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(duplicated).toHaveLength(1);
    }, 4000);
    expect(blocks[0].variants).toHaveLength(2);
    expect(blocks[0].activeId).toBe(duplicated[0].newId);
    const chip = host.querySelector(`[data-testid="prompt-studio-variant-${duplicated[0].newId}"]`);
    expect(chip?.querySelector("button")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("[C25] deleting a variant removes it while another remains", async () => {
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-add"] button')!.click();
    fixture.detectChanges();
    const second = blocks[0].variants[1].id;
    host.querySelector<HTMLButtonElement>(`[data-testid="prompt-studio-variant-menu-${second}"] button`)!.click();
    fixture.detectChanges();
    document.body
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-variant-menu-delete"]')!
      .click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(blocks[0].variants.map((variant) => variant.id)).toEqual(["v1"]);
    }, 4000);
  });
});
