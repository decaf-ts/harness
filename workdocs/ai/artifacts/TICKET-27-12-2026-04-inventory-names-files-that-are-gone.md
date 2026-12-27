# TICKET: the style inventory names files that are gone

Found: 2026-12-27. `plugins/core/src/ui/styles/INVENTORY.md` still names files under `src/ui/gen-ui`, `src/ui/agent`
and `src/frontend/src/app/components/shell` that no longer exist (older moves and renames, not the replacement of
commit `4927ddf66`). The `--dcf-alias-chart-*` rows point at the cost attribution screen, whose class maps no longer
use those tokens.

Wanted: generate the inventory again, or date it as a record of the past.
