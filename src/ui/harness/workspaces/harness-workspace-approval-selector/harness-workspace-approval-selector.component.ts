/**
 * @module harness-ui/workspaces/harness-workspace-approval-selector/harness-workspace-approval-selector.component
 * @description Approval-mode selector of the workspace composer.
 * @summary Library dropdown over the {@link WorkspaceService.approvalMode} state. The backend
 * has no approval-mode field yet, so the choice stays in page state and is reported as a gap.
 * Four modes in display order (`agent`, `edits`, `auto`, `full`) with icon, title, description
 * and a check on the active row; Bypass permissions (`full`) renders in the danger text color
 * (`--dcf-harness-color-text-danger`).
 * @class HarnessWorkspaceApprovalSelectorComponent
 * @memberOf module:harness-ui/workspaces/harness-workspace-approval-selector/harness-workspace-approval-selector.component
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfDropdownComponent,
  DcfTooltipDirective,
  Dynamic,
  mergeTheme,
} from "@decaf-ts/for-angular";
import {
  WORKSPACE_APPROVAL_MODES,
  WorkspaceService,
} from "../workspace.service";
import type { WorkspaceApprovalMode } from "../workspace.service";
import {
  harnessWorkspaceApprovalSelectorTheme,
  type IHarnessWorkspaceApprovalSelectorTheme,
} from "./theme";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspace-approval-selector",
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfButtonComponent,
    DcfDropdownComponent,
    DcfTooltipDirective,
  ],
  templateUrl: "./harness-workspace-approval-selector.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessWorkspaceApprovalSelectorComponent {
  /** Optional theme override merged with the component default theme. */
  readonly theme = input<Partial<IHarnessWorkspaceApprovalSelectorTheme>>();
  /** Disables the trigger while a response is running. */
  readonly disabled = input(false);
  protected readonly resolvedTheme = computed<IHarnessWorkspaceApprovalSelectorTheme>(() =>
    mergeTheme<IHarnessWorkspaceApprovalSelectorTheme>(
      harnessWorkspaceApprovalSelectorTheme,
      this.theme()
    )
  );

  private readonly page = inject(WorkspaceService);

  /** Modes in display order. */
  protected readonly modes = WORKSPACE_APPROVAL_MODES;
  /** Whether the menu is open. */
  protected readonly open = signal(false);
  /** Current approval mode. */
  protected readonly current = this.page.approvalMode;

  /** Translation key of the current mode label. */
  protected readonly currentKey = () =>
    `harness.workspace.approval.mode.${this.current()}`;

  /** Toggles the menu. */
  protected handleToggle(): void {
    if (this.disabled()) return;
    this.open.update((open) => !open);
  }

  /** Applies the chosen approval mode. */
  protected handleSelect(mode: WorkspaceApprovalMode): void {
    this.page.selectApprovalMode(mode);
    this.open.set(false);
  }

  /** Whether the mode is the unrestricted Bypass permissions row. */
  protected isDanger(mode: WorkspaceApprovalMode): boolean {
    return mode === "full";
  }

  /** Trigger glyph class: shield-alert for Bypass, shield-check otherwise. */
  protected triggerGlyphClass(): string {
    const theme = this.resolvedTheme();
    return this.isDanger(this.current())
      ? theme.triggerGlyphDanger + " [mask-image:url(/assets/harness/icons/shield-alert.svg)]"
      : theme.triggerGlyph + " [mask-image:url(/assets/harness/icons/shield-check.svg)]";
  }

  /** Mask glyph class of a mode row icon. */
  protected modeGlyphClass(mode: WorkspaceApprovalMode): string {
    const theme = this.resolvedTheme();
    if (mode === "agent") return theme.glyphHand;
    if (mode === "edits") return theme.glyphPencilLine;
    if (mode === "auto") return theme.glyphShieldCheck;
    return theme.glyphShieldAlert;
  }
}
