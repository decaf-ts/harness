# Session panel activities — quick reference

The **Activities** group in the Session panel is where plugins report what they
are doing for the current session: a background job, a subagent, a side
conversation, or any other unit of work a contributor owns. It is one collapsible
group, above the trajectory and below the stats, with a labelled section per
contributor and a live count and item list for each.

Everything here is additive: `apiVersion` stays **2**, there is no new root slot,
and a host that does not know the kind keeps the contribution envelope inert
instead of failing. With no contributor publishing a non-empty section the group
renders nothing at all — no header, no empty card, no placeholder.

## Why `apiVersion` stays 2

`session-activity` is an **open** contribution kind, not a base UI kind. It
travels through the open `Contribution` envelope rather than adding a typed root
slot, so it does not change the plugin API. A host registers the kind descriptor
(`sessionActivityKindDefinition()`, which returns `{ kind: "session-activity",
base: false, version: 2 }`) so the open registry accepts it without a version
bump:

```ts
import { ContributionKindRegistry } from "@decaf-ts/ui-decorators/plugin";
import { sessionActivityKindDefinition } from "@decaf-ts/ui-decorators/plugin";

new ContributionKindRegistry().register(sessionActivityKindDefinition());
```

Backend plugins mirror the same literal in
`BACKEND_PLUGIN_CONTRIBUTION_KINDS` (see `@decaf-ts/integrations`), so a backend
plugin can declare a `session-activity` contribution without a plugin API bump.
The kind is shared between the client (`@decaf-ts/ui-decorators/plugin`) and the
mirrored backend vocabulary; only the literal string crosses the boundary, and
the payload stays inside `Contribution.data`.

## How a plugin contributes a section

A contributor publishes one `Contribution` envelope per section, re-registering
it with a new `items` array to publish live updates. The host replaces the
section by `kind` + `id`.

| Envelope field | Required | Meaning |
|:--|:--|:--|
| `kind` | yes | Always `"session-activity"`. |
| `id` | yes | Contributor-defined section identity; unique within a plugin. |
| `pluginId` | no | Owning plugin; hosts key sections by `pluginId:id`. |
| `title` / `label` | no | Section heading, or a locale key the host resolves; falls back to `label` then `id`. |
| `order` | no | Ascending sort position; lower sections render first (default `200`). |
| `data.sessionId` | no | Scope the section to one session; omitted means every session. |
| `data.uncounted` | no | When `true` the section reports work without a visible count badge. |
| `data.items[]` | yes | The current activity items for the section. |

Each item in `data.items[]` is:

| Item field | Required | Meaning |
|:--|:--|:--|
| `id` | yes | Stable identity within the section. |
| `status` | yes | One of the statuses below. An unknown value is coerced to `inactive`. |
| `text` | yes | Primary one-line label shown to the reader. |
| `detail` | no | Secondary line under the primary text. |
| `time` | no | Trailing time: a number is epoch milliseconds, a string is a literal label, `null` suppresses the slot. |
| `weight` | no | Optional priority used when a host budgets visible items. |

A malformed item (no usable `id` or `text`) is dropped, so a plugin value never
renders half-formed.

### Statuses

| Status | Meaning |
|:--|:--|
| `attention` | Needs the user; sort ahead of everything. |
| `running` | Actively working. |
| `waiting` | Blocked on something else. |
| `done` | Finished successfully. |
| `failed` | Ended in error. |
| `canceled` | Stopped before finishing. |
| `inactive` | Present but idle; also the fallback for an unknown status. |

Active statuses (`attention`, `running`, `waiting`) read ahead of settled ones,
so ongoing work surfaces first.

### Example

```json
{
  "kind": "session-activity",
  "pluginId": "my-plugin",
  "id": "jobs",
  "title": "Background jobs",
  "order": 100,
  "data": {
    "sessionId": "sess-123",
    "items": [
      {
        "id": "job-7",
        "status": "running",
        "text": "Indexing workspace",
        "detail": "1,204 / 4,000 files",
        "weight": 10
      },
      {
        "id": "job-8",
        "status": "done",
        "text": "Synced 3 documents",
        "time": 1734000000000
      }
    ]
  }
}
```

## The Activities group

The panel mounts one `ngx-decaf-harness-session-activities` component between the
stats and the trajectory. It renders one collapsible **Activities** group with:

- a per-contributor labelled section header;
- a live count badge beside the label (unless the section is `uncounted`);
- the section's items, each with a status dot, primary text, optional detail,
  optional time label and a status label;
- a total count on the group toggle, summed across counted sections.

The group starts expanded and collapses with the toggle. A contributor with no
items, or a section registered as disabled, produces no header and no empty card —
only enabled, non-empty sections are shown.

Locale keys the component reads, each with an English fallback:
`harness.sessionPanel.activities` (**Activities**),
`harness.sessionPanel.activityStatus.<status>` (per-status label). A new plugin
needs no UI work — it only publishes a contribution.

## Ordering and dedupe

The contribution registry merges two sources into the section list:

1. the plugin catalog's `byKind["session-activity"]` entries, and
2. local build-time registrations.

Entries are keyed by `pluginId:id`, so a local registration overrides a catalog
entry with the same key (last write wins, local applied after catalog), and the
merged list is ordered by `order` (then `key`). The panel then projects sections
for the current session, normalizing items and dropping those scoped to another
session before rendering.

## Empty and disabled behaviour

| State | Result |
|:--|:--|
| No contributions | The group is not rendered — no header, no card. |
| Contributor with zero items | Its section is omitted; no header, no empty card. |
| Section registered `enabled: false` | Omitted entirely. |
| Plugin disabled / kind unknown to the host | It stops publishing, so there is no section and no ghost; an unknown kind stays inert. |
| Contributions scoped to another session | Omitted for this session. |

## Testids

The data-testids are the verification contract for the group:

| Testid | Element |
|:--|:--|
| `session-activities` | The Activities group container. |
| `session-activities-toggle` | The expand/collapse button (`aria-expanded`). |
| `session-activities-count` | The total count badge on the toggle. |
| `session-activity-<key>` | One contributor section; `<key>` is `pluginId:id` (or `local:id`). |
| `session-activity-count-<key>` | The section's live count badge (absent when `uncounted`). |
| `session-activity-item-<key>-<id>` | One item row; carries `data-status`. |
