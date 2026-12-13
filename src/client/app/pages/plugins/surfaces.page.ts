import { Component, computed, effect, inject, input, signal } from "@angular/core";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { MarketplacePanelComponent } from "./marketplace-panel.component";
import { CreatorConsoleComponent } from "./creator-console.component";
import { InboxPanelComponent } from "./inbox-panel.component";
import { AuditPanelComponent } from "./audit-panel.component";
import { PluginDetailPanelComponent } from "./plugin-detail-panel.component";
import { HarnessApiClient } from "../../services/harness-api.client";

const SURFACE_PAGE_STYLES = `
  :host {
    display: block;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow-y: auto;
    padding: 36px 48px 48px;
    background: var(--dsw-alias-bg-base);
  }

  @media (max-width: 768px) {
    :host {
      padding: 24px 16px 32px;
    }
  }
`;

/**
 * @description Full-page host for the extensions marketplace surface
 * @summary Deep-link route target for `/extensions`. Wraps the shared
 * marketplace panel with the page padding used by the other harness pages.
 * @class ExtensionsPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-extensions-page",
  standalone: true,
  imports: [MarketplacePanelComponent],
  styles: [SURFACE_PAGE_STYLES],
  template: `<ngx-harness-marketplace-panel />`,
})
export class ExtensionsPage {}

/**
 * @description Full-page plugin detail route target (`/extensions/:extensionId`)
 * @summary Resolves the route id (plugin package name or short manifest id) to
 * the installed plugin's package name through `GET /plugins`, then renders the
 * README / contributions / info panel. Unknown ids fall back to the raw id so
 * the panel's own error state explains the miss.
 * @class ExtensionDetailPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-extension-detail-page",
  standalone: true,
  imports: [PluginDetailPanelComponent, DecafTranslatePipe],
  styles: [SURFACE_PAGE_STYLES],
  template: `
    @if (name()) {
      <ngx-harness-plugin-detail [pluginName]="resolved()" />
    } @else {
      <p role="status">{{ "harness.plugins.detail.loading" | translate }}</p>
    }
  `,
})
export class ExtensionDetailPage {
  private readonly api = inject(HarnessApiClient);

  readonly extensionId = input<string>("");
  readonly name = signal<string>("");

  readonly resolved = computed(() => this.name() || this.extensionId());

  constructor() {
    effect(() => {
      const id = this.extensionId();
      if (!id) return;
      void this.resolve(id);
    });
  }

  private async resolve(id: string): Promise<void> {
    try {
      const plugins = await this.api.plugins();
      const match = plugins.find(
        (plugin) =>
          plugin.name === id ||
          (plugin as { id?: string }).id === id ||
          plugin.name.endsWith(`/${id}`) ||
          plugin.name.includes(id),
      );
      this.name.set(match?.name ?? id);
    } catch {
      this.name.set(id);
    }
  }
}

/**
 * @description Full-page host for the creator console surface
 * @summary Deep-link route target for `/creator`.
 * @class CreatorPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-creator-page",
  standalone: true,
  imports: [CreatorConsoleComponent],
  styles: [SURFACE_PAGE_STYLES],
  template: `<ngx-harness-creator-console />`,
})
export class CreatorPage {}

/**
 * @description Full-page host for the inbox surface
 * @summary Deep-link route target for `/inbox`.
 * @class InboxPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-inbox-page",
  standalone: true,
  imports: [InboxPanelComponent],
  styles: [SURFACE_PAGE_STYLES],
  template: `<ngx-harness-inbox-panel />`,
})
export class InboxPage {}

/**
 * @description Full-page host for the audit surface
 * @summary Deep-link route target for `/audit`.
 * @class AuditPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-audit-page",
  standalone: true,
  imports: [AuditPanelComponent],
  styles: [SURFACE_PAGE_STYLES],
  template: `<ngx-harness-audit-panel />`,
})
export class AuditPage {}
