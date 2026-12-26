/**
 * @module harness-ui/open-with/open-with-button.component
 * @description Workspace topbar split button of the open-with plugin.
 * @summary Loads `GET /open-with/apps` with the bearer token, renders a main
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
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui/menu";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import type {
  OpenWithApp,
  OpenWithKind,
  OpenWithLaunchResponse,
} from "../../../../plugins/open-with/src/shared/contracts";
import {
  formatLaunchFailure,
  kindFallbackIcon,
  orderMenuApps,
  resolveMainTarget,
} from "./open-with-model";
import type { IOpenWithButtonTheme } from "./theme";
import { openWithButtonTheme } from "./theme";

const KINDS: readonly OpenWithKind[] = ["file-manager", "terminal", "editor"];

/** A row of the open-with menu, with what it does. */
interface MenuItem extends IHarnessMenuItem {
  readonly run: () => void;
}

function isOpenWithApp(value: unknown): value is OpenWithApp {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["id"] === "string" &&
    record["id"].length > 0 &&
    typeof record["name"] === "string" &&
    typeof record["kind"] === "string" &&
    KINDS.includes(record["kind"] as OpenWithKind) &&
    (record["icon"] === null || typeof record["icon"] === "string")
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return globalThis.btoa(binary);
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-open-with-button",
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfButtonComponent,
    DcfHarnessMenuComponent,
    DcfIconComponent,
    DcfTooltipDirective,
  ],
  templateUrl: "./open-with-button.component.html",
  styleUrl: "./open-with-button.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenWithButtonComponent implements OnInit {
  /** Tailwind class slots of the split button. */
  readonly theme: IOpenWithButtonTheme = openWithButtonTheme;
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

  /** Discovered applications in server order. */
  protected readonly apps = signal<OpenWithApp[]>([]);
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
        label: "harness.openWith.menu.copyPath",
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
  protected readonly menuId = `open-with-menu-${generateRandomValue()}`;
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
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
  protected fallbackIcon(app: OpenWithApp): string {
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
          "harness.openWith.copyFailed",
          "Could not copy the workspace path"
        )
      );
    }
  }

  private baseUrl(): string {
    return this.apiBaseUrl().replace(/\/+$/, "");
  }

  private absolute(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    return `${this.baseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
  }

  private headers(json: boolean): Record<string, string> {
    const headers: Record<string, string> = {};
    if (json) headers["content-type"] = "application/json";
    const token = this.apiToken();
    if (token) headers["authorization"] = `Bearer ${token}`;
    return headers;
  }

  private async loadCatalog(): Promise<void> {
    try {
      const response = await fetch(`${this.baseUrl()}/open-with/apps`, {
        headers: this.headers(false),
      });
      if (!response.ok) {
        if (!this.destroyed) {
          this.loaded.set(false);
          this.apps.set([]);
        }
        return;
      }
      const body = (await response.json()) as { apps?: unknown } | null;
      const apps = Array.isArray(body?.apps)
        ? body.apps.filter(isOpenWithApp)
        : [];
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

  private async loadIcon(app: OpenWithApp): Promise<void> {
    if (!app.icon) return;
    try {
      const response = await fetch(this.absolute(app.icon), {
        headers: this.headers(false),
      });
      if (!response.ok) return;
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!bytes.byteLength) return;
      const contentType =
        response.headers.get("content-type") || "image/png";
      const dataUrl = `data:${contentType};base64,${bytesToBase64(bytes)}`;
      if (this.destroyed) return;
      this.iconData.update((icons) => ({ ...icons, [app.id]: dataUrl }));
    } catch {
      // Keep the kind fallback icon when the own icon request fails.
    }
  }

  private async launch(app: OpenWithApp): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.launching()) return;
    this.launching.set(true);
    this.alertMessage.set(null);
    this.copied.set(false);
    try {
      const response = await fetch(`${this.baseUrl()}/open-with/launch`, {
        method: "POST",
        headers: this.headers(true),
        body: JSON.stringify({ workspaceId, appId: app.id }),
      });
      if (!response.ok) {
        const reason = await this.errorReason(response);
        if (!this.destroyed) {
          this.alertMessage.set(this.launchFailure(app.name, reason));
        }
        return;
      }
      await (response.json() as Promise<OpenWithLaunchResponse>).catch(
        () => undefined
      );
    } catch (error: unknown) {
      if (!this.destroyed) {
        const reason = error instanceof Error ? error.message : String(error);
        this.alertMessage.set(this.launchFailure(app.name, reason));
      }
    } finally {
      if (!this.destroyed) this.launching.set(false);
    }
  }

  private async errorReason(response: Response): Promise<string> {
    try {
      const body = (await response.json()) as {
        error?: unknown;
        message?: unknown;
      } | null;
      for (const candidate of [body?.error, body?.message]) {
        if (typeof candidate !== "string") continue;
        const reason = candidate
          .trim()
          .replace(/^\[[^\]]+\]\[\d+\]\s*/, "");
        if (reason) return reason;
      }
    } catch {
      // Non-JSON error body; fall back to the status.
    }
    return `HTTP ${response.status}`;
  }

  private launchFailure(appName: string, reason: string): string {
    const direct = formatLaunchFailure(appName, reason);
    if (reason.toLowerCase().includes(appName.toLowerCase())) return direct;
    const template = this.localize(
      "harness.openWith.launchFailed",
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
