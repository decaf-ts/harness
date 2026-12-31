# models

`DcfHarnessProvidersModelsComponent` (`ngx-decaf-harness-providers-models`): the models of the provider on
screen. It works on the state of `PROVIDERS_STATE`, `DcfHarnessProvidersService` by default.

With `state.program` (the CLIs) the models come from the program: there is no add, edit, test, delete or
default, "Fetch" asks the program, a help line says so and each row shows its reasoning levels. The switches are the same.

- "Fetch available models" adds the unknown ones at the end, turned off; it changes and removes nothing.
- "Add model" and the pencil open the harness modal with `CustomProviderModel` drawn twice by the renderer:
  the basic fields, and under a closed `<details>` the advanced ones (open when one has a value or an error).
  One Save reads both. The basic fields include the price: input and output per 1M tokens and the currency,
  all optional. One price alone, a negative one or a currency that is not 3 letters is refused on its field.
  Delete is in the window, with confirmation; the last model can be deleted.
- A row has its name, the "Default" badge, context window and vision tags, and the buttons default (a star,
  `aria-pressed`), test, edit and delete, then the switch. With more than 8 models there is a search.
- The rows are in the infinite list of the settings (`ngx-decaf-harness-settings-rows`) with a page of 12: 12 rows
  are drawn at first and scrolling adds 12 more; on a window tall enough to fit a page, the rows component adds
  pages itself until the list overflows the scroll host. The loaded rows go through the library virtual list
  (`*dcfVirtualFor`): only the window around the viewport of the page `ion-content` is drawn, with spacers above and
  below, keyed by `row.model.id` so a filter keeps the measured height of a row; a row that grows with its test
  result is measured again. Search still filters the full list.
- Deleting a model moves the focus to the next row's delete button; when that row is outside the drawn window, the
  list scrolls to it first (`scrollTo` of the directive). Adding one scrolls to the new row, which is the last.
  The component passes the scroll element of the page `ion-content` to the directive (`scroller`), because the
  projected list content is attached after the directive resolves its own scroller.
- The default is the one of the whole application (`PUT /providers/default`), one provider and one model. Only a model that is
  on, of a provider that is on, can be it. The server clears it when that model is deleted or turned off, so it is read
  again after every save.
- A deleted model comes back, turned off, on the next "Fetch available models": nothing remembers it.

Proof: `layout/ProvidersLayoutModel.spec.ts` and `../../cli/ui/layout/CliLayoutModel.spec.ts`.

Spec: `models.component.spec.ts`, run with `npm run test:frontend`.
