# Open-with split button

`DcfHarnessOpenWithButtonComponent` (`ngx-decaf-harness-open-with-button`): the Workspace topbar split
button of the open-with plugin, given to the slot `workspace.topbar.action` by
`plugins/open-with/src/ui/panels.ts`. The host passes `workspaceId`, `workspacePath`,
`defaultEditor`, `apiBaseUrl` and `apiToken`. The applications, their icons and the launch come from
`OpenWithClient` (`../../transport/open-with.client`), or from the `transport` input, the app-wide
`OPEN_WITH_TRANSPORT` token when one is provided. A `404` catalog draws no button.
