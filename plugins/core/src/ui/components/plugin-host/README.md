# plugin-host

`DcfHarnessPluginHostComponent` (`ngx-decaf-harness-plugin-host`): host of a component a page places by hand in its
body with `@uislot(Component)` on a `HarnessPageModel`. The caller writes nothing more than today.

- `@uislot` wraps a page-body component in this host. The host asks the plugin registry
  (`plugins/core/src/ui/plugin/plugin-injectors.ts`) for the plugin that declares the component's selector in
  `HarnessPlugin.components` and creates the component with the injector of that plugin while the plugin is on.
- While the plugin is off, the host draws nothing. Turned on or off with the page open, the component leaves and comes
  back with the new injector.
- A component of no plugin is created with the injector of the page, as the engine did before.
- Only the props the component declares as inputs are set; an undeclared prop is ignored.
- The host carries `display: contents`, so it adds no box to the layout.

Spec: `plugin-host.component.spec.ts`.
