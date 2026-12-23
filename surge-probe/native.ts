import {Config,Route,Row,Snapshot} from "./model"
export type Sample=[number,number|null,string]
export type History={node:string,samples:Sample[]}
export type Histories=Record<string,History>
const DAY=86400000
// Surge test_policies 返回格式未经真机确认，解析器兼容多种形态：
// {results:{name:123}} / {results:{name:"123 ms"}} / {policies:[{name,latency}]} / [{policy,ms}] 等
export function parseLatency(result:any,node:string):number|null{
 const pick=(v:any):number|null|undefined=>{
  if(typeof v==="number")return v<0?null:Math.round(v)
  if(typeof v==="string"){const m=/(\d+(?:\.\d+)?)\s*ms/i.exec(v);if(m)return Math.round(Number(m[1]));if(/timeout|fail|error|unavailable|^[-—]+$/i.test(v.trim()))return null;const n=Number(v);if(Number.isFinite(n))return n<0?null:Math.round(n)}
  if(v&&typeof v==="object"){for(const k of ["latency","ms","delay","time","tcp","value","result"])if(k in v){const r=pick(v[k]);if(r!==undefined)return r}if(v.success===false||v.error)return null}
  return undefined
 }
 const pools=[result?.results,result?.policies,result?.data,result,result?.result]
 for(const p of pools){
  if(!p)continue
  if(Array.isArray(p)){for(const it of p){const n=it?.name??it?.policy??it?.node;if(n===node){const r=pick(it);if(r!==undefined)return r}}}
  else if(typeof p==="object"&&node in p){const r=pick(p[node]);if(r!==undefined)return r}
 }
 // 单节点时整个结果可能就是数值
 const r=pick(result);if(r!==undefined)return r
 throw Error("Surge 测速未返回节点结果")
}
export function append(h:Histories,r:Route,s:Sample,t=Date.now()):Histories{
 const prior=h[r.id];const samples=(prior?.node===r.node?prior.samples:[]).filter(x=>x[0]>=t-DAY)
 return {...h,[r.id]:{node:r.node,samples:[...samples,s].slice(-1440)}}
}
function median(v:number[]){if(!v.length)return null;const a=[...v].sort((x,y)=>x-y),i=Math.floor(a.length/2);return Math.round(a.length%2?a[i]:(a[i-1]+a[i])/2)}
export function snapshot(cfg:Config,h:Histories,lastRun:number|null,t=Date.now()):Snapshot{
 const rows:Row[]=cfg.routes.map(r=>{
   const a=h[r.id]?.node===r.node?h[r.id].samples.filter(s=>s[0]>=t-DAY):[]
   const values=a.flatMap(s=>s[1]===null?[]:[s[1]]).sort((x,y)=>x-y)
   const diffs:number[]=[];for(let i=1;i<a.length;i++){const x=a[i-1][1],y=a[i][1];if(x!==null&&y!==null&&a[i][0]-a[i-1][0]<=Math.max(30,cfg.interval*2)*60000)diffs.push(Math.abs(y-x))}
   const last=a[a.length-1]
   const stride=Math.max(1,Math.ceil(a.length/240)),points:[number,number|null][]=[]
   for(let i=0;i<a.length;i+=stride){const chunk=a.slice(i,i+stride);const good=chunk.flatMap(s=>s[1]===null?[]:[s[1]]);points.push([chunk[chunk.length-1][0],median(good)])}
   return {...r,lastAt:last?.[0]??null,lastMs:last?.[1]??null,lastStatus:last?.[2]??null,count:a.length,failed:a.length-values.length,median:median(values),p95:values.length?values[Math.ceil(values.length*.95)-1]:null,jitter:diffs.length?Math.round(diffs.reduce((x,y)=>x+y,0)/diffs.length):null,failureRate:a.length?(a.length-values.length)/a.length:null,points}
 })
 return {version:1,config:cfg,lastRun,rows,generatedAt:t}
}
export function chartRange(rows:Row[],now=Date.now()){
 const stamps=rows.flatMap(r=>r.points.map(p=>p[0])).filter(t=>Number.isFinite(t)&&t>=now-DAY&&t<=now)
 if(!stamps.length)return {start:now-60000,end:now,span:60000}
 const first=Math.min(...stamps),last=Math.max(...stamps),actual=last-first
 const span=Math.min(DAY,Math.max(60000,actual*1.12))
 const center=(first+last)/2
 const end=Math.min(now,Math.max(last,center+span/2))
 const start=end-span
 return {start,end,span}
}
export function clockLabel(t:number,span:number){
 const d=new Date(t),p=(n:number)=>String(n).padStart(2,"0")
 return span<5*60*1000?p(d.getHours())+":"+p(d.getMinutes())+":"+p(d.getSeconds()):p(d.getHours())+":"+p(d.getMinutes())
}
