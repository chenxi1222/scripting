// Surge Panel widget.tsx — 由 Loon Panel 1.1.2 改版
import { RefreshIntent } from './app_intents'
import { mcp, selections, findSel, resolveExit, latency } from './client'
import { VStack, HStack, ZStack, Text, Image, Spacer, Capsule, RoundedRectangle, Link, Button, Path, Script, Widget, fetch as sFetch } from 'scripting'
import type { Color, DynamicShapeStyle } from 'scripting'
type Paint = Color | DynamicShapeStyle

const GREEN: Color = '#34A853', ORANGE: Color = '#FF9500', BLUE: Color = '#0A84FF', RED: Color = '#FF3B30'
const T1: DynamicShapeStyle = { light: '#1C1C1E', dark: '#FFFFFF' }
const T2: DynamicShapeStyle = { light: '#6E6E73', dark: '#98989F' }
const CARD: DynamicShapeStyle = { light: '#F2F2F7', dark: '#2C2C2E' }
const REGION: Record<string, string> = { SG: '🇸🇬 新加坡', HK: '🇭🇰 香港', TW: '🇹🇼 台湾', JP: '🇯🇵 日本', KR: '🇰🇷 韩国', US: '🇺🇸 美国', CN: '🇨🇳 中国', GB: '🇬🇧 英国', DE: '🇩🇪 德国', AU: '🇦🇺 澳大利亚' }
const CITY: Record<string,string> = { Singapore:'新加坡市', 'Hong Kong':'香港', Taipei:'台北', Tokyo:'东京', Osaka:'大阪', Seoul:'首尔', 'Los Angeles':'洛杉矶', 'San Jose':'圣何塞', Seattle:'西雅图', Frankfurt:'法兰克福', London:'伦敦', Sydney:'悉尼', Shanghai:'上海', Beijing:'北京', Shenzhen:'深圳', Guangzhou:'广州' }
function shortNode(sel?: string): string {
  if (!sel) return '—'
  const clean = sel.replace(/[\u{1F1E6}-\u{1F1FF}]/gu,'').split('|')[0].trim()
  return clean.length > 9 ? clean.slice(0,9)+'…' : clean
}
function regionOf(sel?: string): string {
  if (!sel) return '—'
  for (const v of Object.values(REGION)) if (sel.includes(v.split(' ')[1])) return v
  if (sel === 'DIRECT') return '直连'
  return sel.replace(/节点$/, '')
}

function fmtBytes(n?: number): string {
  if (n === undefined || !Number.isFinite(n) || n < 0) return '—'
  if (n === 0) return '0 B'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.max(0, Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024))))
  return `${i === 0 ? Math.round(n) : (n / 1024 ** i).toFixed(1)} ${u[i]}`
}
function pick(obj: any, k: string): number | undefined {
  const v = obj?.[k]
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}
function Cell(p: { icon: string; label: string; value: string; sub?: string; color?: Paint; fontSize?: number }) {
  return (
    <VStack alignment="leading" spacing={3} padding={{ horizontal: 8, vertical: 5 }}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
      background={<RoundedRectangle cornerRadius={12} style="continuous" fill={CARD} />}>
      <HStack spacing={3}>
        <Image systemName={p.icon} font={11} foregroundStyle={p.color ?? BLUE} frame={{ width: 14, alignment: 'center' }} />
        <Text font={10} foregroundStyle={T2} lineLimit={1} minScaleFactor={0.65}>{p.label}</Text>
      </HStack>
      <Text font={p.fontSize ?? 13} fontWeight="semibold" foregroundStyle={T1} lineLimit={1} minScaleFactor={0.55}>{p.value}</Text>
      {p.sub ? <Text font={9} foregroundStyle={T2} lineLimit={1}>{p.sub}</Text> : null}
    </VStack>
  )
}
function Traffic(p: { icon: string; label: string; value: string; color: Paint }) {
  return (
    <VStack alignment="leading" spacing={2} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
      <HStack spacing={5}>
        <Image systemName={p.icon} font={12} foregroundStyle={p.color} />
        <Text font={10} foregroundStyle={T2} lineLimit={1}>{p.label}</Text>
      </HStack>
      <Text font={17} fontWeight="bold" monospacedDigit foregroundStyle={T1} lineLimit={1} minScaleFactor={0.6}>{p.value}</Text>
    </VStack>
  )
}
function Memory(p: { used?: number; ratio?: number }) {
  const pct = p.ratio === undefined ? undefined : Math.max(0, Math.min(1, p.ratio))
  const color = pct === undefined ? BLUE : pct > 0.85 ? RED : pct > 0.65 ? ORANGE : BLUE
  return (
    <VStack alignment="leading" spacing={2} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
      <HStack spacing={5}>
        <Image systemName="memorychip" font={12} foregroundStyle={color} />
        <Text font={10} foregroundStyle={T2} lineLimit={1}>内存{pct === undefined ? '' : ` ${Math.round(pct * 100)}%`}</Text>
      </HStack>
      <Text font={17} fontWeight="bold" monospacedDigit foregroundStyle={T1} lineLimit={1} minScaleFactor={0.6}>{fmtBytes(p.used)}</Text>
      <ZStack alignment="leading">
        <Capsule fill={CARD} frame={{ width: 72, height: 4 }} />
        {pct === undefined ? null : <Capsule fill={color} frame={{ width: Math.max(4, 72 * pct), height: 4 }} />}
      </ZStack>
    </VStack>
  )
}

async function main() {
  let mode = '未知', ok = false
  let sel: Record<string, string> = {}
  let down: number | undefined, up: number | undefined, active: number | undefined, dnsCache: number | undefined
  let memUsed: number | undefined, memRatio: number | undefined
  let exitNode = '—'
  try {
    const st = await mcp('get_status')
    ok = true
    mode = st.mode === 'rule' ? '规则模式' : st.mode === 'global' ? '全局代理' : st.mode === 'direct' ? '全局直连' : (st.mode ?? '未知')
    sel = await selections()
    exitNode = resolveExit(sel)
  } catch { mode = '连不上 Surge' }
  try {
    const rt = await mcp('dump_runtime_data', { type: 'traffic' })
    const conns = rt?.connectors ?? rt?.traffic?.connectors ?? []
    if (Array.isArray(conns) && conns.length) {
      down = conns.reduce((a: number, c: any) => a + (pick(c, 'downloadBytes') ?? pick(c, 'inBytes') ?? 0), 0)
      up = conns.reduce((a: number, c: any) => a + (pick(c, 'uploadBytes') ?? pick(c, 'outBytes') ?? 0), 0)
    } else {
      down = pick(rt, 'downloadBytes'); up = pick(rt, 'uploadBytes')
    }
  } catch {}
  try {
    const perf = await mcp('dump_runtime_data', { type: 'performance' })
    memUsed = pick(perf, 'memory-bytes') ?? pick(perf, 'memoryBytes')
    // Surge 无内存总量，不显示百分比
  } catch {}
  try {
    const reqs = await mcp('list_requests')
    const list = reqs?.requests ?? reqs?.items ?? []
    if (Array.isArray(list)) {
      active = list.filter((r: any) => r?.active ?? r?.status === 'active').length
      dnsCache = new Set(list.map((r: any) => r?.host ?? r?.domain).filter(Boolean)).size
    }
  } catch {}
  let delay = '—'
  try { if (exitNode !== '—' && exitNode !== 'DIRECT') delay = await latency(exitNode) } catch {}

  const time = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  const header = (
    <HStack spacing={6}>
      <Image filePath={Path.join(Script.directory, 'assets', 'Surge.png')} resizable frame={{ width: 20, height: 20 }} clipShape={{ type: 'rect', cornerRadius: 6 }} />
      <Text font={15} fontWeight="semibold" foregroundStyle={T1}>Surge</Text>
      <Image systemName="circle.fill" font={6} foregroundStyle={ok ? GREEN : ORANGE} />
      <Spacer minLength={0} />
      <HStack spacing={5}>
        <Text font={10} foregroundStyle={T2} lineLimit={1}>{time} 更新</Text>
        <Button intent={RefreshIntent(undefined)} buttonStyle="plain">
          <Image systemName="arrow.clockwise" font={9} fontWeight="semibold" foregroundStyle={BLUE} frame={{ width: 18, height: 18 }} background={<Capsule fill={CARD} />} />
        </Button>
      </HStack>
      <Spacer minLength={0} />
      <Link url="surge:///">
        <HStack spacing={4} padding={{ horizontal: 8, vertical: 3 }} background={<Capsule fill={BLUE} />}>
          <Image systemName="arrow.triangle.branch" font={9} foregroundStyle="#FFFFFF" />
          <Text font={10} fontWeight="semibold" foregroundStyle="#FFFFFF" lineLimit={1}>{mode}</Text>
          <Image systemName="chevron.right" font={8} foregroundStyle="#FFFFFF" />
        </HStack>
      </Link>
    </HStack>
  )
  const trafficRow = (
    <HStack spacing={14} padding={{ horizontal: 4 }}>
      <Traffic icon="arrow.down.circle.fill" label="累计下载" value={fmtBytes(down)} color={GREEN} />
      <Traffic icon="arrow.up.circle.fill" label="累计上传" value={fmtBytes(up)} color={ORANGE} />
      <Memory used={memUsed} ratio={memRatio} />
    </HStack>
  )
  const cards = (
    <HStack spacing={10}>
      <Cell icon="globe" label="出口" value={shortNode(exitNode)} fontSize={12} color={GREEN} />
      <Cell icon="network" label="域名数" value={dnsCache === undefined ? '—' : String(dnsCache)} />
      <Cell icon="link" label="活跃连接" value={active === undefined ? '—' : String(active)} />
      <Cell icon="bolt.fill" label="节点延迟" value={delay} color={GREEN} />
    </HStack>
  )
  const iconCard = (file: string, group: string) => (
    <VStack alignment="leading" spacing={3} padding={{ horizontal: 8, vertical: 5 }}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
      background={<RoundedRectangle cornerRadius={14} style="continuous" fill={CARD} />}>
      <Image filePath={Path.join(Script.directory, 'assets', file)} resizable frame={{ width: 15, height: 15 }} clipShape={{ type: 'rect', cornerRadius: 5 }} />
      <Text font={11} fontWeight="semibold" foregroundStyle={T1} lineLimit={1} minScaleFactor={0.7}>{regionOf(findSel(sel, group))}</Text>
    </VStack>
  )
  const iconRow = (
    <HStack spacing={10}>{iconCard('AI.png', 'OpenAI')}{iconCard('YouTube.png', 'YouTube')}{iconCard('Disney.png', 'Disney+')}{iconCard('Spotify.png', 'Spotify')}</HStack>
  )
  const fam = Widget.family
  let view
  if (fam === 'systemSmall') {
    view = <VStack alignment="leading" spacing={6} padding={{ top: 10, horizontal: 14, bottom: 10 }} frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}>{header}{trafficRow}</VStack>
  } else {
    view = <VStack alignment="leading" spacing={6} padding={{ top: 10, horizontal: 14, bottom: 10 }} frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}>{header}{trafficRow}{cards}{iconRow}</VStack>
  }
  Widget.present(view, { policy: 'after', date: new Date(Date.now() + 15 * 60_000) })
}
void main()
