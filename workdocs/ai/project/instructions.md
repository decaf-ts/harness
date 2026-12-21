# Project instructions

## Commits

Every commit in this repository is made under ticket `DECAF-895`: the commit
subject is `DECAF-895 <summary>`.

## Decisions

- Every UI component lives in `src/ui` (`src/ui/harness` by default; product-wide ones such as
  the terminal at the `src/ui` root) so it can be
  reused elsewhere, including plugin screens and panels. `src/frontend` is only the app shell:
  routes, registrations and wiring. This also applies to every queued spec and ticket.
