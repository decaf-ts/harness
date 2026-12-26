# Plan: story `Pages/Workspace` with a mock environment

Design only. I ran no story and no spec. I did run the four Sales report blocks through the server guard and the chart converter: 0 errors, 0 warnings, families bar, line and pie.

## 1. Seam
**Chosen: replace `globalThis.fetch` for the URLs of the API, with `appConfig.providers` reused whole.** The real client, transport, folder, `WorkspaceService` and plugins run; only the server is fake.
- Rejected: faking the injected clients. `git.client.ts:243`, `commands/.../client.ts:119`, `skills/.../client.ts:65` and `harness-api.client.ts:1956,2755,2779` call `fetch` directly, so every plugin would need its own fake.
- `HttpClient` uses XHR here (`app.config.ts:62`). Add `provideHttpClient(withFetch())` **after** `appConfig.providers`: the last backend wins, and the interceptor is a multi provider, so it stays.
- **`AgentChatFakeTransport` is not moved and not imported.** It emits run envelopes, above `HarnessTurnFolder` (`harness-event-mapping.ts:59`), so it cannot feed the sidebar or the history. Only the idea of timed chunks is taken. It leaves with its folder.
- Reused: `createHarnessStoryApi` and `harnessStoryValue` (`harness-story-data.ts:1963,2623`), `GENERAL_VALUES` and `WORKSPACE_VALUES` (`testing/general-values.ts`), `HARNESS_PLUGINS`. `tests/e2e/harness-api-mock.ts` is Playwright only: use it as a list of routes.

## 2. What the page needs
| Part | Fact | Mock |
|---|---|---|
| Route | `workspace/:workspaceId` (`AppRoutes.ts:53`). An unknown id goes to `/home` (`workspace.service.ts:1497`) | `/workspaces` has `ws-ops` (`harness-story-data.ts:446`) |
| Slots, plugins | initializers in `app.config.ts:45,85,86` | none, they run. `/plugins` turns all on |
| Navigation | the global setup disables the initial one (`preview.ts:91`) | the host component navigates |
| Lists | `initialize()` loads workspaces, sessions, models (`workspace.service.ts:1333`) | routes |
| Reopen | `GET /sessions/:id/events` (`harness-api.client.ts:1802`), then `sessionTranscript` (`workspace.service.ts:1613-1625`) | durable events |
| Send | POST gives `{messageId}` (`:1448`); frames count from the `turn/start` with that `inputId` (`harness-agent-chat.transport.ts:242`) | SSE stream |
| Gen UI | a `decaf-ui` fence inside the assistant **text** (`message.component.html:112-114`) | fixture text |

Text beside a fence is a plain `<span>` (`fence.component.html:5`): **write no markdown in an answer that has a fence.**

## 3. Files
All new code goes in `src/ui/stories/pages/`. It is already in the glob, GU4 forbids it in any build (`stories.test.ts:70`), and GU5 passes because the host component is beside the story. **`main.ts`, `preview.ts`, `setup.ts` and the structure tests do not change.** No import from `.storybook`, so it works before and after `6117775b`.

**3.1 `session-fixture.ts`** (no Angular; only `import type`, by relative path, because jest loads it)
```ts
import type { GenuiSpec } from '../../../../plugins/gen-ui/src/shared/genui/spec';
import type { HarnessSessionEvent } from '../../harness/workspaces/workspace-api';
/** One question and its answer. `words`: a typed message with one of them gets this answer live. */
export interface MockTurn { ask: string; words: string[]; answer: string }
export interface MockSession { id: string; title: string; at: string; turns: MockTurn[] }
/** A Gen UI block, as the agent writes it. */
export const ui = (spec: GenuiSpec): string => '\n\n```decaf-ui\n' + JSON.stringify(spec) + '\n```\n\n';
export function turnEvents(sessionId: string, seq: number, inputId: string,
  turn: Pick<MockTurn, 'ask' | 'answer'>, ts: number): HarnessSessionEvent[];
export function sessionEvents(session: MockSession): HarnessSessionEvent[];
```
`turnEvents` returns six events, in the order and shape of `AgentLoopService.ts:715-1115`. Each is `{ id: `${sessionId}:${seq}`, sessionId, seq, type, payload, ts }`, with `seq` + 1 and `ts` + 1000 each:
1. `turn/start` `{turnId, agentId:'harness', sessionId, model:{provider:'demo', model:'demo-large'}, inputId}`
2. `step/start` `{turnId, step:0, stepId, sessionId}`
3. `user/message` `{id: inputId, role:'user', content: ask}`
4. `assistant/message` `{message:{role:'assistant', content:[{type:'text', text: answer}]}, usage, finishReason:'stop', stepId, provider:'demo', model:'demo-large', sessionId}`
5. `step/end` `{turnId, step:0, stepId, finishReason:'stop', usage}`
6. `turn/end` `{turnId, sessionId, status:'done', steps:1, finishReason:'stop', usage}`

`usage` = `{inputTokens, outputTokens, totalTokens}`, estimated as text length / 4, rounded up.

**3.2 `sessions/sales-report.ts`**
```ts
import { ui, type MockSession } from '../session-fixture';
const MONTHS = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const byMonth = (values: number[]) => values.map((value, i) => ({ label: MONTHS[i], value }));

export const salesReport: MockSession = {
  id: 'sales-report', title: 'Sales report', at: '2026-12-21T09:30:00Z',
  turns: [
    { ask: 'Build the sales report of the second half.', words: ['report', 'revenue', 'card', 'bar'],
      answer: 'Net revenue closed the half at $ 1,284,500, 12.4% above the first half. December was the best month.' +
        ui({ items: [
          { type: 'grid', cols: 4, items: [
            { type: 'stat', label: 'Net revenue', value: '$ 1,284,500', delta: '+12.4%', spark: [182, 195, 204, 214, 231, 258.5] },
            { type: 'stat', label: 'Orders', value: '8,942', delta: '+8.1%' },
            { type: 'stat', label: 'Average ticket', value: '$ 143.65', delta: '+4.0%' },
            { type: 'stat', label: 'Return rate', value: '2.3%' } ] },
          { type: 'echart', preset: 'bar', title: 'Net revenue by month (thousand $)', height: 260,
            data: byMonth([182, 195, 204, 214, 231, 258.5]) } ] }) },
    { ask: 'How did online compare with the stores?', words: ['trend', 'line', 'online', 'stores'],
      answer: 'Online grew every month and sold almost twice as much as the stores in December.' +
        ui({ items: [{ type: 'echart', preset: 'line', title: 'Online and store revenue (thousand $)', height: 280, series: [
          { label: 'Online', data: byMonth([98, 109, 118, 127, 142, 167]) },
          { label: 'Stores', data: byMonth([84, 86, 86, 87, 89, 91.5]) } ] }] }) },
    { ask: 'Which categories sell the most?', words: ['pie', 'share', 'categor'],
      answer: 'Electronics and Home bring 63% of the revenue.' +
        ui({ items: [{ type: 'echart', preset: 'pie', title: 'Revenue by category (thousand $)', height: 280, data: [
          { label: 'Electronics', value: 486 }, { label: 'Home', value: 322.5 }, { label: 'Fashion', value: 257 },
          { label: 'Sports', value: 141 }, { label: 'Other', value: 78 } ] }] }) },
    { ask: 'List the best products.', words: ['table', 'product', 'best'],
      answer: 'These five products lead the half. Only the winter jacket fell.' +
        ui({ items: [{ type: 'table', columns: ['Product', 'Category', 'Units', 'Revenue ($)', 'Growth'],
          types: ['text', 'text', 'num', 'num', 'delta'], rows: [
          ['Wireless headphones', 'Electronics', 1240, 186000, '+18.2%'], ['Smart watch', 'Electronics', 610, 152500, '+11.7%'],
          ['Coffee machine', 'Home', 455, 113750, '+9.4%'], ['Running shoes', 'Sports', 820, 98400, '+6.1%'],
          ['Winter jacket', 'Fashion', 530, 79500, '-3.8%'] ] }] }) },
  ],
};
```
**3.3 `sessions/index.ts`**: `export const SESSIONS: readonly MockSession[] = [salesReport];`

**The author of the next session writes one file like 3.2 and one name in this array.** That holds for plan, forms, map, long and empty (`turns: []`). The bug-fix and failure sessions need `turnEvents` extended once (reasoning, tools, error); approvals need one more route. I left these out because they are not delivered now.

**3.4 `mock-server.ts`** (no Angular)
```ts
export interface MockServer { fetch: typeof fetch; stop(): void }
export function createMockServer(base: string, sessions: readonly MockSession[], pluginIds: readonly string[], real: typeof fetch): MockServer;
```
- State is per call: `Map<id, {row, events}>`, open streams by session, timers. `row` = `{sessionId, title, createdAt, updatedAt, model:'demo-large', provider:'demo', status:'idle', workspaceId:'ws-ops'}`.
- A URL that does not start with `base` goes to `real` (texts, icons). An API URL never does.
- **Streams**: `Accept: text/event-stream`, or a path ending in `/stream` or `/git/events`, gets a 200 `ReadableStream` that stays open and calls `controller.error(signal.reason)` on abort. A frame is `event: <channel>\ndata: <json>\n\n`.
- One table `[method, RegExp, handler]`:
  - `GET /sessions`; `POST /sessions` (creates from the body); `GET /sessions/:id` (404 when absent: `ensureSession` creates it next); `/sessions/:id/events`; `/sessions/:id/history` gives `{sessionId, records, hasMore:false, cursor}`
  - `/sessions/last-used-models` (before `/:id`) `{workspaces:{},providers:{}}`; `/sessions/:id/permission` `{mode:'edits',enforced:true}` (its write echoes the mode); `[]` for `/sessions/:id/approvals`, `/sessions/:id/commands`, `/commands`, `/skills`, `/terminal/interactions`
  - `/workspaces`, `/projects`, `/workspaces/:id/files/list` and `/files/read` from the story API; `/workspaces/:id/branch` `{branch:'main'}`
  - `/plugins` from `pluginIds` as `{id, name:id, version:'0.0.0', directory:'', bundles:[], enabled:true}`; `/plugins/ui-contributions` `{catalogRevision:0,panels:[],pages:[],flow:[],theme:[],locales:[],settings:[]}`
  - `/ai/providers` `[{id:'demo',label:'Demo',models:['demo-large'],defaultModel:'demo-large',active:true}]`; `/providers/default` `{provider:'demo',model:'demo-large'}`. Not `mock`: that id shows a notice (`chat.component.html:394`)
  - `/settings` `{id,values:{},updatedAt}`; `/general-settings` (`GENERAL_VALUES` + `language:'en'`) and `/workspace-settings`; PUT merges the body
  - `/files/settings` `{enabled:true,ignoreFiles:[],workspaceIgnoreFiles:[]}`; `/files/search` `{files:[],truncated:false}`; `/ai/cost/totals` zeros
- Any other route: 404 JSON `{message}` and `console.warn('[mock] GET /x has no answer')`, so gaps show.

**Live answer**: `POST /sessions/:id/messages` returns `{messageId}` at once.
1. The answer is that of the first turn, over all sessions, with a `words` entry inside the lower-cased message. Otherwise the default: "This is the mock environment. Try: report, trend, share or products."
2. `turnEvents(id, events.length, messageId, …)` builds the turn. For each event: add it to the log, send `session/event` with the event, then the channel `event.type` with its payload.
3. Before `assistant/message`, send the text as `llm/stream` `{chunk:{type:'text-delta',text}}` in pieces of 24 characters, one each 20 ms.
4. `POST …/turns/current/cancel` clears the timer, logs and sends `turn/end` with status `cancelled`, and answers `{sessionId, cancelled:true}`.

**3.5 `mock-app.ts`**: the one environment
```ts
@Component({ selector: 'harness-mock-app', imports: [AppComponent], template: '<ngx-harness-root />',
  host: { class: 'contents' }, changeDetection: ChangeDetectionStrategy.OnPush })
export class MockAppComponent {
  /** Address inside the application. */
  readonly url = input.required<string>();
  constructor() { const router = inject(Router); effect(() => void router.navigateByUrl(this.url())); }
}
export function mockAppProviders(sessions = SESSIONS): (Provider | EnvironmentProviders)[] {
  return [
    provideEnvironmentInitializer(() => {          // before the app initializers, which already fetch
      const real = globalThis.fetch;
      const server = createMockServer(resolveHarnessApiBase(), sessions, HARNESS_PLUGINS.map(({ id }) => id), real.bind(globalThis));
      globalThis.fetch = server.fetch;
      inject(DestroyRef).onDestroy(() => { server.stop(); if (globalThis.fetch === server.fetch) globalThis.fetch = real; });
    }),
    provideRouter([], withDisabledInitialNavigation()),
    ...appConfig.providers,
    provideHttpClient(withFetch()),
    { provide: LocationStrategy, useClass: HashLocationStrategy },
  ];
}
export function mockPage(): Partial<Meta<MockAppComponent>>;
```
- `mockPage()` returns `tags: ['!autodocs']`, decorators `applicationConfig({providers: mockAppProviders()})` and `moduleMetadata({imports:[MockAppComponent]})`, and a `render` with the template `<ion-app><harness-mock-app [url]="url" /></ion-app>`. The literal `<ion-app` stops the global padded shell (`preview.ts:109`).
- Hash location keeps the iframe address, and so `./assets/i18n/`, intact. `provideLocationMocks` would bring `@angular/core/testing` into the bundle.
- Import the application by relative path: `../../../frontend/src/app/…`.

**3.6 `workspace-page.stories.ts`**
```ts
const meta: Meta<MockAppComponent> = {
  title: 'Pages/Workspace',
  component: MockAppComponent,
  ...mockPage(),
};
export default meta;
export const Default: StoryObj<MockAppComponent> = { args: { url: '/workspace/ws-ops' } };
```
No `play`: it would send messages while the owner uses the page. A future page is one file like this with another `url`.

**3.7 Changed**: `.storybook/tsconfig.json`, exclude `../src/ui/stories/*.spec.ts` becomes `../src/ui/stories/**/*.spec.ts`. `6117775b` edits another line of that file.

## 4. Tests
- **`src/ui/stories/pages/mock-app.spec.ts`** (Vitest). Before the bootstrap, stub `fetch` to answer `/assets/i18n/en.json` with the imported JSON (path as in `testing/catalogs.ts`), and `matchMedia` with `matches: /min-width/.test(query)`, or the menu is not drawn (`root-shell.component.ts:270`). `bootstrapApplication` a small host with `<harness-mock-app url="/workspace/ws-ops" />` and `mockAppProviders()`. With `vi.waitFor` (15 s):
  1. `[data-testid="sessions-list-session-sales-report"]` shows "Sales report"; click its inner `button`.
  2. `ngx-decaf-apex-bar-chart`, `-line-chart`, `-pie-chart`, `[data-testid="genui-table"]` and the text "Net revenue" exist.
  3. Type "show me the trend" in the `textarea` of `[data-testid="chat-composer-input"]` (`input` event, then Enter): there are two line charts, and no `workspace-chat-error`.
  4. Destroy the app: `globalThis.fetch` is the stub again. Clear the hash and `localStorage`.
- **`tests/unit/plugins/gen-ui/story-sessions.test.ts`** (jest). For each answer of `SESSIONS`: `extractGenuiFences` (`backend/fences/feedback.ts:72`), then `JSON.parse(raw)`, then `processGenuiSpec` has `errors` and `warnings` equal to `[]`. Assert that the sales report has 4 fences and that ids are unique. `fenceFailures` alone is too weak: it accepts repaired specs.

## 5. Order
1. 3.1 to 3.3 and the jest test. 2. 3.4. 3. 3.5 and the spec, **first only until the sidebar row appears** (the main risk). 4. The rest of the spec. 5. 3.6 and 3.7.
6. Run `npm run storybook:types`, `npm run test:frontend -- <spec>`, jest on `structure/(stories|ui-specs-run|chat-unused|import-boundaries)`, and `npm run lint`.
7. After the merge of `6117775b`: its `stories.spec.ts` lists every story file, so add one import and one `FILES` entry. It fails on any console error or warning; if the page has one that is not ours, use its `NEEDS_BROWSER` list with the reason and the name of our spec.

## 6. Risks and what I could not confirm
- No existing spec mounts `ion-router-outlet` or uses `bootstrapApplication`; its transition in jsdom is unproven. If it blocks, tell the owner; do not fake the outlet.
- The full application compiled by Storybook's Vite is unproven (`.storybook/main.ts`): lazy pages, `emitDecoratorMetadata`, `reflect-metadata`.
- While an answer streams, an open fence shows as raw text and becomes a chart when it closes. By my reading (`fence.ts:98`) the real application does the same.
- The dock and the terminal and browser panels open, but show their connecting or failed state: there is no PTY. Git and voice show "unavailable". I did not trace the retry of each plugin; the `[mock]` warnings will show it.
- `GET /sessions/:id` of a new conversation logs an error in the console, as the real client does (`harness-api.client.ts`, `request`).
- Icons that the application serves from `/svg` are not in the Storybook static folders (`preview.ts`, comment on `addIcons`): some shell icons may be missing.

### Critical Files for Implementation
- /home/demerson/development/pdm/harness/src/frontend/src/app/app.config.ts
- /home/demerson/development/pdm/harness/src/frontend/src/app/services/harness-api.client.ts
- /home/demerson/development/pdm/harness/src/frontend/src/app/transport/harness-agent-chat.transport.ts
- /home/demerson/development/pdm/harness/src/ui/harness/workspaces/workspace.service.ts
- /home/demerson/development/pdm/harness/src/ui/stories/harness-story-data.ts

## Owner's rules added after the plan (2026-12-24)

- `src/ui/stories/pages/mock-server.ts` is the base class `MockServer`, the only mock of the page stories, reached through `mockPage()`. It is not edited for a page: what a page needs is written in a class that extends it (`WorkspaceMockServer` in `workspace-mock-server.ts`). None creates another mock.
- Answers use the types the plugins publish in `shared`, never `any`; existing data and fakes are imported or extended, never changed or copied.
- The story is beside the page file: `src/frontend/src/app/pages/workspace/WorkspacePageModel.stories.ts`.

## Seen on the running story by the orchestrator (2026-12-24, 13:17, light theme, 1440x900)

Works: the page mounts; the session opens with cards, bar, line, pie and table; a typed message streams and is answered; the Files panel lists the tree. To do before REPORT-P1:

- [ ] W1. No icon is drawn in the whole page (menu, panel, composer, message actions). `assets/icons-sprites.svg` answers 404: `angular.json` serves it from `@decaf-ts/for-angular/assets`, and `staticDirs` of `.storybook/main.ts` does not.
- [ ] W2. Opening "Sales report" often stops before the end of the conversation: `scrollTop` 1253 of 1579, seen in two of three openings. The charts grow after the scroll. Say whether the real application does the same; if the cause is in a component, report it, do not patch it from the story.
- [ ] W3. Routes the page asks for and the mock does not answer: `/open-with/apps`, `/voice/status`, `/files/extras`, `/files/sessions/:id/quotes`, `/browser/sessions/:id/tabs`, `/ai/budget`, `/workspaces/:id/files/tree`, `/workspaces/:id/git/status`, `/git/branches`, `/git/worktrees`, `/git/suggest`. Answer them in `WorkspaceMockServer` with the real shape, with believable data for Git (a branch and a few changed files), so that the Changes panel shows content.
- [ ] W4. The bottom panel and the terminal stay in "Reconnecting...". Give the mock a terminal that connects and shows a prompt with some output, or a clear unavailable state.
- [ ] W5. Remove the debug lines: `MOCKREQ ...` is printed for every request.
- [ ] W6. `No Adapter registered under ram` is logged once at start: find out whether the real application logs it too.
- [ ] W7. Walk with the mock and leave no `[mock] ... has no answer`: every tab of the right panel (Session info, Files with a file open, Terminal, Browser, Changes, Sites, Side conversation), New session with a message in it, Search sessions, the session menu (rename, pin, delete), Settings and each of its pages, the model and permission menus, the attach menu, Fork and Roll back.

Not seen yet: the right panel tabs other than Files, Settings, a new session, the dark theme.
- W1 done in `4a733b92`, confirmed on the screen: 54 icons, none missing.
- [ ] W8. The dev server watches `.claude/worktrees/**` and `.creator-scaffold-*`: a test run there reloads the page in use. Ignore them in `.storybook/main.ts`.
