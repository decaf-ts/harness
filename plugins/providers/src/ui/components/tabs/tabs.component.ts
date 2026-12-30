/**
 * @module harness-providers/ui/components/tabs
 * @description The providers settings: the providers by key, the CLIs and the tabs of the other plugins.
 * @summary The first tab is `ProvidersLayoutModel` in a renderer, the second `CliLayoutModel`, whose
 * parts read the state of the CLIs. The others come from the slot `settings.providers.tab`. A tab but
 * the first is created when it is first opened and stays, as every panel does.
 */
import { NgComponentOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, model } from "@angular/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfCardTitleComponent,
  DcfRendererComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsTabsComponent, type IHarnessSettingsTab } from "@decaf-ts/harness-core/ui";
import { componentFailed, componentOf, requestComponent, retryComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessProvidersCliDirective } from "../../../cli/ui/directives/cli.directive";
import { CliLayoutModel } from "../../../cli/ui/layout/CliLayoutModel";
import { followTheme } from "../../helpers/theme";
import { ProvidersLayoutModel } from "../../layout/ProvidersLayoutModel";
import { providersTabs, type ProvidersTabEntry } from "./tabs.registry";
import { harnessProvidersTabsTheme, type IHarnessProvidersTabsTheme } from "./theme";

/** Id of the tab of the CLIs, which is of this plugin. */
const CLI_TAB = "providers.cli";

/** A tab on screen; the one of the keys has no id, and only one of another plugin has an entry. */
interface Tab extends IHarnessSettingsTab {
  readonly id: string;
  readonly entry?: ProvidersTabEntry;
}

/**
 * @description Tabs of the providers settings (`ngx-decaf-harness-providers-tabs`)
 * @class DcfHarnessProvidersTabsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-providers-tabs",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfCardTitleComponent,
    DcfHarnessProvidersCliDirective,
    DcfHarnessSettingsTabsComponent,
    DcfRendererComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    NgComponentOutlet,
  ],
  templateUrl: "./tabs.component.html",
  styleUrl: "./tabs.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessProvidersTabsComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessProvidersTabsTheme>>();
  protected readonly resolvedTheme = computed<IHarnessProvidersTabsTheme>(() =>
    mergeTheme<IHarnessProvidersTabsTheme>(harnessProvidersTabsTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-providers-tabs-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly layout = new ProvidersLayoutModel();
  protected readonly cliLayout = new CliLayoutModel();
  protected readonly cliTab = CLI_TAB;
  protected readonly componentOf = componentOf;
  protected readonly componentFailed = componentFailed;
  protected readonly retryComponent = retryComponent;

  protected readonly tabs = computed<readonly Tab[]>(() => [
    { id: "", title: "harness.ai.providers.byKey" },
    { id: CLI_TAB, title: "harness.ai.cli.tab" },
    ...providersTabs().map((entry) => ({ id: entry.id, title: entry.title, entry })),
  ]);

  /** Tabs opened since they arrived: one that leaves is forgotten. */
  protected readonly visited = linkedSignal<readonly Tab[], ReadonlySet<string>>({
    source: this.tabs,
    computation: (tabs, previous) => new Set(tabs.flatMap(({ id }) => (previous?.value.has(id) ? [id] : []))),
  });
  /** Id of the open tab, none for the one of the keys, which opens when the open one leaves. */
  private readonly openId = linkedSignal<readonly Tab[], string>({
    source: this.tabs,
    computation: (tabs, previous) => tabs.find(({ id }) => id === previous?.value)?.id ?? "",
  });
  protected readonly active = computed(() =>
    Math.max(0, this.tabs().findIndex(({ id }) => id === this.openId()))
  );
  constructor() {
    followTheme(this.enableDarkMode);
  }

  /** Opens a tab; the first time, asks for its screen. */
  protected handleOpen(index: number): void {
    const tab = this.tabs()[index];
    this.openId.set(tab?.id ?? "");
    if (!tab?.id) return;
    this.visited.update((ids) => new Set(ids).add(tab.id));
    if (tab.entry) requestComponent(tab.entry);
  }
}
