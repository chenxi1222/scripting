import { policies, read, region, latency, hasKey, rootGroup, prefs, recordRefresh, trafficRanking, recordTrafficSample, vault, nodeRegion } from './client'
import { snapshot, sectionStats, diagnose, speedHistory } from './checks'
import { ExitMap } from './map'
import { RefreshIntent } from './app_intents'
import { Radar } from './radar'
import { VStack, HStack, Text, Image, Spacer, Capsule, RoundedRectangle, Link, Button, Path, Script, Widget } from 'scripting'
import type { Color, DynamicShapeStyle } from 'scripting'


const GREEN: Color = '#34A853', ORANGE: Color = '#FF9500', BLUE: Color = '#0A84FF', RED: Color = '#FF3B30'
const T1: DynamicShapeStyle = { light: '#1C1C1E', dark: '#FFFFFF' }
const T2: DynamicShapeStyle = { light: '#6E6E73', dark: '#98989F' }
const CARD: DynamicShapeStyle = { light: '#FFFFFF', dark: '#1B2635' }
const BG: DynamicShapeStyle = { light: '#EDF3FA', dark: '#0E1622' }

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
    <VStack alignment="center" spacing={2} frame={{ maxWidth: 'infinity', alignment: 'center' }}>
      <Text font={10} foregroundStyle={T2} lineLimit={1}>{p.label}</Text>
      <Text font={13} fontWeight="bold" monospacedDigit foregroundStyle={T1} lineLimit={1} minScaleFactor={0.6}>{p.value}</Text>
    </VStack>
  )
}
function Memory(p: { used?: number }) {
  // Surge 无内存总量，只显示已用，不编造百分比。
  return (
    <VStack alignment="center" spacing={2} frame={{ maxWidth: 'infinity', alignment: 'center' }}>
      <Text font={10} foregroundStyle={T2} lineLimit={1}>内存 --%</Text>
      <Text font={13} fontWeight="bold" monospacedDigit foregroundStyle={T1} lineLimit={1} minScaleFactor={0.6}>{fmtBytes(p.used)}</Text>
    </VStack>
  )
}


async function main() {
  const family = String(Widget.family)
  const small = family === 'systemSmall'
  const accessory = family.startsWith('accessory')
  const setupURL = Script.createRunURLScheme((Script as any).name || (Script as any).metadata?.name || 'Surge Radar')
  // 组件参数布局：参数填「地图/经典/紧凑/排行」覆盖设置页默认布局。
  const param = String((Widget as any).parameter || '')
  const layout = /经典|classic/i.test(param) ? 'classic' : /紧凑|compact/i.test(param) ? 'compact'
    : /排行|rank/i.test(param) ? 'rank' : /地图|map/i.test(param) ? 'map' : prefs().layout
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
  recordRefresh(String(Widget.family), ok, ok ? '' : mode)
  if (ok && stats) recordTrafficSample(stats.downloadBytes ?? 0, stats.uploadBytes ?? 0)
  // 四尺寸协同补测：快照缺失/过期时错峰补一个分区（AI 优先），全局锁 15 分钟，
  // 每轮只补 6 项、耗流量克制；设置页可关。尺寸错峰：大号立即、中号+锁、小号只在无快照时。
  if (ok && prefs().autoFill && rows && family.includes('Large')) {
    try {
      const snap = snapshot(profile, flow, rows)
      const ai = sectionStats(snap, 6), media = sectionStats(snap, 0)
      const need = !snap || ai.missing ? 6 : media.missing ? 0 : -1
      const lock = Number(vault.get('surge.radar.autofill.lock') || 0)
      const stagger = String(Widget.family).includes('Large') ? 0
        : String(Widget.family).includes('Medium') ? 5*60000 : 10*60000
      if (need >= 0 && Date.now()-lock > 15*60000+stagger) {
        vault.set('surge.radar.autofill.lock', String(Date.now()))
        await Promise.race([diagnose(()=>{}, need).catch(()=>null),
          new Promise(r=>setTimeout(r,10000))])
      }
    } catch {}
  }
  if (mode === '先运行设置' || mode === '检查授权') {
    Widget.present(<VStack spacing={9} padding={12} widgetURL={setupURL} frame={{maxWidth:'infinity',maxHeight:'infinity'}}>
      <Image systemName="key.fill" font={20} foregroundStyle={ORANGE}/>
      <Text font={15} fontWeight="semibold" foregroundStyle={T1}>{mode === '检查授权' ? 'Key 授权失败' : 'Surge 未配置'}</Text>
      <Text font={13} fontWeight="semibold" foregroundStyle="#FFFFFF" padding={{horizontal:12,vertical:8}} background={<Capsule fill={BLUE}/>}>设置 MCP Key</Text>
    </VStack>, {policy:'after',date:new Date(Date.now()+900000)})
    return
  }
  const exit = flow === 'direct' ? '直连' : flow === 'rule' && rows ? region(rows,rootGroup(rows)) : ok ? mode : '—'
  const down = pick(stats,'downloadBytes'), up = pick(stats,'uploadBytes')
  const active = pick(stats,'active')
  const delay = latency(rows)
  const memUsed = pick(mm,'memory-bytes')
  const time = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  if (accessory) {
    Widget.present(<VStack spacing={2} padding={6} frame={{maxWidth:'infinity',maxHeight:'infinity'}}>
      <Text font={12} fontWeight="bold" foregroundStyle={T1} lineLimit={1}>Surge · {mode}</Text>
      <Text font={11} foregroundStyle={T2} lineLimit={1}>{exit} · {delay} · {time}</Text>
    </VStack>, {policy:'after',date:new Date(Date.now()+900000)})
    return
  }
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
  const cards = (
    <HStack spacing={9}>
      <Cell icon="globe" label="出口" value={exit} fontSize={11} color={GREEN} />
      <Cell icon="network" label="请求数" value={String(stats?.count ?? '—')} fontSize={11} />
      <Cell icon="link" label="活跃请求" value={String(active ?? '—')} fontSize={11} />
      <Cell icon="bolt.fill" label="节点延迟" value={delay} fontSize={11} color={GREEN} />
    </HStack>
  )
  const large = String(Widget.family).includes('Large')
  if (!small && !large && layout==='rank' && ok) {
    const rank = await trafficRanking().catch(()=>null)
    Widget.present(<VStack spacing={4} padding={{vertical:8,horizontal:14}}
      frame={{maxWidth:'infinity',maxHeight:'infinity',alignment:'leading'}}>
      <HStack spacing={5}><Text font={13} fontWeight="bold" foregroundStyle={T1}>节点流量排行</Text>
        <Text font={9} foregroundStyle={T2}>近似口径</Text><Spacer minLength={0}/>
        <Text font={10} foregroundStyle={T2}>{time}</Text></HStack>
      {(rank?.rows ?? []).slice(0,4).map((r,i)=><HStack key={r.node} spacing={6}>
        <Text font={11} foregroundStyle={BLUE}>{i+1}</Text>
        <Text font={11} foregroundStyle={T1} lineLimit={1} minScaleFactor={0.6}>{nodeRegion(r.node)}</Text>
        <Spacer minLength={0}/>
        <Text font={11} monospacedDigit foregroundStyle={T2}>{r.bytes>0?fmtBytes(r.bytes):r.count+' 请求'}</Text>
      </HStack>)}
      {!rank?.rows.length ? <Text font={11} foregroundStyle={T2}>暂无近期请求归因</Text> : null}
    </VStack>, {policy:'after',date:new Date(Date.now()+900000)})
    return
  }
  if (!small && !large && layout==='map' && ok) {
    const snap = rows ? snapshot(profile,flow,rows) : null
    Widget.present(<VStack spacing={5} padding={{vertical:6,horizontal:14}}
      frame={{maxWidth:'infinity',maxHeight:'infinity'}}>
      {header}
      <ExitMap ip={snap?.ip} height={46}/>
      {cards}
    </VStack>, {policy:'after',date:new Date(Date.now()+900000)})
    return
  }
  if (large) {
    const rank = await trafficRanking().catch(()=>null)
    Widget.present(<Radar {...{mode,flow,profile,rows,delay,setupURL,time,active,layout,rank}}
      family={String(Widget.family)}
      download={fmtBytes(down)} upload={fmtBytes(up)} memory={fmtBytes(memUsed)}
      count={pick(stats,'count')}/>, {policy:'after',date:new Date(Date.now()+900000)})
    return
  }
  // 中/小号版面结构对齐上游紧凑版：标题行 + 指标行 + 四卡 + 服务卡。
  const snap2 = rows ? snapshot(profile,flow,rows) : null
  const speed = speedHistory()[0]
  const svcCard = (name:string,file:string,value:string) => (
    <VStack alignment="center" spacing={2} padding={{horizontal:9,vertical:5}}
      frame={{maxWidth:'infinity',alignment:'center'}}
      background={<RoundedRectangle cornerRadius={14} style="continuous" fill={CARD}/>}>
      <HStack spacing={5}>
        <Image filePath={Path.join((Script as any).directoryPath ?? (Script as any).directory,'assets',file)}
          resizable frame={{width:17,height:17}} clipShape={{type:'rect',cornerRadius:4}}/>
        <Text font={11} fontWeight="semibold" foregroundStyle={T1} lineLimit={1}>{name}</Text>
      </HStack>
      <Text font={13} fontWeight="bold" foregroundStyle={T1} lineLimit={1} minScaleFactor={0.6}>{value}</Text>
    </VStack>)
  const svcValue = (i:number) => {
    const st = snap2?.results?.[i], area = snap2?.regions?.[i]
    if (area && area !== '—') return area
    return st === '可达' ? '可达' : st ?? '未测'
  }
  const bigCard = (label:string,value:string,color:Color,icon?:string) => (
    <VStack alignment="center" spacing={2} padding={{horizontal:9,vertical:5}}
      frame={{maxWidth:'infinity',alignment:'center'}}
      background={<RoundedRectangle cornerRadius={14} style="continuous" fill={CARD}/>}>
      <HStack spacing={3}>
        {icon ? <Image systemName={icon} font={10} foregroundStyle={color}/> : null}
        <Text font={10} fontWeight="semibold" foregroundStyle={T2} lineLimit={1}>{label}</Text>
      </HStack>
      <Text font={13} fontWeight="bold" monospacedDigit foregroundStyle={color} lineLimit={1} minScaleFactor={0.55}>{value}</Text>
    </VStack>)
  const titleRow = (
    <HStack spacing={6}>
      <Image systemName="waveform.path.ecg" font={14} foregroundStyle={BLUE}/>
      <Text font={14} fontWeight="bold" foregroundStyle={T1}>Surge Radar</Text>
      <Text font={9} foregroundStyle={T2}>v3.0</Text>
      {small ? <><Spacer minLength={0}/>
        <Button intent={RefreshIntent(undefined)} buttonStyle="plain">
          <Image systemName="arrow.clockwise" font={12} foregroundStyle={BLUE}
            frame={{width:24,height:24}} background={<Capsule fill={CARD}/>}/>
        </Button></> : <>
        <HStack spacing={3} padding={{horizontal:7,vertical:3}} background={<Capsule fill={CARD}/>}>
          <Text font={10} fontWeight="semibold" foregroundStyle={BLUE}>统计</Text>
          <Text font={10} monospacedDigit foregroundStyle={BLUE}>{time}</Text>
        </HStack>
        <Spacer minLength={0}/>
        <Image systemName="clock" font={10} foregroundStyle={T2}/>
        <Text font={11} monospacedDigit foregroundStyle={T2}>--:--:--</Text>
        <Link url="surge://"><Text font={11} fontWeight="semibold" foregroundStyle={BLUE}>{mode} ›</Text></Link>
        <Link url={setupURL}><Image systemName="gearshape" font={13} foregroundStyle={T2}/></Link>
      </>}
    </HStack>)
  const view = small ? (
    <VStack spacing={5} padding={9} frame={{maxWidth:'infinity',maxHeight:'infinity'}}
      background={<RoundedRectangle cornerRadius={24} style="continuous" fill={BG}/>}>
      {titleRow}
      <HStack spacing={8}>
        <Text font={11} fontWeight="semibold" foregroundStyle={BLUE}>{mode}</Text>
        <Image systemName="clock" font={10} foregroundStyle={T2}/>
        <Text font={11} monospacedDigit foregroundStyle={T2}>--:--:--</Text>
        <Spacer minLength={0}/>
        <Text font={11} monospacedDigit foregroundStyle={BLUE}>· {time}</Text>
      </HStack>
      <HStack spacing={7}>
        {bigCard('测速组',exit,T1,'globe')}
        {bigCard('测延迟 ›',delay==='点刷新'?'-- ms':delay,GREEN,'bolt.fill')}
      </HStack>
      <HStack spacing={7}>
        {svcCard('ChatGPT','6448311069.jpg',svcValue(6))}
        {svcCard('YouTube','544007664.jpg',svcValue(4))}
      </HStack>
    </VStack>
  ) : (
    <VStack spacing={5} padding={{vertical:7,horizontal:12}}
      frame={{maxWidth:'infinity',maxHeight:'infinity'}}
      background={<RoundedRectangle cornerRadius={24} style="continuous" fill={BG}/>}>
      {titleRow}
      <HStack spacing={10} padding={{horizontal:9,vertical:5}}
        background={<RoundedRectangle cornerRadius={13} style="continuous" fill={CARD}/>}>
        <Traffic icon="arrow.down.circle.fill" label="累计下载" value={fmtBytes(down)} color={GREEN}/>
        <Traffic icon="arrow.up.circle.fill" label="累计上传" value={fmtBytes(up)} color={ORANGE}/>
        <Traffic icon="network" label="请求总数" value={stats?.count==null?'—':Number(stats.count).toLocaleString('en-US')} color={BLUE}/>
        <Traffic icon="link" label="活跃请求" value={active==null?'—':Number(active).toLocaleString('en-US')} color={BLUE}/>
        <Memory used={memUsed}/>
      </HStack>
      <HStack spacing={7}>
        {bigCard('测速组',exit,T1,'globe')}
        {bigCard('测延迟 ›',delay==='点刷新'?'-- ms':delay,GREEN,'bolt.fill')}
        {bigCard('深测值 ›',speed?speed.mbps+' Mbps':'-- Mbps',BLUE,'arrow.down.circle.fill')}
        {bigCard('IP 纯净度 ›',snap2?.ip?.score==null?'—':String(snap2.ip.score),GREEN,'shield.fill')}
      </HStack>
      {layout==='compact' ? null : <HStack spacing={7}>
        {svcCard('ChatGPT','6448311069.jpg',svcValue(6))}
        {svcCard('YouTube','544007664.jpg',svcValue(4))}
        {svcCard('Disney+','1446075923.jpg',svcValue(1))}
        {svcCard('DeepSeek','6737597349.jpg',svcValue(9))}
      </HStack>}
    </VStack>
  )
  Widget.present(view, { policy: 'after', date: new Date(Date.now() + 15 * 60_000) })
}
void main().finally(() => Script.exit())




