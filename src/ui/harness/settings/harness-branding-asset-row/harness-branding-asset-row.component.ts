/**
 * @module harness-ui/settings/harness-branding-asset-row/harness-branding-asset-row.component
 * @description Settings row for one branding asset (logo or favicon).
 * @summary Renders the row label and description, the library file upload
 * control, the current asset preview and a remove button shown only while the
 * asset is set. Uploads travel as JSON base64 to `PUT /branding/:target` and
 * the server's error message renders in the row on failure.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from "@angular/core";
import { FormControl } from "@angular/forms";
import {
  DcfButtonComponent,
  DcfFileUploadComponent,
  DcfImageComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import type { BrandingTarget } from "@decaf-ts/harness/shared";
import { HarnessPreferencesService } from "../harness-preferences.service";
import { harnessBrandingAssetRowTheme } from "./theme";
import type { IHarnessBrandingAssetRowTheme } from "./theme";

/** Maximum file size offered by the library picker, in MB (the server enforces exact caps). */
const PICKER_MAX_FILE_SIZE_MB = 2;

/** Extracts a readable message from an unknown rejection. */
function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const unwrapped = raw.replace(/^\[[^\]]+\]\[\d+\]\s*/, "");
  const match = /^Harness REST \w+ .+ failed: ([\s\S]*) \(HTTP \d+\)$/.exec(
    unwrapped
  );
  const detail = match ? match[1] : unwrapped;
  return detail.replace(/^\[[^\]]+\]\[\d+\]\s*/, "").trim() || raw;
}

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

/**
 * @description Branding asset upload row (logo or favicon).
 * @class HarnessBrandingAssetRowComponent
 * @memberOf module:harness-ui/settings/harness-branding-asset-row/harness-branding-asset-row.component
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-branding-asset-row",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfFileUploadComponent,
    DcfImageComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./harness-branding-asset-row.component.html",
  styleUrl: "./harness-branding-asset-row.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessBrandingAssetRowComponent {
  /** Tailwind class slots of the row. */
  readonly theme: IHarnessBrandingAssetRowTheme = harnessBrandingAssetRowTheme;
  private readonly preferences = inject(HarnessPreferencesService);

  /** Asset target handled by this row. */
  readonly target = input<BrandingTarget>("logo");
  /** Translation key of the row label. */
  readonly label = input<string>("");
  /** Translation key of the row description. */
  readonly helperText = input<string>("");

  /** Picker size limit in MB; the server enforces the exact byte caps. */
  protected readonly pickerMaxFileSize = PICKER_MAX_FILE_SIZE_MB;
  /** Form control handed to the library file upload. */
  protected readonly uploadControl = new FormControl<string | null>(null);
  /** Whether an upload or delete request is in flight. */
  protected readonly busy = signal(false);
  /** Server or parsing error shown in the row. */
  protected readonly error = signal<string | null>(null);

  /** Current stored version of the target asset. */
  protected readonly version = computed(() => {
    const branding = this.preferences.branding();
    return this.target() === "logo"
      ? branding.logoVersion
      : branding.faviconVersion;
  });
  /** Preview URL of the stored asset, or `null` while unset. */
  protected readonly previewUrl = computed(() => {
    const version = this.version();
    return version > 0
      ? this.preferences.assetUrl(this.target(), version)
      : null;
  });
  /** Translation key of the preview alternative text. */
  protected readonly previewAltKey = computed(
    () => `settings.branding.${this.target()}.preview`
  );
  /** Translation key of the remove button label. */
  protected readonly removeLabelKey = computed(
    () => `settings.branding.${this.target()}.remove`
  );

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
    } catch (caught) {
      this.error.set(errorMessage(caught));
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * @description Remove the stored asset
   * @return {Promise<void>} resolves once the removal settles.
   * @method
   */
  async handleRemove(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.preferences.removeBrandingAsset(this.target());
    } catch (caught) {
      this.error.set(errorMessage(caught));
    } finally {
      this.busy.set(false);
    }
  }
}
