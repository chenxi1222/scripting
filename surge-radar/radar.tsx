import { HStack,VStack,Text,Spacer,Image,Button,Link,Capsule,RoundedRectangle,Path,Script } from 'scripting'
import type { Color, DynamicShapeStyle } from 'scripting'
import { RefreshIntent, IPRefreshIntent, MediaRetestIntent, AIRetestIntent, DownloadIntent } from './app_intents'
import { region, rootGroup, nodeRegion } from './client'
import { snapshot,sites,sectionStats,speedHistory } from './checks'
import { ExitMap } from './map'

// 版面结构对齐上游 LoonRadar v8（地图卡/指标行/服务分区/节点流量），代码自写，
// 数据层为 Surge 本机 MCP。Surge 缺失项保留位置显示待核/--，不编造：
// 隧道时长、内存百分比、请求来源细分、节点精确对账。
const blue:DynamicShapeStyle={light:'#1B6AC9',dark:'#78B8FF'}
const purple:DynamicShapeStyle={light:'#7153C4',dark:'#B6A5FF'}
const green:DynamicShapeStyle={light:'#087A52',dark:'#60DFAB'}
const amber:DynamicShapeStyle={light:'#99520B',dark:'#FFC579'}
const ink:DynamicShapeStyle={light:'#152841',dark:'#F0F5FF'}
const muted:DynamicShapeStyle={light:'#60718B',dark:'#B6C5E0'}
const flex={maxWidth:'infinity' as const,alignment:'leading' as const}
const column={minWidth:0,maxWidth:'infinity' as const,alignment:'center' as const}
const cardBg:DynamicShapeStyle={light:'rgba(255,255,255,0.85)',dark:'rgba(255,255,255,0.07)'}
const panelBg:DynamicShapeStyle={light:'rgba(145,177,228,0.14)',dark:'rgba(140,164,218,0.16)'}
const rankColors:Color[]=['#0E9F6E','#4F46C8','#8B5CF6','#0E9594','#E05260','#B7791F','#7A8699']

function divider(height:number){
  return <Capsule frame={{width:0.5,height}} fill={{light:'#D0DAE9',dark:'#49505E'}}/>
}
function fmtBytes(n?:number){
  if(n===undefined||!Number.isFinite(n)||n<0) return '—'
  if(n===0) return '0 B'
  const u=['B','KB','MB','GB','TB'],i=Math.max(0,Math.min(4,Math.floor(Math.log(n)/Math.log(1024))))
  return (i?(n/1024**i).toFixed(i>=3?2:1):Math.round(n))+' '+u[i]
}
function flagOf(city?:string,code?:string){
  const m=/^([A-Z]{2})\b/.exec(city??'')
  const cc=(code??m?.[1]??'').toUpperCase()
  if(!/^[A-Z]{2}$/.test(cc)) return '🌐'
  return String.fromCodePoint(...[...cc].map(c=>127397+c.charCodeAt(0)))
}
function cityName(city?:string){
  if(!city) return '待检测'
  return city.replace(/^HK Hong Kong$/i,'香港').replace(/^SG Singapore$/i,'新加坡')
    .replace(/^JP Tokyo$/i,'东京').replace(/^TW Taipei$/i,'台北')
    .replace(/^[A-Z]{2}\s+/,'')
}
function clock(when?:number){
  if(!when) return '--:--'
  return new Date(when).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})
}

export function Radar(p:any){
  const last=snapshot(p.profile,p.flow,p.rows)
  const ip=last?.ip
  const checks:string[]=last?.results??[]
  const xl=String(p.family??'').includes('ExtraLarge')
  const delay=p.delay==='点刷新'?'-- ms':p.delay
  const speed=speedHistory()[0]
  const ipWhen=last?.ipWhen??last?.when

  const header=<HStack spacing={6}>
    <Image systemName="waveform.path.ecg" font={15} foregroundStyle={blue}/>
    <Text font={15} fontWeight="bold" foregroundStyle={ink} lineLimit={1}>Surge Radar</Text>
    <Text font={10} foregroundStyle={muted}>v3.0</Text>
    <Button intent={RefreshIntent(undefined)} buttonStyle="plain">
      <HStack spacing={3} padding={{horizontal:7,vertical:3}} background={<Capsule fill={panelBg}/>}>
        <Text font={10} fontWeight="semibold" foregroundStyle={blue}>统计</Text>
        <Image systemName="arrow.clockwise" font={9} foregroundStyle={blue}/>
        <Text font={10} monospacedDigit foregroundStyle={blue}>{p.time}</Text>
      </HStack>
    </Button>
    <Spacer minLength={0}/>
    <HStack spacing={3}>
      <Image systemName="clock" font={10} foregroundStyle={muted}/>
      <Text font={11} monospacedDigit foregroundStyle={muted} lineLimit={1}>--:--:--</Text>
    </HStack>
    <Link url="surge://"><Text font={11} fontWeight="semibold" foregroundStyle={blue} lineLimit={1}>{p.mode} ›</Text></Link>
    <Link url={p.setupURL}><Image systemName="gearshape" font={13} foregroundStyle={muted}/></Link>
  </HStack>

  const mapCard=<HStack spacing={0} padding={0} frame={flex}
    background={<RoundedRectangle cornerRadius={16} style="continuous" fill={cardBg}/>}>
    <VStack alignment="leading" spacing={4} padding={9} frame={flex}>
      <HStack spacing={6}>
        <Text font={17}>{flagOf(ip?.city,ip?.code)}</Text>
        <Text font={17} fontWeight="bold" foregroundStyle={ink} lineLimit={1} minScaleFactor={0.6}>
          {cityName(ip?.city??last?.ipError)}</Text>
        <Spacer minLength={0}/>
        <Button intent={IPRefreshIntent(undefined)} buttonStyle="plain">
          <HStack spacing={3} padding={{horizontal:7,vertical:3}} background={<Capsule fill={panelBg}/>}>
            <Image systemName="arrow.clockwise" font={9} foregroundStyle={blue}/>
            <Text font={10} monospacedDigit foregroundStyle={blue}>IP {clock(ipWhen)}</Text>
          </HStack>
        </Button>
      </HStack>
      <HStack spacing={8}>
        <Text font={10} fontWeight="semibold" foregroundStyle={ip?.risk==='高风险'?amber:green}
          padding={{horizontal:7,vertical:3}}
          background={<Capsule fill={{light:'rgba(8,122,82,0.12)',dark:'rgba(96,223,171,0.15)'}}/>}>
          {ip?(ip.score==null?'风险待核':ip.risk??'待核'):'待检测'}</Text>
        <Spacer minLength={0}/>
        <Text font={11} foregroundStyle={muted}>纯净度</Text>
        <Text font={17} fontWeight="bold" monospacedDigit foregroundStyle={ip?.score==null?muted:green}>
          {ip?.score==null?'—':String(ip.score)}</Text>
      </HStack>
      <Capsule frame={{maxWidth:'infinity',height:0.5}} fill={{light:'#D0DAE9',dark:'#49505E'}}/>
      <HStack spacing={8}>
        <VStack alignment="leading" spacing={1} frame={flex}>
          <Button intent={RefreshIntent(undefined)} buttonStyle="plain">
            <HStack spacing={3}>
              <Image systemName="bolt.fill" font={12} foregroundStyle={green}/>
              <Text font={15} fontWeight="bold" monospacedDigit foregroundStyle={ink}>{delay}</Text>
            </HStack>
          </Button>
          <Text font={9} foregroundStyle={muted}>{p.rows?region(p.rows,rootGroup(p.rows)):'—'}</Text>
        </VStack>
        {divider(26)}
        <VStack alignment="leading" spacing={1} frame={flex}>
          <Button intent={DownloadIntent(undefined)} buttonStyle="plain">
            <HStack spacing={3}>
              <Image systemName="arrow.down.circle.fill" font={12} foregroundStyle={blue}/>
              <Text font={15} fontWeight="bold" monospacedDigit foregroundStyle={ink}>
                {speed?speed.mbps+' Mbps':'-- Mbps'}</Text>
            </HStack>
          </Button>
          <Text font={9} foregroundStyle={muted}>{speed?clock(speed.when)+' · 轻测':'点按轻测'}</Text>
        </VStack>
      </HStack>
    </VStack>
    <VStack frame={{width:xl?190:150}}><ExitMap ip={ip} height={xl?104:88} hideLabel/></VStack>
  </HStack>

  const metric=(name:string,value:string,sub?:string)=><VStack alignment="center" spacing={2} frame={column}>
    <Text font={9.5} foregroundStyle={muted} lineLimit={1} minScaleFactor={0.7}>{name}</Text>
    <Text font={13} fontWeight="bold" monospacedDigit foregroundStyle={ink} lineLimit={1} minScaleFactor={0.6}>{value}</Text>
    {sub?<Text font={8} foregroundStyle={muted} lineLimit={1}>{sub}</Text>:null}
  </VStack>
  const metrics=<HStack spacing={3} padding={{horizontal:6,vertical:6}}
    background={<RoundedRectangle cornerRadius={14} style="continuous" fill={cardBg}/>}>
    {metric('累计下载',p.download)}
    {divider(24)}
    {metric('累计上传',p.upload)}
    {divider(24)}
    {metric('请求总数',p.count==null?'—':Number(p.count).toLocaleString('en-US'))}
    {divider(24)}
    {metric('活跃请求',p.active==null?'—':Number(p.active).toLocaleString('en-US'))}
    {divider(24)}
    <VStack alignment="center" spacing={2} frame={column}>
      <Text font={9.5} foregroundStyle={muted} lineLimit={1}>内存 --%</Text>
      <Text font={13} fontWeight="bold" monospacedDigit foregroundStyle={ink} lineLimit={1} minScaleFactor={0.6}>{p.memory}</Text>
      <Capsule frame={{width:44,height:3}} fill={{light:'#D0DAE9',dark:'#49505E'}}/>
    </VStack>
  </HStack>

  const tile=(i:number)=>{
    const [name,,appID]=sites[i],state=checks[i]??'未测',area=last?.regions?.[i]
    const detail=(area&&area!=='—'?area+' · ':'')+(state==='可达'?'可达':state)
    return <HStack spacing={5} padding={{vertical:2,horizontal:2}} frame={flex}>
      <Image filePath={Path.join((Script as any).directoryPath??(Script as any).directory,'assets',appID+'.jpg')}
        resizable frame={{width:18,height:18}} clipShape={{type:'rect',cornerRadius:5}}/>
      <VStack alignment="leading" spacing={1} frame={flex}>
        <Text font={10} fontWeight="semibold" foregroundStyle={ink} lineLimit={1} minScaleFactor={0.7}>{name}</Text>
        <Text font={8.5} foregroundStyle={state==='可达'?green:state==='未测'?muted:amber}
          lineLimit={1} minScaleFactor={0.6}>{detail}</Text>
      </VStack>
    </HStack>
  }
  const section=(start:number,wide=false)=>{
    const st=sectionStats(last,start),ai=start>0
    const head=<HStack spacing={5}>
      <Image systemName={ai?'sparkles':'play.rectangle.fill'} font={11} foregroundStyle={ai?purple:blue}/>
      <Text font={12} fontWeight="bold" foregroundStyle={ink}>{ai?'AI 服务':'流媒体'}</Text>
      <Text font={9} foregroundStyle={muted}>{st.tested?st.ok+'/'+st.tested:'未测'}</Text>
      <Spacer minLength={0}/>
      {st.pending?<Text font={9} foregroundStyle={amber}>待核 {st.pending}</Text>:null}
      {st.missing?<Text font={9} foregroundStyle={muted}>待补 {st.missing}</Text>:null}
      <Button intent={ai?AIRetestIntent(undefined):MediaRetestIntent(undefined)} buttonStyle="plain">
        <HStack spacing={2} padding={{horizontal:6,vertical:2}} background={<Capsule fill={panelBg}/>}>
          <Image systemName="arrow.clockwise" font={8} foregroundStyle={ai?purple:blue}/>
          <Text font={9} fontWeight="semibold" foregroundStyle={ai?purple:blue}>检测</Text>
        </HStack>
      </Button>
    </HStack>
    const bar=<HStack spacing={0} frame={{height:3}}>
      <Capsule frame={{width:Math.max(0,(st.ok/6)*(wide?220:110)),height:3}} fill={ai?purple:blue}/>
      <Capsule frame={{maxWidth:'infinity',height:3}} fill={{light:'#D0DAE9',dark:'#49505E'}}/>
    </HStack>
    return <VStack spacing={4} padding={7} frame={flex}
      background={<RoundedRectangle cornerRadius={14} style="continuous" fill={cardBg}/>}>
      {head}{bar}
      {wide?<>
        <HStack spacing={6}>{tile(start)}{tile(start+1)}{tile(start+2)}</HStack>
        <HStack spacing={6}>{tile(start+3)}{tile(start+4)}{tile(start+5)}</HStack>
      </>:<>
        <HStack spacing={4}>{tile(start)}{tile(start+1)}</HStack>
        <HStack spacing={4}>{tile(start+2)}{tile(start+3)}</HStack>
        <HStack spacing={4}>{tile(start+4)}{tile(start+5)}</HStack>
      </>}
    </VStack>
  }

  const rank=p.rank as {rows:{node:string,count:number,bytes:number,inBytes?:number,outBytes?:number}[],
    totalIn:number,totalOut:number}|null
  const rankRows=(rank?.rows??[]).slice(0,6)
  const rankTotal=rankRows.reduce((s,r)=>s+(r.bytes>0?r.bytes:r.count),0)
  const nodeCard=<VStack spacing={4} padding={9} frame={flex}
    background={<RoundedRectangle cornerRadius={14} style="continuous" fill={cardBg}/>}>
    <HStack spacing={5}>
      <Image systemName="chart.bar.fill" font={11} foregroundStyle={blue}/>
      <Text font={13} fontWeight="bold" foregroundStyle={ink}>节点流量 ›</Text>
      <Text font={9} foregroundStyle={blue} padding={{horizontal:6,vertical:2}}
        background={<Capsule fill={panelBg}/>}>当前隧道 · 近似</Text>
      <Spacer minLength={0}/>
      <Text font={15} fontWeight="bold" monospacedDigit foregroundStyle={ink}>
        {rank?fmtBytes(rank.totalIn+rank.totalOut):'—'}</Text>
      <Button intent={RefreshIntent(undefined)} buttonStyle="plain">
        <HStack spacing={2} padding={{horizontal:6,vertical:2}} background={<Capsule fill={panelBg}/>}>
          <Image systemName="arrow.clockwise" font={8} foregroundStyle={blue}/>
          <Text font={9} fontWeight="semibold" foregroundStyle={blue}>刷新</Text>
        </HStack>
      </Button>
    </HStack>
    <Text font={9} foregroundStyle={muted}>{p.time} · 近期请求归因，非精确对账</Text>
    {rankTotal>0?<HStack spacing={1} frame={{height:6}}>
      {rankRows.map((r,i)=><Capsule key={r.node}
        frame={{width:Math.max(4,((r.bytes>0?r.bytes:r.count)/rankTotal)*300),height:6}}
        fill={rankColors[i%rankColors.length]}/>)}
    </HStack>:null}
    <HStack spacing={6}>
      <Text font={9} foregroundStyle={muted} frame={flex}>节点</Text>
      <Text font={9} foregroundStyle={muted} frame={{width:44,alignment:'trailing'}}>占比</Text>
      <Text font={9} foregroundStyle={blue} frame={{width:64,alignment:'trailing'}}>↓ 下载</Text>
      <Text font={9} foregroundStyle={purple} frame={{width:64,alignment:'trailing'}}>↑ 上传</Text>
    </HStack>
    {rankRows.map((r,i)=><HStack key={r.node} spacing={6}>
      <Capsule frame={{width:7,height:7}} fill={rankColors[i%rankColors.length]}/>
      <Text font={11} foregroundStyle={ink} lineLimit={1} minScaleFactor={0.6} frame={flex}>{nodeRegion(r.node)}</Text>
      <Text font={11} monospacedDigit foregroundStyle={muted} frame={{width:44,alignment:'trailing'}}>
        {rankTotal>0?(((r.bytes>0?r.bytes:r.count)/rankTotal)*100).toFixed(1)+'%':'—'}</Text>
      <Text font={11} monospacedDigit foregroundStyle={ink} frame={{width:64,alignment:'trailing'}}>
        {r.inBytes?fmtBytes(r.inBytes):r.bytes>0?fmtBytes(r.bytes):r.count+' 请求'}</Text>
      <Text font={11} monospacedDigit foregroundStyle={muted} frame={{width:64,alignment:'trailing'}}>
        {r.outBytes?fmtBytes(r.outBytes):'—'}</Text>
    </HStack>)}
    {!rankRows.length?<Text font={11} foregroundStyle={muted}>暂无近期请求归因</Text>:null}
  </VStack>

  if(xl) return <VStack spacing={6} padding={{horizontal:11,vertical:9}}
    frame={{maxWidth:'infinity',maxHeight:'infinity',alignment:'center'}}
    background={<RoundedRectangle cornerRadius={24} style="continuous" fill={{light:'#EDF3FA',dark:'#0E1622'}}/>}>
    {header}{mapCard}{metrics}{nodeCard}{section(6,true)}
  </VStack>
  return <VStack spacing={6} padding={{horizontal:11,vertical:9}}
    frame={{maxWidth:'infinity',maxHeight:'infinity',alignment:'center'}}
    background={<RoundedRectangle cornerRadius={24} style="continuous" fill={{light:'#EDF3FA',dark:'#0E1622'}}/>}>
    {header}{mapCard}{metrics}
    <HStack spacing={8}>{section(0)}{section(6)}</HStack>
  </VStack>
}
