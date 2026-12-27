/**
 * @module harness-core/ui/components/settings/asset-row
 * @description Settings row for one branding asset (logo or favicon).
 * @summary The settings item draws the label and description. The row is the library file
 * input, fed with the stored asset: it shows the preview instead of the field, and its Remove
 * only brings the field back. Nothing here deletes a stored asset, and an empty value is never
 * sent. Uploads travel as JSON base64 to `PUT /branding/:target` and the server's error message
 * renders in the row on failure.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from "@angular/core";
import { FormControl } from "@angular/forms";
import {
  DcfFileInputComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { brandingMaxBytes, formatValidationError } from "@decaf-ts/harness/shared";
import type { BrandingTarget } from "@decaf-ts/harness/shared";
import { HarnessPreferencesService } from "../../../preferences/harness-preferences.service";
import { harnessBrandingAssetRowTheme } from "./theme";
import type { IHarnessBrandingAssetRowTheme } from "./theme";

/** Parses the first data URL emitted by the file upload into its type and base64 payload. */
function parseDataUrl(
  value: unknown
): { contentType: string; data: string } | null {
  let candidate: unknown = value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (Array.isArray(parsed)) candidate = parsed[0];
      else candidate = parsed;
    } catch {
      candidate = value;
    }
  }
  if (typeof candidate !== "string") return null;
  const match = /^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/s.exec(candidate);
  if (!match) return null;
  const contentType = match[1].trim().toLowerCase();
  const data = match[2].replace(/\s+/g, "");
  if (!contentType || !data) return null;
  return { contentType, data };
}

/** The stored image as a data URL, the only form the library previews; the URL when it cannot be read. */
async function readStored(url: string): Promise<string> {
  try {
    const response = await fetch(url);
    if (!response.ok) return url;
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return url;
  }
}

/**
 * @description Branding asset upload row (logo or favicon).
 * @class HarnessBrandingAssetRowComponent
 * @memberOf module:harness-core/ui/components/settings/asset-row
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-branding-asset-row",
  standalone: true,
  imports: [DcfFileInputComponent, DcfTranslatePipe],
  templateUrl: "./asset-row.component.html",
  styleUrl: "./asset-row.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessBrandingAssetRowComponent {
  /** Tailwind class slots of the row. */
  readonly theme: IHarnessBrandingAssetRowTheme = harnessBrandingAssetRowTheme;
  private readonly preferences = inject(HarnessPreferencesService);

  /** Asset target handled by this row. */
  readonly target = input<BrandingTarget>("logo");

  /** Size limit of the picker in MB: the cap the server enforces for this asset. */
  protected readonly maxFileSize = computed(
    () => brandingMaxBytes(this.target()) / 1024 / 1024
  );
  /** Form control handed to the library file input. */
  protected readonly uploadControl = new FormControl<string | null>(null);
  /** Whether an upload is in flight. */
  protected readonly busy = signal(false);
  /** Error shown in the row: the message of the server, or a translation key. */
  protected readonly error = signal<string | null>(null);

  /** Current stored version of the target asset. */
  protected readonly version = computed(() => {
    const branding = this.preferences.branding();
    return this.target() === "logo"
      ? branding.logoVersion
      : branding.faviconVersion;
  });
  /** Data URL of the stored asset as the row last knew it: what a failed upload goes back to. */
  private stored: string | null = null;

  constructor() {
    effect(() => {
      const version = this.version();
      untracked(() => void this.showStored(version));
    });
  }

  /** Feeds the stored asset to the field, unless the user already chose or removed a file. */
  private async showStored(version: number): Promise<void> {
    if (!(version > 0) || !this.uploadControl.pristine) return;
    const value = await readStored(this.preferences.assetUrl(this.target(), version));
    if (version !== this.version()) return;
    this.stored = value;
    if (!this.uploadControl.pristine) return;
    this.uploadControl.setValue(value);
  }

  /**
   * @description Upload the chosen image to the branding endpoint
   * @param {{ value?: unknown }} event - file upload change event.
   * @return {Promise<void>} resolves once the upload settles.
   * @method
   */
  async handleUploadChange(event: { value?: unknown }): Promise<void> {
    const parsed = parseDataUrl(event?.value);
    if (!parsed || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.preferences.uploadBrandingAsset(
        this.target(),
        parsed.contentType,
        parsed.data
      );
      this.stored = event.value as string;
    } catch (caught) {
      // The refused file was not saved: the row goes back to what is stored.
      this.uploadControl.reset(this.stored);
      this.error.set(formatValidationError(caught));
    } finally {
      this.busy.set(false);
    }
  }
}
