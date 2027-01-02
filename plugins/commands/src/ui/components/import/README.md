# import

`DcfHarnessCommandsImportComponent` (`ngx-decaf-harness-commands-import`): the window that imports command files of Claude Code,
Codex and OpenCode into the user folder. It opens while `importing` of `DcfHarnessCommandsService` holds a value.

- The rescan button is in the header actions of the modal (`dcfDialogActions`); the import mode select and its note are
  in the dialog body; the footer holds only the import button.
- The mode select is the kit select with a width (`block w-44 shrink-0`), no look of its own.

Spec: `import.component.spec.ts` (alone); `../../layout/CommandsLayoutModel.spec.ts` (inside the screen).
