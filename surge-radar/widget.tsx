import { policies, read, region, latency, hasKey, rootGroup, findGroup } from './client'
import { RefreshIntent } from './app_intents'
import { Radar } from './radar'
import { VStack, HStack, ZStack, Text, Image, Spacer, Capsule, RoundedRectangle, Link, Button, Path, Script, Widget } from 'scripting'
import type { Color, DynamicShapeStyle } from 'scripting'


const GREEN: Color = '#34A853', ORANGE: Color = '#FF9500', BLUE: Color = '#0A84FF', RED: Color = '#FF3B30'
const T1: DynamicShapeStyle = { light: '#1C1C1E', dark: '#FFFFFF' }
const T2: DynamicShapeStyle = { light: '#6E6E73', dark: '#98989F' }
const CARD: DynamicShapeStyle = { light: '#F2F2F7', dark: '#2C2C2E' }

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
function Cell(p: { icon: string; label: string; value: string; sub?: string; color?: Color; fontSize?: number }) {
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
function Traffic(p: { icon: string; label: string; value: string; color: Color }) {
  return (
    <VStack alignment="leading" spacing={2} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
      <HStack spacing={5}>
        <Image systemName={p.icon} font={12} foregroundStyle={p.color} />
        <Text font={10} foregroundStyle={T2} lineLimit={1}>{p.label}</Text>
      </HStack>
      <Text font={15} fontWeight="bold" monospacedDigit foregroundStyle={T1} lineLimit={1} minScaleFactor={0.6}>{p.value}</Text>
    </VStack>
  )
}
function Memory(p: { used?: number; ratio?: number }) {
  const pct = p.ratio === undefined ? undefined : Math.max(0, Math.min(1, p.ratio))
  const color = pct === undefined ? BLUE : pct > 0.85 ? RED : pct > 0.65 ? ORANGE : BLUE
  return (
    <VStack alignment="leading" spacing={1} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
      <HStack spacing={5}>
        <Image systemName="memorychip" font={12} foregroundStyle={color} />
        <Text font={10} foregroundStyle={T2} lineLimit={1}>内存{pct === undefined ? '' : ` ${Math.round(pct * 100)}%`}</Text>
      </HStack>
      <Text font={12} fontWeight="bold" monospacedDigit foregroundStyle={T1} lineLimit={1} minScaleFactor={0.6}>{fmtBytes(p.used)}</Text>
      <ZStack alignment="leading">
        <Capsule fill={CARD} frame={{ width: 72, height: 4 }} />
        {pct === undefined ? null : <Capsule fill={color} frame={{ width: Math.max(4, 72 * pct), height: 4 }} />}
      </ZStack>
    </VStack>
  )
}


async function main() {
  const small = Widget.family === 'systemSmall'
  const setupURL = Script.createRunURLScheme((Script as any).name || (Script as any).metadata?.name || 'Surge Radar')
  let mode = '连接失败', ok = false
  let stats: any, mm: any, rows: any[] | null = null
  let flow = '', profile = ''
  try {
    if (!hasKey()) throw Error('先运行设置')
    const st = await read('get_status')
    if (!st?.mode) throw Error()
    flow = st.mode; profile = st.profile ?? ''
    mode = ({rule:'自动分流',global:'全局代理',direct:'全局直连'} as Record<string,string>)[flow] ?? '已连接'
    ok = true
    ;[rows, stats, mm] = await Promise.all([
      policies().catch(() => null),
      Promise.all([read('dump_runtime_data',{type:'traffic'}).catch(()=>null),
        read('list_requests',{scope:'recent',limit:1}).catch(()=>null)])
        .then(([t,r]) => {
          let downloadBytes:number|undefined, uploadBytes:number|undefined
          const conn = t?.connector
          if (conn && typeof conn === 'object') {
            downloadBytes = 0; uploadBytes = 0
            for (const v of Object.values<any>(conn)) { downloadBytes += v?.in ?? 0; uploadBytes += v?.out ?? 0 }
          }
          return {downloadBytes, uploadBytes,
            count: r?.['recent-count'], active: r?.['active-count']}
        }).catch(() => null),
      read('dump_runtime_data',{type:'performance'}).catch(() => null)
    ])
  } catch(e) {
    if (e instanceof Error && ['先运行设置','检查授权','检查权限','检查端口','握手失败'].includes(e.message)) mode = e.message
  }
  if (mode === '先运行设置' || mode === '检查授权') {
    Widget.present(<VStack spacing={9} padding={12} widgetURL={setupURL} frame={{maxWidth:'infinity',maxHeight:'infinity'}}>
      <Image systemName="key.fill" font={20} foregroundStyle={ORANGE}/>
      <Text font={15} fontWeight="semibold" foregroundStyle={T1}>{mode === '检查授权' ? 'Key 授权失败' : 'Surge 未配置'}</Text>
      <Text font={13} fontWeight="semibold" foregroundStyle="#FFFFFF" padding={{horizontal:12,vertical:8}} background={<Capsule fill={BLUE}/>}>设置 MCP Key</Text>
    </VStack>, {policy:'after',date:new Date(Date.now()+900000)})
    return
  }
  const selected = (group: string) => rows ? (findGroup(rows,group) ? region(rows,findGroup(rows,group)!) : '未找到') : '—'
  const exit = flow === 'direct' ? '直连' : flow === 'rule' && rows ? region(rows,rootGroup(rows)) : ok ? mode : '—'
  const down = pick(stats,'downloadBytes'), up = pick(stats,'uploadBytes')
  const active = pick(stats,'active')
  const delay = latency(rows)
  const memUsed = pick(mm,'memory-bytes')
  const memRatio = undefined
  const time = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  const header = (
    <HStack spacing={6}>
      <Image filePath={Path.join((Script as any).directoryPath ?? (Script as any).directory, 'assets', 'Surge.png')} resizable frame={{ width: 20, height: 20 }} clipShape={{ type: 'rect', cornerRadius: 6 }} />
      <Text font={15} fontWeight="semibold" foregroundStyle={T1}>Surge</Text>
      <Image systemName="circle.fill" font={6} foregroundStyle={ok ? GREEN : ORANGE} />
      <Link url={setupURL}><Text font={10} fontWeight="semibold" foregroundStyle={BLUE} padding={{horizontal:6,vertical:3}} background={<Capsule fill={CARD}/>}>Key</Text></Link>
      <Spacer minLength={0} />
      <HStack spacing={5}>
        <Text font={10} foregroundStyle={T2} lineLimit={1}>{time} 更新</Text>
        <Button intent={RefreshIntent(undefined)} buttonStyle="plain">
          <Image systemName="arrow.clockwise" font={9} fontWeight="semibold" foregroundStyle={BLUE} frame={{ width: 18, height: 18 }} background={<Capsule fill={CARD} />} />
        </Button>
      </HStack>
      <Spacer minLength={0} />
      <Link url="surge://">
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
    <HStack spacing={9}>
      <Cell icon="globe" label="出口" value={exit} fontSize={11} color={GREEN} />
      <Cell icon="network" label="请求数" value={String(stats?.count ?? '—')} fontSize={11} />
      <Cell icon="link" label="活跃请求" value={String(active ?? '—')} fontSize={11} />
      <Cell icon="bolt.fill" label="节点延迟" value={delay} fontSize={11} color={GREEN} />
    </HStack>
  )
  const service = (group: string, symbol: string, color: Color, file?: string) => (
    <VStack alignment="leading" spacing={3} padding={{horizontal:8,vertical:5}}
      frame={{maxWidth:'infinity', alignment:'leading'}}
      background={<RoundedRectangle cornerRadius={13} style="continuous" fill={CARD}/>}>
      <HStack spacing={3}>
        {file ? <Image filePath={Path.join((Script as any).directoryPath ?? (Script as any).directory,'assets',file)} resizable frame={{width:15,height:15}}/> :
          <Image systemName={symbol} font={12} foregroundStyle={color} frame={{width:15,height:15}}/>}
        <Text font={9} foregroundStyle={T2} lineLimit={1} minScaleFactor={0.65}>{group}</Text>
      </HStack>
      <Text font={11} fontWeight="semibold" foregroundStyle={T1} lineLimit={1} minScaleFactor={0.7}>{selected(group)}</Text>
    </VStack>
  )
  const ai = service('OpenAI','sparkles',BLUE,'6448311069.jpg')
  const yt = service('YouTube','play.fill',RED,'544007664.jpg')
  const iconRow = <HStack spacing={9}>{ai}{yt}{service('Japan','globe.asia.australia.fill','#8059DB')}{service('Singapore','globe.asia.australia.fill',GREEN)}</HStack>
  const large = String(Widget.family).includes('Large')
  if (large) {
    Widget.present(<Radar {...{mode,flow,profile,rows,delay,setupURL,time,active,memRatio}}
      download={fmtBytes(down)} upload={fmtBytes(up)} memory={fmtBytes(memUsed)}
      count={pick(stats,'count')}/>, {policy:'after',date:new Date(Date.now()+900000)})
    return
  }
  const view = small ? (
    <VStack spacing={7} padding={10} frame={{maxWidth:'infinity', maxHeight:'infinity'}}>
      <HStack spacing={5}>
        <Image systemName="circle.fill" font={7} foregroundStyle={ok ? GREEN : ORANGE}/>
        <Text font={14} fontWeight="bold" foregroundStyle={T1}>Surge</Text>
        <Spacer minLength={0}/>
        <Text font={10} foregroundStyle={T2} lineLimit={1} minScaleFactor={0.65}>{mode}</Text>
        <Button intent={RefreshIntent(undefined)} buttonStyle="plain">
          <Image systemName="arrow.clockwise" font={11} foregroundStyle={BLUE} frame={{width:20,height:20}} background={<Capsule fill={CARD}/>}/>
        </Button>
      </HStack>
      <HStack spacing={6}>
        <Cell icon="globe" label="出口" value={exit} fontSize={11} color={GREEN}/>
        <Cell icon="bolt.fill" label="节点延迟" value={delay} fontSize={11} color={GREEN}/>
      </HStack>
      <HStack spacing={6}>{ai}{yt}</HStack>
    </VStack>
  ) : (
    <VStack spacing={5} padding={{vertical:6,horizontal:14}}
      frame={{maxWidth:'infinity',maxHeight:'infinity'}}>
      {header}{trafficRow}{cards}{iconRow}
    </VStack>
  )
  Widget.present(view, { policy: 'after', date: new Date(Date.now() + 15 * 60_000) })
}
void main().finally(() => Script.exit())




