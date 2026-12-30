---
block: form-in-modal
intent: A create or edit form inside a controlled modal.
triggers: [formulário em modal, form no modal, modal com formulário, form in modal, create form modal, dialog form]
uses: [ngx-decaf-button, ngx-decaf-modal, ngx-decaf-crud-form, ngx-decaf-crud-field]
editable: [fields of contact.form.ts, save, translate keys]
leaveAlone: [the confirm role check]
---

# form-in-modal

A button that opens a form in a modal with `getNgxModalCrudComponent`. The fields come from the decorated model in
`contact.form.ts`: a modal given only the `ngx-decaf-crud-form` tag renders a form with no fields.

- A valid submit dismisses the modal with role `confirm` and the submitted values as `data`; closing it gives
  role `cancel`.
- The helper sets the submit handler on the form class when you pass no `handlers`, replacing the one the class
  declares. Use a form class that serves this modal, or pass your `handlers`.
- A modal is narrow. With a layout, declare a fixed column count, `@uilayout('ngx-decaf-crud-form', 2, 1, { ... })`:
  the fields stack when there is no room. `@uilayout('ngx-decaf-crud-form', true, 1, ...)`, common in full-page
  models, puts every field on one row and squeezes them inside a modal.
- The default operation is create; pass `{ operation: OperationKeys.UPDATE }` to edit.

Copy `template.html`, `openForm()` from `block.component.ts`, and `contact.form.ts` into `src/app/forms/`.
See the `decaf-angular-pages` modal and form templates.
