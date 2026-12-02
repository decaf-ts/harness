import { Component, computed, inject, input } from "@angular/core";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import type { PanelContribution } from "@decaf-ts/ui-decorators/plugin";
import { ContributionRegistry } from "./contribution-registry";
import { DecafContributionComponent } from "./contribution-renderer.component";
import { pluginSlotRoot } from "./slot-vocabulary";

const PANEL_WIDTHS: Record<string, string> = {
  sm: "16rem",
  md: "20rem",
  lg: "24rem",
};

/**
 * @description Slot outlet for contributed panels.
 * @summary Renders every catalog and local panel whose slot belongs to the
 * requested v1 root (including dotted descendants), ordered by `order` then
 * `weight`. The host page never edits its template to add a plugin panel: the
 * catalog revision drives the list, and each panel mounts through
 * {@link DecafContributionComponent} with its own error boundary.
 * @class DecafSlotComponent
 * @category Client
 */
@Component({
  selector: "decaf-slot",
  standalone: true,
  imports: [DecafContributionComponent, DecafTranslatePipe],
  template: `
    <div class="decaf-slot" [attr.data-slot]="slot()" [attr.data-slot-root]="root() ?? ''">
      @for (item of panels(); track track(item.contribution)) {
        <section
          class="decaf-slot__panel"
          [attr.data-contribution-id]="item.contribution.id"
          [attr.data-plugin-id]="item.contribution.pluginId ?? ''"
          [attr.data-layer]="item.contribution.layer ?? 'content'"
          [attr.data-collapsible]="item.contribution.collapsible ? 'true' : null"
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
      .decaf-slot {
        display: flex;
        flex-direction: column;
        gap: var(--dsw-alias-spacing-xs, 0.5rem);
        min-width: 0;
      }
      .decaf-slot__panel {
        min-width: 0;
        max-width: 100%;
      }
      .decaf-slot__panel[data-layer="over"] {
        z-index: 20;
      }
      .decaf-slot__panel[data-layer="under"] {
        z-index: 0;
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
export class DecafSlotComponent {
  private readonly registry = inject(ContributionRegistry);

  /** Slot key the outlet mounts; must belong to the frozen v1 vocabulary. */
  readonly slot = input.required<string>();

  /** The v1 root that owns {@link slot}. */
  readonly root = computed(() => pluginSlotRoot(this.slot()));

  /** Ordered panels for this slot. */
  readonly panels = computed(() => this.registry.panelsForSlot(this.slot()));

  /** Track panels by their namespaced id so revisions remount only changes. */
  track(contribution: PanelContribution): string {
    return `${contribution.kind}:${contribution.pluginId ?? "local"}:${contribution.id}`;
  }

  /** Compile contribution width/weight into inline flex styles. */
  panelStyle(contribution: PanelContribution): Record<string, string> {
    const style: Record<string, string> = {};
    const width = contribution.width;
    if (typeof width === "string" && width.length) {
      style["width"] = PANEL_WIDTHS[width] ?? width;
      style["flex"] = "0 0 auto";
    }
    if (typeof contribution.weight === "number") {
      style["flex-grow"] = String(contribution.weight);
    }
    return style;
  }
}
