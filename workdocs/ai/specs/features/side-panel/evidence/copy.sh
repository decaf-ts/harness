#!/usr/bin/env bash
# Step A, slice 2: the copy of the right panel into plugins/side-panel, with new paths and names only.
# Run once, from the root of the repository. It writes only under plugins/side-panel/src/ui.
set -e
OLD=src/ui/harness/right-panel
NEW=plugins/side-panel/src/ui
mkdir -p $NEW/components/tabs $NEW/helpers $NEW/services
cp $OLD/harness-right-panel/harness-right-panel.component.ts        $NEW/components/tabs/tabs.component.ts
cp $OLD/harness-right-panel/harness-right-panel.component.html      $NEW/components/tabs/tabs.component.html
cp $OLD/harness-right-panel/harness-right-panel.component.spec.ts   $NEW/components/tabs/tabs.component.spec.ts
cp $OLD/harness-right-panel/harness-right-panel.hooks.spec.ts       $NEW/components/tabs/tabs.hooks.spec.ts
cp $OLD/harness-right-panel/theme.ts                                $NEW/components/tabs/theme.ts
cp $OLD/harness-right-panel/README.md                               $NEW/components/tabs/README.md
cp $OLD/harness-right-panel/split-tree.ts                           $NEW/helpers/split-tree.ts
cp $OLD/harness-right-panel/split-tree.spec.ts                      $NEW/helpers/split-tree.spec.ts
cp $OLD/harness-right-panel/right-panel.registry.ts                 $NEW/registry.ts
cp $OLD/right-panel-state.service.ts                                $NEW/services/state.service.ts
cp $OLD/right-panel-state.service.spec.ts                           $NEW/services/state.service.spec.ts
sed -i -E \
  -e 's/DcfHarnessRightPanelStateService/DcfHarnessSidePanelStateService/g' \
  -e 's/HarnessRightPanelComponent/DcfHarnessSidePanelTabsComponent/g' \
  -e 's/IHarnessRightPanelTheme/IHarnessSidePanelTabsTheme/g' \
  -e 's/harnessRightPanelTheme/harnessSidePanelTabsTheme/g' \
  -e 's/ngx-decaf-harness-right-panel/ngx-decaf-harness-side-panel-tabs/g' \
  -e 's#ui/harness/right-panel/harness-right-panel/harness-right-panel\.component#harness-side-panel/ui/components/tabs/tabs.component#g' \
  -e 's#ui/harness/right-panel/harness-right-panel/right-panel\.registry#harness-side-panel/ui/registry#g' \
  -e 's#ui/harness/right-panel/harness-right-panel/split-tree#harness-side-panel/ui/helpers/split-tree#g' \
  -e 's#ui/harness/right-panel/harness-right-panel/theme#harness-side-panel/ui/components/tabs/theme#g' \
  -e 's#ui/harness/right-panel/right-panel-state\.service#harness-side-panel/ui/services/state.service#g' \
  -e "s#(['\"])\./harness-right-panel\.component(\.html)?['\"]#\1./tabs.component\2\1#g" \
  -e "s#(['\"])\./harness-right-panel/right-panel\.registry['\"]#\1../registry\1#g" \
  -e "s#(['\"])\./harness-right-panel/split-tree['\"]#\1../helpers/split-tree\1#g" \
  -e "s#(['\"])\.\./right-panel-state\.service['\"]#\1../../services/state.service\1#g" \
  -e "s#(['\"])\./right-panel-state\.service['\"]#\1./state.service\1#g" \
  -e "s#(['\"])\./right-panel\.registry['\"]#\1../../registry\1#g" \
  -e "s#(['\"])\./lazy-component['\"]#\1@harness/ui\1#g" \
  -e "s#(['\"])\./plugin-activity['\"]#\1@harness/ui\1#g" \
  -e "s#(['\"])(\.\./)+(api/harness-api\.service|settings/harness-preferences\.service|workspaces/workspace\.service|shell/harness-resize-handle/resize-handle\.component)['\"]#\1@harness/ui\1#g" \
  $(find $NEW -type f)
sed -i -E "s#(['\"])\./split-tree['\"]#\1../../helpers/split-tree\1#g" $NEW/components/tabs/tabs.component.ts
