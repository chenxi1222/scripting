import { Navigation, NavigationStack, ScrollView, Script, Widget, VStack, HStack, Text,
  SecureField, Button, Toggle, Picker, Spacer, useState, useEffect, RoundedRectangle } from 'scripting'
import { hasKey, read, saveToken, policies, prefs, savePrefs, measureGroup,
  trafficRanking, refreshDiag, nodeRegion, rootGroup, trafficRange, recordTrafficSample } from './client'
import { diagnose, refreshIP, sampleDetails, snapshot, sectionStats,
  downloadTest, speedHistory } from './checks'
import { ExitMap } from './map'

const blue = '#3688EF', muted = '#85858C'
function Card(p:{title:string,children:any}) {
  return <VStack alignment="leading" spacing={8} padding={14} frame={{maxWidth:'infinity',alignment:'leading'}}
    background={<RoundedRectangle cornerRadius={14} fill={{light:'#F2F6FC',dark:'#1D2735'}}/>}>
    <Text font={16} fontWeight="semibold">{p.title}</Text>{p.children}
  </VStack>
}
const note = (t:string) => <Text font={12} foregroundStyle={muted}>{t}</Text>
function fmtBytes(n:number) {
  if (!Number.isFinite(n) || n<=0) return '0 B'
  const u=['B','KB','MB','GB','TB'], i=Math.min(4,Math.floor(Math.log(n)/Math.log(1024)))
  return (i?(n/1024**i).toFixed(1):Math.round(n))+' '+u[i]
}

function App() {
  const dismiss = Navigation.useDismiss()
  const [tab,setTab] = useState('overview')
  const [input,change] = useState('')
  const [busy,setBusy] = useState(false)
  const [message,show] = useState(hasKey() ? '已保存 Key。' : '请先在设置页填 Surge http-api Key。')
  const [rows,setRows] = useState<any[]>([])
  const [snap,setSnap] = useState<any>(null)
  const [rank,setRank] = useState<any>(null)
  const [speed,setSpeed] = useState<{node:string,value:string,selected:boolean}[]>([])
  const [pref,setPref] = useState(prefs())
  const [range,setRange] = useState<'tunnel'|'today'|'24h'>('tunnel')
  const [snapAt,setSnapAt] = useState(0)
  const diag = refreshDiag()

  async function load() {
    if (!hasKey()) return
    try {
      const [st,groups] = await Promise.all([read('get_status'),policies()])
      setRows(groups)
      setSnap(snapshot(st.profile ?? '', st.mode, groups))
      const rk = await trafficRanking().catch(()=>null)
      setRank(rk); setSnapAt(Date.now())
      if (rk) recordTrafficSample(rk.totalIn, rk.totalOut)
    } catch { show('读取 Surge 失败，请检查 MCP 与 Key。') }
  }
  useEffect(()=>{ void load() },[])
  async function work(fn:()=>Promise<string>) {
    if (busy) return
    if (!hasKey()) { setTab('settings'); return show('请先验证并保存 Key。') }
    setBusy(true)
    try { show(await fn()); Widget.reloadAll(); await load() }
    catch { show('操作未完成，请检查本机 MCP、策略读取权限和钥匙串。') }
    finally { setBusy(false) }
  }
  async function save() {
    if (busy) return
    const token = input.trim().replace(/^Bearer\s+/i,'').trim()
    if (!token) return show('请先粘贴 MCP Key。')
    setBusy(true)
    try {
      const status = await read('get_status', {}, token)
      if (!status?.mode) throw Error()
      saveToken(token); change(''); Widget.reloadAll()
      show('已连接 Surge，Key 已保存到钥匙串。'); await load()
    } catch (e) {
      show(e instanceof Error && e.message === '检查授权' ? '授权失败，请重新复制 MCP Key。' :
        e instanceof Error && e.message === '握手失败' ? 'MCP 握手失败，请确认 Surge 版本支持 http-api-mcp。' :
        e instanceof Error && e.message === '检查权限' ? 'MCP 未开启或订阅不支持（403）。' :
        e instanceof Error && e.message === '钥匙串不可用' ? '无法保存，请检查钥匙串。' :
        '连接失败，请检查 Surge 正在运行、http-api 端口 6171 且 http-api-mcp 已开启。')
    } finally { setBusy(false) }
  }
  function updatePref(patch:Partial<typeof pref>) {
    const next = {...pref,...patch}; setPref(next); savePrefs(next); Widget.reloadAll()
  }
  const tabs: [string,string][] = [['overview','概览'],['speed','测速'],['diagnose','诊断'],['settings','设置']]
  const media = sectionStats(snap,0), ai = sectionStats(snap,6)
  const statLine = (name:string,st:any) => name+' '+st.ok+'/'+st.tested+' 可达'+
    (st.pending?' · 待核 '+st.pending:'')+(st.missing?' · 待补 '+st.missing:'')
  const history = speedHistory()

  return <NavigationStack><ScrollView><VStack alignment="leading" spacing={12} padding={16}>
    <HStack spacing={6}>
      <Text font={13} foregroundStyle={blue}>Surge Radar · v3.0 · Surge 版</Text><Spacer minLength={0}/>
      <Button title="关闭" action={()=>dismiss()}/>
    </HStack>
    <HStack spacing={8}>
      {tabs.map(([id,name])=><Button key={id} action={()=>setTab(id)} buttonStyle="plain">
        <Text font={15} fontWeight={tab===id?'bold':'regular'}
          foregroundStyle={tab===id?'#FFFFFF':blue} padding={{horizontal:14,vertical:7}}
          background={<RoundedRectangle cornerRadius={10} fill={tab===id?'#0967D2':'rgba(54,136,239,0.12)'}/>}>{name}</Text>
      </Button>)}
    </HStack>
    <Text font={14}>{busy?'处理中…':message}</Text>

    {tab==='overview' ? <>
      <Card title="基础快照">
        <Text font={30} fontWeight="bold">{snapAt?new Date(snapAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'--:--'}</Text>
        {note('共享数据的采集时间。各尺寸桌面可能仍显示上次提交。')}
        <Button title="刷新基础数据" action={()=>void work(async()=>{await load();return '基础数据已刷新。'})}/>
        <HStack spacing={16}>
          <Button title="复查 IP" action={()=>void work(()=>refreshIP(show))}/>
          <Button title="完整联网检测" action={()=>void work(()=>diagnose(show))}/>
        </HStack>
        {note('联网检测会访问 IP 服务及平台公开页面，服务方可见出口 IP，建议使用 Wi-Fi。')}
      </Card>
      <Card title="出口地图"><ExitMap ip={snap?.ip} height={150}/>
        {note(sampleDetails() || '暂无 IP 样本，去诊断页检测。')}</Card>
      <Card title="节点流量">
        <HStack spacing={8}>
          {([['tunnel','当前隧道'],['today','今日'],['24h','近24h']] as const).map(([id,name])=>
            <Button key={id} action={()=>setRange(id)} buttonStyle="plain">
              <Text font={14} fontWeight={range===id?'bold':'regular'}
                foregroundStyle={range===id?'#FFFFFF':blue} padding={{horizontal:14,vertical:7}}
                background={<RoundedRectangle cornerRadius={10} fill={range===id?'#0967D2':'rgba(54,136,239,0.12)'}/>}>
                {range===id?'✓ ':''}{name}</Text>
            </Button>)}
        </HStack>
        {(()=>{ const r=rank?trafficRange(range,rank.totalIn,rank.totalOut):null
          return r?<>
            <Text font={26} fontWeight="bold">{fmtBytes(r.inBytes+r.outBytes)}</Text>
            <Text font={14}>↓ {fmtBytes(r.inBytes)}　↑ {fmtBytes(r.outBytes)}</Text>
            {note(range==='tunnel'?'当前隧道累计（Surge connector 总量）'
              :'自 '+(r.since?new Date(r.since).toLocaleString('zh-CN'):'采样起点')+' 起的采样差值')}
          </>:<Text font={15}>待核 · 采样不足，组件刷新几次后可算</Text> })()}
        <Button title="刷新排行" action={()=>void work(async()=>{await load();return '排行已刷新。'})}/>
        {(rank?.rows ?? []).map((r:any,i:number)=><HStack key={r.node} spacing={8}>
          <Text font={14}>{i+1}. {nodeRegion(r.node)}</Text><Spacer minLength={0}/>
          <Text font={14}>{r.inBytes||r.outBytes?'↓'+fmtBytes(r.inBytes)+' ↑'+fmtBytes(r.outBytes)
            :r.bytes>0?fmtBytes(r.bytes):r.count+' 请求'}</Text></HStack>)}
        {!rank?.rows?.length ? note('暂无近期请求归因。') : null}
        {note((rank?.note ?? '')+'。统计范围怎么算：当前隧道为累计总量，今日/近24h 为本机采样差值，采样不足显示待核。')}
      </Card>
      <Card title="服务状态">
        <Text font={14}>{statLine('流媒体',media)}</Text>
        <Text font={14}>{statLine('AI 服务',ai)}</Text>
        <Text font={14}>{snap?.ip ? (snap.ip.score==null?'IP 风险待核（数据源无评分）':'IP 纯净度 '+snap.ip.score+' 分 · '+snap.ip.risk) : 'IP 未检测'}</Text>
      </Card>
      <Card title="刷新诊断">
        {note(diag ? '最近组件刷新 '+new Date(diag.when).toLocaleString('zh-CN')+' · '+diag.family+' · '+(diag.ok?'成功':'失败 '+diag.detail)
          : '暂无组件刷新记录，添加小组件后回来看。')}
        {note('降级说明：Surge 无隧道时长、内存总量、请求来源细分与节点精确对账，界面保留位置显示待核/--，不编造。')}
      </Card>
    </> : null}

    {tab==='speed' ? <>
      <Card title="延迟测速组">
        <Picker title="测速组" value={pref.speedGroup || (rows.length?rootGroup(rows):'')}
          onChanged={(v:string)=>updatePref({speedGroup:v})} pickerStyle="menu">
          {rows.map((r:any)=><Text key={r.name} tag={r.name}>{r.name}</Text>)}
        </Picker>
        {note('测组内全部可选节点（上限 20），手动触发；组件 ↻ 测该组当前节点。')}
        <Button title="测这一组" action={()=>void work(async()=>{
          const out = await measureGroup(pref.speedGroup); setSpeed(out)
          return '已测 '+out.length+' 个节点。'})}/>
        {speed.map(r=><HStack key={r.node} spacing={8}>
          <Text font={14}>{nodeRegion(r.node)}{r.selected?' · 当前':''}</Text>
          <Spacer minLength={0}/><Text font={14}>{r.value}</Text></HStack>)}
      </Card>
      <Card title="下载测速">
        {note('手动触发，分块下载测速（CacheFly/OVH/Vultr/Apple 自动切换）。轻测 4 MiB，深测 25 MiB，失败保留历史。')}
        <HStack spacing={16}>
          <Button title="轻测 4 MiB" action={()=>void work(()=>downloadTest(false))}/>
          <Button title="深测 25 MiB" action={()=>void work(()=>downloadTest(true))}/>
        </HStack>
        {history.map((h,i)=><Text key={i} font={13}>
          {new Date(h.when).toLocaleString('zh-CN')} · {h.deep?'深测':'轻测'} {h.mbps} Mbps{h.source?' · '+h.source:''}</Text>)}
        {!history.length ? note('暂无下载测速历史。') : null}
      </Card>
    </> : null}

    {tab==='diagnose' ? <>
      <Card title="分区检测">
        <Text font={14}>{statLine('流媒体',media)}</Text>
        <Text font={14}>{statLine('AI 服务',ai)}</Text>
        {note('待核=已测但地区未知；待补=未测。分区重测只更新该区，保留另一区。')}
        <HStack spacing={16}>
          <Button title="重测流媒体" action={()=>void work(()=>diagnose(show,0))}/>
          <Button title="重测 AI" action={()=>void work(()=>diagnose(show,6))}/>
        </HStack>
        <Button title="完整检测 12 项" action={()=>void work(()=>diagnose(show))}/>
        <Button title="仅重查 IP" action={()=>void work(()=>refreshIP(show))}/>
      </Card>
      <Card title="说明">
        {note('IP 查询依次访问 ipapi.is、IPQuery、ipwho.is、IPinfo，各服务可见来源 IP。完整检测解析 example.net 并访问 12 个服务首页，结果显示 1 小时。地区来自响应头，≈ 为推断。')}
        {note('降级说明：Surge 无内存总量（只显示已用）、无请求来源细分、无节点精确流量对账、无隧道时长，以上不编造。')}
      </Card>
    </> : null}

    {tab==='settings' ? <>
      <Card title="MCP Key">
        <SecureField title="MCP Key" prompt="在这里粘贴 Surge http-api Key" value={input} onChanged={change}
          padding={14} background={<RoundedRectangle cornerRadius={12} fill={{light:'#EAF2FF',dark:'#20344C'}}/>}/>
        <Button title={busy?'正在验证…':'验证并保存 Key'} action={()=>void save()}/>
        {note('需 [General] http-api = <key>@0.0.0.0:6171 且 http-api-mcp = true。Key 只存本机钥匙串，不回显，只发送到 127.0.0.1:6171。')}
      </Card>
      <Card title="组件">
        <Picker title="默认布局" value={pref.layout}
          onChanged={(v:string)=>updatePref({layout:v})} pickerStyle="menu">
          <Text tag="map">地图</Text><Text tag="classic">经典</Text>
          <Text tag="compact">紧凑</Text><Text tag="rank">排行（中号）</Text>
        </Picker>
        {note('也可在小组件参数里填「地图/经典/紧凑/排行」单独覆盖每个组件。')}
        <Toggle title="四尺寸协同补测" value={pref.autoFill}
          onChanged={(v:boolean)=>updatePref({autoFill:v})}/>
        {note('快照缺失/过期时各尺寸错峰补一个分区（AI 优先），全局 15 分钟锁、每轮 6 项，耗少量流量；关掉则只手动检测。')}
      </Card>
    </> : null}
  </VStack></ScrollView></NavigationStack>
}
async function main() {
  try {
    await Navigation.present({element:<App/>,modalPresentationStyle:'fullScreen'})
  } catch {
    await Dialog.alert({title:'Surge Radar 3.0.0',message:'页面启动失败。请在 Scripting 内运行此脚本，并检查应用版本。'})
  }
  Script.exit()
}
void main()
