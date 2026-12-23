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

let id = 10
export async function mcp(tool: string, args: any = {}, key?: string, timeout = 12): Promise<any> {
  const k = key ?? loadKey()
  if (!k) throw Error('请先设置 Surge API Key')
  const reqId = ++id
  let res: any
  try {
    res = await sFetch(ENDPOINT, {
      method: 'POST', allowInsecureRequest: true, timeout,
      headers: { Authorization: 'Bearer ' + k, 'X-Key': k, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: reqId, method: 'tools/call', params: { name: tool, arguments: args } }),
    })
  } catch { throw Error('无法连接本机 Surge') }
  if (res.status === 401) throw Error('API Key 不正确')
  if (res.status === 403) throw Error('MCP 未开启或订阅不支持（403）')
  if (res.status < 200 || res.status >= 300) throw Error('Surge MCP HTTP ' + res.status)
  const body = await res.text()
  let v: any
  try { v = JSON.parse(body) } catch {
    const events = body.split(/\r?\n/).filter((l: string) => l.startsWith('data:')).map((l: string) => { try { return JSON.parse(l.slice(5)) } catch { return null } })
    v = events.find((x: any) => x?.id === reqId)
  }
  if (!v || v.error) throw Error('MCP 请求失败')
  let r = v.result?.structuredContent
  if (!r) {
    const t = v.result?.content?.find((x: any) => x.type === 'text')?.text
    try { r = JSON.parse(t) } catch { r = t ? { message: t } : null }
  }
  if (v.result?.isError || r?.error) throw Error('Surge 工具失败')
  if (r == null) throw Error('MCP 无有效结果')
  return r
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
