/**
 * @module harness-browser/ui/components/chrome-install
 * @description Screen of the browser panel while the server has no browser.
 */
import { CommonModule } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfIconComponent,
  DcfProgressComponent,
  Dynamic,
  generateRandomValue,
  NgxMediaService,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import type { IBrowserInstallEvent, IBrowserNoChromeInfo } from "../../../shared/protocol.js";
import { createInstallFlow, installView } from "../../helpers/install-flow.js";
import type { IInstallFlow, IInstallView } from "../../helpers/install-flow.js";
import { BROWSER_INSTALL_FEED } from "../../transport/install-feed.js";
import { harnessBrowserChromeInstallTheme } from "./theme.js";
import type { IHarnessBrowserChromeInstallTheme } from "./theme.js";

/** Time the copy confirmation stays, in ms. */
const COPIED_MS = 2_000;

/**
 * @description Offers to download a browser to the server, follows the install, and explains how
 * to install one by hand.
 * @summary Nothing is requested before the user asks for the download. When the install left a
 * browser that opens, `readyEvent` fires once. When it left one that misses system libraries, the
 * screen shows the command to run and `readyEvent` waits for the user to check again.
 * @class DcfHarnessBrowserChromeInstallComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-browser-chrome-install",
  standalone: true,
  imports: [CommonModule, TranslatePipe, DcfButtonComponent, DcfIconComponent, DcfProgressComponent],
  templateUrl: "./chrome-install.component.html",
  styleUrl: "./chrome-install.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessBrowserChromeInstallComponent implements IDecafComponent {
  /** Theme class slots. */
  readonly theme: IHarnessBrowserChromeInstallTheme = harnessBrowserChromeInstallTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly createFeed = inject(BROWSER_INSTALL_FEED);
  private readonly updates = inject(HARNESS_UPDATES);

  /** What the server searched and what it can download. */
  readonly info = input.required<IBrowserNoChromeInfo>();
  /** Base URL of the harness server. */
  readonly apiBaseUrl = input("");
  /** Optional bearer token of the requests. */
  readonly apiToken = input<string | undefined>(undefined);
  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-browser-chrome-install-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /**
   * Last state of the install. The host keeps it, because the screen is destroyed while the view is
   * tried again and must come back with the command that is still to be run.
   */
  readonly installEvent = model<IBrowserInstallEvent>({ t: "install", state: "idle" });

  /** Emits when the server may have a browser now and the view can be opened again. */
  readonly readyEvent = output<void>();

  private readonly flow = signal<IInstallFlow | undefined>(undefined);
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly downloadButton = viewChild("downloadButton", { read: ElementRef });
  private readonly checkButton = viewChild("checkButton", { read: ElementRef });
  private readonly cancelButton = viewChild("cancelButton", { read: ElementRef });

  /** Root class joining the theme root and the caller classes. */
  readonly elementClass = computed(() => `${this.theme.root} ${this.className()}`.trim());
  /** Id of the title that names the section. */
  protected readonly titleId = computed(() => `${this.uid()}-title`);
  /** A step left running by an earlier screen is not followed here: it is offered again. */
  private readonly shownEvent = computed<IBrowserInstallEvent>(() => {
    const event = this.installEvent();
    const ended = event.state === "ready" || event.state === "failed";
    return this.flow() === undefined && !ended ? { t: "install", state: "idle" } : event;
  });
  /** What the screen shows. */
  protected readonly view = computed<IInstallView>(() => installView(this.info(), this.shownEvent()));
  private readonly running = computed(() => this.view().running);
  /** Command copied last, while its confirmation shows. */
  protected readonly copied = signal<string | null>(null);

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
    let before = false;
    afterRenderEffect(() => {
      const running = this.running();
      // The action just used is disabled now: the focus goes to the one that took its place.
      if (running !== before)
        this.moveFocus(running ? this.cancelButton() : (this.checkButton() ?? this.downloadButton()));
      before = running;
    });
    inject(DestroyRef).onDestroy(() => {
      this.flow()?.dispose();
      clearTimeout(this.copiedTimer);
    });
  }

  /** Starts the download, or starts it again after a failure. */
  protected handleDownload(): void {
    const flow =
      this.flow() ??
      createInstallFlow(
        this.createFeed({ baseUrl: this.apiBaseUrl(), token: this.apiToken(), updates: this.updates }),
        {
          onEvent: (event) => this.installEvent.set(event),
          onReady: () => this.readyEvent.emit(),
        }
      );
    this.flow.set(flow);
    flow.download();
  }

  /** Cancels the running step. */
  protected handleCancel(): void {
    this.flow()?.cancel();
  }

  /** The user installed the missing libraries. */
  protected handleCheckAgain(): void {
    this.readyEvent.emit();
  }

  /**
   * @description Copies a command; the confirmation shows only when the copy worked.
   * @param {string} command - command to copy.
   */
  protected async handleCopy(command: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(command);
    } catch {
      // Without clipboard access the text can still be selected.
      return;
    }
    clearTimeout(this.copiedTimer);
    this.copied.set(command);
    this.copiedTimer = setTimeout(() => this.copied.set(null), COPIED_MS);
  }

  /** Focuses the button inside a library button, unless the user is somewhere else. */
  private moveFocus(target: ElementRef<HTMLElement> | undefined): void {
    const active = document.activeElement;
    if (active !== document.body && active !== null && !this.host.nativeElement.contains(active)) return;
    target?.nativeElement.querySelector("button")?.focus();
  }
}
