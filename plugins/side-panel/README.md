# @decaf-ts/harness-side-panel

The side panel of the harness: tabs, launcher and split panes, as a plugin of its own.

Not in use yet: the application runs `src/ui/harness/right-panel` until the switch.

The manifest marks the plugin `reference` and the package `private`:
`decaf.plugin.reference` keeps it out of the generated list of plugins, of the server and of `mmpm`, and
`private` keeps it out of a release. Both leave with the switch.
