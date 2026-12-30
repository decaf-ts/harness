# harness-gen-ui-plugin-migration proofs

**HEAD**: 68df8d72
**Tree**: clean
**Shell**: /bin/sh
**Result**: 69 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run stories / ✓ GU1:` | pass |
| C2 | `run stories / ✓ GU2:` | pass |
| C3 | `npm run storybook:build` | pass |
| C3 | `run stories / ✓ GU3:` | pass |
| C4 | `run stories / ✓ GU4:` | pass |
| C5 | `run stories / ✓ GU5:` | pass |
| C6 | `run genui / ✓ GU6:` | pass |
| C7 | `run genuife / ✓ GU7:` | pass |
| C8 | `run genuife / ✓ GU8:` | pass |
| C9 | `run genuife / ✓ GU9:` | pass |
| C10 | `run genui / ✓ GU10:` | pass |
| C11 | `run genuife / ✓ GU11:` | pass |
| C12 | `run genuife / ✓ GU12:` | pass |
| C13 | `run genuife / ✓ GU13:` | pass |
| C14 | `run genuife / ✓ GU14:` | pass |
| C15 | `run genuife / ✓ GU15:` | pass |
| C16 | `run genuife / ✓ GU16:` | pass |
| C17 | `run genuife / ✓ GU17:` | pass |
| C18 | `run genuife / ✓ GU18:` | pass |
| C19 | `run genuife / ✓ GU19:` | pass |
| C20 | `run genuife / ✓ GU20:` | pass |
| C21 | `run genuife / ✓ GU21:` | pass |
| C22 | `run genuife / ✓ GU22:` | pass |
| C23 | `run genui / ✓ GU23:` | pass |
| C24 | `run genuife / ✓ GU24:` | pass |
| C25 | `run genuife / ✓ GU25:` | pass |
| C26 | `run genuife / ✓ GU26:` | pass |
| C27 | `run genuife / ✓ GU27:` | pass |
| C28 | `run genuife / ✓ GU28:` | pass |
| C29 | `run genuife / ✓ GU29:` | pass |
| C30 | `run genuife / ✓ GU30:` | pass |
| C31 | `run genui / ✓ GU31:` | pass |
| C32 | `run genui / ✓ GU32:` | pass |
| C33 | `run genuife / ✓ GU33:` | pass |
| C34 | `run genuife / ✓ GU34:` | pass |
| C35 | `run genui / ✓ GU35:` | pass |
| C36 | `run genuife / ✓ GU36:` | pass |
| C37 | `run genui / ✓ GU37:` | pass |
| C38 | `run genui / ✓ every plugin of the folder follows the rules, but for the pending ones` | pass |
| C38 | `! grep -nE '^  "?gen-ui"?:' tests/unit/structure/plugin-structure.test.ts` | pass |
| C39 | `run genui / ✓ GU39:` | pass |
| C40 | `run genui / ✓ GU40:` | pass |
| C41 | `run genui / ✓ GU41:` | pass |
| C41 | `run genui / ✓ every plugin of the folder follows the rules, but for the pending ones` | pass |
| C42 | `run genuife / ✓ GU42:` | pass |
| C43 | `run genui / ✓ GU43:` | pass |
| C44 | `run slots / ✓ has no root folder nor alias of its own, and nothing imports them` | pass |
| C45 | `run slots / ✓ exports from the entry every name the old one did` | pass |
| C46 | `run slots / ✓ draws the five regions of the shell with the outlet of the entry` | pass |
| C46 | `run slotsfe / ✓ harness-client slot-outlet.component.spec.ts DcfHarnessSlotOutletComponent` | pass |
| C47 | `run slots / ✓ is where every layout and page model takes its base and @uislot from` | pass |
| C48 | `run slotsfe / ✓ harness-client core/src/ui/slots/layout-contract.spec.ts merges the props of the child over it` | pass |
| C48 | `run slotsfe / ✓ harness-client core/src/ui/slots/layout-model.spec.ts draws a component in each of the six pos` | pass |
| C48 | `run slotsfe / ✓ harness-client slot-outlet.component.spec.ts DcfHarnessSlotOutletComponent` | pass |
| C48 | `run slots / ✓ pre-declares the reserved root slot` | pass |
| C48 | `run slotsfe / ✓ harness-client page-slots.contract.spec.ts a child page that fills a list region of its base h` | pass |
| C48 | `run slotsfe / ✓ harness-client components/settings/layout-contract.spec.ts` | pass |
| C49 | `run slots / ✓ every plugin of the folder follows the rules, but for the pending ones` | pass |
| C49 | `run slots / ✓ shared-import refuses: @decaf-ts/harness-core/ui/slots` | pass |
| C49 | `run slots / ✓ direct-form refuses: a namespace import of bases` | pass |
| C49 | `run slots / ✓ direct-form refuses: a default import under another name` | pass |
| C50 | `run slots / ✓ brings no settings component into what the application reads at start` | pass |
| C51 | `run slots / ✓ is what` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npx tsc -p src/frontend/tsconfig.app.json --noEmit` | pass |
| Build | `npx tsc -p src/frontend/src/app/plugins/tsconfig.browser-app.json --noEmit` | pass |
| Build | `npx eslint . --ignore-pattern 'angular-lib/**'` | pass |
| Build | `npm --prefix plugins/core run build` | pass |
| Build | `npm --prefix plugins/gen-ui run build` | pass |

## Output

`Run stories` - exit 0

```
PASS tests/unit/structure/stories.test.ts
  the Storybook of the harness
    ✓ GU1: serves on 6007 with the styles, the texts and the palettes of the application (4 ms)
    ✓ GU2: reads the stories of the plugins and of the core UI by pattern (1 ms)
    ✓ GU3: holds every moved story, with its title and its variations (5 ms)
    ✓ GU4: stays out of the application and of the plugins that are published (290 ms)
    ✓ GU5: puts a story in the folder of the component it shows (6 ms)

Test Suites: 1 passed, 1 total
Tests:       5 passed, 5 total
Snapshots:   0 total
Time:        0.838 s
Ran all test suites matching unit/structure/stories.
```

`Run genui` - exit 0

```
    ✓ C12 import rules between src/ui and the chat plugin (552 ms)
    ✓ C17 provider marks come from the shared contracts of the chat

PASS tests/unit/frontend/gen-ui/genui-plugin-shape.test.ts
  the generated UI in its plugin
    ✓ GU35: the screen of the plugin has no token, size or colour of its own (1041 ms)
    ✓ GU37: the core UI folder and its alias are gone and nothing imports them (768 ms)
    ✓ GU39: every component folder is complete and exports its component once (3 ms)
    ✓ GU41: the six runtime files are only in shared, which imports nothing of the screen or the server (580 ms)

Test Suites: 53 passed, 53 total
Tests:       624 passed, 624 total
Snapshots:   0 total
Time:        3.149 s
Ran all test suites matching structure/(?!usage-plugin-structure)|unit/plugins/gen-ui|unit/frontend/gen-ui.
```

`Run genuife` - exit 0

```

Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
```

`Run slots` - exit 0

```

PASS tests/unit/structure/chat-move.test.ts
  the move of the chat into its plugin
    ✓ C10 the 27 chat components have the folder, class, tag and export of the plan (20 ms)
    ✓ C11 no file names an old chat tag or class (127 ms)
    ✓ C13 the moved specs hold at least the tests they had (827 ms)
    ✓ C15 no moved folder lost a data-testid hook (821 ms)
    ✓ C12 import rules between src/ui and the chat plugin (654 ms)
    ✓ C17 provider marks come from the shared contracts of the chat (1 ms)

Test Suites: 29 passed, 29 total
Tests:       317 passed, 317 total
Snapshots:   0 total
Time:        3.492 s
Ran all test suites matching structure/(?!usage-plugin-structure)|unit/frontend/slots.
```

`Run slotsfe` - exit 0

```

  It looks like you're using the disabled attribute with a reactive form directive. If you set disabled to true
  when you set up this control in your component class, the disabled attribute will actually be set in the DOM for
  you. We recommend using this approach to avoid 'changed after checked' errors.

  Example:
  // Specify the `disabled` property at control creation time:
  form = new FormGroup({
    first: new FormControl({value: 'Nancy', disabled: true}, Validators.required),
    last: new FormControl('Drew', Validators.required)
  });

  // Controls can also be enabled/disabled after creation:
  form.get('first')?.enable();
  form.get('last')?.disable();
```

`npm run storybook:build` - exit 0

```

│  A "-" means calls of that hook overlapped, so their times include
│  other work.
│  To see how much CPU time that hook uses, run the build with `node
│  --cpu-prof`.

│  Learn more at ]8;;https://rolldown.rs/reference/InputOptions.checks#bundlertimingshttps://rolldown.rs/reference/InputOptions.checks#bun...]8;;

│
◇  Output directory:
│  /home/demerson/development/pdm/harness/.claude/worktrees/genui-slots/dist/storybook
│
└  Storybook build completed successfully

Option "compodoc" is deprecated: Compodoc no longer runs. @storybook/angular-vite extracts Angular metadata in-process, so this option does nothing. Remove it from angular.json.
```

`! grep -nE '^  "?gen-ui"?:' tests/unit/structure/plugin-structure.test.ts` - exit 0

```
(no output)
```
