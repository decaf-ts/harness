/**
 * @module harness-open-in-app/ui/components/button/button.component
 * @description Workspace topbar split button of the open-in-app plugin.
 * @summary Asks the transport for `GET /open-in-app/apps` and renders a main
 * button that launches the discovered default editor (or the discovered file
 * manager when the default editor is unset or undiscovered) and an arrow menu
 * listing every discovered application in menu order plus `Copy path`. Each
 * row shows the application's own icon loaded from its authenticated icon URL,
 * falling back to a kind icon when the icon is `null` or the request fails. A
 * failed launch shows a `role="alert"` message with the application name and
 * reason; a failed or `404` catalog renders no control.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTooltipDirective,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { HARNESS_READS } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui/menu";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import type {
  OpenInApp,
  OpenInAppTransport,
} from "../../../shared/contracts";
import {
  formatLaunchFailure,
  kindFallbackIcon,
  orderMenuApps,
  resolveMainTarget,
} from "../../helpers/apps";
import { OpenInAppClient } from "../../transport/open-in-app.client";
import { OPEN_IN_APP_TRANSPORT } from "../../transport/open-in-app.transport";
import type { IOpenInAppButtonTheme } from "./theme";
import { openInAppButtonTheme } from "./theme";

/** A row of the open-in-app menu, with what it does. */
interface MenuItem extends IHarnessMenuItem {
  readonly run: () => void;
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-open-in-app-button",
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfButtonComponent,
    DcfHarnessMenuComponent,
    DcfIconComponent,
    DcfTooltipDirective,
  ],
  templateUrl: "./button.component.html",
  styleUrl: "./button.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessOpenInAppButtonComponent implements OnInit {
  /** Tailwind class slots of the split button. */
  readonly theme: IOpenInAppButtonTheme = openInAppButtonTheme;
  /** Active workspace id forwarded by the host topbar. */
  readonly workspaceId = input<string | null>(null);
  /** Active workspace folder path used by `Copy path`. */
  readonly workspacePath = input<string>("");
  /** Stored Workspace settings `defaultEditor` id, or `null`. */
  readonly defaultEditor = input<string | null>(null);
  /** Harness server base URL used for REST fetches. */
  readonly apiBaseUrl = input<string>("");
  /** Optional bearer token attached to catalog, icon and launch requests. */
  readonly apiToken = input<string | undefined>(undefined);
  /** Transport override; the app-wide one, or the default client, when absent. */
  readonly transport = input<OpenInAppTransport | undefined>(undefined);

  /** Discovered applications in server order. */
  protected readonly apps = signal<OpenInApp[]>([]);
  /** Whether the catalog request succeeded (a failed or 404 catalog hides the control). */
  protected readonly loaded = signal(false);
  /** Whether the menu is open. */
  protected readonly open = signal(false);
  /** Whether a launch request is in flight. */
  protected readonly launching = signal(false);
  /** Current translated error alert, or `null`. */
  protected readonly alertMessage = signal<string | null>(null);
  /** Whether the last `Copy path` succeeded. */
  protected readonly copied = signal(false);
  /** Data URLs of resolved own icons keyed by application id. */
  protected readonly iconData = signal<Readonly<Record<string, string>>>({});
  /** Menu rows in menu order. */
  protected readonly menuApps = computed(() => orderMenuApps(this.apps()));
  /** Rows of the menu: the applications, then `Copy path`. */
  protected readonly menuItems = computed<readonly MenuItem[]>(() => {
    const apps = this.menuApps();
    return [
      ...apps.map((app): MenuItem => ({
        id: `app-${app.id}`,
        label: app.name,
        literal: true,
        icon: this.iconData()[app.id] ?? this.fallbackIcon(app),
        run: () => void this.launch(app),
      })),
      {
        id: "copy-path",
        icon: "copy",
        label: "harness.openInApp.menu.copyPath",
        disabled: !this.workspacePath(),
        separatorBefore: apps.length > 0,
        run: () => void this.handleCopyPath(),
      },
    ];
  });
  /** Main button target, or `null` when unavailable. */
  protected readonly mainTarget = computed(() =>
    resolveMainTarget(this.apps(), this.defaultEditor())
  );
  /** Whether the main button is disabled. */
  protected readonly mainDisabled = computed(
    () => !this.mainTarget() || !this.workspaceId() || this.launching()
  );

  /** DOM id of the menu panel, referenced by the trigger through `aria-controls`. */
  protected readonly menuId = `open-in-app-menu-${generateRandomValue()}`;
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly appTransport = inject(OPEN_IN_APP_TRANSPORT, { optional: true });
  private readonly reads = inject(HARNESS_READS);
  private readonly destroyRef = inject(DestroyRef);
  private client?: OpenInAppTransport;
  private destroyed = false;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });
  }

  /** Loads the discovered application catalog and each app's own icon. */
  ngOnInit(): void {
    void this.loadCatalog();
  }

  /** Tabler fallback icon name for an application kind. */
  protected fallbackIcon(app: OpenInApp): string {
    return kindFallbackIcon(app.kind);
  }

  /** Launches the resolved main target. */
  protected handleMainClick(): void {
    if (this.mainDisabled()) return;
    const target = this.mainTarget();
    if (target) void this.launch(target);
  }

  /** Toggles the application menu. */
  protected handleToggle(): void {
    this.copied.set(false);
    this.open.update((open) => !open);
  }

  /** Runs the chosen row; the menu already asked to close. */
  protected handleMenuItem(item: IHarnessMenuItem): void {
    void (item as MenuItem).run?.();
  }

  /** Copies the active workspace path to the clipboard. */
  protected async handleCopyPath(): Promise<void> {
    const path = this.workspacePath();
    if (!path) return;
    this.copied.set(false);
    this.alertMessage.set(null);
    try {
      await globalThis.navigator.clipboard.writeText(path);
      if (this.destroyed) return;
      this.copied.set(true);
    } catch {
      if (this.destroyed) return;
      this.alertMessage.set(
        this.localize(
          "harness.openInApp.copyFailed",
          "Could not copy the workspace path"
        )
      );
    }
  }

  private requireTransport(): OpenInAppTransport {
    this.client ??=
      this.transport() ??
      this.appTransport ??
      new OpenInAppClient(this.apiBaseUrl().trim(), { token: this.apiToken(), reads: this.reads });
    return this.client;
  }

  private async loadCatalog(): Promise<void> {
    try {
      const apps = await this.requireTransport().apps();
      if (!apps) {
        if (!this.destroyed) {
          this.loaded.set(false);
          this.apps.set([]);
        }
        return;
      }
      if (this.destroyed) return;
      this.apps.set(apps);
      this.loaded.set(true);
      for (const app of apps) {
        if (app.icon) void this.loadIcon(app);
      }
    } catch {
      if (!this.destroyed) {
        this.loaded.set(false);
        this.apps.set([]);
      }
    }
  }

  private async loadIcon(app: OpenInApp): Promise<void> {
    if (!app.icon) return;
    try {
      const dataUrl = await this.requireTransport().icon(app);
      if (!dataUrl || this.destroyed) return;
      this.iconData.update((icons) => ({ ...icons, [app.id]: dataUrl }));
    } catch {
      // Keep the kind fallback icon when the own icon request fails.
    }
  }

  private async launch(app: OpenInApp): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.launching()) return;
    this.launching.set(true);
    this.alertMessage.set(null);
    this.copied.set(false);
    try {
      const reason = await this.requireTransport().launch(workspaceId, app.id);
      if (!this.destroyed && reason) {
        this.alertMessage.set(this.launchFailure(app.name, reason));
      }
    } catch (error: unknown) {
      if (!this.destroyed) {
        const reason = error instanceof Error ? error.message : String(error);
        this.alertMessage.set(this.launchFailure(app.name, reason));
      }
    } finally {
      if (!this.destroyed) this.launching.set(false);
    }
  }

  private launchFailure(appName: string, reason: string): string {
    const direct = formatLaunchFailure(appName, reason);
    if (reason.toLowerCase().includes(appName.toLowerCase())) return direct;
    const template = this.localize(
      "harness.openInApp.launchFailed",
      "Failed to launch {app}: {reason}"
    );
    return template
      .replace("{app}", appName)
      .replace("{reason}", reason || "unknown error");
  }

  private localize(
    key: string,
    fallback: string,
    params: Record<string, string> = {}
  ): string {
    const translated = this.translate?.instant(key, params);
    return typeof translated === "string" && translated && translated !== key
      ? translated
      : fallback;
  }
}
