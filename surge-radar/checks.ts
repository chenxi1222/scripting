import { fetch as request } from 'scripting'
import { policies, read, vault } from './client'
import { estimate, ipSample, observed, simulated } from './exit'

// Public landing pages from the Egern radar by lylywayr / ErrBin.
export const sites = [
  ['Netflix','www.netflix.com','363590051'],['Disney+','www.disneyplus.com','1446075923'],
  ['Spotify','open.spotify.com','324684580'],['TikTok','www.tiktok.com','835599320'],
  ['YouTube','www.youtube.com','544007664'],['Prime','www.primevideo.com','545519333'],
  ['ChatGPT','chatgpt.com','6448311069'],['Claude','claude.ai','6473753684'],
  ['Gemini','gemini.google.com','6477489729'],['DeepSeek','chat.deepseek.com','6737597349'],
  ['Grok','grok.com','6670324846'],['Perplexity','www.perplexity.ai','1668000334']
]
const slot = 'surge.radar.snapshot.1'
const ipSlot = 'surge.radar.ip.1'
function cached(slotName:string) {
  try {return JSON.parse(vault.get(slotName)||'null')} catch {return null}
}
function valid(v:any,key:string) {
  return v?.key===key && Number.isFinite(v.when) && v.when<=Date.now() && Date.now()-v.when<3600000
}
export function sampleDetails() {
  const sample=cached(ipSlot)
  if(!sample?.ip || !valid(sample,sample.key)) return ''
  const {isp,asn,city}=sample.ip
  return ['最近 IP 样本',new Date(sample.when).toLocaleTimeString('zh-CN'),sample.source,city,isp,asn].filter(Boolean).join(' · ')
}
function identity(profile:string, flow:string, rows:any[]) {
  return JSON.stringify([profile,flow,rows.map(r=>[r.name,r.selected])])
}
export function snapshot(profile:string, flow:string, rows:any[] | null) {
  if (!rows) return null
  try {
    const data = cached(slot)
    const key=identity(profile,flow,rows)
    const base=valid(data,key)?data:null
    const saved=cached(ipSlot)
    if(valid(saved,key) && (!base?.ip || saved.when>=base.when))
      return {...base,ip:saved.ip,ipError:saved.ipError,source:saved.source,ipWhen:saved.when,cached:!!saved.stale || (!!base?.ipError && saved.when<base.when)}
    return base
  } catch {}
  return null
}
export async function refreshIP(progress:(msg:string)=>void,widget=false) {
  const {key}=await current()
  progress('正在查询 IP，失败时自动切换…')
  const {ip,ipError,source,summary}=await ipSample(widget?2500:5000)
  if(key!==(await current()).key) return '策略已变化，请重新检测。'
  if(ip) {
    const record=JSON.stringify({key,when:Date.now(),ip,source,ipError})
    vault.set(ipSlot,record)
    if(vault.get(ipSlot)!==record) throw Error()
  }
  if(!ip) {
    const old=cached(ipSlot)
    if(valid(old,key) && old.ip) {
      vault.set(ipSlot,JSON.stringify({...old,stale:true}))
      return '查询失败，沿用上次样本 · '+summary
    }
    vault.set(ipSlot,JSON.stringify({key,when:Date.now(),ip:null,ipError:'查询失败'}))
    return '查询失败，暂无有效样本 · '+summary
  }
  return '采用 '+source+' · '+summary
}
async function current() {
  const [st,rows]=await Promise.all([read('get_status'),policies()])
  return {key:identity(st.profile ?? '',st.mode,rows),flow:st.mode,rows}
}
async function dnsBoth() {
  try {
    const d = await read('dns_lookup',{domain:'example.net'})
    const kind = /^quic:/i.test(d.server) ? 'DoQ' : /^https:\/\//i.test(d.server) ? 'DoH' : /^h3:/i.test(d.server) ? 'DoH3' : 'DNS'
    const mk = (arr:any) => ({ok:Array.isArray(arr)&&arr.length>0, empty:Array.isArray(arr)&&!arr.length, kind})
    return {a:mk(d.v4Addresses), aaaa:mk(d.v6Addresses)}
  } catch { const bad={ok:false,kind:'未知'}; return {a:bad,aaaa:bad} }
}
async function check(host:string,cc:string[],i:number) {
  for (const method of ['HEAD','GET'] as const) {
    const signal=AbortSignal.timeout(method==='HEAD'?5000:7000)
    try {
      const r=await request('https://'+host+'/',{method,credentials:'omit',redirect:'manual',signal})
      if (method==='HEAD' && [0,405,501].includes(r.status)) continue
      for(const h of ['cf-ipcountry','x-vercel-ip-country','cloudfront-viewer-country']) {
        const c=r.headers?.get?.(h)
        if(c && /^[A-Z]{2}$/.test(c) && c!=='XX') {cc[i]=c;break}
      }
      if (r.status>=200 && r.status<300) return '可达'
      if (r.status>=300 && r.status<400) return '跳转'
      return r.status ? String(r.status) : '无响应'
    } catch (e) {
      if (method==='GET') return signal.aborted || (e instanceof Error && /timeout/i.test(e.name)) ? '超时' : '连接失败'
    }
  }
  return '无响应'
}
// 分区统计：进度（可达/已测）、待核（已测但地区未知）、待补（未测）、风险待核（无评分）。
export function sectionStats(snap:any, start:number) {
  const results: string[] = snap?.results ?? []
  const regions: string[] = snap?.regions ?? []
  let ok=0, tested=0, pending=0, missing=0
  for (let i=start;i<start+6;i++) {
    const r = results[i]
    if (!r || r==='未测') { missing++; continue }
    tested++; if (r==='可达') ok++
    if (!regions[i] || regions[i]==='—') pending++
  }
  return {ok,tested,pending,missing,total:6,
    riskPending: snap?.ip ? snap.ip.score==null : true}
}
export function snapshotAge(snap:any): number {
  return snap?.when ? Date.now()-snap.when : Infinity
}

// section: undefined=全部 12 项；0=流媒体；6=AI。分区重测只更新该区，保留另一区与 IP/DNS。
export async function diagnose(progress:(msg:string)=>void, section?:number) {
  const {key,rows,flow} = await current()
  const start = section===6 ? 6 : 0
  const targets = section===undefined ? sites.map((_,i)=>i) : [0,1,2,3,4,5].map(i=>start+i)
  const old = cached(slot)
  const results:string[] = Array.isArray(old?.results) ? [...old.results] : []
  const regions:string[] = Array.isArray(old?.regions) ? [...old.regions] : []
  const cc:string[]=[],nodes:string[]=[]
  const sinceAll=new Date().toISOString()
  const extra = Promise.all([dnsBoth(),ipSample(),simulated(sites.map(s=>s[1]),rows,flow)] as const)
  for(let k=0;k<targets.length;k+=4) {
    const batch = targets.slice(k,k+4)
    progress('正在检测服务 '+(k+1)+'–'+(k+batch.length)+' / '+targets.length)
    await Promise.all(batch.map(async i=>{
      const since=new Date().toISOString()
      results[i]=await check(sites[i][1],cc,i)
      if(!cc[i]) nodes[i]=await observed(sites[i][1],since)
    }))
  }
  const [{a,aaaa},{ip,ipError,host,source,summary},routes] = await extra
  const sampleNode=ip?await observed(host,sinceAll):''
  for (const i of targets)
    regions[i]=cc[i]||estimate(nodes[i]||routes[i],nodes[i]?sampleNode:'',ip?.code)
  if (key !== (await current()).key) return '策略已变化，请重新检测。'
  const keepIp = ip ?? (valid(old,key) ? old.ip : null)
  const record = JSON.stringify({key,when:Date.now(),results,a,aaaa,
    ip:keepIp,ipError:ip?ipError:(keepIp?'':ipError),regions,
    source:ip?source:(old?.source??source),ipWhen:ip?Date.now():(old?.ipWhen??old?.when)})
  if(ip) vault.set(ipSlot,JSON.stringify({key,when:Date.now(),ip,source}))
  vault.set(slot,record)
  if (vault.get(slot)!==record) throw Error()
  const done = targets.filter(i=>results[i]==='可达').length
  return done+'/'+targets.length+' 首页返回 2xx。'+(ip?'采用 '+source:'IP 查询失败')+' · '+summary
}

// ---- 下载测速（手动触发）：Cloudflare 测速端点，轻测 4MiB / 深测 25MiB ----
// 失败保留历史不覆盖；历史最多 10 条。
const speedSlot = 'surge.radar.download.v2'
export type SpeedRecord = {when:number,mbps:number,bytes:number,deep:boolean}
export function speedHistory(): SpeedRecord[] {
  try { const v=JSON.parse(vault.get(speedSlot)||'[]'); return Array.isArray(v)?v:[] } catch { return [] }
}
export async function downloadTest(deep=false): Promise<string> {
  const bytes = deep ? 25*1024*1024 : 4*1024*1024
  const t0 = Date.now()
  try {
    const r = await request('https://speed.cloudflare.com/__down?bytes='+bytes,
      {credentials:'omit',redirect:'error',headers:{'Cache-Control':'no-cache'},
       signal:AbortSignal.timeout(deep?60000:30000)})
    if (r.status<200||r.status>=300) return '下载测速失败（'+r.status+'），已保留历史'
    const buf = await r.arrayBuffer()
    const secs = Math.max(0.05,(Date.now()-t0)/1000)
    const mbps = buf.byteLength*8/secs/1e6
    const rec: SpeedRecord = {when:Date.now(),mbps:Math.round(mbps*10)/10,bytes:buf.byteLength,deep}
    vault.set(speedSlot, JSON.stringify([rec,...speedHistory()].slice(0,10)))
    return (deep?'深测 ':'轻测 ')+rec.mbps+' Mbps（'+(buf.byteLength/1048576).toFixed(1)+' MiB / '+secs.toFixed(1)+'s）'
  } catch (e) {
    return '下载测速失败（'+(e instanceof Error&&/timeout|abort/i.test(e.name)?'超时':'连接失败')+'），已保留历史'
  }
}
