// Surge Radar app_intents.tsx — 小组件按钮动作（手动触发，不在渲染时测速）
import { AppIntentManager, AppIntentProtocol, Widget } from 'scripting'
import { measureSelected } from './client'
import { refreshIP, diagnose, downloadTest } from './checks'

function intent(name:string, run:()=>Promise<unknown>) {
  return AppIntentManager.register({
    name, protocol: AppIntentProtocol.AppIntent,
    perform: async (_: undefined) => {
      try { await run() } catch {} finally { Widget.reloadAll() }
    },
  })
}
export const IPRefreshIntent = intent('SurgeRadarIPRefreshIntent', () => refreshIP(() => {}, true))
export const RefreshIntent = intent('SurgeRadarLatencyIntent', () => measureSelected())
export const MediaRetestIntent = intent('SurgeRadarMediaRetestIntent', () => diagnose(() => {}, 0))
export const AIRetestIntent = intent('SurgeRadarAIRetestIntent', () => diagnose(() => {}, 6))
export const DownloadIntent = intent('SurgeRadarDownloadIntent', () => downloadTest(false))
