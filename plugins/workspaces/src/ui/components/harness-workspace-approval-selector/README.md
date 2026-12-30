# harness-workspace-approval-selector

`HarnessWorkspaceApprovalSelectorComponent` (`ngx-decaf-harness-workspace-approval-selector`): approval-mode
selector of the workspace composer.

## API

- `theme` (`input<Partial<IHarnessWorkspaceApprovalSelectorTheme>>`) — overrides merged over
  `harnessWorkspaceApprovalSelectorTheme`.
- `disabled` (`input<boolean>`, default `false`) — keeps the menu closed while a response is running.

## Behaviour

- Shows the current mode (`WorkspaceService.approvalMode`) on the trigger (`workspace-approval-trigger`): icon
  (`shield-exclamation` for Bypass permissions, `shield-check` otherwise), label and chevron; the tooltip carries the
  label while the menu is closed. The `full` mode keeps the short name Bypass permissions on the trigger because its
  menu name, Bypass permissions (YOLO mode), is cut by the fixed `24ch` label width.
- The menu (`workspace-approval-menu`) lists the four `WORKSPACE_APPROVAL_MODES` in display order as
  `menuitemradio` rows (`workspace-approval-mode-<mode>`) with label, description and a check on the current row;
  the `full` row, Bypass permissions (YOLO mode), draws in the danger text colour. Choosing a row calls
  `WorkspaceService.selectApprovalMode` and closes the menu.
- Says that no OS sandbox confines commands (`workspace-approval-unenforced`) while
  `WorkspaceService.sandboxEnforced` is false.

Spec: `harness-workspace-approval-selector.component.spec.ts`.
