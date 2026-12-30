# Review: live terminal, server side (result)

2026-12-22. Changes were requested and made:

- Showing an agent terminal never runs its command again, and a pinned one is joined as it runs.
- Model provider keys do not reach a shell, by name or by value.
- The id and the place under the limit are taken before a shell starts.
- Public service methods take contextual arguments and log through `logCtx`.
- A stalled page is dropped instead of stopping the program for every other page, and a new stream
  of one page replaces the old one.
