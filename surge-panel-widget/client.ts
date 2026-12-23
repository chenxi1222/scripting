// Surge Panel client.ts — Surge 本机 MCP 接入
// http://127.0.0.1:6171/v1/mcp（需 Surge 配置 http-api + http-api-mcp=true）
// Key 用户在设置页填，只存本机 Keychain，无硬编码凭据。
import { fetch as sFetch } from 'scripting'

const ENDPOINT = 'http://127.0.0.1:6171/v1/mcp'
const KEY_SLOT = 'surge-panel-api-key'

export const hasKey = () => !!loadKey()
function loadKey(): string | null {
  try { return Keychain.get(KEY_SLOT, { synchronizable: false }) } catch { return null }
}
export function saveKey(key: string) {
  const k = key.trim().replace(/^Bearer\s+/i, '')
  if (!k) throw Error('请输入 API Key')
  if (!Keychain.set(KEY_SLOT, k, { synchronizable: false, accessibility: 'first_unlock_this_device' }))
    throw Error('无法保存到本机 Keychain')
}

// MCP 会话：必须先 initialize 拿 Mcp-Session-Id，再发 notifications/initialized，
// 后续请求带会话头，否则 Surge 直接拒绝 tools/call。
let id = 10
let session: { key: string, sid: string | null, protocol: string } | null = null
let handshaking: { key: string, promise: Promise<void> } | null = null

function headerOf(res: any, name: string): string | null {
  try {
    const h = res?.headers
    const v = h?.get?.(name) ?? h?.get?.(name.toLowerCase()) ?? h?.[name] ?? h?.[name.toLowerCase()]
    return typeof v === 'string' && v ? v : null
  } catch { return null }
}
async function post(k: string, method: string, params: any, timeout: number, notify = false) {
  const reqId = notify ? null : ++id
  const headers: Record<string, string> = {
    Authorization: 'Bearer ' + k, 'X-Key': k, 'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': session?.key === k ? session.protocol : '2025-11-25',
  }
  if (session?.key === k && session.sid) headers['Mcp-Session-Id'] = session.sid
  let res: any
  try {
    res = await sFetch(ENDPOINT, {
      method: 'POST', allowInsecureRequest: true, timeout, headers,
      body: JSON.stringify(notify
        ? { jsonrpc: '2.0', method, params }
        : { jsonrpc: '2.0', id: reqId, method, params }),
    })
  } catch { throw Error('连不上 Surge：请确认 Surge 正在运行且 http-api-mcp 已开启') }
  if (res.status === 401) throw Error('API Key 不正确')
  if (res.status === 403) throw Error('MCP 未开启或订阅不支持（403）')
  const sid = headerOf(res, 'Mcp-Session-Id')
  if (sid && session?.key === k) session.sid = sid
  return { res, reqId, sid }
}
async function parseRpc(res: any, reqId: number | null): Promise<any> {
  const body = await res.text()
  let v: any
  try { v = JSON.parse(body) } catch {
    const events = body.split(/\r?\n/).filter((l: string) => l.startsWith('data:'))
      .map((l: string) => { try { return JSON.parse(l.slice(5)) } catch { return null } })
    v = events.find((x: any) => x?.id === reqId)
  }
  return v
}
async function handshake(k: string, timeout: number) {
  session = { key: k, sid: null, protocol: '2025-11-25' }
  const { res, reqId, sid } = await post(k, 'initialize', {
    protocolVersion: '2025-11-25', capabilities: {},
    clientInfo: { name: 'surge-panel', version: '1.0.0' },
  }, timeout)
  if (res.status < 200 || res.status >= 300) { session = null; throw Error('MCP 握手失败（HTTP ' + res.status + '）') }
  const v = await parseRpc(res, reqId)
  if (!v?.result?.protocolVersion) { session = null; throw Error('MCP 握手失败：' + (v?.error?.message ?? '无有效响应')) }
  session.protocol = v.result.protocolVersion
  if (sid) session.sid = sid
  const n = await post(k, 'notifications/initialized', {}, timeout, true)
  if (![200, 202, 204].includes(n.res.status)) { session = null; throw Error('MCP 握手失败（initialized HTTP ' + n.res.status + '）') }
}
function ensureSession(k: string, timeout: number): Promise<void> {
  if (session?.key === k) return Promise.resolve()
  if (handshaking?.key === k) return handshaking.promise
  const promise = handshake(k, timeout).finally(() => { if (handshaking?.promise === promise) handshaking = null })
  handshaking = { key: k, promise }
  return promise
}
const sessionGone = (status: number, v: any) =>
  status === 400 || status === 404 ||
  /session|initialize/i.test(String(v?.error?.message ?? ''))

export async function mcp(tool: string, args: any = {}, key?: string, timeout = 12): Promise<any> {
  const k = key ?? loadKey()
  if (!k) throw Error('请先设置 Surge API Key')
  for (let attempt = 0; ; attempt++) {
    await ensureSession(k, timeout)
    const { res, reqId } = await post(k, 'tools/call', { name: tool, arguments: args }, timeout)
    const v = res.status >= 200 && res.status < 300 ? await parseRpc(res, reqId) : null
    if (attempt === 0 && sessionGone(res.status, v)) { session = null; continue }
    if (res.status < 200 || res.status >= 300) throw Error('Surge MCP HTTP ' + res.status)
    if (!v || v.error) throw Error('MCP 请求失败：' + (v?.error?.message ?? '无有效响应'))
    let r = v.result?.structuredContent
    if (!r) {
      const t = v.result?.content?.find((x: any) => x.type === 'text')?.text
      try { r = JSON.parse(t) } catch { r = t ? { message: t } : null }
    }
    if (v.result?.isError || r?.error) throw Error('Surge 工具失败')
    if (r == null) throw Error('MCP 无有效结果')
    return r
  }
}

// 策略组选择：list_policy_groups -> { 组名: 当前选中 }
export async function selections(): Promise<Record<string, string>> {
  const g = await mcp('list_policy_groups')
  const sel: Record<string, string> = {}
  for (const grp of g.groups ?? []) if (grp.name) sel[grp.name] = grp.selected ?? '—'
  return sel
}
// 容忍粗体装饰字符找组（如 𝐏𝐑𝐎𝐗𝐘 / 𝐎𝐩𝐞𝐧𝐀𝐈）
export function findSel(sel: Record<string, string>, want: string): string | undefined {
  const norm = (n: string) => n.replace(/[^a-zA-Z\u4e00-\u9fff+]/g, '').toLowerCase()
  const k = Object.keys(sel).find(x => norm(x) === norm(want))
  return k ? sel[k] : undefined
}
// 沿组链解析到最终节点
export function resolveExit(sel: Record<string, string>): string {
  let cur = findSel(sel, 'PROXY') ?? Object.values(sel)[0]
  const seen = new Set<string>()
  while (cur && sel[cur] && !seen.has(cur)) { seen.add(cur); cur = sel[cur] }
  return cur ?? '—'
}
// 延迟：test_policies（返回格式未真机确认，兼容多种形态）
export async function latency(node: string): Promise<string> {
  const r = await mcp('test_policies', { policies: [node], test: 'latency' }, undefined, 20)
  const raw = r?.results?.[node] ?? r?.policies?.[node]
    ?? (Array.isArray(r?.results) ? r.results.find((x: any) => (x?.name ?? x?.policy) === node) : undefined)
    ?? r?.result ?? r
  const v = raw?.latency ?? raw?.latencyMs ?? raw?.delayMs ?? raw?.ms ?? raw?.delay ?? raw
  const ms = typeof v === 'number' ? v : Number(/(\d+(?:\.\d+)?)\s*ms/i.exec(String(v))?.[1])
  return Number.isFinite(ms) && ms > 0 ? `${Math.round(ms)} ms` : '—'
}
