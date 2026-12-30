# Open-in-app split button

`DcfHarnessOpenInAppButtonComponent` (`ngx-decaf-harness-open-in-app-button`): the Workspace topbar split
button of the open-in-app plugin, given to the slot `workspace.topbar.action` by
`plugins/open-in-app/src/ui/panels.ts`. The host passes `workspaceId`, `workspacePath`,
`defaultEditor`, `apiBaseUrl` and `apiToken`. The applications, their icons and the launch come from
`OpenInAppClient` (`../../transport/open-in-app.client`), or from the `transport` input, the app-wide
`OPEN_IN_APP_TRANSPORT` token when one is provided. A `404` catalog draws no button.
