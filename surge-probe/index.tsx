import {Navigation,NavigationStack,Script,ScrollView,VStack,HStack,Text,Image,Spacer,Button,SecureField,TextField,Toggle,Picker,RoundedRectangle,useState,useEffect,Widget} from "scripting"
import type { Color } from "scripting"
import {hasKey,saveKey,localConfig,cached,loadDashboard,discover,saveConfig,probeNow} from "./client"
import {Config,Dashboard,Route,COLORS,DEFAULT,newRoute,ms,pct,time,MAX_VISIBLE,displayed} from "./model"
import {Header,Summary,Trend,Rows,Footer,T1,T2,CARD,BLUE,GREEN,ORANGE} from "./views"
const err=(e:unknown)=>e instanceof Error?e.message:"操作失败";
function Card({children,title}:{children:any,title:string}){return <VStack alignment="leading" spacing={10} padding={13} frame={{maxWidth:"infinity",alignment:"leading"}} background={<RoundedRectangle cornerRadius={14} fill={CARD}/>}><Text font={17} fontWeight="semibold" foregroundStyle={T1}>{title}</Text>{children}</VStack>}
const note=(t:string)=> <Text font={12} foregroundStyle={T2}>{t}</Text>
function Main(){
 const [key,setKey]=useState("")
 const [ready,setReady]=useState(hasKey())
 const [d,setD]=useState<Dashboard>(cached())
 const [cfg,setCfg]=useState<Config>(localConfig())
 const [nodes,setNodes]=useState<string[]>(["DIRECT"])
 const [candidate,setCandidate]=useState("DIRECT")
 const [custom,setCustom]=useState("")
 const [intervalText,setIntervalText]=useState(String(localConfig().interval))
 const [notice,setNotice]=useState("")
 const [busy,setBusy]=useState(false)
 const [showSettings,setShowSettings]=useState(!ready)
 const [expanded,setExpanded]=useState<string|null>(null)
 const rows=d.snap?.rows??[]
 useEffect(()=>{if(ready)void work(reload)},[])
 function update(id:string,patch:Partial<Route>){
 const next=cfg.routes.map(r=>r.id===id?{...r,...patch}:r)
 const previousCount=cfg.routes.filter(r=>r.enabled&&r.visible).length, nextCount=next.filter(r=>r.enabled&&r.visible).length
 if(nextCount>MAX_VISIBLE&&nextCount>previousCount){setNotice("最多同时展示 4 条线路，请先关闭其他线路的展示");return}
 setCfg(v=>({...v,routes:next}))
}
 function add(n:string){if(!n.trim()||cfg.routes.length>=12){setNotice("请选择节点，最多 12 条线路");return};const route={...newRoute(n.trim(),cfg.routes.length),visible:displayed(cfg.routes).length<MAX_VISIBLE};setCfg(v=>({...v,routes:[...v.routes,route]}));setExpanded(route.id);setCustom("")}
 async function work(fn:()=>Promise<void>){if(busy)return;setBusy(true);setNotice("");try{await fn()}catch(e){setNotice(err(e))}finally{setBusy(false)}}
 async function reload(){const next=await loadDashboard();setD(next);if(next.error)setNotice(next.error);if(next.snap){setCfg(next.snap.config);setIntervalText(String(next.snap.config.interval))}}
 async function lookup(){const r=await discover();setNodes(r.nodes);setCandidate(r.nodes[0]??"DIRECT");setNotice("已读取 "+r.nodes.length+" 条可选线路")}
 async function persist(){const c={...cfg,interval:Number(intervalText)};const snap=await saveConfig(c);setCfg(snap.config);setD(v=>({...v,snap}));setNotice("监测设置已保存");Widget.reloadAll()}
 return <NavigationStack><ScrollView navigationTitle={showSettings?"探针设置":"Surge Probe"} navigationBarTitleDisplayMode="inline">
  <VStack alignment="leading" spacing={14} padding={16}>
    {showSettings?<HStack><Button title="返回面板" action={()=>setShowSettings(false)}/><Spacer/><Button title="保存设置" action={()=>void work(persist)} disabled={busy||!ready}/></HStack>:<>
    <Header d={d} action={<Button action={()=>setShowSettings(true)} buttonStyle="plain"><Image systemName="gearshape" font={18} foregroundStyle={BLUE}/></Button>}/>
    <Summary d={d}/>
    <HStack spacing={10}><Button title="刷新面板" action={()=>void work(reload)} disabled={busy}/><Button title="立即采样" action={()=>void work(async()=>{const result=await probeNow();await reload();Widget.reloadAll();setNotice(result?.result?.warning??(result?.result?.skipped==="busy"?"采样器正在运行，请稍后刷新":result?.result?.skipped?"没有启用的线路":"采样完成"))})} disabled={busy||!ready}/></HStack>
    <Trend rows={rows} height={125} interval={cfg.interval}/>
    <Rows rows={rows} limit={4}/>
    <Footer d={d}/>
    {d.stale?note("数据可能已过期，最后显示："+time(d.overview?.updated)):null}

    </>}
    {notice?<Text font={12} foregroundStyle={notice.includes("失败")||notice.includes("无法")?ORANGE:BLUE}>{notice}</Text>:null}
    {showSettings?<>
      <Card title="Surge 连接">
        <HStack spacing={6}><Image systemName="server.rack" foregroundStyle={BLUE}/><Text font={14} foregroundStyle={T1}>127.0.0.1:6171</Text><Spacer/><Image systemName={ready?"checkmark.circle.fill":"key.fill"} foregroundStyle={ready?GREEN:ORANGE}/></HStack>
        <HStack spacing={6}><SecureField title="API Key" prompt={ready?"填入新 Key 以替换":"粘贴 Surge http-api Key"} value={key} onChanged={setKey}/><Button title="粘贴" action={()=>void work(async()=>{setKey((await Pasteboard.getString())??"")})} disabled={busy}/></HStack>
        <Button title="测试连接并保存" action={()=>void work(async()=>{await saveKey(key);setKey("");setReady(true);await reload();await lookup();setNotice("Surge 连接成功，Key 已保存在本机")})} disabled={busy||!key.trim()}/>
        {note("需 Surge 配置开启 http-api 与 http-api-mcp = true。Key 保存在此设备 Keychain，不随项目导出。")}
      </Card>
      <Card title="探针周期">
        <Toggle title="开启自动采样" value={cfg.enabled} onChanged={v=>setCfg(x=>({...x,enabled:v}))}/>
        <HStack><Text font={14}>最短采样间隔（分钟）</Text><Spacer/><TextField title="1–60" value={intervalText} onChanged={setIntervalText} frame={{width:80}}/></HStack>
        <HStack><Button title="1 分钟" action={()=>setIntervalText("1")}/><Button title="5 分钟" action={()=>setIntervalText("5")}/><Button title="15 分钟" action={()=>setIntervalText("15")}/></HStack>
        {note("随小组件刷新与面板打开时采样；系统不保证按分钟后台唤醒。")}

      </Card>
      <Card title={`监测线路 · 展示 ${displayed(cfg.routes).length}/4`}>
        <Button title="从 Surge 获取节点列表" action={()=>void work(lookup)} disabled={busy||!ready}/>
        <Picker title="选择节点" value={candidate} onChanged={setCandidate} pickerStyle="menu">{nodes.map(n=><Text key={n} tag={n}>{n}</Text>)}</Picker>
        <Button title="添加所选节点" action={()=>add(candidate)} disabled={busy}/>
        <HStack><TextField title="或手动输入节点/策略名" value={custom} onChanged={setCustom}/><Button title="添加" action={()=>add(custom)} disabled={!custom.trim()||busy}/></HStack>
        {cfg.routes.map(r=><VStack key={r.id} alignment="leading" spacing={8} padding={8} background={<RoundedRectangle cornerRadius={11} fill={{light:"#FFFFFF",dark:"#1C1C1E"}}/>}>
          <Button action={()=>setExpanded(expanded===r.id?null:r.id)} buttonStyle="plain"><HStack spacing={8}><Image systemName="circle.fill" foregroundStyle={/^#[\da-f]{6}$/i.test(r.color)?r.color as Color:BLUE}/><VStack alignment="leading" spacing={3}><Text font={14} fontWeight="semibold" lineLimit={1}>{r.name}</Text><Text font={11} foregroundStyle={T2} lineLimit={1}>{r.node} · {r.enabled?"已启用":"已暂停"}{r.visible?" · 显示":""}</Text></VStack><Spacer/><Image systemName={expanded===r.id?"chevron.up":"chevron.down"} font={12} foregroundStyle={T2}/></HStack></Button>
          {expanded===r.id?<>
          <TextField title="显示名称" value={r.name} onChanged={v=>update(r.id,{name:v})}/>
          <TextField title="颜色 #RRGGBB" value={r.color} onChanged={v=>update(r.id,{color:v})}/>
          <HStack spacing={10}>{COLORS.map(c=><Button key={c} buttonStyle="plain" action={()=>update(r.id,{color:c})}><Image systemName={r.color===c?"checkmark.circle.fill":"circle.fill"} font={23} foregroundStyle={c as Color}/></Button>)}</HStack>
          <Toggle title="启用探测" value={r.enabled} onChanged={v=>update(r.id,{enabled:v})}/>
          <Toggle title="显示于面板" value={r.visible} onChanged={v=>update(r.id,{visible:v})}/>
          <Button title="移除线路" action={()=>setCfg(v=>({...v,routes:v.routes.filter(x=>x.id!==r.id)}))}/></>:null}
        </VStack>)}
        <Button title="保存监测设置" action={()=>void work(persist)} disabled={busy||!ready}/>
        {note("最多监测 12 条，同时展示最多 4 条；顶部当前出口独立跟随策略，在面板刷新时补测，不占线路名额。")}
      </Card>
    </>:null}
    {!showSettings?<Card title="历史明细">
      {rows.filter(r=>r.enabled).map(r=><VStack key={r.id} alignment="leading" spacing={4}>
        <HStack><Image systemName="circle.fill" font={8} foregroundStyle={r.color as Color}/><Text font={14} fontWeight="semibold">{r.name}</Text><Spacer/><Text font={11} foregroundStyle={T2}>{r.count} 次</Text></HStack>
        {note("P50 "+ms(r.median)+" · P95 "+ms(r.p95)+" · 抖动 "+ms(r.jitter)+" · 失败率 "+pct(r.failureRate))}
        {note("最新："+time(r.lastAt)+" · "+(r.lastStatus??"—"))}
      </VStack>)}
      {note("延迟采用 Surge 原生延迟测试；抖动为相邻成功采样差值均值；失败率为测速失败占比。")}
    </Card>:null}
  </VStack>
 </ScrollView></NavigationStack>
}
async function main(){await Navigation.present(<Main/>);Script.exit()}
void main()
