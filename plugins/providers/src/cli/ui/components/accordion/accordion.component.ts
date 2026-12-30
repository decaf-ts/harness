/**
 * @module harness-providers/cli/ui/components/accordion
 * @description The CLIs, one collapsible row each, with the settings of the open one under it.
 * @summary Only one row is open: the open row is the selected CLI of the state, which holds one form,
 * and no row is open when none is selected. The body of the open row is drawn when it opens: the header
 * and notices of the providers section, the form of `CliProvider`, the profiles with the quota and the
 * models. It reads the CLIs when drawn, and on the way out saves what was typed.
 */
import { NgClass } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  input,
  model,
} from "@angular/core";
import {
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfIconComponent,
  DcfRendererComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsFormComponent,
} from "@decaf-ts/harness-core/ui";
import { resolveProviderMark } from "@decaf-ts/harness-chat/shared";
import { DcfHarnessProvidersModelsComponent } from "../../../../ui/components/models/models.component";
import { DcfHarnessProvidersPaneComponent } from "../../../../ui/components/pane/pane.component";
import { followTheme } from "../../../../ui/helpers/theme";
import type { ProviderStatus } from "../../../../ui/services/providers.service";
import type { ProvidersViewRow } from "../../../../ui/services/state";
import { CLI_FORM } from "../../handlers/form.handler";
import { CliHeadingHandler } from "../../handlers/heading.handler";
import { DcfHarnessProvidersCliService } from "../../services/cli.service";
import { DcfHarnessProvidersQuotaComponent } from "../quota/quota.component";
import { harnessProvidersAccordionTheme, type IHarnessProvidersAccordionTheme } from "./theme";

/** Colour of the badge of each status, the same as the dot of the providers list. */
const STATUS_BADGE: Readonly<Record<ProviderStatus, "success" | "warning" | "light">> = {
  ready: "success",
  missing: "warning",
  off: "light",
};

/**
 * @description CLIs as collapsible rows (`ngx-decaf-harness-providers-accordion`)
 * @class DcfHarnessProvidersAccordionComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-providers-accordion",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfHarnessProvidersModelsComponent,
    DcfHarnessProvidersPaneComponent,
    DcfHarnessProvidersQuotaComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfIconComponent,
    DcfRendererComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    NgClass,
  ],
  templateUrl: "./accordion.component.html",
  styleUrl: "./accordion.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessProvidersAccordionComponent implements IDecafComponent, OnInit, OnDestroy {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessProvidersAccordionTheme>>();
  protected readonly resolvedTheme = computed<IHarnessProvidersAccordionTheme>(() =>
    mergeTheme<IHarnessProvidersAccordionTheme>(harnessProvidersAccordionTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-providers-accordion-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly state = inject(DcfHarnessProvidersCliService);
  protected readonly form = CLI_FORM;
  /** The form of the settings pages: its fields are settings rows with nothing between them. */
  protected readonly settingsForm = DcfHarnessSettingsFormComponent;

  constructor() {
    followTheme(this.enableDarkMode);
    // The refresh button over the rows gives no injector: its handler gets the state here.
    CliHeadingHandler.state = this.state;
  }

  /** Reads the CLIs. */
  ngOnInit(): void {
    void this.state.load();
  }

  /** Leaving the section saves what was typed. */
  ngOnDestroy(): void {
    this.state.commitForm();
  }

  /** Opens a row, closing the open one, or closes it; what was typed is saved first. */
  protected toggle(id: string): void {
    this.state.select(this.state.selectedId() === id ? "" : id);
  }

  /** Enter on a field: the settings form says a value is ready. */
  protected handleFormEvent(event: unknown): void {
    if ((event as { name?: unknown } | null)?.name === "commitEvent") this.state.commitForm();
  }

  /** The mark the chat shows for the same provider. */
  protected markOf(provider: ProvidersViewRow): ReturnType<typeof resolveProviderMark> {
    return resolveProviderMark(provider.id, provider.baseUrl);
  }

  /** Colour of the status badge. */
  protected badgeColor(status: ProviderStatus): "success" | "warning" | "light" {
    return STATUS_BADGE[status];
  }
}
