# A component that talks to the server

Three sources, in this order: the `transport` input, the application-wide token, the default client.
A host can then replace it for one instance, for the whole application, or not at all.

Worked example: `plugins/terminal/src/ui/components/terminal/terminal.component.ts` with
`plugins/terminal/src/ui/transport/`.

| File | Holds |
|:--|:--|
| `src/shared/` | the interface (`TerminalPtyTransport`) and the request and answer types |
| `src/ui/transport/<name>.transport.ts` | the `InjectionToken` and a `provide<Name>Transport(clazz)` helper |
| `src/ui/transport/<name>.client.ts` | the default HTTP client, plus its spec |

```ts
readonly transport = input<TerminalPtyTransport | undefined>(undefined);
readonly apiBaseUrl = input<string>("");
readonly apiToken = input<string | undefined>(undefined);
private readonly appTransport = inject(TERMINAL_PTY_TRANSPORT, { optional: true });

private requireTransport(): TerminalPtyTransport {
  this.client ??=
    this.transport() ??
    this.appTransport ??
    new TerminalPtyClient(this.apiBaseUrl().trim(), { token: this.apiToken() });
  return this.client;
}
```

- The component never builds a URL and never imports from `src/frontend`.
- In the right panel the host passes `apiBaseUrl`, `apiToken`, `sessionId`, `workspaceId` and
  `workspacePath` when the entry lists them in `hostInputs`.
- What must last goes through here to the server, which keeps it in a model (skill `harness-plugin`,
  `references/persistence.md`).
- An answer that arrives after the session, workspace or file changed is dropped.
- An action (save, delete, rename) carries the workspace and session it started in, and its late answer changes only those,
  never the ones on screen. Test it: start the action, change workspace, then let the answer arrive.
- A plugin drawn in the Workspace page asks the open page through `HARNESS_WORKSPACE_PAGE` (`@decaf-ts/harness-core/ui/common`, bound to
  `WorkspaceService` by the application): never import the workspaces plugin for it. Where no page may be bound (a story,
  a spec, the plugin turned off) inject the token with `{ optional: true }` and decide what an absent page means.

## What arrives by itself

It never comes by the client of the component, and the component opens no connection: `inject(HARNESS_UPDATES).observe(name, id, changed)`
says that the item changed, and the client above reads it. Who shares a connection, who has its own and the server side:
skill `harness-plugin`, [updates](../../harness-plugin/references/updates.md) (`references/updates.md`).
