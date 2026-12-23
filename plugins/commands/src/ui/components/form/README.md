# form

`DcfHarnessCommandsFormComponent` (`ngx-decaf-harness-commands-form`): the window that creates or edits a custom command. The
fields are the model `CommandForm` (`src/shared/models/CommandForm.ts`) drawn by the renderer; when editing, the name and the
scope are text, as they never change. It opens while `form` of `DcfHarnessCommandsService` holds a value.

Spec: `../../layout/CommandsLayoutModel.spec.ts`.
