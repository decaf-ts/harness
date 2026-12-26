# DcfHarnessBrowserChromeInstallComponent (`ngx-decaf-harness-browser-chrome-install`)

The screen of the browser panel while the server has no Chrome, Chromium or Edge. It offers to
download a browser to the server, follows the install, and explains how to install one by hand.

## Consumer API

```html
<ngx-decaf-harness-browser-chrome-install
  [info]="noChrome"            <!-- required: IBrowserNoChromeInfo sent by the server -->
  [apiBaseUrl]="apiBaseUrl"
  [apiToken]="apiToken"
  [(installEvent)]="installEvent" <!-- last install state; the host keeps it across a retry -->
  (readyEvent)="openTheViewAgain()"
/>
```

`className`, `uid`, `locale`, `refreshing` and `enableDarkMode` complete the `IDecafComponent`
surface. Colours and buttons come from `browserPanelTheme`.

The transport is the injection token `BROWSER_INSTALL_FEED`
(`ui/transport/install-feed.ts`): a factory of `IBrowserInstallFeed`, by default the client of
the `BrowserInstall` updates item (`all`) and of `/browser/chrome/install`. It receives the
`HARNESS_UPDATES` of the plugin's injector. Provide another factory in a spec or in another carrier.

## Behaviour (do not regress)

- Nothing is requested before the user clicks **Download browser**.
- One click sends one `POST` and follows the `BrowserInstall` item, reading the present state by
  `GET /browser/chrome/install` at each `changed()` (a piece that arrives meanwhile wins).
  **Cancel** sends one `DELETE`.
- The focus moves to **Cancel** when the install starts and back when it ends, because the button
  just used becomes disabled.
- `readyEvent` fires once when the install left a browser that opens.
- When system libraries are missing, `readyEvent` does not fire by itself: the browser would not
  open. The screen keeps the command to run, and **Check again** fires the event. The host destroys
  the screen while it tries, so it must hold `installEvent`: when the browser still does not open,
  the screen comes back with the same command.
- A step that was running when an earlier screen was destroyed is offered again as a download; the
  server answers with the job that runs.
- While the server asks for permission, the command it is running is shown without a copy button.
  There is never a password field: the desktop dialog asks for it.
- Destroying the component stops following the install and does not cancel it.
- "Command copied" appears only when the clipboard accepted the text.

The rules live in `ui/helpers/install-flow.ts` (`installView`, `createInstallFlow`), without
Angular. The texts are the `browser.install.*` keys of the application catalogs.

## Specs

- `chrome-install.component.spec.ts` (frontend runner)
- `ui/helpers/install-flow.spec.ts`: view model, flow and HTTP client

```bash
npm run test:frontend -- "../../../plugins/browser/src/ui/**/*.spec.ts"
```
