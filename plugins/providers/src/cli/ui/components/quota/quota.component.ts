/**
 * @module harness-providers/cli/ui/components/quota
 * @description Profiles of the selected CLI and the rows of the quota of its default one.
 * @summary The one part of the tab the providers section does not have: the quota, one row for each
 * window with the progress bar of the library. Above it, the logins: each control is in a settings
 * row of the core plugin. The quota is the one of the profile of the new conversations.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EnvironmentInjector,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfProgressComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  escapeHtml,
  generateRandomValue,
  mergeTheme,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsItemComponent, harnessSettingsRowTheme } from "@decaf-ts/harness-core/ui";
import { copyText } from "../../../../ui/helpers/clipboard";
import { followTheme } from "../../../../ui/helpers/theme";
import { reasonOf, textOf } from "../../../../ui/helpers/values";
import type { CliProfileView, CliUsage, CliUsageWindow } from "../../../shared/contracts";
import { CLI_TERMINAL_PROFILE } from "../../../shared/models/CliProvider";
import { cliHelpKey } from "../../helpers/cli-help";
import { DcfHarnessProvidersCliService } from "../../services/cli.service";
import { CLI_TRANSPORT } from "../../transport/cli.transport";
import { harnessProvidersQuotaTheme, type IHarnessProvidersQuotaTheme } from "./theme";

/**
 * @description Profiles and quota of a CLI (`ngx-decaf-harness-providers-quota`)
 * @class DcfHarnessProvidersQuotaComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-providers-quota",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessSettingsItemComponent,
    DcfInputFieldComponent,
    DcfProgressComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./quota.component.html",
  styleUrl: "./quota.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessProvidersQuotaComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessProvidersQuotaTheme>>();
  protected readonly resolvedTheme = computed<IHarnessProvidersQuotaTheme>(() =>
    mergeTheme<IHarnessProvidersQuotaTheme>(harnessProvidersQuotaTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-providers-quota-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly state = inject(DcfHarnessProvidersCliService);
  private readonly transport = inject(CLI_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly terminal = CLI_TERMINAL_PROFILE;
  /** A row with its button at its size; the help keeps every line. */
  protected readonly rowTheme = { root: harnessSettingsRowTheme.root, control: harnessSettingsRowTheme.control };

  protected readonly profiles = signal<readonly CliProfileView[]>([]);
  protected readonly usage = signal<CliUsage | null>(null);
  protected readonly reading = signal(false);
  /** Why the last read or action failed. */
  protected readonly failure = signal("");
  protected readonly newName = signal("");
  /** Login token typed for each profile. */
  protected readonly tokens = signal<Readonly<Partial<Record<string, string>>>>({});
  /** Profile whose token was just stored. */
  protected readonly tokenSaved = signal("");
  /** Command copied last. */
  protected readonly copied = signal("");

  protected readonly options = computed(() => this.profiles().map(({ id, name }) => ({ value: id, text: name })));
  /** Help of the login token, in the words of the program of the CLI on screen. */
  protected readonly tokenHelp = computed(() => cliHelpKey(this.state.view()?.id ?? "", "token"));
  /** What the logins depend on: another CLI, another login state, the switch or a new read. */
  private readonly key = computed(() => {
    const view = this.state.view();
    return view ? JSON.stringify([view.id, view.on, view.installed, view.signedIn, view.profile, this.state.loaded()]) : "";
  });
  /** Order of the reads: an earlier one that answers late is dropped. */
  private reads = 0;

  constructor() {
    followTheme(this.enableDarkMode);
    effect(() => {
      const key = this.key();
      untracked(() => void this.read(key));
    });
  }

  /** The name of a window of the quota, as a translation key and its values. */
  protected windowName({ kind, model }: CliUsageWindow): { key: string; params: Record<string, unknown> } {
    if (kind === "5h") return { key: "harness.ai.cli.window5h", params: {} };
    if (kind !== "week") return { key: kind, params: {} };
    return model ? { key: "harness.ai.cli.windowWeekModel", params: { model } } : { key: "harness.ai.cli.windowWeek", params: {} };
  }

  /** When a window resets, in the time of this computer. */
  protected resetOf(date: string): string {
    return new Date(date).toLocaleString(this.translate.currentLang || undefined, { dateStyle: "short", timeStyle: "short" });
  }

  protected percent(value: number): number {
    return Math.round(value);
  }

  /** Makes a profile the one of the new conversations. */
  protected async choose(event: unknown): Promise<void> {
    const profile = textOf(event);
    const view = this.state.view();
    if (!view || !profile || profile === view.profile) return;
    await this.act(async () => {
      await this.transport.updateProfile(view.id, profile, { isDefault: true });
      await this.state.load();
    });
  }

  protected async create(): Promise<void> {
    const view = this.state.view();
    const name = this.newName().trim();
    if (!view || !name) return;
    await this.act(async () => {
      await this.transport.createProfile(view.id, name);
      this.newName.set("");
      this.focus("cli-new-profile");
      await this.read(this.key());
    });
  }

  protected typeName(event: unknown): void {
    this.newName.set(textOf(event));
  }

  protected typeToken(profile: string, event: unknown): void {
    this.tokens.update((tokens) => ({ ...tokens, [profile]: textOf(event) }));
  }

  /** Stores the token of a profile; it is not shown again. */
  protected async saveToken(profile: string): Promise<void> {
    const view = this.state.view();
    const token = this.tokens()[profile]?.trim();
    if (!view || !token) return;
    await this.act(async () => {
      await this.transport.updateProfile(view.id, profile, { token });
      this.typeToken(profile, "");
      this.focus(`cli-token-${profile}`);
      this.tokenSaved.set(profile);
      await this.state.load();
    });
  }

  /** Asks, then removes the profile with its login. */
  protected async remove(profile: CliProfileView): Promise<void> {
    const view = this.state.view();
    if (!view || !(await this.confirmRemoval(profile.name))) return;
    await this.act(async () => {
      await this.transport.removeProfile(view.id, profile.id);
      await this.read(this.key());
      // Its row is gone: the field that makes another one takes the focus.
      this.focus("cli-new-profile");
    });
  }

  /** The confirmation of the library: whether the user accepted the removal. */
  protected async confirmRemoval(name: string): Promise<boolean> {
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("harness.ai.cli.removeTitle"),
        message: this.translate.instant("harness.ai.cli.removeMessage", { name: escapeHtml(name) }),
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    const { role } = await modal.onDidDismiss();
    return role === "confirm";
  }

  protected async copy(command: string): Promise<void> {
    if (await copyText(command)) this.copied.set(command);
  }

  /** Asks the CLI for the quota again. */
  protected async refreshQuota(): Promise<void> {
    const view = this.state.view();
    if (!view) return;
    const read = this.reads;
    this.reading.set(true);
    await this.act(async () => {
      const usage = await this.transport.usage(view.id, true);
      if (read === this.reads) this.usage.set(usage);
    });
    // A newer read says by itself when it ends.
    if (read === this.reads) this.reading.set(false);
  }

  /** Puts the focus on a field once the screen is drawn: the button that was used is off or gone. */
  private focus(name: string): void {
    setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.focus());
  }

  private async act(work: () => Promise<void>): Promise<void> {
    const id = this.state.selectedId();
    this.failure.set("");
    try {
      await work();
    } catch (error) {
      if (id === this.state.selectedId()) this.failure.set(reasonOf(error));
    }
  }

  /** Reads the profiles, and the quota when the CLI can be asked. */
  private async read(key: string): Promise<void> {
    const read = ++this.reads;
    const view = this.state.view();
    if (!key || !view) {
      this.profiles.set([]);
      this.usage.set(null);
      return;
    }
    const asked = view.on && view.installed && view.signedIn;
    this.failure.set("");
    this.reading.set(asked);
    try {
      const [profiles, usage] = await Promise.all([
        this.transport.profiles(view.id),
        asked ? this.transport.usage(view.id) : Promise.resolve(null),
      ]);
      if (read !== this.reads) return;
      this.profiles.set(profiles);
      this.usage.set(usage);
    } catch (error) {
      if (read === this.reads) this.failure.set(reasonOf(error));
    } finally {
      if (read === this.reads) this.reading.set(false);
    }
  }
}
