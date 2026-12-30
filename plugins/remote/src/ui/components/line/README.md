# line

`<ngx-decaf-harness-remote-info-line>` (`DcfHarnessRemoteInfoLineComponent`): remote control, a line of the Environment
group of the session info box. Draws the name, the state in words and the library switch. The address, `missing` and
`failed` lead to Settings > Remote control by a link; a 401 of the start route says the confirmation PIN is on and
leads there too, with no second PIN dialog. Nothing is drawn before the first answer, after a 403 or while the plugin
is off (the panel has no `settingsKey`). The state and the start notice live in `DcfHarnessRemoteInfoService` of the
plugin injector, so destroying the line when a dialog takes the focus does not cancel the question; opening the box
again shows the state. Turning it off on a device asks first. After every attempt the switch says the state; the next
successful read drops the PIN line. Inputs: none; it reads the plugin's transport and
updates. Spec: `line.component.spec.ts`.
