/**
 * @module ui/harness/right-panel/harness-right-panel/harness-right-panel.component
 * @description Host of the Workspace right region as a tabbed multi-plugin panel.
 * @summary Mounted as the single `shell.right` entry of `WorkspacePageModel`. Renders a tab
 * strip with the open tabs, a close button per tab and a `+` button that opens a launcher tab;
 * the launcher lists the panel plugins registered in `rightPanelEntries()` as "Open" cards and
 * opens the chosen plugin in a tab (entries with `showInLauncher: false` are never listed, only
 * opened through `requestRightPanelEntry`). Every open plugin tab stays mounted and inactive
 * panels are hidden, so plugin state (for example the browser session) survives tab switches.
 * A pending external request (`pendingRightPanelRequest`) opens or activates the requested
 * entry's tab, forwards its `data` as component inputs and is acknowledged once; a request
 * issued before this panel mounted is served on mount, while a remounted panel does not re-serve
 * an old one. Tabs follow the WAI-ARIA tabs pattern: `tablist`/`tab`/`tabpanel`, roving
 * `tabindex`, ArrowLeft/ArrowRight wrap, Home/End jump and Enter/Space activation.
 * @class HarnessRightPanelComponent
 * @memberOf module:ui/harness/right-panel/harness-right-panel/harness-right-panel.component
 */
import { CommonModule, DOCUMENT } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfCardTitleComponent,
  DcfEmptyStateComponent,
  DcfIconComponent,
  DcfSearchbarComponent,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../../api/harness-api.service";
import { HarnessPreferencesService } from "../../settings/harness-preferences.service";
import { WorkspaceService } from "../../workspaces/workspace.service";
import {
  acknowledgeRightPanelRequest,
  pendingRightPanelRequest,
  requestRightPanelEntry,
  rightPanelEntries,
} from "./right-panel.registry";
import type { RightPanelEntry, RightPanelRequest } from "./right-panel.registry";
import { harnessRightPanelTheme } from "./theme";
import type { IHarnessRightPanelTheme } from "./theme";

/** One open tab of the right panel; `entryId` is `null` for a launcher tab. */
interface RightPanelTab {
  readonly id: string;
  readonly entryId: string | null;
  /** Per-tab inputs supplied by an external request, merged over the entry's static data. */
  readonly data?: Readonly<Record<string, unknown>>;
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-right-panel",
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfButtonComponent,
    DcfCardTitleComponent,
    DcfEmptyStateComponent,
    DcfIconComponent,
    DcfSearchbarComponent,
  ],
  templateUrl: "./harness-right-panel.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessRightPanelComponent {
  /** Tailwind class slots of the component. */
  readonly theme: IHarnessRightPanelTheme = harnessRightPanelTheme;
  /** Unique id prefix for the tab and tabpanel elements. */
  protected readonly uid = `harness-right-panel-${generateRandomValue()}`;

  private readonly translate = inject(TranslateService);
  private readonly page = inject(WorkspaceService);
  private readonly preferences = inject(HarnessPreferencesService, {
    optional: true,
  });
  private readonly apiBaseUrl = inject(HARNESS_UI_API_BASE);
  private readonly apiToken = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private tabSeq = 0;
  private shortcutSeq = 0;
  private readonly onDocumentKeydown = (event: Event): void =>
    this.handleModP(event as KeyboardEvent);

  /** Registered panel plugins, sorted by order. */
  protected readonly entries = rightPanelEntries;
  /** Open tabs, in strip order. */
  protected readonly tabs = signal<RightPanelTab[]>([]);
  /** Active tab id, or `null` when no tab is open. */
  protected readonly activeId = signal<string | null>(null);
  /** Launcher filter text. */
  protected readonly filter = signal("");

  /** Panel entries matching the launcher filter. */
  protected readonly filteredEntries = computed<readonly RightPanelEntry[]>(
    () => {
      const query = this.filter().trim().toLowerCase();
      const listed = this.entries().filter((entry) => entry.showInLauncher !== false);
      if (!query) return listed;
      return listed.filter((entry) => {
        const label = this.translate.instant(entry.labelKey).toLowerCase();
        const description = this.translate
          .instant(entry.descriptionKey)
          .toLowerCase();
        return label.includes(query) || description.includes(query);
      });
    }
  );

  constructor() {
    this.handleAddTab();
    // Capture phase so a focused terminal (xterm) or another descendant cannot
    // swallow Mod+P before the panel sees it. Removed with the panel.
    this.document.addEventListener("keydown", this.onDocumentKeydown, {
      capture: true,
    });
    this.destroyRef.onDestroy(() =>
      this.document.removeEventListener("keydown", this.onDocumentKeydown, {
        capture: true,
      })
    );
    effect(() => {
      const request = pendingRightPanelRequest();
      if (!request) return;
      const entry = this.entries().find((candidate) => candidate.id === request.id);
      if (!entry) return;
      this.handleServeRequest(request, entry);
    });
  }

  /** Element id of a tab button. */
  protected tabDomId(tab: RightPanelTab): string {
    return `${this.uid}-tab-${tab.id}`;
  }

  /** Element id of a tabpanel. */
  protected panelDomId(tab: RightPanelTab): string {
    return `${this.uid}-panel-${tab.id}`;
  }

  /** Panel entry of a tab, or `undefined` for a launcher tab. */
  protected entryOf(tab: RightPanelTab): RightPanelEntry | undefined {
    if (tab.entryId === null) return undefined;
    return this.entries().find((entry) => entry.id === tab.entryId);
  }

  /**
   * Inputs forwarded to the mounted component of an entry: its static `data`, the tab's request
   * `data`, and the host context inputs named in `hostInputs` (`sessionId`, `workspaceId`,
   * `workspacePath`, `defaultEditor`, `apiBaseUrl`, `apiToken`).
   */
  protected inputsFor(
    entry: RightPanelEntry,
    tab?: RightPanelTab
  ): Record<string, unknown> {
    const inputs: Record<string, unknown> = {
      ...(entry.data ?? {}),
      ...(tab?.data ?? {}),
    };
    if (!entry.hostInputs?.length) return inputs;
    const context: Record<string, unknown> = {
      sessionId: this.page.activeSessionId() ?? undefined,
      workspaceId: this.page.activeWorkspaceId() ?? undefined,
      workspacePath: this.page.activeWorkspace()?.path ?? "",
      defaultEditor: this.preferences?.workspace().defaultEditor,
      apiBaseUrl: this.apiBaseUrl,
      apiToken: this.apiToken?.(),
    };
    for (const name of entry.hostInputs) {
      if (name in context) inputs[name] = context[name];
    }
    return inputs;
  }

  /** Translation key of the tab label. */
  protected titleKey(tab: RightPanelTab): string {
    return this.entryOf(tab)?.labelKey ?? "harness.workspace.rightPanel.newTab";
  }

  /** Icon name of the tab. */
  protected iconOf(tab: RightPanelTab): string {
    return this.entryOf(tab)?.icon ?? "app-window";
  }

  /** Translated accessible name of the tab close button. */
  protected closeLabel(tab: RightPanelTab): string {
    return this.translate.instant("harness.workspace.rightPanel.closeTab", {
      title: this.translate.instant(this.titleKey(tab)),
    });
  }

  /** Activates a tab. */
  protected handleActivate(id: string): void {
    this.activeId.set(id);
    this.scrollActiveIntoView();
  }

  /** Opens a new launcher tab and activates it. */
  protected handleAddTab(): void {
    const tab: RightPanelTab = { id: this.nextTabId(), entryId: null };
    this.filter.set("");
    this.tabs.update((tabs) => [...tabs, tab]);
    this.activeId.set(tab.id);
    this.scrollActiveIntoView();
  }

  /** Updates the launcher filter text. */
  protected handleFilter(value: string | undefined): void {
    this.filter.set(value ?? "");
  }

  /**
   * Opens a panel entry from the launcher or an external request: activates the existing tab of
   * that entry (updating its request data when supplied) and closes the launcher tab, or turns
   * the launcher tab into the entry tab.
   */
  protected handleOpenEntry(
    entry: RightPanelEntry,
    data?: Readonly<Record<string, unknown>>
  ): void {
    const activeId = this.activeId();
    const existing = this.tabs().find((tab) => tab.entryId === entry.id);
    if (existing) {
      if (data !== undefined) {
        this.tabs.update((tabs) =>
          tabs.map((tab) => (tab.id === existing.id ? { ...tab, data } : tab))
        );
      }
      this.activeId.set(existing.id);
      if (activeId !== null && activeId !== existing.id)
        this.handleClose(activeId);
      this.scrollActiveIntoView();
      return;
    }
    const active = this.tabs().find((tab) => tab.id === activeId);
    if (active && active.entryId === null) {
      this.tabs.update((tabs) =>
        tabs.map((tab) =>
          tab.id === active.id ? { ...tab, entryId: entry.id, data } : tab
        )
      );
      this.scrollActiveIntoView();
      return;
    }
    const tab: RightPanelTab = { id: this.nextTabId(), entryId: entry.id, data };
    this.tabs.update((tabs) => [...tabs, tab]);
    this.activeId.set(tab.id);
    this.scrollActiveIntoView();
  }

  /** Serves one pending external request once: opens or activates its entry and acknowledges it. */
  private handleServeRequest(
    request: RightPanelRequest,
    entry: RightPanelEntry
  ): void {
    this.handleOpenEntry(entry, request.data);
    acknowledgeRightPanelRequest(request.token);
  }

  /** Closes a tab and activates a neighbour when the closed tab was active. */
  protected handleClose(id: string, event?: Event): void {
    event?.stopPropagation();
    const tabs = this.tabs();
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;
    const remaining = tabs.filter((tab) => tab.id !== id);
    this.tabs.set(remaining);
    if (remaining.length === 0) {
      this.handleAddTab();
      return;
    }
    if (this.activeId() !== id) return;
    const next = remaining[Math.min(index, remaining.length - 1)];
    this.activeId.set(next?.id ?? null);
    this.scrollActiveIntoView();
  }

  /**
   * @description Opens the entry bound to Mod+P (Ctrl+P on Windows/Linux, Meta+P on macOS).
   * @summary Runs on the document capture phase so focused children (the terminal textarea)
   * cannot swallow the key; ignores keys with Shift or Alt, entries without the shortcut and
   * while a modal dialog is open. Prevents the browser print dialog and requests the matching
   * entry with a fresh `focusRequest`.
   * @param {KeyboardEvent} event - Document keydown.
   * @returns {void}
   */
  protected handleModP(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing) return;
    if (event.shiftKey || event.altKey) return;
    if (!event.ctrlKey && !event.metaKey) return;
    if (event.key.toLowerCase() !== "p" && event.code !== "KeyP") return;
    if (this.hasOpenModal()) return;
    const entry = this.entries().find((candidate) => candidate.shortcut === "Mod+P");
    if (!entry) return;
    event.preventDefault();
    this.shortcutSeq += 1;
    requestRightPanelEntry(entry.id, { focusRequest: this.shortcutSeq });
  }

  /** Whether a modal dialog is open in the document (leave its keys alone). */
  private hasOpenModal(): boolean {
    const dialogs = Array.from(
      this.document.querySelectorAll<HTMLElement>(
        '[role="dialog"][aria-modal="true"], dialog[open]'
      )
    );
    for (const dialog of dialogs) {
      if (dialog.hidden || dialog.closest("[hidden]")) continue;
      if (dialog.getAttribute("aria-hidden") === "true") continue;
      const overlay = dialog.closest<HTMLElement>("[popover]");
      if (overlay && typeof overlay.matches === "function") {
        try {
          if (!overlay.matches(":popover-open")) continue;
        } catch {
          // Older engines without :popover-open keep the dialog open.
        }
      }
      const checkVisibility = (
        dialog as HTMLElement & {
          checkVisibility?: (options?: Record<string, boolean>) => boolean;
        }
      ).checkVisibility;
      if (
        typeof checkVisibility === "function" &&
        !checkVisibility.call(dialog, {
          checkVisibilityCSS: true,
          checkOpacity: true,
        })
      ) {
        continue;
      }
      return true;
    }
    return false;
  }

  /** Roving keyboard navigation across the tabs (ArrowLeft/ArrowRight wrap, Home/End jump). */
  protected handleTabKeydown(event: KeyboardEvent, tab: RightPanelTab): void {
    const tabs = this.tabs();
    const index = tabs.findIndex((candidate) => candidate.id === tab.id);
    if (index < 0) return;
    let target: RightPanelTab | undefined;
    switch (event.key) {
      case "ArrowRight":
        target = tabs[(index + 1) % tabs.length];
        break;
      case "ArrowLeft":
        target = tabs[(index - 1 + tabs.length) % tabs.length];
        break;
      case "Home":
        target = tabs[0];
        break;
      case "End":
        target = tabs[tabs.length - 1];
        break;
      default:
        return;
    }
    if (!target) return;
    event.preventDefault();
    this.activeId.set(target.id);
    const element = document.getElementById(this.tabDomId(target));
    element?.focus();
    element?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  /** Scrolls the active tab button into the strip viewport once it rendered. */
  private scrollActiveIntoView(): void {
    setTimeout(() => {
      const activeId = this.activeId();
      const tab = this.tabs().find((candidate) => candidate.id === activeId);
      if (!tab) return;
      document
        .getElementById(this.tabDomId(tab))
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, 0);
  }

  private nextTabId(): string {
    this.tabSeq += 1;
    return `tab-${this.tabSeq}`;
  }
}
