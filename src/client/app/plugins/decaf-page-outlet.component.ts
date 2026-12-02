import { Component, computed, inject, input } from "@angular/core";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router } from "@angular/router";
import { filter, map, startWith } from "rxjs/operators";
import type { PageContribution } from "@decaf-ts/ui-decorators/plugin";
import { ContributionRegistry } from "./contribution-registry";
import { DecafContributionComponent } from "./contribution-renderer.component";

/**
 * @description Routed outlet for contributed pages.
 * @summary Renders the page contribution matching an explicit `path`/`pageId`
 * or, when neither is supplied, the active router URL. Page components mount
 * through the same contribution renderer as panels, so a broken plugin page
 * cannot crash the residual host route.
 * @class DecafPageOutletComponent
 * @category Client
 */
@Component({
  selector: "decaf-page-outlet",
  standalone: true,
  imports: [DecafContributionComponent, DecafTranslatePipe],
  template: `
    <div class="decaf-page-outlet" [attr.data-page-target]="target() ?? ''">
      @for (item of pages(); track track(item.contribution)) {
        <article
          class="decaf-page-outlet__page"
          [attr.data-contribution-id]="item.contribution.id"
          [attr.data-plugin-id]="item.contribution.pluginId ?? ''"
          [attr.aria-label]="(item.contribution.title ?? item.contribution.id) | translate"
        >
          <decaf-contribution
            [contribution]="item.contribution"
            [component]="item.component ?? undefined"
          />
        </article>
      }
      <ng-content />
    </div>
  `,
  styles: [
    `
      .decaf-page-outlet {
        display: contents;
      }
      .decaf-page-outlet__page {
        display: block;
        min-width: 0;
      }
      .decaf-contribution__state {
        margin: 0;
        font-size: 0.8125rem;
        color: var(--dsw-alias-label-secondary, #6b7280);
      }
      .decaf-contribution__state--error {
        color: var(--dsw-alias-label-danger, #b91c1c);
      }
    `,
  ],
})
export class DecafPageOutletComponent {
  private readonly registry = inject(ContributionRegistry);
  private readonly router = inject(Router);

  /** Explicit page id to render. */
  readonly pageId = input<string | undefined>(undefined);

  /** Explicit route path to render. */
  readonly path = input<string | undefined>(undefined);

  /** Active router URL, tracked as a signal for the implicit outlet form. */
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  /** The page id, path, or URL this outlet is matching. */
  readonly target = computed(
    () => this.pageId() ?? this.path() ?? this.currentUrl(),
  );

  /** Matching page contributions. */
  readonly pages = computed(() => this.registry.pagesFor(this.target()));

  /** Track pages by their namespaced id so revisions remount only changes. */
  track(contribution: PageContribution): string {
    return `${contribution.kind}:${contribution.pluginId ?? "local"}:${contribution.id}`;
  }
}
