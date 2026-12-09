import { Component } from "@angular/core";
import { MarketplacePanelComponent } from "./marketplace-panel.component";
import { CreatorConsoleComponent } from "./creator-console.component";
import { InboxPanelComponent } from "./inbox-panel.component";
import { AuditPanelComponent } from "./audit-panel.component";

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
