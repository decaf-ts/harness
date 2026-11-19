/**
 * Fixture bundle that resolves and imports but fails during registration. The
 * loader must wrap the failure in a PluginLoadError and leave the plugin
 * disabled.
 */
export const brokenBundle = {
  name: "fixture-broken",
  register() {
    throw new Error("fixture bundle exploded during register");
  },
};

export const bundles = [brokenBundle];
