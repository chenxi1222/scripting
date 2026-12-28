import { HStack,VStack,ZStack,Text,Spacer,Image,Button,Link,Capsule,RoundedRectangle,Path,Script } from 'scripting'
import type { Color, DynamicShapeStyle } from 'scripting'
import { RefreshIntent, IPRefreshIntent, MediaRetestIntent, AIRetestIntent } from './app_intents'
import { region, testTime, rootGroup } from './client'
import { snapshot,sites,sectionStats,speedHistory } from './checks'
import { ExitMap } from './map'

const blue:DynamicShapeStyle={light:'#216EC6',dark:'#78B8FF'},purple:DynamicShapeStyle={light:'#7153C4',dark:'#B6A5FF'},green:DynamicShapeStyle={light:'#087A52',dark:'#60DFAB'}
const amber:DynamicShapeStyle={light:'#99520B',dark:'#FFC579'}
const ink:DynamicShapeStyle={light:'#152841',dark:'#F0F5FF'}, muted:DynamicShapeStyle={light:'#60718B',dark:'#B6C5E0'}
const flex={maxWidth:'infinity' as const,alignment:'leading' as const}
const column={minWidth:0,maxWidth:'infinity' as const,alignment:'center' as const}
function divider(height:number) {
  return <Capsule frame={{width:0.5,height}} fill={{light:'#D0DAE9',dark:'#49505E'}}/>
}
function cityLabel(city:string) {
  return city.replace(/^HK Hong Kong$/i,'HK 香港').replace(/^SG Singapore$/i,'SG 新加坡')
    .replace(/^JP Tokyo$/i,'JP 东京').replace(/^TW Taipei$/i,'TW 台北')
}
function shortISP(ip:any) {
  const full=ip?.isp
  if(!full || full==='未知') return '—'
  if(full.length<=11) return full
  if(ip.asn) return ip.asn
  const words=full.replace(/\b(Limited|Ltd|Inc|LLC|Corporation|Company|Co)\b[.,]?/gi,'').trim().split(/\s+/)
  return words.length>1 ? words.map((w:string)=>w[0]).join('').slice(0,8).toUpperCase() : full
}
const rowGap=7
const tileGap=5
const diagnostic={...flex,height:52}
function panel() {
  return <RoundedRectangle cornerRadius={13} style="continuous" fill={{light:'rgba(145,177,228,0.14)',dark:'rgba(140,164,218,0.16)'}}/>
}
function title(symbol:string,name:string,color:DynamicShapeStyle,extra:string) {
  return <HStack spacing={4}>
    <Image systemName={symbol} foregroundStyle={color} font={10}/>
    <Text font={11} fontWeight="bold" foregroundStyle={ink} lineLimit={1} minScaleFactor={0.72}>{name}</Text>
    <Spacer minLength={0}/>
    <Text font={10} fontWeight="semibold" foregroundStyle={color} lineLimit={1} minScaleFactor={0.65}>{extra}</Text>
  </HStack>
}
function metric(icon:string,name:string,color:DynamicShapeStyle,value:string) {
  return <VStack alignment="center" spacing={3} frame={column}>
    <HStack spacing={3} frame={{height:12}}>
      <Image systemName={icon} font={10} foregroundStyle={color} frame={{width:11,height:11}}/>
      <Text font={9} foregroundStyle={muted} lineLimit={1} minScaleFactor={0.75}>{name}</Text>
    </HStack>
    <Text font={11} fontWeight="bold" monospacedDigit foregroundStyle={ink} lineLimit={1} minScaleFactor={0.7} frame={{height:14}}>{value}</Text>
  </VStack>
}
function gauge(score:number|null|undefined) {
  const tint:Color|DynamicShapeStyle=score==null?muted:score<45?'#EC6266':score<75?amber:green
  return <ZStack frame={{width:59,height:38}}>
    {Array.from({length:21},(_,i)=>{
      const theta=Math.PI*i/20
      return <Capsule frame={{width:4,height:4}} fill={score!=null && i<Math.round(score*21/100)?tint:{light:'#CED8E6',dark:'#566078'}}
        offset={{x:-26*Math.cos(theta),y:10-26*Math.sin(theta)}}/>
    })}
    <VStack spacing={0} offset={{x:0,y:6}}>
      <Text font={14} fontWeight="bold" monospacedDigit foregroundStyle={tint}>{String(score??'—')}</Text>
      <Text font={7} foregroundStyle={muted}>IP 纯净度</Text>
    </VStack>
  </ZStack>
}
function property(name:string,value:string,tint:Color|DynamicShapeStyle=ink) {
  return <VStack alignment="center" spacing={3} frame={column}>
    <Text font={8} foregroundStyle={muted} lineLimit={1}>{name}</Text>
    <Text font={10} fontWeight="semibold" foregroundStyle={tint} lineLimit={1} minScaleFactor={0.7}>{value}</Text>
  </VStack>
}
export function Radar(p:any) {
  const last = snapshot(p.profile,p.flow,p.rows)
  const ip=last?.ip
  const checks:string[] = last?.results ?? []
  const stamp = ip ? new Date(last.ipWhen??last.when).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}) : '待检测'
  const tile = (i:number) => {
    const [name,,appID]=sites[i], state=checks[i] ?? '未测'
    const area=last?.regions?.[i]
    const detail=(area && area!=='—' ? area+' ' : '')+(state==='可达'?'OK':state)
    return <HStack spacing={5} padding={{vertical:5,horizontal:5}} frame={flex}
      background={<RoundedRectangle cornerRadius={9} fill={{light:'rgba(255,255,255,0.82)',dark:'rgba(255,255,255,0.065)'}}/>}>
      <Image filePath={Path.join((Script as any).directoryPath ?? (Script as any).directory,'assets',appID+'.jpg')}
        resizable frame={{width:18,height:18}} clipShape={{type:'rect',cornerRadius:4}}/>
      <VStack alignment="leading" spacing={2} frame={flex}>
        <Text font={9} fontWeight="semibold" foregroundStyle={ink} lineLimit={1} minScaleFactor={0.75}>{name}</Text>
        <Text font={8.5} foregroundStyle={state==='可达'?green:state==='未测'?muted:amber} lineLimit={1} minScaleFactor={0.65}>{detail}</Text>
      </VStack>
    </HStack>
  }
  const section=(i:number) => { const st=sectionStats(last,i)
    const extra=st.tested?st.ok+'/'+st.tested+(st.pending?' 待核'+st.pending:'')+(st.missing?' 待补'+st.missing:''):'未测'
    return <VStack spacing={tileGap} padding={8} frame={flex} background={panel()}>
    <Button intent={i?AIRetestIntent(undefined):MediaRetestIntent(undefined)} buttonStyle="plain">{title(i?'sparkles':'play.rectangle.fill',i?'AI 服务 ↻':'流媒体 ↻',i?purple:blue,extra)}</Button>
    <HStack spacing={0} frame={{height:3}}>
      <Capsule frame={{width:Math.max(0,(st.ok/6)*120),height:3}} fill={i?purple:blue}/>
      <Capsule frame={{maxWidth:'infinity',height:3}} fill={{light:'#D0DAE9',dark:'#49505E'}}/>
    </HStack>
    <HStack spacing={tileGap}>{tile(i)}{tile(i+1)}</HStack>
    <HStack spacing={tileGap}>{tile(i+2)}{tile(i+3)}</HStack>
    <HStack spacing={tileGap}>{tile(i+4)}{tile(i+5)}</HStack>
  </VStack> }
  const label=(s:string,c:Color|DynamicShapeStyle=ink)=><Text font={10} foregroundStyle={c} lineLimit={1} minScaleFactor={0.65}>{s}</Text>
  const dns = (d:any)=>d?.ok?'✓':d?.empty?'空':d?'失败':'—'
  const delay = p.delay === '点刷新' ? '待测速' : p.delay
  const tested = testTime(p.rows)
  return <VStack spacing={rowGap} padding={{horizontal:12,vertical:11}} frame={{maxWidth:'infinity',maxHeight:'infinity',alignment:'center'}}>
    <HStack spacing={6} padding={{horizontal:3}}>
      <Image systemName="waveform.path.ecg" font={16} foregroundStyle={blue}/>
      <Text font={14} fontWeight="bold" foregroundStyle={ink} lineLimit={1} minScaleFactor={0.72}>Surge 网络诊断雷达</Text>
      <Text font={10} monospacedDigit foregroundStyle={purple}>{p.time}</Text>
      <Spacer minLength={0}/>
      <Link url={p.setupURL}>{label('设置 ›',blue)}</Link>
      <Link url="surge://"><Text font={10} foregroundStyle="#FFFFFF" padding={{horizontal:8,vertical:4}} background={<Capsule fill="#1869C9"/>}>{p.mode}</Text></Link>
    </HStack>
    {p.layout==='map' ? null : <HStack spacing={3} padding={{horizontal:6,vertical:8}} background={panel()}>
      {metric('arrow.down.circle.fill','累计下载',green,p.download)}
      {divider(23)}
      {metric('arrow.up.circle.fill','累计上传',amber,p.upload)}
      {divider(23)}
      {metric('network','请求总数',blue,String(p.count ?? '—'))}
      {divider(23)}
      {metric('link','活跃请求',purple,String(p.active ?? '—'))}
      {divider(23)}
      {metric('memorychip','内存已用',blue,p.memory)}
    </HStack>}
    {p.layout==='map' ? <VStack padding={6} background={panel()}><ExitMap ip={ip} height={86}/></VStack> : null}
    <HStack spacing={rowGap}>
      <HStack spacing={6} padding={8} frame={flex} background={panel()}>
        <VStack alignment="leading" spacing={4} frame={diagnostic}>
          <Text font={11} fontWeight="semibold" foregroundStyle={blue} lineLimit={1} minScaleFactor={0.7}>{'出口 · '+(last?.source||'IP')}</Text>
          <Text font={14} fontWeight="bold" foregroundStyle={ink} lineLimit={1} minScaleFactor={0.65}>{cityLabel(ip?.city ?? last?.ipError ?? (last?'未获取':'待检测'))}</Text>
          {label(last?.a||last?.aaaa ? (last?.a?.kind??'DNS')+' · A '+dns(last?.a)+'  AAAA '+dns(last?.aaaa) : 'DNS 未检测',muted)}
        </VStack>
        {gauge(ip?.score)}
      </HStack>
      <VStack padding={8} frame={flex} background={panel()}>
        <VStack alignment="leading" spacing={4} frame={diagnostic}>
        {title('point.3.connected.trianglepath.dotted','当前出口',purple,p.rows?region(p.rows,rootGroup(p.rows)):'—')}
        <Button intent={RefreshIntent(undefined)} buttonStyle="plain"><HStack spacing={4}>
          <Image systemName="bolt.fill" font={11} foregroundStyle={/ms$/.test(delay)?blue:muted}/>
          <Text font={15} fontWeight="bold" foregroundStyle={ink} lineLimit={1}>{delay}</Text>
          <Spacer minLength={0}/>
          <Image systemName="arrow.clockwise" font={11} foregroundStyle={purple}/>
        </HStack></Button>
        {label((tested?'上次测速 · '+tested:'点击 ↻ 测速')+(speedHistory()[0]?' · ↓'+speedHistory()[0].mbps+' Mbps':''),muted)}
        </VStack>
      </VStack>
    </HStack>
    <HStack spacing={rowGap}>{section(0)}{section(6)}</HStack>
    {p.layout==='map' ? null : <HStack spacing={3} padding={{horizontal:6,vertical:7}} background={panel()}>
      {property(ip?.asn && ip.isp?.length>11?'ASN':'ISP / 机构',shortISP(ip),blue)}
      {divider(19)}
      {property('IP 属性',ip?.kind==='未知'?'未分类':ip?.kind??'—')}
      {divider(19)}
      {property('纯净评分',ip?.score==null?'—':ip.score+' 分')}
      {divider(19)}
      {property('估算风险',ip?.score==null&&ip?'风险待核':ip?.risk??'—',ip?.risk==='高风险'?{light:'#BC3030',dark:'#FF8383'}:ip?.risk==='中风险'?amber:ip?.risk==='低风险'?green:muted)}
      {divider(19)}
      <VStack frame={column}>
        <Button intent={IPRefreshIntent(undefined)} buttonStyle="plain">
          <VStack spacing={3} frame={column} background={<RoundedRectangle cornerRadius={6} fill={{light:'#E8E5FE',dark:'#39354F'}}/>}>
            <HStack spacing={3}>
              <Image systemName="arrow.clockwise" font={8} foregroundStyle={purple}/>
              <Text font={8} foregroundStyle={purple} lineLimit={1}>{last?.cached?'IP 缓存':'IP 检测'}</Text>
            </HStack>
            <Text font={10} fontWeight="semibold" monospacedDigit foregroundStyle={purple} lineLimit={1}>{!ip && last?.ipError?'重试':stamp}</Text>
          </VStack>
        </Button>
      </VStack>
    </HStack>}
  </VStack>
}
