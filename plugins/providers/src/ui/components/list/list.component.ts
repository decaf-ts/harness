/**
 * @module harness-providers/ui/components/list
 * @description The providers as tabs, the left position of the providers section.
 * @summary Only lists: each provider with its status dot, and the loading, error and empty states.
 * It reads the providers when drawn, and on the way out saves what was typed and forgets a draft.
 * It also names the refresh button of the heading, a library icon button that translates no label.
 */
import { NgClass } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  afterRenderEffect,
  computed,
  inject,
  input,
  model,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfIconComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { resolveProviderMark } from "@decaf-ts/harness-chat/shared";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import { ProvidersHeadingHandler } from "../../handlers/heading.handler";
import { followTheme } from "../../helpers/theme";
import { DcfHarnessProvidersService } from "../../services/providers.service";
import { PROVIDERS_STATE, type ProvidersViewRow } from "../../services/state";
import { harnessProvidersListTheme, type IHarnessProvidersListTheme } from "./theme";
import { DcfHarnessSettingsEmptyComponent } from "@decaf-ts/harness-core/ui";

/**
 * @description Providers list (`ngx-decaf-harness-providers-list`)
 * @class DcfHarnessProvidersListComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-providers-list",
  standalone: true,
  imports: [
    DcfHarnessSettingsEmptyComponent,
    DcfAlertComponent,
    DcfButtonComponent,
    DcfIconComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
    NgClass,
  ],
  templateUrl: "./list.component.html",
  styleUrl: "./list.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessProvidersListComponent implements IDecafComponent, OnInit, OnDestroy {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessProvidersListTheme>>();
  protected readonly resolvedTheme = computed<IHarnessProvidersListTheme>(() =>
    mergeTheme<IHarnessProvidersListTheme>(harnessProvidersListTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-providers-list-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly state = inject(PROVIDERS_STATE);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    followTheme(this.enableDarkMode);
    // The buttons over the frame belong to the providers by key: another state has its own heading.
    if (this.state instanceof DcfHarnessProvidersService) this.nameHeading(this.state);
  }

  /** Hands the buttons of the heading their state, and names the refresh one. */
  private nameHeading(state: DcfHarnessProvidersService): void {
    ProvidersHeadingHandler.state = state;
    // The refresh button over the frame is the library icon, which translates no label and takes
    // none from the model: it is named here, in the language of the moment.
    const label = toSignal<string>(inject(TranslateService).stream("harness.ai.providers.refresh"));
    afterRenderEffect(() => {
      const name = label();
      const page: ParentNode = this.host.nativeElement.closest(".ion-page") ?? this.host.nativeElement.ownerDocument;
      const button = page.querySelector('ngx-decaf-icon button use[href$="#tabler-refresh"]')?.closest("button");
      if (name) button?.setAttribute("aria-label", name);
    });
  }

  /** Reads the providers. */
  ngOnInit(): void {
    void this.state.load();
  }

  /** Leaving the section saves what was typed and forgets a draft the server cannot take. */
  ngOnDestroy(): void {
    this.state.commitForm();
    this.state.discardDraft();
  }

  /** The mark the chat shows for the same provider. */
  protected markOf(provider: ProvidersViewRow): ReturnType<typeof resolveProviderMark> {
    return resolveProviderMark(provider.id, provider.baseUrl);
  }

  /** Arrows, Home and End move through the providers, as tabs do. */
  protected handleKey(event: KeyboardEvent, index: number): void {
    const entries = this.state.entries();
    const count = entries.length;
    const target = {
      ArrowDown: (index + 1) % count,
      ArrowRight: (index + 1) % count,
      ArrowUp: (index - 1 + count) % count,
      ArrowLeft: (index - 1 + count) % count,
      Home: 0,
      End: count - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const { id } = entries[target];
    this.state.select(id);
    setTimeout(() =>
      this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="provider-tab-${id}"] button`)?.focus()
    );
  }
}
