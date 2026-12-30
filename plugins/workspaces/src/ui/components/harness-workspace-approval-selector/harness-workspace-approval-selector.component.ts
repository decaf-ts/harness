/**
 * @module harness-workspaces/ui/components/harness-workspace-approval-selector/harness-workspace-approval-selector.component
 * @description Approval-mode selector of the workspace composer.
 * @summary Library dropdown over the {@link DcfHarnessConversationService.approvalMode} state, which mirrors
 * the mode the server applies to the session; a note says when no OS sandbox confines commands.
 * Four modes in display order (`agent`, `edits`, `auto`, `full`) with icon, title, description
 * and a check on the active row; the `full` mode, Bypass permissions (YOLO mode), renders in the danger text
 * color (`--dcf-harness-color-text-danger`) and keeps its short name on the trigger.
 * @class HarnessWorkspaceApprovalSelectorComponent
 * @memberOf module:harness-workspaces/ui/components/harness-workspace-approval-selector/harness-workspace-approval-selector.component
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
  DcfIconComponent,
  DcfTooltipDirective,
  Dynamic,
  mergeTheme,
} from "@decaf-ts/for-angular";
import { DcfHarnessConversationService } from "../../services/conversation.service";
import { WORKSPACE_APPROVAL_MODES } from "@decaf-ts/harness-chat/ui/shell";
import type { WorkspaceApprovalMode } from "@decaf-ts/harness-chat/ui/shell";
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
    DcfIconComponent,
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

  private readonly page = inject(DcfHarnessConversationService);

  /** Modes in display order. */
  protected readonly modes = WORKSPACE_APPROVAL_MODES;
  /** Whether the menu is open. */
  protected readonly open = signal(false);
  /** Current approval mode. */
  protected readonly current = computed(() => this.page.approvalMode());
  /** Whether an OS sandbox confines the commands of the server. */
  protected readonly enforced = computed(() => this.page.sandboxEnforced());

  /** Translation key of the current mode label on the trigger; the `full` mode keeps its short name there. */
  protected readonly currentKey = () =>
    this.current() === "full"
      ? "harness.workspace.approval.trigger.full"
      : `harness.workspace.approval.mode.${this.current()}`;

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

  /** Whether the mode is the unrestricted Bypass permissions (YOLO mode) row. */
  protected isDanger(mode: WorkspaceApprovalMode | "read-only"): boolean {
    return mode === "full";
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
