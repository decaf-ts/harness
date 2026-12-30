import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ComponentFixture } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BRANDING_MAX_BYTES } from "@decaf-ts/harness/shared";
import type { BrandingTarget } from "@decaf-ts/harness/shared";
import { HarnessPreferencesService } from "../../../preferences/harness-preferences.service";
import { HarnessBrandingAssetRowComponent } from "./asset-row.component";

describe("HarnessBrandingAssetRowComponent", () => {
  let fixture: ComponentFixture<HarnessBrandingAssetRowComponent>;
  const uploadBrandingAsset = vi.fn(async (): Promise<number> => 1);
  const removeBrandingAsset = vi.fn(async () => undefined);

  function mount(target: BrandingTarget, version = 0): HTMLElement {
    uploadBrandingAsset.mockClear();
    removeBrandingAsset.mockClear();
    TestBed.configureTestingModule({
      imports: [HarnessBrandingAssetRowComponent],
      providers: [
        provideTranslateService(),
        {
          provide: HarnessPreferencesService,
          useValue: {
            branding: signal({ logoVersion: version, faviconVersion: version }),
            assetUrl: (name: string, v: number) => `/branding/${name}?v=${v}`,
            uploadBrandingAsset,
            removeBrandingAsset,
          },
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

  const picker = (root: HTMLElement) => root.querySelector('input[type="file"]');
  const preview = (root: HTMLElement) => root.querySelector("[data-file-input-preview]");

  async function shown(root: HTMLElement): Promise<void> {
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(preview(root)).not.toBeNull();
    });
  }

  function stubAsset(): ReturnType<typeof vi.fn> {
    // A plain object: the FileReader of the test DOM reads only its own Blob, not the one of a Node Response.
    const fetched = vi.fn(async () => ({ ok: true, blob: async () => new Blob(["x"], { type: "image/png" }) }));
    vi.stubGlobal("fetch", fetched);
    return fetched;
  }

  afterEach(() => {
    fixture?.destroy();
    vi.unstubAllGlobals();
  });

  it("previews the stored asset in place of the field; Remove only brings the field back", async () => {
    const fetched = stubAsset();
    const root = mount("logo", 3);
    await shown(root);
    expect(fetched).toHaveBeenCalledWith("/branding/logo?v=3");
    expect(picker(root)).toBeNull();
    expect(preview(root)?.querySelector("img")?.getAttribute("src")).toMatch(/^data:image\/png;base64,/);

    preview(root)!.querySelector<HTMLButtonElement>("[data-file-input-remove] button")!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(picker(root)).not.toBeNull();
    expect(preview(root)).toBeNull();
    expect(uploadBrandingAsset).not.toHaveBeenCalled();
    expect(removeBrandingAsset).not.toHaveBeenCalled();
  });

  it("never sends an empty value", async () => {
    mount("logo");
    for (const value of [undefined, null, "", "data:image/png;base64,"])
      await fixture.componentInstance.handleUploadChange({ value });
    expect(uploadBrandingAsset).not.toHaveBeenCalled();
    expect(removeBrandingAsset).not.toHaveBeenCalled();
  });

  it("shows the server message and goes back to the stored image when the upload fails", async () => {
    stubAsset();
    const root = mount("logo", 1);
    await shown(root);
    preview(root)!.querySelector<HTMLButtonElement>("[data-file-input-remove] button")!.click();
    fixture.detectChanges();
    uploadBrandingAsset.mockRejectedValueOnce(new Error("Logo refused"));
    await choose(root, 8);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="branding-asset-error"]')?.textContent).toContain("Logo refused");
    });
    await shown(root);
  });

  it("is one compact file field, without the drop zone", () => {
    const root = mount("logo");
    expect(root.querySelectorAll('input[type="file"]')).toHaveLength(1);
    expect(root.querySelector("ngx-decaf-file-upload")).toBeNull();
  });

  it.each(["logo", "favicon"] as const)("accepts a %s up to the cap of the server and refuses one byte more", async (target) => {
    const root = mount(target);
    await choose(root, BRANDING_MAX_BYTES[target] + 1);
    expect(uploadBrandingAsset).not.toHaveBeenCalled();
    const alerts = root.querySelectorAll('[role="alert"]');
    expect(alerts).toHaveLength(1);
    expect(alerts[0].textContent).toContain("component.file_upload.errors.max_size");

    await choose(root, BRANDING_MAX_BYTES[target]);
    await vi.waitFor(() => expect(uploadBrandingAsset).toHaveBeenCalledTimes(1));
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(preview(root)).not.toBeNull();
    expect(picker(root)).toBeNull();
  });
});
