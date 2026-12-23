import { fetch as request } from 'scripting'
import { read, resolve, regionCode } from './client'

// Egern radar (lylywayr / ErrBin) weights, using only one provider's flags.
export function classify(v:any) {
  const clean=(s:unknown)=>typeof s==='string' && /^[\p{L}\p{N} .,&()'-]{1,100}$/u.test(s)
    && !/\d+\.\d+\.\d+\.\d+/.test(s) ? s.trim() : ''
  const code=/^[A-Z]{2}$/.test(v?.location?.country_code) ? v.location.country_code : ''
  if(!code || v.error) return null
  const city=[code,clean(v.location.city)].filter(Boolean).join(' ')
  const isp=clean(v.asn?.org)||clean(v.company?.name)||(Number.isInteger(v.asn?.asn)?'AS'+v.asn.asn:'未知')
  const type=String(v.company?.type || v.asn?.type || '').toLowerCase()
  const dc=v.is_datacenter===true || type==='hosting'
  const kind=dc?'商业机房':v.is_mobile?'移动网络':type==='education'?'教育网络':
    type==='business'?'企业网络':type==='isp'?'运营商':'未知'
  const number=String(v.asn?.asn??'').match(/^(?:AS)?(\d{1,10})$/i)?.[1]??isp.match(/^AS(\d+)\b/i)?.[1]
  const base={city,isp,kind,code,asn:number?'AS'+number:undefined}
  if (!['is_tor','is_abuser','is_proxy','is_vpn','is_datacenter'].every(k=>typeof v[k]==='boolean'))
    return {...base,score:null,risk:'未知'}
  const n=Number(v.is_proxy)+Number(v.is_vpn)
  let score=dc?78:kind==='移动网络'?92:['企业网络','教育网络'].includes(kind)?88:72
  score-= (dc?8:0)+(v.is_tor?55:0)+(v.is_abuser?35:0)+(n===2?30:n===1?16:0)
  if(kind==='移动网络' && !n && !v.is_tor && !v.is_abuser) score+=3
  score=Math.max(0,score)
  const risk=v.is_tor||v.is_abuser||score<45||(n===2&&score<60)?'高风险':
    score<75||dc||n?'中风险':'低风险'
  return {...base,score,risk}
}
const sources = [
  ['ipapi.is','api.ipapi.is','/'],
  ['IPQuery','api.ipquery.io','/?format=json'],
  ['ipwho.is','ipwho.is','/?lang=zh-CN'],
  ['IPinfo','ipinfo.io','/json']
]
function normalize(host:string,v:any) {
  if (!v || v.error || v.success===false) return null
  if(host==='api.ipapi.is') return classify(v)
  if(host==='api.ipquery.io') {
    const f=v.risk
    const base=classify({location:v.location,asn:{org:v.isp?.org||v.isp?.isp,asn:v.isp?.asn},
      is_datacenter:f?.is_datacenter===true,is_mobile:f?.is_mobile===true})
    if(!base) return null
    const risk=f?.risk_score
    if(!Number.isInteger(risk)||risk<0||risk>100) return base
    const score=100-risk
    return {...base,score,risk:score<45?'高风险':score<75?'中风险':'低风险'}
  }
  const who=host==='ipwho.is'
  return classify({location:{country_code:who?v.country_code:v.country,city:v.city},
    asn:{org:who?v.connection?.isp||v.connection?.org:v.org,asn:v.connection?.asn}})
}
export async function ipSample(timeoutMs=5000) {
  let best:ReturnType<typeof classify>=null, quality=-1, host='',source=''
  const notes:string[]=[]
  for(const [name,domain,path] of sources) {
    if(best && best.score!=null && domain!=='api.ipquery.io') break
    try {
      const r=await request('https://'+domain+path,{credentials:'omit',redirect:'error',
        headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(timeoutMs)})
      if(r.status<200||r.status>=300){notes.push(name+' '+r.status);continue}
      const ip=normalize(domain,await r.json())
      if(!ip){notes.push(name+' 无数据');continue}
      // Choose one intact response. Different hosts can leave through different nodes.
      const rank=(ip.score!=null?8:0)+(ip.isp!=='未知'?3:0)+(ip.kind!=='未知'?2:0)+(ip.city!==ip.code?1:0)
      if(rank>quality){best=ip;quality=rank;host=domain;source=name}
      notes.push(name+(ip.score==null?' 无评分':' 已评分'))
      if(rank===14 || (domain==='ipwho.is' && quality>=4)) break
    } catch(e) {
      notes.push(name+(e instanceof Error && /timeout|abort/i.test(e.name)?' 超时':' 失败'))
    }
  }
  return {ip:best,ipError:best?'':'查询失败',host,source,summary:notes.join(' · ')}
}
export async function observed(host:string,since:string) {
  try {
    const r = await read('list_requests',{scope:'recent',limit:200,filter:host})
    const sinceMs = Date.parse(since)
    const counts = new Map<string,number>()
    for (const q of r.requests ?? []) {
      const h = String(q.remoteHost ?? '')
      if (!h.includes(host)) continue
      const t = Date.parse(q.startDate ?? q.completedDate ?? '')
      if (Number.isFinite(sinceMs) && Number.isFinite(t) && t < sinceMs - 5000) continue
      const node = q.policyName
      if (typeof node === 'string' && node) counts.set(node,(counts.get(node)??0)+1)
    }
    if (counts.size === 1) return [...counts.keys()][0]
  } catch {}
  return ''
}
export async function simulated(hosts:string[],rows:any[],flow:string) {
  if(flow!=='rule') return []
  const out = await Promise.all(hosts.map(async host => {
    try {
      const r = await read('match_rule',{target:host,protocol:'HTTPS',url:'https://'+host+'/'})
      const name = r.final ?? r['rule-policy']
      if (typeof name !== 'string' || !name) return ''
      return name==='DIRECT' ? name : resolve(rows,name).node ?? name
    } catch { return '' }
  }))
  return out
}
export function estimate(node:string,sampleNode:string,code?:string) {
  if(!node) return '—'
  if(node==='DIRECT') return '直连'
  if(node===sampleNode && code) return '≈'+code
  const cc=regionCode(node)
  return cc?'≈'+cc:'—'
}
