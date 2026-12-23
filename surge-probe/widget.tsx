import {VStack,HStack,Text,Image,Spacer,Button,Link,Script,Widget} from "scripting"
import {loadDashboard} from "./client"
import {Header,Summary,Trend,Rows,Footer,CompactRoutes,BriefExit,T1,T2,BLUE,ORANGE} from "./views"
import {displayed,time} from "./model"
import {RefreshIntent} from "./app_intents"
async function main(){
 const d=await loadDashboard()
 const fam=String(Widget.family),small=fam==="systemSmall",large=fam.includes("Large")
 const url=Script.createRunURLScheme("Surge Probe")
 const action=<HStack spacing={5}><Link url={url}><Image systemName="gearshape" font={12} foregroundStyle={BLUE}/></Link><Button intent={RefreshIntent(undefined)} buttonStyle="plain"><Image systemName="arrow.clockwise" font={12} foregroundStyle={BLUE}/></Button></HStack>
 const rows=d.snap?.rows??[], count=displayed(rows).length
 let content
 if(small) content=<VStack alignment="leading" spacing={6}>
  <Header d={d} compact/>
  <VStack alignment="leading" spacing={2}><Text font={9} foregroundStyle={T2} lineLimit={1} minScaleFactor={0.7}>{d.overview?.policy??"当前出口"}</Text><Text font={13} fontWeight="semibold" foregroundStyle={T1} lineLimit={1} minScaleFactor={0.65}>{d.overview?.exit??"—"}</Text></VStack>
  <CompactRoutes rows={rows} vertical/>
  <Spacer minLength={0}/><Text font={9} foregroundStyle={d.error?ORANGE:T2} lineLimit={1}>{d.error??(time(d.snap?.lastRun)+" 采样")}</Text>
 </VStack>
 else if(large) content=<VStack alignment="leading" spacing={count===4?5:7}>
   <Header d={d} action={action}/><Summary d={d}/>
   <Trend rows={rows} height={(count===4?70:count===3?85:count===2?105:count===1?119:95)+(count>0&&!d.error?15:0)} legend={false} interval={d.snap?.config.interval??15}/>
   {count?<Rows rows={rows} limit={4}/>:null}
   <Spacer minLength={0}/><Footer d={d}/>
   {d.error?<Text font={9} foregroundStyle={ORANGE} lineLimit={1}>{d.error}</Text>:null}
 </VStack>
 else content=<VStack alignment="leading" spacing={5}>
  <Header d={d} action={action}/><BriefExit d={d}/><CompactRoutes rows={rows}/><Footer d={d}/>
  {d.error?<Text font={9} foregroundStyle={ORANGE} lineLimit={1}>{d.error}</Text>:null}
 </VStack>
 Widget.present(<VStack alignment="leading" padding={small?10:large?12:9} frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"topLeading"}} widgetURL={url}>{content}</VStack>,{policy:"after",date:new Date(Date.now()+Math.max(1,d.snap?.config.interval??5)*60000)})
}
void main().catch(()=>Widget.present(<VStack padding={12}><Text>请打开 Surge Probe 进行配置</Text></VStack>))
