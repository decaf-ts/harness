import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ComponentFixture } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BRANDING_MAX_BYTES } from "@decaf-ts/harness/shared";
import type { BrandingTarget } from "@decaf-ts/harness/shared";
import { HarnessPreferencesService } from "../harness-preferences.service";
import { HarnessBrandingAssetRowComponent } from "./harness-branding-asset-row.component";

describe("HarnessBrandingAssetRowComponent", () => {
  let fixture: ComponentFixture<HarnessBrandingAssetRowComponent>;
  const uploadBrandingAsset = vi.fn(async () => undefined);

  function mount(target: BrandingTarget): HTMLElement {
    uploadBrandingAsset.mockClear();
    TestBed.configureTestingModule({
      imports: [HarnessBrandingAssetRowComponent],
      providers: [
        provideTranslateService(),
        {
          provide: HarnessPreferencesService,
          useValue: { branding: signal({ logoVersion: 0, faviconVersion: 0 }), uploadBrandingAsset },
        },
      ],
    });
    fixture = TestBed.createComponent(HarnessBrandingAssetRowComponent);
    fixture.componentRef.setInput("target", target);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  async function choose(root: HTMLElement, bytes: number): Promise<void> {
    const picker = root.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File([new Uint8Array(bytes)], "logo.png", { type: "image/png" });
    Object.defineProperty(picker, "files", { value: [file], configurable: true });
    picker.dispatchEvent(new Event("change"));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => fixture?.destroy());

  it("is one compact file field, without the drop zone", () => {
    const root = mount("logo");
    expect(root.querySelectorAll('input[type="file"]')).toHaveLength(1);
    expect(root.querySelector("ngx-decaf-file-upload")).toBeNull();
  });

  it.each(["logo", "favicon"] as const)("accepts a %s up to the cap of the server and refuses one byte more", async (target) => {
    const root = mount(target);
    await choose(root, BRANDING_MAX_BYTES[target] + 1);
    expect(uploadBrandingAsset).not.toHaveBeenCalled();
    expect(root.querySelector('[role="alert"]')?.textContent).toBe(`settings.branding.${target}.description`);

    await choose(root, BRANDING_MAX_BYTES[target]);
    await vi.waitFor(() => expect(uploadBrandingAsset).toHaveBeenCalledTimes(1));
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });
});
