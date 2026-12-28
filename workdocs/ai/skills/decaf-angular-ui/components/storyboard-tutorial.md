---
components:
  - selector: ngx-decaf-storyboard-tutorial
    intent: Scripted tutorial overlay that highlights whitelisted targets and blocks the rest of the page step by step.
    triggers: [tutorial guiado, tour guiado, onboarding guiado, guided tour, product tour]
    notFor:
      - when: a single blocking confirmation dialog
        use: ngx-decaf-modal-confirm
      - when: a multi-step data entry form
        use: ngx-decaf-crud-wizard
---

# storyboard-tutorial

## Example

```html
<ngx-decaf-storyboard-tutorial
  [scenario]="scenario"
  [autoStart]="true"
  [persist]="true"
  (startedEvent)="onStarted($event)"
  (finishedEvent)="onFinished($event)"
/>
```

## Common mistakes

- Labels live on the scenario or step (`scenario.labels`), not on a component input.
- The component has no public `theme` input; it exposes the class-map `theme` property.
- `scenario` is needed for declarative runs but optional when `StoryboardTutorialService.trigger()` starts a serialized scenario.
- The service is a root-provided singleton: two hosts mounted at once share one run.
- Only `{scenarioId, context, cursor, completed}` is persisted to `sessionStorage`; dynamically inserted steps do not survive a hard reload.
- Completion merges field by field from step over scenario; `completion: false` disables it, and `requireAction: true` without a resolved action throws `BadRequestError`.
- With `requireAction` the timeout is not armed and bubble Next, Finish, close and `next()` are ignored until the detected action fires, still honouring `minTime`.
- A step `run(input)` must not return a state that keeps the just-executed step active (`InternalError`).
- Serialized selectors must be non-empty valid CSS selectors without `*`, capped at 256 characters; whitelists accept at most 32 entries; context JSON is capped in depth, value count and characters.
- While running, the host moves to `document.body` and uses `ViewEncapsulation.None`; blur stays panel-based and must not move back onto the full overlay.

## Accessibility

**Built in:** The bubble is a modal dialog that receives focus, keeps Tab and Shift+Tab inside its enabled controls, binds `aria-modal` and `aria-live="polite"`, aborts on Escape and restores the previously focused element on finish, abort or destroy when it is still connected; interaction outside whitelisted targets is blocked by an overlay with clip-path holes; runtime DOM lookups catch invalid selectors fail-safe; a render failure tears down the blocking overlay.

**You must provide:** A scenario with reachable target selectors and a whitelist of the elements the user must interact with, meaningful step titles and content, translated labels or the built-in English defaults, and a declared `action` matching every `requireAction` step.

## API

<!-- api:start -->
### `ngx-decaf-storyboard-tutorial`

Class `DcfStoryboardTutorialComponent` · entry `@decaf-ts/for-angular/storyboard`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `autoStart` | `boolean` | `false` | no |
| `className` | `string` | `''` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `focusStrategy` | `TutorialFocusStrategy<C> \| undefined` | `undefined` | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `locale` | `string` | `'en'` | no |
| `messageStrategy` | `TutorialMessageStrategy<C> \| undefined` | `undefined` | no |
| `persist` | `boolean` | `true` | no |
| `refreshing` | `boolean` | `false` | no |
| `scenario` | `StoryboardTutorialScenario<C> \| undefined` | `undefined` | no |
| `uid` | `string` | `generateRandomValue(8)` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `finishedEvent` | `TutorialStatus` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |
| `scenarioChange` | `StoryboardTutorialScenario<C> \| undefined` |
| `startedEvent` | `StoryboardTutorialState<C>` |
| `steppedEvent` | `StoryboardTutorialState<C>` |

<!-- api:end -->

## More

See the [component README](../../../src/storyboard/components/storyboard-tutorial/README.md).
