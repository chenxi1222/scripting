import * as S from 'scripting'

export const vault = (globalThis as any).Keychain ?? (S as any).Keychain
const slot = 'surge.radar.local.v1'
const endpoint = 'http://127.0.0.1:6171/v1/mcp'
export function hasKey() {
  try { return Boolean(vault?.get(slot)) } catch { return false }
}
export function saveToken(token: string) {
  vault.set(slot, token)
  if (vault.get(slot) !== token) throw Error('钥匙串不可用')
}
type Tool = 'get_status' | 'list_policy_groups' | 'test_policies' | 'dns_lookup' | 'match_rule' | 'list_requests' | 'dump_runtime_data'
// MCP 会话：先 initialize 拿 Mcp-Session-Id，再 notifications/initialized，后续带会话头。
// 错误码：检查端口=连不上，检查授权=Key 错，检查权限=403，握手失败=initialize 失败。
let id = 0
let session: {key:string, sid:string|null, protocol:string} | null = null
let handshaking: {key:string, promise:Promise<void>} | null = null
function headerOf(res:any, name:string): string | null {
  try {
    const h = res?.headers
    const v = h?.get?.(name) ?? h?.get?.(name.toLowerCase()) ?? h?.[name] ?? h?.[name.toLowerCase()]
    return typeof v === 'string' && v ? v : null
  } catch { return null }
}
async function post(key:string, method:string, params:any, timeout:number, notify=false) {
  const requestId = notify ? null : ++id
  const request = (S as any).fetch ?? globalThis.fetch
  const headers: Record<string,string> = {Authorization:'Bearer '+key, 'X-Key':key,
    'Content-Type':'application/json', Accept:'application/json, text/event-stream',
    'MCP-Protocol-Version': session?.key===key ? session.protocol : '2025-11-25'}
  if (session?.key===key && session.sid) headers['Mcp-Session-Id'] = session.sid
  let res:any
  try {
    res = await request(endpoint, {method:'POST', allowInsecureRequest:true, redirect:'error',
      signal:(globalThis as any).AbortSignal?.timeout?.(timeout), headers,
      body:JSON.stringify(notify ? {jsonrpc:'2.0', method, params}
        : {jsonrpc:'2.0', id:requestId, method, params})})
  } catch { throw Error('检查端口') }
  if (res.status === 401) throw Error('检查授权')
  if (res.status === 403) throw Error('检查权限')
  const sid = headerOf(res, 'Mcp-Session-Id')
  if (sid && session?.key===key) session.sid = sid
  return {res, requestId, sid}
}
async function parseRpc(res:any, requestId:number|null): Promise<any> {
  const raw: string = await res.text()
  const frames = /^data:/m.test(raw) ? raw.split(/\r?\n\r?\n/).map((block:string) =>
    block.split(/\r?\n/).filter((x:string) => x.startsWith('data:')).map((x:string) => x.slice(5)).join('\n')) : [raw]
  for (const frame of frames) {
    if (!frame.trim() || frame.trim() === '[DONE]') continue
    try { const obj = JSON.parse(frame); if (obj.id === requestId) return obj } catch {}
  }
  return null
}
async function handshake(key:string) {
  session = {key, sid:null, protocol:'2025-11-25'}
  const {res, requestId, sid} = await post(key, 'initialize', {
    protocolVersion:'2025-11-25', capabilities:{},
    clientInfo:{name:'surge-radar', version:'3.0.0'}}, 8000)
  if (!res.ok) { session = null; throw Error('握手失败') }
  const v = await parseRpc(res, requestId)
  if (!v?.result?.protocolVersion) { session = null; throw Error('握手失败') }
  session.protocol = v.result.protocolVersion
  if (sid) session.sid = sid
  const n = await post(key, 'notifications/initialized', {}, 8000, true)
  if (![200,202,204].includes(n.res.status)) { session = null; throw Error('握手失败') }
}
function ensureSession(key:string): Promise<void> {
  if (session?.key===key) return Promise.resolve()
  if (handshaking?.key===key) return handshaking.promise
  const promise = handshake(key).finally(() => { if (handshaking?.promise===promise) handshaking = null })
  handshaking = {key, promise}
  return promise
}
const sessionGone = (status:number, v:any) =>
  status===400 || status===404 || /session|initialize/i.test(String(v?.error?.message ?? ''))
export async function read(tool: Tool, args: object = {}, token?: string) {
  const key = token ?? vault?.get(slot)
  if (!key) throw Error('先运行设置')
  const timeout = tool === 'test_policies' ? 20000 : 8000
  for (let attempt=0; ; attempt++) {
    await ensureSession(key)
    const {res, requestId} = await post(key, 'tools/call', {name:tool, arguments:args}, timeout)
    const obj = res.ok ? await parseRpc(res, requestId) : null
    if (attempt===0 && sessionGone(res.status, obj)) { session = null; continue }
    if (!res.ok) throw Error('检查端口')
    if (!obj) throw Error('无响应')
    const result = obj.result
    if (!result || result.isError) throw Error('检查权限')
    return result.structuredContent ?? JSON.parse(result.content[0].text)
  }
}

export async function policies() {
  const data = await read('list_policy_groups')
  const groups = data?.groups
  if (!Array.isArray(groups)) throw Error()
  return groups.map((g:any) => ({name:g.name, selected:g.selected, options:g.options}))
}
// Surge 根策略组：优先 PROXY（容忍粗体等装饰字符），否则第一个组
export function rootGroup(rows:any[]) {
  const norm = (n:string) => n.replace(/[^a-zA-Z\u4e00-\u9fff]/g,'').toUpperCase()
  return rows.find(x => norm(x.name) === 'PROXY')?.name ?? rows[0]?.name ?? 'PROXY'
}
export function findGroup(rows:any[], want:string) {
  const norm = (n:string) => n.replace(/[^a-zA-Z\u4e00-\u9fff]/g,'').toLowerCase()
  return rows.find(x => norm(x.name) === norm(want))?.name
}

// 只显示地区。未知名称不回显，避免泄露节点或订阅信息。
const areas: [RegExp,string][] = [
  [/🇭🇰|香港|Hong Kong|\bHK\d*\b/i,'香港'], [/🇸🇬|新加坡|狮城|Singapore|\bSG\d*\b/i,'新加坡'],
  [/🇯🇵|日本|东京|大阪|Japan|Tokyo|\bJP\d*\b/i,'日本'], [/🇺🇸|美国|洛杉矶|United States|\bUSA?\d*\b/i,'美国'],
  [/🇹🇼|台湾|台灣|Taiwan|\bTW\d*\b/i,'台湾'], [/🇰🇷|韩国|首尔|Korea|\bKR\d*\b/i,'韩国'],
  [/🇬🇧|英国|伦敦|London|\b(UK|GB)\d*\b/i,'英国'], [/🇩🇪|德国|Germany|\bDE\d*\b/i,'德国'],
  [/🇦🇺|澳大利亚|澳洲|Australia|\bAU\d*\b/i,'澳洲'], [/🇨🇳|中国|\bCN\d*\b/i,'中国']
]
export function regionCode(node:string) {
  const flags = Array.from(node.match(/[🇦-🇿]{2}/u)?.[0] ?? '')
  if (flags.length===2) return flags.map(f=>String.fromCharCode(f.codePointAt(0)!-127397)).join('')
  return ['HK','SG','JP','US','TW','KR','GB','DE','AU','CN'][areas.findIndex(([re])=>re.test(node))]
}
export function resolve(rows: any[], group: string): { node?: string, label?: string } {
  const groups = new Map(rows.map(x => [x.name, x.selected]))
  let name = rows.find(x => x.name === group)?.name ??
    rows.find(x => x.name.replace(/[^a-zA-Z\u4e00-\u9fff]/g,'') === group)?.name
  if (!name) return {label:'未找到'}
  const seen = new Set()
  while (groups.has(name)) {
    if (seen.has(name)) return {label:'循环引用'}
    seen.add(name)
    name = groups.get(name)
    if (typeof name !== 'string' || !name.trim()) return {label:'未选择'}
  }
  if (name === 'DIRECT') return {label:'直连'}
  if (/^REJECT/.test(name)) return {label:'拒绝'}
  if (['PROXY','—','FINAL','DEFAULT'].includes(name)) return {label:'未选择'}
  return {node:name}
}
export function nodeRegion(name: string) {
  if (name === 'DIRECT') return '直连'
  const i = areas.findIndex(([re]) => re.test(name))
  const flags = ['🇭🇰','🇸🇬','🇯🇵','🇺🇸','🇹🇼','🇰🇷','🇬🇧','🇩🇪','🇦🇺','🇨🇳']
  return i < 0 ? '其他节点' : flags[i] + ' ' + areas[i][1]
}
export function region(rows: any[], group: string) {
  const {node:name, label} = resolve(rows,group)
  if (!name) return label ?? '—'
  const r = nodeRegion(name)
  return r === '其他节点' ? '已选择' : r
}

const lastTest = 'surge.radar.manualLatency.v1'
export function testTime(rows:any[] | null) {
  if (!rows) return ''
  try {
    const saved = JSON.parse(vault.get(lastTest) || 'null')
    if (!saved?.when || saved.node !== resolve(rows,rootGroup(rows)).node) return ''
    const t = new Date(saved.when)
    const clock = [t.getHours(), t.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':')
    return t.toDateString()===new Date().toDateString() ? clock : (t.getMonth()+1)+'/'+t.getDate()+' '+clock
  } catch {return ''}
}
export function latency(rows: any[] | null): string {
  if (!rows) return '—'
  const {node,label} = resolve(rows,rootGroup(rows))
  if (!node) return label ?? '—'
  try {
    const saved = JSON.parse(vault.get(lastTest) || 'null')
    if (saved?.node === node) return saved.value
  } catch {}
  return '点刷新'
}

// ---- 偏好（测速组 / 协同补测 / 默认布局）----
export type Prefs = { speedGroup: string, autoFill: boolean, layout: string }
const prefsSlot = 'surge.radar.prefs.v2'
export function prefs(): Prefs {
  try {
    const v = JSON.parse(vault.get(prefsSlot) || 'null')
    return { speedGroup: typeof v?.speedGroup === 'string' ? v.speedGroup : '',
      autoFill: v?.autoFill !== false, layout: typeof v?.layout === 'string' ? v.layout : 'map' }
  } catch { return { speedGroup: '', autoFill: true, layout: 'map' } }
}
export function savePrefs(p: Prefs) { vault.set(prefsSlot, JSON.stringify(p)) }

// test_policies 返回格式未真机确认，兼容 results 字典/数组与多种延迟字段。
export function parseLatency(data:any, node:string): string {
  const result = data?.results?.[node] ?? data?.policies?.[node] ??
    (Array.isArray(data?.results) ? data.results.find((x:any)=>(x?.name??x?.policy)===node) : undefined) ??
    data?.result ?? data
  const raw = result?.latency ?? result?.latencyMs ?? result?.delayMs ?? result?.ms ?? result?.delay ?? result
  const ms = typeof raw === 'number' ? raw :
    Number(/(?:^|[^\d.-])(\d+(?:\.\d+)?)\s*ms\b/i.exec(String(raw))?.[1])
  if (Number.isFinite(ms) && ms > 0) return Math.max(1, Math.round(ms)) + ' ms'
  if (/timeout|timed out|超时/i.test(String(raw))) return '超时'
  return '测速失败'
}
async function testNodes(nodes:string[]): Promise<Record<string,string>> {
  const out: Record<string,string> = {}
  if (!nodes.length) return out
  try {
    const data = await read('test_policies',{policies:nodes,test:'latency'})
    for (const n of nodes) out[n] = parseLatency(data,n)
  } catch (e) {
    const v = e instanceof Error && /timeout|abort/i.test(e.name) ? '超时' : '测速失败'
    for (const n of nodes) out[n] = v
  }
  return out
}
// 测速组：测组内全部可选节点（上限 20，防一次打太多）；组名为空/不存在测根组。
export async function measureGroup(group:string): Promise<{node:string,value:string,selected:boolean}[]> {
  const rows = await policies()
  const name = group && rows.some((r:any)=>r.name===group) ? group : rootGroup(rows)
  const row = rows.find((r:any)=>r.name===name)
  const options: string[] = Array.isArray(row?.options) ? row.options.slice(0,20) : []
  const nodes = options.length ? options : [resolve(rows,name).node].filter(Boolean) as string[]
  const values = await testNodes(nodes)
  return nodes.map(n => ({node:n, value:values[n] ?? '测速失败', selected: row?.selected===n}))
}
// Only the button intent invokes this function. Never benchmark during timeline rendering.
export async function measureSelected() {
  const rows = await policies()
  const group = prefs().speedGroup
  const {node} = resolve(rows, group && rows.some((r:any)=>r.name===group) ? group : rootGroup(rows))
  if (!node) return
  const value = (await testNodes([node]))[node] ?? '测速失败'
  vault.set(lastTest, JSON.stringify({node,value,when:Date.now()}))
}

// 节点流量排行（近似口径）：list_requests 近期请求按 policyName 归因计数，
// 字节字段有则累加；另附 dump_runtime_data traffic 的 connector 总量作对账参考。
// Surge 无节点级精确字节接口，此排行不等于节点真实流量。
export async function trafficRanking(): Promise<{rows:{node:string,count:number,bytes:number,inBytes:number,outBytes:number}[],
  totalIn:number,totalOut:number,note:string}> {
  const [req, traffic] = await Promise.all([
    read('list_requests',{scope:'recent',limit:500}).catch(()=>null),
    read('dump_runtime_data',{type:'traffic'}).catch(()=>null)])
  const map = new Map<string,{node:string,count:number,bytes:number,inBytes:number,outBytes:number}>()
  const sum=(q:any,keys:string[])=>keys.reduce((s,k)=>s+(typeof q?.[k]==='number'&&Number.isFinite(q[k])?q[k]:0),0)
  for (const q of req?.requests ?? []) {
    const node = typeof q?.policyName === 'string' && q.policyName ? q.policyName : '未知'
    const inBytes = sum(q,['downloadBytes','bytesIn','inBytes','receivedBytes'])
    const outBytes = sum(q,['uploadBytes','bytesOut','outBytes','sentBytes'])
    const row = map.get(node) ?? {node,count:0,bytes:0,inBytes:0,outBytes:0}
    row.count++; row.bytes += inBytes+outBytes; row.inBytes += inBytes; row.outBytes += outBytes
    map.set(node,row)
  }
  let totalIn = 0, totalOut = 0
  const conn = traffic?.connector
  if (conn && typeof conn === 'object')
    for (const v of Object.values<any>(conn)) { totalIn += v?.in ?? 0; totalOut += v?.out ?? 0 }
  const rows = [...map.values()].sort((a,b)=>b.bytes-a.bytes || b.count-a.count).slice(0,8)
  return {rows,totalIn,totalOut,
    note:'近似口径：近期请求按节点归因'+(rows.some(r=>r.bytes>0)?'（含请求字节字段）':'（无字节字段，按请求数排）')+'，非节点精确对账'}
}

// 刷新诊断：记录最近一次组件渲染时间/尺寸/结果，应用内概览页查看。
const diagSlot = 'surge.radar.refreshdiag.v2'
export function recordRefresh(family:string, ok:boolean, detail='') {
  try { vault.set(diagSlot, JSON.stringify({when:Date.now(),family,ok,detail})) } catch {}
}
export function refreshDiag(): {when:number,family:string,ok:boolean,detail:string} | null {
  try { return JSON.parse(vault.get(diagSlot) || 'null') } catch { return null }
}

// 流量采样：connector 累计总量定时落盘（钥匙串），今日/近24h 用差值算，
// 采样不足时返回 null 显示待核，不编造。计数回退（Surge 重启）时以当前值为准。
const sampleSlot = 'surge.radar.traffic.samples.v1'
type Sample = {when:number,totalIn:number,totalOut:number}
export function recordTrafficSample(totalIn:number,totalOut:number){
  try{
    if(!Number.isFinite(totalIn)||!Number.isFinite(totalOut)) return
    const list:Sample[] = JSON.parse(vault.get(sampleSlot)||'[]')
    const last=list[list.length-1]
    if(last && Date.now()-last.when<5*60000 && last.totalIn<=totalIn && last.totalOut<=totalOut) return
    list.push({when:Date.now(),totalIn,totalOut})
    vault.set(sampleSlot,JSON.stringify(list.filter(s=>Date.now()-s.when<8*86400000).slice(-400)))
  }catch{}
}
export function trafficRange(range:'tunnel'|'today'|'24h',totalIn:number,totalOut:number):
  {inBytes:number,outBytes:number,since:number}|null{
  if(range==='tunnel') return {inBytes:totalIn,outBytes:totalOut,since:0}
  try{
    const list:Sample[] = JSON.parse(vault.get(sampleSlot)||'[]')
    const day=new Date(); day.setHours(0,0,0,0)
    const from=range==='today'?day.getTime():Date.now()-86400000
    const base=[...list].reverse().find(s=>s.when<=from) ?? list.find(s=>s.when>=from)
    if(!base || Date.now()-base.when<60000) return null
    return {inBytes:Math.max(0,totalIn-base.totalIn),outBytes:Math.max(0,totalOut-base.totalOut),since:base.when}
  }catch{return null}
}
