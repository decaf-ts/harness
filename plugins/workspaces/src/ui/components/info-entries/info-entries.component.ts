/**
 * @module harness-workspaces/ui/components/info-entries/info-entries.component
 * @description Draws the entries of one place of the session info box.
 * @summary An entry of a plugin that is off says "Off" and leads to its settings; one with no component says "On" or
 * "Off"; the others draw their component, loaded the first time it is drawn.
 */
import { NgComponentOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from "@angular/core";
import { Router } from "@angular/router";
import { Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessInfoGroupComponent, harnessInfoRowTheme } from "@decaf-ts/harness-core/ui";
import { componentFailed, componentOf, isPluginActive, requestComponent, retryComponent } from "@decaf-ts/harness-core/ui/common";
import { TranslatePipe } from "@ngx-translate/core";
import { infoEntries, type InfoEntry, type InfoPlace } from "../info/info.registry";
import { harnessWorkspacesInfoEntriesTheme } from "./theme";

/**
 * @description Entries of the session info box (`ngx-decaf-harness-workspaces-info-entries`)
 * @class DcfHarnessWorkspacesInfoEntriesComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-info-entries",
  standalone: true,
  imports: [NgComponentOutlet, TranslatePipe, DcfHarnessInfoGroupComponent],
  templateUrl: "./info-entries.component.html",
  styleUrl: "./info-entries.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesInfoEntriesComponent {
  private readonly router = inject(Router, { optional: true });
  protected readonly theme = harnessWorkspacesInfoEntriesTheme;
  protected readonly rows = harnessInfoRowTheme;
  protected readonly componentOf = componentOf;
  protected readonly componentFailed = componentFailed;
  protected readonly retryComponent = retryComponent;
  protected readonly isPluginActive = isPluginActive;

  /** Which entries to draw. */
  readonly place = input.required<InfoPlace>();
  /** Values an entry may name in `hostInputs`. */
  readonly values = input<Readonly<Record<string, unknown>>>({});

  protected readonly entries = computed(() => infoEntries(this.place()));
  private readonly inputMap = computed(() => {
    const values = this.values();
    return new Map(
      this.entries().map((entry) => [
        entry.id,
        Object.fromEntries((entry.hostInputs ?? []).filter((name) => name in values).map((name) => [name, values[name]])),
      ])
    );
  });

  constructor() {
    effect(() => {
      for (const entry of this.entries()) {
        if (entry.loadComponent && isPluginActive(entry.pluginId)) untracked(() => requestComponent(entry));
      }
    });
  }

  protected inputsOf(entry: InfoEntry): Record<string, unknown> {
    return this.inputMap().get(entry.id) ?? {};
  }

  protected settingsHref(entry: InfoEntry): string {
    return `/settings/${encodeURIComponent(entry.settingsKey ?? entry.pluginId)}`;
  }

  /** Follows the settings link through the router when there is one. */
  protected handleSettings(event: MouseEvent, entry: InfoEntry): void {
    if (!this.router) return;
    event.preventDefault();
    void this.router.navigateByUrl(this.settingsHref(entry));
  }
}
