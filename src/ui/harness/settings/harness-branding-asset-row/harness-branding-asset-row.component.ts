/**
 * @module harness-ui/settings/harness-branding-asset-row/harness-branding-asset-row.component
 * @description Settings row for one branding asset (logo or favicon).
 * @summary The settings item draws the label and description. Renders the library file upload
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
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormControl } from "@angular/forms";
import {
  DcfButtonComponent,
  DcfFileInputComponent,
  DcfImageComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { brandingMaxBytes, formatValidationError } from "@decaf-ts/harness/shared";
import type { BrandingTarget } from "@decaf-ts/harness/shared";
import { HarnessPreferencesService } from "../harness-preferences.service";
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
    DcfFileInputComponent,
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

  /** Size limit of the picker in MB: the cap the server enforces for this asset. */
  protected readonly maxFileSize = computed(
    () => brandingMaxBytes(this.target()) / 1024 / 1024
  );
  /** Form control handed to the library file input. */
  protected readonly uploadControl = new FormControl<string | null>(null);
  /** Whether an upload or delete request is in flight. */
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

  constructor() {
    // The library field refuses a wrong or too large file without a message and without an event.
    this.uploadControl.statusChanges
      .pipe(takeUntilDestroyed())
      .subscribe((status) => {
        if (status === "INVALID")
          this.error.set(`settings.branding.${this.target()}.description`);
      });
  }

  /**
   * @description Upload the chosen image to the branding endpoint
   * @param {{ value?: unknown }} event - file upload change event.
   * @return {Promise<void>} resolves once the upload settles.
   * @method
   */
  async handleUploadChange(event: {
    value?: unknown;
    event?: unknown;
  }): Promise<void> {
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
      // The preview shows the stored image: an empty picker lets the same file be chosen again.
      const picker = (event.event as Event | undefined)?.target;
      if (picker instanceof HTMLInputElement) picker.value = "";
    } catch (caught) {
      this.error.set(formatValidationError(caught));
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
      this.error.set(formatValidationError(caught));
    } finally {
      this.busy.set(false);
    }
  }
}
