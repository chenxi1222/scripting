// Surge 面板 app_intents.tsx — 小组件按钮动作
import { AppIntentManager, AppIntentProtocol, Widget } from 'scripting'
import { measureSelected } from './client'
import { refreshIP } from './checks'

export const IPRefreshIntent = AppIntentManager.register({
  name: 'SurgeRadarIPRefreshIntent',
  protocol: AppIntentProtocol.AppIntent,
  perform: async (_: undefined) => {
    try { await refreshIP(() => {}, true) }
    finally { Widget.reloadAll() }
  },
})

export const RefreshIntent = AppIntentManager.register({
  name: 'SurgeRadarLatencyIntent',
  protocol: AppIntentProtocol.AppIntent,
  perform: async (_: undefined) => {
    try { await measureSelected() } finally { Widget.reloadAll() }
  },
})


