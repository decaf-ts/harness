import { Component, OnDestroy, OnInit, inject } from "@angular/core";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { ContributionRegistry } from "../../plugins/contribution-registry";
import { PluginAssetResolver } from "../../plugins/plugin-asset-resolver";
import { DecafSlotComponent } from "../../plugins/decaf-slot.component";
import { DecafPageOutletComponent } from "../../plugins/decaf-page-outlet.component";
import { DecafDesktopOverlayComponent } from "../../plugins/decaf-desktop-overlay.component";
import {
  SAMPLE_CONTRIBUTIONS,
  SAMPLE_THEME_CONTRIBUTIONS,
} from "../../plugins/sample-contributions";

/**
 * @description Development surface that renders one sample in every v1 outlet.
 * @summary Registers the sample contribution set locally, then mounts the
 * `sidebar`, `dock`, `chat-region`, `pages`, and `desktop.overlay` outlets. The
 * registrations are removed on destroy, proving the registry's local disposal
 * path; each sample model wires a click through the existing `@uion` decorator.
 * @class PluginDemoPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-plugin-demo-page",
  templateUrl: "./plugin-demo.page.html",
  styleUrls: ["./plugin-demo.page.scss"],
  imports: [
    DecafTranslatePipe,
    DecafSlotComponent,
    DecafPageOutletComponent,
    DecafDesktopOverlayComponent,
  ],
  standalone: true,
})
export class PluginDemoPage implements OnInit, OnDestroy {
  private readonly registry = inject(ContributionRegistry);
  private readonly assets = inject(PluginAssetResolver);
  private readonly disposers: Array<() => void> = [];

  /** Sample asset URL resolved through the plugin asset pipeline. */
  readonly sampleMark = this.assets.resolve("/assets/plugin-samples/mark.svg");

  ngOnInit(): void {
    for (const sample of SAMPLE_CONTRIBUTIONS) {
      this.disposers.push(
        this.registry.registerLocal(sample.contribution, sample.component),
      );
    }
    for (const contribution of SAMPLE_THEME_CONTRIBUTIONS) {
      this.disposers.push(this.registry.registerLocal(contribution));
    }
  }

  ngOnDestroy(): void {
    for (const dispose of this.disposers.splice(0)) dispose();
  }
}
