import { Component, computed, inject } from "@angular/core";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import type { PanelContribution } from "@decaf-ts/ui-decorators/plugin";
import { ContributionRegistry } from "./contribution-registry";
import { DecafContributionComponent } from "./contribution-renderer.component";

const LAYER_Z_INDEX: Record<string, number> = {
  under: 0,
  content: 10,
  over: 100,
};

/**
 * @description Floating/or layered panel outlet for `desktop.overlay`.
 * @summary A single generic outlet renders pets, wallpaper effects, and any
 * other `desktop.overlay` contribution without per-plugin host code. Panels
 * stack by `layer` then `z`, and `position`/`pointerEvents` map directly to the
 * inline fixed placement the contribution declares.
 * @class DecafDesktopOverlayComponent
 * @category Client
 */
@Component({
  selector: "decaf-desktop-overlay",
  standalone: true,
  imports: [DecafContributionComponent, DecafTranslatePipe],
  template: `
    <div class="decaf-desktop-overlay" aria-live="off">
      @for (item of panels(); track track(item.contribution)) {
        <section
          class="decaf-desktop-overlay__panel"
          [attr.data-contribution-id]="item.contribution.id"
          [attr.data-plugin-id]="item.contribution.pluginId ?? ''"
          [attr.data-layer]="item.contribution.layer ?? 'over'"
          [attr.aria-label]="(item.contribution.title ?? item.contribution.id) | translate"
          [style]="panelStyle(item.contribution)"
        >
          <decaf-contribution
            [contribution]="item.contribution"
            [component]="item.component ?? undefined"
          />
        </section>
      }
    </div>
  `,
  styles: [
    `
      .decaf-desktop-overlay {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 100;
      }
      .decaf-desktop-overlay__panel {
        position: fixed;
        max-width: min(24rem, 90vw);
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
export class DecafDesktopOverlayComponent {
  private readonly registry = inject(ContributionRegistry);

  /** `desktop.overlay` panels in order/weight order. */
  readonly panels = computed(() =>
    this.registry.panelsForSlot("desktop.overlay"),
  );

  /** Track panels by their namespaced id so revisions remount only changes. */
  track(contribution: PanelContribution): string {
    return `${contribution.kind}:${contribution.pluginId ?? "local"}:${contribution.id}`;
  }

  /** Fixed placement, stacking, and pointer passthrough from the contribution. */
  panelStyle(contribution: PanelContribution): Record<string, string> {
    const style: Record<string, string> = {
      "pointer-events": contribution.pointerEvents ?? "auto",
      "z-index": String(
        contribution.z ??
          LAYER_Z_INDEX[contribution.layer ?? "over"] ??
          LAYER_Z_INDEX["over"],
      ),
    };
    const position = contribution.position;
    if (position) {
      if (typeof position.top === "number") style["top"] = `${position.top}px`;
      if (typeof position.right === "number")
        style["right"] = `${position.right}px`;
      if (typeof position.bottom === "number")
        style["bottom"] = `${position.bottom}px`;
      if (typeof position.left === "number")
        style["left"] = `${position.left}px`;
    }
    if (typeof contribution.width === "string" && contribution.width.length) {
      style["width"] = contribution.width;
    }
    return style;
  }
}
