/**
 * ABDMikroVius -- ui/blockDrawer.js
 * Thin wrapper delegating to @abdsynths/shared UnitKit createBlockDrawer (< 30 lines).
 */

import { createBlockDrawer, registerUnitOverride } from '@abdsynths/shared/components/unit-kit';
import { t } from '../i18n/index.js';

export const MIKROVIUS_STANDALONE_UNIT_ID = 'mikrovius_standalone';

registerUnitOverride(MIKROVIUS_STANDALONE_UNIT_ID, {
  expandMode: 'drawer',
  instanceLayout: 'switcher',
});

export function createMikroViusBlockDrawer(bridge, getLocale = () => 'es', onParamChange = null) {
  return createBlockDrawer({
    id: 'mviu-block-drawer',
    unitId: MIKROVIUS_STANDALONE_UNIT_ID,
    side: 'right',
    bridge,
    getLocale,
    t,
    onParamChange,
  });
}
