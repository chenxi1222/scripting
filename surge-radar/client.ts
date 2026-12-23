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
    clientInfo:{name:'surge-radar', version:'1.0.0'}}, 8000)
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
export function region(rows: any[], group: string) {
  const {node:name, label} = resolve(rows,group)
  if (!name) return label ?? '—'
  const i = areas.findIndex(([re]) => re.test(name))
  const flags = ['🇭🇰','🇸🇬','🇯🇵','🇺🇸','🇹🇼','🇰🇷','🇬🇧','🇩🇪','🇦🇺','🇨🇳']
  return i < 0 ? '已选择' : flags[i] + ' ' + areas[i][1]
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

// Only the button intent invokes this function. Never benchmark during timeline rendering.
export async function measureSelected() {
  const {node} = resolve(await policies(),'全球手动')
  if (!node) return
  let value = '测速失败'
  try {
    const data = await read('test_policies',{policies:[node],test:'latency'})
    const result = data?.results?.[node] ?? data?.policies?.[node] ?? (Array.isArray(data?.results) ? data.results.find((x:any)=>(x?.name??x?.policy)===node) : undefined) ?? data?.result ?? data
    const raw = result?.latency ?? result?.latencyMs ?? result?.delayMs ?? result?.ms ?? result?.delay ?? result
    const ms = typeof raw === 'number' ? raw :
      Number(/(?:^|[^\d.-])(\d+(?:\.\d+)?)\s*ms\b/i.exec(String(raw))?.[1])
    if (Number.isFinite(ms) && ms > 0) value = Math.max(1, Math.round(ms)) + ' ms'
    else if (/timeout|timed out|超时/i.test(String(raw))) value = '超时'
  } catch (e) {
    if (e instanceof Error && /timeout|abort/i.test(e.name)) value = '超时'
  }
  vault.set(lastTest, JSON.stringify({node,value,when:Date.now()}))
}


