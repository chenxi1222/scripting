import { VStack,HStack,ZStack,Text,Image,Spacer,RoundedRectangle,Capsule,PathShape,Path,Script } from "scripting"
import type { Color, DynamicShapeStyle } from "scripting"
import {Dashboard,Row,ms,pct,fmtBytes,time,displayed} from "./model"
import {chartRange,clockLabel} from "./native"
import {axis,segments,drawLine,styles} from "./chart"
export const T1:DynamicShapeStyle={light:"#1C1C1E",dark:"#FFFFFF"},T2:DynamicShapeStyle={light:"#6E6E73",dark:"#98989F"},CARD:DynamicShapeStyle={light:"#F2F2F7",dark:"#2C2C2E"},GRID:DynamicShapeStyle={light:"#DADCE5",dark:"#42424A"}
export const BLUE:Color="#0A84FF",GREEN:Color="#34A853",PURPLE:Color="#7962D9",ORANGE:Color="#FF9500",RED:Color="#FF3B30";
const textStyle={lineLimit:1,minScaleFactor:0.65}
const PLOT:DynamicShapeStyle={light:"#F7F8FA",dark:"#22232A"},LINEGRID:DynamicShapeStyle={light:"#E4E6EB",dark:"#393A43"}
// The same width and pattern in both the legend and table.
const SWATCH_WIDTH=26
function Swatch({color,index}:{color:string,index:number}){
 return <PathShape frame={{width:SWATCH_WIDTH,height:6}} fill="clear" stroke={{shapeStyle:color as Color,strokeStyle:{lineWidth:1.7,lineCap:"round",dash:styles[index%4],lineJoin:"round"}}} draw={(p:any,s:any)=>{p.move({x:1,y:s.height/2});p.addLine({x:s.width-1,y:s.height/2})}}/>
}
export function Header(p:{d:Dashboard,action?:any,compact?:boolean}){
 const {d}=p, o=d.overview
 return <HStack spacing={5}>
   <Image filePath={Path.join((Script as any).directoryPath??(Script as any).directory,"assets","Surge.png")} resizable frame={{width:21,height:21}} clipShape={{type:"rect",cornerRadius:5}}/>
   <Text font={p.compact?13:16} fontWeight="bold" foregroundStyle={T1} {...textStyle}>{p.compact?"Surge":"Surge Probe"}</Text>
   <Image systemName="circle.fill" font={6} foregroundStyle={o&&!d.stale?GREEN:ORANGE}/>
   <Spacer minLength={0}/>
   <Text font={10} fontWeight="semibold" foregroundStyle={BLUE} lineLimit={1} minScaleFactor={0.65} padding={{vertical:3,horizontal:6}} background={<Capsule fill={CARD}/>}>{o?.mode??"未连接"}</Text>
   {p.action??null}
 </HStack>
}
function Stat(p:{label:string,value:string,color?:Color|DynamicShapeStyle,icon?:string}){
 return <VStack alignment="leading" spacing={2} frame={{maxWidth:"infinity",alignment:"leading"}}>
  <HStack spacing={3}>{p.icon?<Image systemName={p.icon} font={9} foregroundStyle={p.color??T2}/>:null}<Text {...textStyle} font={9} foregroundStyle={T2}>{p.label}</Text></HStack>
  <Text {...textStyle} font={13} fontWeight="semibold" monospacedDigit foregroundStyle={T1}>{p.value}</Text>
 </VStack>
}
export function Summary({d,compact=false}:{d:Dashboard,compact?:boolean}){
 const o=d.overview, r=o?.exitReading??d.snap?.rows.find(x=>x.node===o?.exit&&x.enabled)
 const reused=o?.exitReading?.reused===true,latency=reused?"复用":r?.lastMs==null&&r?.count?"失败":ms(r?.lastMs),web=o?.exitReading?.webMeasured?(o.exitReading.webMs==null?"失败":ms(o.exitReading.webMs)):"—"
 return <VStack alignment="leading" spacing={6} padding={9} frame={{maxWidth:"infinity",alignment:"leading"}} background={<RoundedRectangle cornerRadius={12} fill={CARD}/>}>
 {compact?<VStack alignment="leading" spacing={4}>
   <Text font={9} foregroundStyle={T2} {...textStyle}>{o?.policy??"当前出口"}</Text>
   <Text font={13} fontWeight="semibold" foregroundStyle={T1} {...textStyle}>{o?.exit??"—"}</Text>
   <HStack spacing={5}><Text font={9} foregroundStyle={T2}>延迟</Text><Text font={20} fontWeight="bold" monospacedDigit foregroundStyle={r?.lastMs==null&&r?.count&&!reused?RED:BLUE} {...textStyle}>{latency}</Text></HStack>
 </VStack>:<HStack spacing={8}>
   <VStack alignment="leading" spacing={4} frame={{maxWidth:"infinity",alignment:"leading"}}>
     <Text font={10} foregroundStyle={T2} {...textStyle}>{o?.policy??"当前策略出口"}</Text>
     <Text font={15} fontWeight="semibold" foregroundStyle={T1} {...textStyle}>{o?.exit??"—"}</Text>
   </VStack>
   <VStack alignment="trailing" spacing={2}>
     <HStack spacing={5}><Text font={10} foregroundStyle={T2}>延迟</Text><Text font={20} fontWeight="bold" monospacedDigit foregroundStyle={r?.lastMs==null&&r?.count&&!reused?RED:BLUE} {...textStyle}>{latency}</Text></HStack>
     
   </VStack>
 </HStack>}
 <HStack spacing={6}><Text font={10} foregroundStyle={T2} {...textStyle}>24h 失败率</Text><Text font={11} fontWeight="semibold" monospacedDigit foregroundStyle={(r?.failureRate??0)>0?RED:GREEN} {...textStyle}>{pct(r?.failureRate)}</Text><Spacer minLength={0}/><Text font={9} foregroundStyle={T2} {...textStyle}>{time(r?.lastAt)}</Text></HStack>
 </VStack>
}
export function Trend({rows,height=86,legend=true,interval=15}:{rows:Row[],height?:number,legend?:boolean,interval?:number}){
 const visible=displayed(rows)
 const {start,end,span}=chartRange(visible)
 if(!visible.length)return <VStack spacing={5} padding={10} frame={{height:height+25,maxWidth:"infinity"}} background={<RoundedRectangle cornerRadius={10} fill={CARD}/>}><Image systemName="chart.xyaxis.line" font={20} foregroundStyle={T2}/><Text font={12} fontWeight="semibold" foregroundStyle={T1}>暂无监测线路</Text><Text font={10} foregroundStyle={T2}>在设置中启用 1–4 条线路</Text></VStack>
 const data=visible.flatMap(r=>r.points.filter(x=>x[1]!=null).map(x=>x[1] as number))
 const scale=axis(data),pad=5
 const domain=scale.high-scale.low
 const fmt=(v:number)=>String(Math.round(v*10)/10)
 function groups(r:Row,size:any){return segments(r.points,(t,v)=>({x:pad+Math.max(0,Math.min(1,(t-start)/span))*(size.width-2*pad),y:pad+(1-Math.max(0,Math.min(1,(v-scale.low)/domain)))*(size.height-2*pad)}),Math.max(30,interval*2)*60000)}
 return <VStack alignment="leading" spacing={4}>
 <HStack><Text font={13} fontWeight="semibold" foregroundStyle={T1}>延迟走势</Text><Spacer/><Text font={10} foregroundStyle={T2}>延迟 · ms</Text></HStack>
 {data.length?<HStack alignment="top" spacing={5}>
  <VStack alignment="trailing" spacing={0} frame={{width:28,height}}>
   <Text font={9} monospacedDigit foregroundStyle={T2}>{fmt(scale.high)}</Text><Spacer minLength={0}/>
   <Text font={9} monospacedDigit foregroundStyle={T2}>{fmt(scale.mid)}</Text><Spacer minLength={0}/>
   <Text font={9} monospacedDigit foregroundStyle={T2}>{fmt(scale.low)}</Text>
  </VStack>
  <ZStack frame={{maxWidth:"infinity",height}} clipped>
    <RoundedRectangle cornerRadius={9} fill={PLOT}/>
    <PathShape fill="clear" stroke={{shapeStyle:LINEGRID,strokeStyle:{lineWidth:0.6,lineCap:"round"}}} draw={(path:any,s:any)=>{
      for(const f of [0,.5,1]){const y=pad+f*(s.height-2*pad);path.move({x:pad,y});path.addLine({x:s.width-pad,y})}
      for(const f of [.25,.5,.75]){const x=pad+f*(s.width-2*pad);path.move({x,y:pad});path.addLine({x,y:s.height-pad})}
    }}/>
    {visible.map((r,i)=><PathShape key={"line-"+r.id} fill="clear" stroke={{shapeStyle:r.color as Color,strokeStyle:{lineWidth:1.65,lineCap:"round",lineJoin:"round",dash:styles[i]}}} draw={(path:any,s:any)=>{drawLine(path,groups(r,s))}}/>)}
    {visible.map(r=><PathShape key={"marker-"+r.id} fill={r.color as Color} stroke={{shapeStyle:PLOT,strokeStyle:{lineWidth:0.7}}} draw={(path:any,s:any)=>{
     const all=groups(r,s).flat();const dots=all.length<=12?all:all.slice(-1)
     for(let i=0;i<dots.length;i++){const p=dots[i],radius=i===dots.length-1?2.6:1.55;path.addEllipse({x:p.x-radius,y:p.y-radius,width:radius*2,height:radius*2})}
    }}/>)}

  </ZStack>
 </HStack>:<VStack spacing={4} frame={{height,maxWidth:"infinity"}} background={<RoundedRectangle cornerRadius={8} fill={CARD}/>}><Image systemName="chart.xyaxis.line" font={17} foregroundStyle={T2}/><Text font={10} foregroundStyle={T2}>等待首次采样</Text></VStack>}
 <HStack spacing={5}><Spacer frame={{width:28}}/><Text font={9} foregroundStyle={T2}>{clockLabel(start,span)}</Text><Spacer minLength={0}/><Text font={9} foregroundStyle={T2}>{clockLabel((start+end)/2,span)}</Text><Spacer minLength={0}/><Text font={9} foregroundStyle={T2}>{clockLabel(end,span)}</Text></HStack>
 {legend?<VStack spacing={4}>{Array.from({length:Math.ceil(visible.length/2)},(_,i)=><HStack key={i} spacing={10}>{visible.slice(i*2,i*2+2).map((r,j)=><HStack key={r.id} spacing={4} frame={{maxWidth:"infinity",alignment:"leading"}}><Swatch color={r.color} index={i*2+j}/><Text font={10} foregroundStyle={T2} {...textStyle}>{r.name}</Text></HStack>)}{visible.slice(i*2,i*2+2).length===1?<Spacer minLength={0}/>:null}</HStack>)}</VStack>:null}

 </VStack>
}
export function Rows({rows,limit=4}:{rows:Row[],limit?:number}){
 const items=displayed(rows).slice(0,limit)
 if(!items.length)return null
 return <VStack spacing={items.length===4?4:6} padding={{horizontal:9,vertical:7}} frame={{maxWidth:"infinity"}} background={<RoundedRectangle cornerRadius={11} fill={CARD}/>}>
   <HStack spacing={4}><Text font={10} foregroundStyle={T2} frame={{maxWidth:"infinity",alignment:"leading"}}>线路</Text><Text font={9} foregroundStyle={T2} frame={{width:48,alignment:"trailing"}}>延迟</Text><Text font={9} foregroundStyle={T2} frame={{width:43,alignment:"trailing"}}>抖动</Text><Text font={9} foregroundStyle={T2} frame={{width:44,alignment:"trailing"}}>失败率</Text></HStack>
   {items.length?items.map((r,i)=><HStack key={r.id} spacing={4}>
    <HStack spacing={4} frame={{maxWidth:"infinity",alignment:"leading"}}><Swatch color={r.color} index={i}/><Text font={11} fontWeight="semibold" foregroundStyle={T1} lineLimit={1} minScaleFactor={0.65}>{r.name}</Text></HStack>
    <Text font={11} monospacedDigit fontWeight="semibold" foregroundStyle={r.lastMs==null&&r.count?RED:T1} frame={{width:48,alignment:"trailing"}} {...textStyle}>{r.lastMs==null&&r.count?"失败":ms(r.lastMs)}</Text>
    <Text font={11} monospacedDigit foregroundStyle={T2} frame={{width:43,alignment:"trailing"}} {...textStyle}>{ms(r.jitter)}</Text>
    <Text font={11} monospacedDigit foregroundStyle={(r.failureRate??0)>0?RED:T1} frame={{width:44,alignment:"trailing"}} {...textStyle}>{pct(r.failureRate)}</Text>
   </HStack>):<Text font={10} foregroundStyle={T2}>请在设置中添加显示线路</Text>}
 </VStack>
}
export function Footer({d}:{d:Dashboard}){
 const o=d.overview
 return <HStack spacing={7}><Stat label="下载" icon="arrow.down.circle.fill" color={GREEN} value={fmtBytes(o?.down)}/><Stat label="上传" icon="arrow.up.circle.fill" color={ORANGE} value={fmtBytes(o?.up)}/><Stat label="活跃请求" icon="link" color={BLUE} value={o?.active==null?"—":String(o.active)}/><Stat label="内存" icon="memorychip" color={PURPLE} value={fmtBytes(o?.mem)}/></HStack>
}

export function CompactRoutes({rows,vertical=false}:{rows:Row[],vertical?:boolean}){
 const items=displayed(rows)
 if(!items.length)return <HStack spacing={5} padding={6} frame={{maxWidth:"infinity",alignment:"leading"}} background={<RoundedRectangle cornerRadius={8} fill={CARD}/>}><Image systemName="plus.circle" font={11} foregroundStyle={BLUE}/><Text font={10} foregroundStyle={T2}>添加监测线路</Text></HStack>
 if(vertical)return <VStack spacing={4}>{items.map(r=><HStack key={r.id} spacing={4}><Image systemName="circle.fill" font={6} foregroundStyle={r.color as Color}/><Text font={10} foregroundStyle={T1} {...textStyle}>{r.name}</Text><Spacer minLength={0}/><Text font={11} fontWeight="semibold" monospacedDigit foregroundStyle={r.lastMs===null&&r.count?RED:T1} {...textStyle}>{r.lastMs===null&&r.count?"失败":ms(r.lastMs)}</Text></HStack>)}</VStack>
 return <HStack spacing={6}>{items.map(r=><VStack key={r.id} alignment="leading" spacing={2} padding={{vertical:4,horizontal:6}} frame={{maxWidth:"infinity",alignment:"leading"}} background={<RoundedRectangle cornerRadius={8} fill={CARD}/>}><HStack spacing={3}><Image systemName="circle.fill" font={6} foregroundStyle={r.color as Color}/><Text font={9} foregroundStyle={T2} {...textStyle}>{r.name}</Text></HStack><Text font={13} fontWeight="semibold" monospacedDigit foregroundStyle={r.lastMs===null&&r.count?RED:T1} {...textStyle}>{r.lastMs===null&&r.count?"失败":ms(r.lastMs)}</Text></VStack>)}</HStack>
}
export function BriefExit({d}:{d:Dashboard}){
 const o=d.overview, r=o?.exitReading??d.snap?.rows.find(x=>x.node===o?.exit&&x.enabled),reused=o?.exitReading?.reused===true,web=o?.exitReading?.webMeasured?(o.exitReading.webMs==null?"失败":ms(o.exitReading.webMs)):"—"
 return <HStack spacing={7}><VStack alignment="leading" spacing={2} frame={{maxWidth:"infinity",alignment:"leading"}}><Text font={9} foregroundStyle={T2} {...textStyle}>{o?.policy??"当前出口"}</Text><Text font={13} fontWeight="semibold" foregroundStyle={T1} {...textStyle}>{o?.exit??"—"}</Text></VStack><VStack alignment="trailing" spacing={1}><HStack spacing={4}><Text font={9} foregroundStyle={T2}>延迟</Text><Text font={16} fontWeight="bold" monospacedDigit foregroundStyle={r?.lastMs===null&&r?.count&&!reused?RED:BLUE} {...textStyle}>{reused?"复用":r?.lastMs===null&&r?.count?"失败":ms(r?.lastMs)}</Text></HStack></VStack></HStack>
}
