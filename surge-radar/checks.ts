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
export async function diagnose(progress:(msg:string)=>void) {
  const {key,rows,flow} = await current()
  const results:string[] = [],cc:string[]=[],nodes:string[]=[]
  const start=new Date().toISOString()
  const extra = Promise.all([dnsBoth(),ipSample(),simulated(sites.map(s=>s[1]),rows,flow)] as const)
  for(let i=0;i<sites.length;i+=4) {
    progress('正在检测服务 '+(i+1)+'–'+(i+4)+' / 12')
    results.push(...await Promise.all(sites.slice(i,i+4).map(async(s,j)=>{
      const since=new Date().toISOString()
      const result=await check(s[1],cc,i+j)
      if(!cc[i+j]) nodes[i+j]=await observed(s[1],since)
      return result
    })))
  }
  const [{a,aaaa},{ip,ipError,host,source,summary},routes] = await extra
  const sampleNode=ip?await observed(host,start):''
  const regions=sites.map((_,i)=>cc[i]||estimate(nodes[i]||routes[i],nodes[i]?sampleNode:'',ip?.code))
  if (key !== (await current()).key) return '策略已变化，请重新检测。'
  const record = JSON.stringify({key,when:Date.now(),results,a,aaaa,ip,ipError,regions,source})
  if(ip) vault.set(ipSlot,JSON.stringify({key,when:JSON.parse(record).when,ip,source}))
  vault.set(slot,record)
  if (vault.get(slot)!==record) throw Error()
  return results.filter(x=>x==='可达').length+'/12 首页返回 2xx。'+(ip?'采用 '+source:'IP 查询失败')+' · '+summary
}
