import {fetch as sFetch} from "scripting"
import {append,snapshot,parseLatency,Histories,Sample} from "./native"
import {Config,Snapshot,Dashboard,Overview,ExitReading,DEFAULT,validate} from "./model"
// Surge 本机 MCP：http://127.0.0.1:6171/v1/mcp（官方文档确认同机直连）
// 需 Surge 配置 [General] http-api=<key>@0.0.0.0:6171 且 http-api-mcp=true
const ENDPOINT="http://127.0.0.1:6171/v1/mcp"
const KEY="surge-probe-api-key", CONFIG="surge-probe-config", CACHE="surge-probe-dashboard-v1", HISTORY="surge-probe-history-v1", LAST="surge-probe-last-v1", LOCK="surge-probe-lock-v1"
export const hasKey=()=>!!loadKey()
function loadKey():string|null {try{return Keychain.get(KEY,{synchronizable:false})}catch{return null}}
export const localConfig=():Config=>Storage.get<Config>(CONFIG)??DEFAULT
export const cached=():Dashboard=>Storage.get<Dashboard>(CACHE)??{snap:null,overview:null}
const histories=()=>Storage.get<Histories>(HISTORY)??{}
const lastRun=()=>Storage.get<number>(LAST)??null
const snap=()=>snapshot(localConfig(),histories(),lastRun())
const message=(e:unknown)=>e instanceof Error?e.message:"连接失败"
// MCP 会话：先 initialize 拿 Mcp-Session-Id，再 notifications/initialized，后续带会话头
let id=10
let session:{key:string,sid:string|null,protocol:string}|null=null
let handshaking:{key:string,promise:Promise<void>}|null=null
function headerOf(res:any,name:string):string|null{
 try{const h=res?.headers;const v=h?.get?.(name)??h?.get?.(name.toLowerCase())??h?.[name]??h?.[name.toLowerCase()];return typeof v==="string"&&v?v:null}catch{return null}
}
async function post(k:string,method:string,params:any,timeout:number,notify=false){
 const reqId=notify?null:++id
 const headers:Record<string,string>={Authorization:"Bearer "+k,"X-Key":k,"Content-Type":"application/json",Accept:"application/json, text/event-stream","MCP-Protocol-Version":session?.key===k?session.protocol:"2025-11-25"}
 if(session?.key===k&&session.sid)headers["Mcp-Session-Id"]=session.sid
 let res:any
 try{res=await sFetch(ENDPOINT,{method:"POST",allowInsecureRequest:true,timeout,handleRedirect:async()=>null,headers,body:JSON.stringify(notify?{jsonrpc:"2.0",method,params}:{jsonrpc:"2.0",id:reqId,method,params})})}catch{throw Error("连不上 Surge：请确认 Surge 正在运行且 http-api-mcp 已开启")}
 if(res.status===401)throw Error("API Key 不正确")
 if(res.status===403)throw Error("MCP 未开启或订阅不支持（403）")
 const sid=headerOf(res,"Mcp-Session-Id")
 if(sid&&session?.key===k)session.sid=sid
 return {res,reqId,sid}
}
async function parseRpc(res:any,reqId:number|null):Promise<any>{
 const body=await res.text();let v:any
 try{v=JSON.parse(body)}catch{const events=body.split(/\r?\n/).filter((l:string)=>l.startsWith("data:")).map((l:string)=>{try{return JSON.parse(l.slice(5))}catch{return null}});v=events.find((x:any)=>x?.id===reqId)}
 return v
}
async function handshake(k:string,timeout:number){
 session={key:k,sid:null,protocol:"2025-11-25"}
 const {res,reqId,sid}=await post(k,"initialize",{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"surge-probe",version:"1.0.0"}},timeout)
 if(res.status<200||res.status>=300){session=null;throw Error("MCP 握手失败（HTTP "+res.status+"）")}
 const v=await parseRpc(res,reqId)
 if(!v?.result?.protocolVersion){session=null;throw Error("MCP 握手失败："+(v?.error?.message??"无有效响应"))}
 session.protocol=v.result.protocolVersion
 if(sid)session.sid=sid
 const n=await post(k,"notifications/initialized",{},timeout,true)
 if(![200,202,204].includes(n.res.status)){session=null;throw Error("MCP 握手失败（initialized HTTP "+n.res.status+"）")}
}
function ensureSession(k:string,timeout:number):Promise<void>{
 if(session?.key===k)return Promise.resolve()
 if(handshaking?.key===k)return handshaking.promise
 const promise=handshake(k,timeout).finally(()=>{if(handshaking?.promise===promise)handshaking=null})
 handshaking={key:k,promise}
 return promise
}
const sessionGone=(status:number,v:any)=>status===400||status===404||/session|initialize/i.test(String(v?.error?.message??""))
export async function call(name:string,args:any={},key?:string,timeout=15):Promise<any>{
 const k=key??loadKey(); if(!k) throw Error("请先设置 Surge API Key")
 for(let attempt=0;;attempt++){
  await ensureSession(k,timeout)
  const {res,reqId}=await post(k,"tools/call",{name,arguments:args},timeout)
  const v=res.status>=200&&res.status<300?await parseRpc(res,reqId):null
  if(attempt===0&&sessionGone(res.status,v)){session=null;continue}
  if(res.status<200||res.status>=300)throw Error("Surge MCP HTTP "+res.status)
  if(!v||v.error)throw Error("MCP 请求失败："+(v?.error?.message??"无有效响应"))
  let r=v.result?.structuredContent
  if(!r){const t=v.result?.content?.find((x:any)=>x.type==="text")?.text;try{r=JSON.parse(t)}catch{r=t?{message:t}:null}}
  if(v.result?.isError||r?.error)throw Error("Surge："+(r?.message??r?.error??"工具失败"))
  if(r==null)throw Error("MCP 无有效结果")
  return r
 }
}
export async function saveKey(key:string){const trimmed=key.trim().replace(/^Bearer\s+/i,"");if(!trimmed)throw Error("请输入 API Key");const st=await call("get_status",{},trimmed);if(!st.profile&&!st.mode)throw Error("未返回 Surge 状态");if(!Keychain.set(KEY,trimmed,{synchronizable:false,accessibility:"first_unlock_this_device"}))throw Error("无法保存到本机 Keychain");return st}
export async function saveConfig(cfg:Config){validate(cfg);Storage.set(CONFIG,cfg);return snap()}
const sleepy=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))
// Surge 原生延迟测试：test_policies {policies:[name], test:"latency"}
async function benchmark(node:string):Promise<number|null>{
 const r=await call("test_policies",{policies:[node],test:"latency"},undefined,20)
 return parseLatency(r,node)
}
async function sampleNative(force=false){
 const cfg=localConfig(),t=Date.now(),last=lastRun()
 if(!cfg.enabled&&!force)return {result:{skipped:"disabled"}}
 if(!force&&last&&t-last<cfg.interval*60000-1000)return {result:{skipped:"not_due"}}
 const routes=cfg.routes.filter(x=>x.enabled)
 if(!routes.length)return {result:{skipped:"no_routes"}}
 const old=Storage.get<{at:number,token:string}>(LOCK);if(old&&t-old.at<120000)return {result:{skipped:"busy",warning:"采样正在进行"}}
 const token=String(t)+Math.random();Storage.set(LOCK,{at:t,token})
 try{
  let h=histories(),count=0;const errors:string[]=[]
  for(const r of routes){
   const at=Date.now()
   try{const ms=await benchmark(r.node);if(localConfig().routes.some(x=>x.id===r.id&&x.node===r.node&&x.enabled)){h=append(h,r,[at,ms,ms===null?"延迟失败":"延迟"]);count++}}
   catch(e){errors.push(r.name+": "+message(e))}
  }
  if(count){Storage.set(HISTORY,h);Storage.set(LAST,Date.now())}
  if(errors.length&&!count)throw Error(errors[0])
  return {result:{sampled:count,warning:errors[0]}}
 }finally{if(Storage.get<{token:string}>(LOCK)?.token===token)Storage.set(LOCK,{at:0,token:""})}
}
export async function discover(){
 const [g,p]=await Promise.all([call("list_policy_groups").catch(()=>({})),call("list_policies").catch(()=>({}))])
 const nodes=new Set<string>(["DIRECT"])
 for(const grp of g.groups??[])for(const o of grp.options??[])if(o.name)nodes.add(o.name)
 const list=p.policies??p.items??[]
 if(Array.isArray(list))for(const it of list){const n=typeof it==="string"?it:it?.name;if(n)nodes.add(n)}
 return {nodes:[...nodes],groups:g.groups??[]}
}
function findExit(st:any,env:any,groups:any[]){
 const sel=env?.environment?.ProxyGroupSelection??{}
 const mode=st.mode
 if(mode==="direct")return {exit:"DIRECT",policy:"全局直连"}
 const groupNames=new Set(groups.map((g:any)=>g.name))
 let root=mode==="global"?(st["global-policy"]??env?.environment?.AllProxyModePolicyNameKey):(groupNames.has("𝐏𝐑𝐎𝐗𝐘")?"𝐏𝐑𝐎𝐗𝐘":groups[0]?.name)
 if(!root)return {exit:"—",policy:"—"}
 let s=root;const seen=new Set<string>(),chain:string[]=[]
 while(groupNames.has(s)&&!seen.has(s)){seen.add(s);chain.push(s);const next=sel[s];if(!next)break;s=next}
 return {exit:String(s),policy:chain.length?chain.join(" › "):mode==="global"?"全局代理":"—"}
}
const EXIT_HISTORY="surge-probe-exit-history-v1"
function readExit(o:Pick<Overview,"profile"|"exit">):ExitReading{
 const key=JSON.stringify([o.profile,o.exit]),cfg=localConfig(),h=histories(),map=new Map<number,Sample>()
 for(const r of cfg.routes)if(r.enabled&&r.node===o.exit&&h[r.id]?.node===o.exit)for(const x of h[r.id].samples)map.set(x[0],x)
 for(const x of (Storage.get<Record<string,Sample[]>>(EXIT_HISTORY)??{})[key]??[])map.set(x[0],x)
 const a=[...map.values()].filter(x=>x[0]>=Date.now()-86400000).sort((x,y)=>x[0]-y[0])
 const last=a[a.length-1]
 return {lastAt:last?.[0]??null,lastMs:last?.[1]??null,count:a.length,failureRate:a.length?a.filter(s=>s[1]===null).length/a.length:null,webMeasured:false}
}
async function measureExit(o:Pick<Overview,"profile"|"exit">,force=false):Promise<ExitReading>{
 const prior=readExit(o)
 if(!o.exit||["—","REJECT","REJECT-DROP"].includes(o.exit))return prior
 if(prior.lastAt&&Date.now()-prior.lastAt<(force?5000:localConfig().interval*60000-1000))return prior
 try{
  const ms=await benchmark(o.exit),key=JSON.stringify([o.profile,o.exit])
  const all=Storage.get<Record<string,Sample[]>>(EXIT_HISTORY)??{}
  all[key]=[...(all[key]??[]),[Date.now(),ms,ms===null?"延迟失败":"延迟"] as Sample].filter(x=>x[0]>=Date.now()-86400000).slice(-1440)
  Storage.set(EXIT_HISTORY,all)
 }catch{}
 return readExit(o)
}
export async function loadDashboard():Promise<Dashboard>{
 const prior=cached()
 if(!hasKey())return {snap:null,overview:null,error:"请先设置 Surge API Key"}
 try{
  const [st,env,g,probe]=await Promise.all([call("get_status"),call("get_environment").catch(()=>({})),call("list_policy_groups").catch(()=>({})),sampleNative(false).catch(e=>({error:message(e)}))])
  const overview:Overview={mode:({rule:"规则模式",global:"全局代理",direct:"全局直连"} as any)[st.mode]??"未知",profile:st.profile??"",...findExit(st,env,g.groups??[]),updated:Date.now()}
  overview.exitReading=await measureExit(overview)
  const error=(probe as any).error??(probe as any).result?.warning
  const result:Dashboard={overview,snap:snap(),error,stale:!!error}
  Storage.set(CACHE,result);return result
 }catch(e){return {...prior,snap:snap(),error:message(e),stale:true}}
}
export async function probeNow(){
 const result=await sampleNative(true)
 try{
  const [st,env,g]=await Promise.all([call("get_status"),call("get_environment").catch(()=>({})),call("list_policy_groups").catch(()=>({}))])
  await measureExit({profile:st.profile??"",...findExit(st,env,g.groups??[])},true)
 }catch{}
 return result
}
