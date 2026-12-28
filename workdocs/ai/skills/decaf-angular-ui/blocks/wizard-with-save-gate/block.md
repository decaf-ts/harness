---
block: wizard-with-save-gate
intent: A multi-step form that saves each step before moving on and has extra actions beside Back and Next.
triggers: [salvar cada etapa do assistente, assistente com rascunho, wizard que grava por passo, wizard save per step, async wizard step, wizard with extra actions]
uses: [ngx-decaf-renderer, ngx-decaf-crud-wizard, ngx-decaf-crud-field, ngx-decaf-button]
editable: [fields and steps of supplier.form.ts, savePage, finish, saveDraft, translate keys]
leaveAlone: [the pageChange key, the try/catch that turns a failure into false]
---

# wizard-with-save-gate

A wizard rendered from the decorated model in `supplier.form.ts`. Each valid Next, the last one included, calls the
`pageChange` handler and waits for its answer.

- While the promise is pending the wizard disables Back and Next and shows a spinner in Next. Do not add your own.
- `false`, a rejection or a synchronous throw keeps the page and the typed values. The wizard only logs an error, so
  the gate shows the message itself.
- Order: `pageEvent` (completed page), `pageChange`, then the next page or, on the last page, `submit`.
- The gate runs again when the user goes back and presses Next: save with an upsert, not a create.
- The `submit` handler owns the end of the flow and receives the values of every step in one flat object.
- Content inside `ngx-decaf-renderer` goes to the row between Back and Next. When you place `ngx-decaf-crud-wizard`
  in your own template, mark each action with the `wizardActions` attribute instead. Both work only in the paginated
  mode. The wizard does not disable your actions while the gate is pending.

Copy `template.html`, the fields and methods of `block.component.ts`, and `supplier.form.ts` into `src/app/forms/`.
In a page model, declare the same two keys with `@uihandlers`; a class handler answers `pageChange` with the method
of that name. See the `decaf-angular-pages` form template and the `crud-wizard` guide.
