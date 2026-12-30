/**
 * @module harness-workspaces/ui/components/harness-workspace-topbar/harness-workspace-topbar.component
 * @description Top part of the Workspace page.
 * @summary Tab bar of the open sessions built on the library `ngx-decaf-tab`, a `+` action
 * that starts a new session and a content projection hole after the `+` where the page host
 * projects plugin actions (for example the open-in-app split button).
 * @class HarnessWorkspaceTopbarComponent
 * @memberOf module:harness-workspaces/ui/components/harness-workspace-topbar/harness-workspace-topbar.component
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
} from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTabComponent,
  Dynamic,
} from "@decaf-ts/for-angular";
import { WorkspaceService } from "../../services/workspace.service";
import { harnessWorkspaceTopbarTheme } from "./theme";
import type { IHarnessWorkspaceTopbarTheme } from "./theme";

/** Tab entry shape accepted by the library tab component. */
interface IWorkspaceTabItem {
  title: string;
  icon?: string;
  value?: string;
  url?: string;
  disabled?: boolean;
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspace-topbar",
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfButtonComponent,
    DcfIconComponent,
    DcfTabComponent,
  ],
  templateUrl: "./harness-workspace-topbar.component.html",
  styleUrl: "./harness-workspace-topbar.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessWorkspaceTopbarComponent {
  /** Tailwind class slots of the component. */
  readonly theme: IHarnessWorkspaceTopbarTheme = harnessWorkspaceTopbarTheme;
  /** Library tab theme override: capped, truncating tab buttons. */
  protected readonly tabTheme = {
    tab: (position: "top" | "left", mode: "default" | "toggle" | "button"): string => {
      const shape =
        mode === "toggle"
          ? "rounded-md px-4 py-2"
          : mode === "button"
            ? "rounded-lg border px-4 py-2"
            : position === "left"
              ? "border-r-2 px-4 py-3"
              : "h-[calc(var(--dcf-harness-size-session-topbar)-1px)] border-b-2 px-4";
      const focus =
        mode === "default"
          ? "focus-visible:border-[var(--dcf-harness-color-border)]"
          : "focus-visible:inset-ring-2 focus-visible:inset-ring-[var(--dcf-harness-alias-border-focus)]";
      return `inline-flex shrink-0 items-center justify-center gap-2 text-sm font-medium transition-colors focus-visible:outline-none ${focus} ${shape} max-w-[var(--dcf-harness-size-shell-tab-max)] min-w-0 [&>span]:truncate`;
    },
  };

  private readonly page = inject(WorkspaceService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService, { optional: true });

  /** Open session tabs as library tab items. */
  protected readonly tabItems = computed<IWorkspaceTabItem[]>(() =>
    this.page.openTabs().map((tab) => ({
      title: tab.title || "harness.workspace.sidebar.untitled",
    }))
  );

  /** Index of the active session tab, or `-1` when none is active. */
  protected readonly activeIndex = computed(() => {
    const active = this.page.activeSessionId();
    return this.page.openTabs().findIndex((tab) => tab.sessionId === active);
  });

  /** Opens the session of the activated tab. */
  protected handleTabChange(event: {
    index: number;
    item: IWorkspaceTabItem;
  }): void {
    const tab = this.page.openTabs()[event.index];
    if (tab) void this.page.openSession(tab.sessionId, tab.title || undefined);
  }

  /** Starts a new session. */
  protected handleNewSession(): void {
    void this.page.newSession();
  }

  constructor() {
    afterNextRender(() => {
      if (typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver(() => this.scrollSelectedTab());
      observer.observe(this.host.nativeElement);
      this.destroyRef.onDestroy(() => observer.disconnect());
    }, { injector: this.injector });
    effect(() => {
      this.activeIndex();
      this.tabItems();
      afterNextRender(() => {
        const tabs = Array.from(
          this.host.nativeElement.querySelectorAll<HTMLElement>('[role="tab"]')
        );
        const labels = this.tabItems();
        tabs.forEach((tab, index) => {
          const item = labels[index];
          if (!item) return;
          tab.title = item.title.startsWith("harness.")
            ? this.translate?.instant(item.title) ?? item.title
            : item.title;
        });
        this.scrollSelectedTab();
      }, { injector: this.injector });
    });
  }

  /** Scrolls the selected tab into the tablist viewport. */
  private scrollSelectedTab(): void {
    const selected = this.host.nativeElement.querySelector<HTMLElement>(
      '[role="tab"][aria-selected="true"]'
    );
    selected?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}
