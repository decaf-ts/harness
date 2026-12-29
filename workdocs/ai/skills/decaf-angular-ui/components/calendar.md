---
components:
  - selector: ngx-decaf-calendar
    intent: Controlled month-grid calendar with host-owned date or range selection, event markers and month navigation.
    triggers: [calendário, agenda mensal, calendário de eventos, month calendar, calendar grid]
    notFor:
      - when: choosing a date or date range inside a form
        use: ngx-decaf-date-picker
      - when: selecting only a time of day
        use: ngx-decaf-time-picker
---

# calendar

## Example

```html
<ngx-decaf-calendar
  [(year)]="year"
  [(month)]="month"
  [selectedDate]="selectedDate()"
  [calendarEvents]="events"
  (dateSelectedEvent)="selectedDate.set($event.date)"
  (monthNavigateEvent)="year.set($event.year); month.set($event.month)"
/>
```

## Common mistakes

- The calendar is controlled: `year`, `month`, `selectedDate`, `selectedRange` and `calendarEvents` belong to the host. Navigation and selection emit `monthNavigateEvent`, `dateSelectedEvent` and `rangeSelectedEvent`; the rendered view does not change until the host writes the new inputs back.
- The event marker input is `calendarEvents`, not `events` (`events` is the engine callback registry).
- Range selection is opt-in with `selectionMode="range"`. The first activation sets the start, a second activation on or after it completes the range, an earlier date restarts it, and `rangeSelectedEvent` emits only when the range end is chosen. Write `selectedRange` back (`[(selectedRange)]`); the range survives month changes.
- `month` is 1-based; values outside 1–12 roll into adjacent years. `firstDayOfWeek` defaults to `1` (Monday); `0` is Sunday.
- The grid is always six rows of seven days. Leading and trailing dates stay selectable unless disabled by `isDateDisabled`, `minDate` or `maxDate`. Invalid event date keys are ignored and a day shows at most three markers plus a `+N` count.
- Leave `today` and `locale` unset to follow the clock and the app language; set them for deterministic rendering. An explicit `locale` overrides the app language.

## Accessibility

**Built in:** `role="grid"` with `row`, `columnheader` and `gridcell` roles; one roving tab stop (focused, selected, today, then first in-month day); Arrow keys move one day or week, Home and End jump to the week edges, skipping disabled dates; `aria-selected`, `aria-disabled`, `aria-current="date"` and `aria-multiselectable` in range mode; translated defaults for region, previous/next month and today labels; day accessible names include the localized date, range role and event titles.
**You must provide:** host-owned `year`/`month`/`selectedDate`/`selectedRange` state wired to the emitted events; `YYYY-MM-DD` event dates; label overrides only when the translated defaults are not specific enough.

## API

<!-- api:start -->
### `ngx-decaf-calendar`

Class `DcfCalendarComponent` · entry `@decaf-ts/for-angular/calendar`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `calendarEvents` | `readonly CalendarEvent[]` | `[]` | no |
| `className` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `firstDayOfWeek` | `CalendarWeekday` | `1` | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `instanceId` | `string` | `''` | no |
| `isDateDisabled` | `((date: string) => boolean) \| null` | `null` | no |
| `label` | `string` | `''` | no |
| `locale` | `string` | `''` | no |
| `maxDate` | `string \| null` | `null` | no |
| `minDate` | `string \| null` | `null` | no |
| `month` | `number` | `new Date().getMonth() + 1` | no |
| `nextMonthLabel` | `string` | `''` | no |
| `previousMonthLabel` | `string` | `''` | no |
| `refreshing` | `boolean` | `false` | no |
| `selectedDate` | `string \| null` | `null` | no |
| `selectedRange` | `CalendarSelectedRange \| null` | `null` | no |
| `selectionMode` | `CalendarSelectionMode` | `'single'` | no |
| `today` | `string \| null` | `null` | no |
| `todayLabel` | `string` | `''` | no |
| `uid` | `string` | `'dcf-calendar-${generateRandomValue()}'` | no |
| `year` | `number` | `new Date().getFullYear()` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `calendarEventsChange` | `readonly CalendarEvent[]` |
| `dateSelectedEvent` | `CalendarSelectionEvent` |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `localeChange` | `string` |
| `monthChange` | `number` |
| `monthNavigateEvent` | `CalendarMonthChangeEvent` |
| `rangeSelectedEvent` | `CalendarRangeSelectionEvent` |
| `refreshingChange` | `boolean` |
| `selectedDateChange` | `string \| null` |
| `selectedRangeChange` | `CalendarSelectedRange \| null` |
| `yearChange` | `number` |

<!-- api:end -->

## More

See the [component README](../../../src/calendar/components/calendar/README.md) and the [calendar entry README](../../../src/calendar/README.md) for the date helpers.
