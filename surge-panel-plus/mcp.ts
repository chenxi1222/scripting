// Surge iOS local loopback MCP client (http://127.0.0.1:6171/v1/mcp).
// Surge requires an initialize handshake: take Mcp-Session-Id, send
// notifications/initialized, then carry the session header on every call.
// Authentication stays on 127.0.0.1 and keys remain strictly in Keychain.
import { fetch } from "scripting"
import { getApiSecret, getApiUrl } from "./settings"

type Input = { type?: string; enum?: (string | number)[]; items?: { type?: string } }
type Tool = { name: string; inputSchema?: { properties?: Record<string, Input>; required?: string[] } }
export type Tools = { time: number; listed: boolean; list: Tool[] }
type Args = Record<string, string | number | boolean | string[]>
type Action = { name: string; args: Args }

export type Capabilities = {
  listed: boolean
  status: boolean
  policies: boolean
  policyDetail: boolean
  stats: boolean
  policyStats: boolean
  memory: boolean
  domains: boolean
  benchmark: boolean
  select: boolean
  mode: boolean
}

const TOOLS_KEY = "surgeplus.tools.2"
let serial = 10
let session: { key: string; sid: string | null; protocol: string } | null = null
let handshaking: { key: string; promise: Promise<void> } | null = null

export const forgetTools = () => {
  Storage.remove(TOOLS_KEY)
  session = null
}

export function decode(text: string, id: number): any {
  const raw = text.trim()
  const packets = raw.startsWith("{")
    ? [raw]
    : raw.split(/\r?\n\r?\n/).map((frame) =>
        frame
          .split(/\r?\n/)
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trim())
          .join("\n"),
      )
  for (const packet of packets) {
    let value: any
    try {
      value = JSON.parse(packet)
    } catch {
      continue
    }
    if (value && String(value.id) === String(id) && (value.result || value.error)) return value
  }
  throw new Error("未收到有效的 MCP 回复，请核对 Surge http-api 设置")
}

function failure(tool: string, message: string): Error {
  if (/unauthori[sz]ed|authentication|invalid.token|鉴权/i.test(message)) {
    return new Error("MCP 密钥鉴权失败，请检查设置")
  }
  if (/denied|permission|forbidden|disabled|权限/i.test(message)) {
    return new Error(`Surge 未授权 ${tool}`)
  }
  if (/not found|unknown tool|not supported/i.test(message)) {
    return new Error(`当前 Surge 版本未提供 ${tool}`)
  }
  return new Error(`Surge 调用失败 · ${tool}`)
}

function headerOf(res: any, name: string): string | null {
  try {
    const h = res?.headers
    const v = h?.get?.(name) ?? h?.get?.(name.toLowerCase()) ?? h?.[name] ?? h?.[name.toLowerCase()]
    return typeof v === "string" && v ? v : null
  } catch {
    return null
  }
}

async function post(method: string, params: any, timeout: number, notify = false) {
  const id = notify ? null : ++serial
  const token = getApiSecret()
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": session?.key === token ? session.protocol : "2025-11-25",
    ...(token ? { Authorization: `Bearer ${token}`, "X-Key": token } : {}),
  }
  if (session?.key === token && session.sid) headers["Mcp-Session-Id"] = session.sid
  let res: any
  try {
    res = await fetch(getApiUrl(), {
      method: "POST",
      timeout,
      allowInsecureRequest: true,
      handleRedirect: async () => null,
      headers,
      body: JSON.stringify(notify ? { jsonrpc: "2.0", method, params } : { jsonrpc: "2.0", id, method, params }),
    })
  } catch {
    throw new Error("无法连接本机 Surge，请检查 http-api 与 http-api-mcp 开关")
  }
  if (res.status === 401) throw new Error("MCP 鉴权失败，请检查密钥")
  if (res.status === 403) throw new Error("MCP 未开启或订阅不支持（403）")
  const sid = headerOf(res, "Mcp-Session-Id")
  if (sid && session?.key === token) session.sid = sid
  return { res, id, sid }
}

async function handshake(timeout: number) {
  const token = getApiSecret()
  session = { key: token, sid: null, protocol: "2025-11-25" }
  const { res, id, sid } = await post(
    "initialize",
    { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "surge-panel-plus", version: "1.0.2" } },
    timeout,
  )
  if (!res.ok) {
    session = null
    throw new Error(`MCP 握手失败（HTTP ${res.status}）`)
  }
  const packet = decode(await res.text(), id ?? 0)
  if (!packet.result?.protocolVersion) {
    session = null
    throw new Error("MCP 握手失败：无有效响应")
  }
  session.protocol = packet.result.protocolVersion
  if (sid) session.sid = sid
  const n = await post("notifications/initialized", {}, timeout, true)
  if (![200, 202, 204].includes(n.res.status)) {
    session = null
    throw new Error(`MCP 握手失败（initialized HTTP ${n.res.status}）`)
  }
}

function ensureSession(timeout: number): Promise<void> {
  const token = getApiSecret()
  if (session?.key === token) return Promise.resolve()
  if (handshaking?.key === token) return handshaking.promise
  const promise = handshake(timeout).finally(() => {
    if (handshaking?.promise === promise) handshaking = null
  })
  handshaking = { key: token, promise }
  return promise
}

async function rpc(method: string, params: any, timeout: number): Promise<any> {
  const name = params.name || "tools/list"
  for (let attempt = 0; ; attempt++) {
    await ensureSession(timeout)
    const { res, id } = await post(method, params, timeout)
    const raw = res.ok ? await res.text() : ""
    let packet: any = null
    if (raw) {
      try {
        packet = decode(raw, id ?? 0)
      } catch {
        packet = null
      }
    }
    const sessionGone =
      res.status === 400 || res.status === 404 || /session|initialize/i.test(String(packet?.error?.message ?? ""))
    if (attempt === 0 && sessionGone) {
      session = null
      continue
    }
    if (!res.ok) throw new Error(`Surge MCP HTTP ${res.status}`)
    if (!packet) throw new Error("未收到有效的 MCP 回复，请核对 Surge http-api 设置")
    if (packet.error || packet.result?.isError) throw failure(name, JSON.stringify(packet.error || packet.result?.content))
    return packet.result
  }
}

export async function mcp(name: string, args: Args = {}, timeout = 8): Promise<any> {
  const result = await rpc("tools/call", { name, arguments: args }, timeout)
  let value = result.structuredContent
  if (!value) {
    const text = result.content?.find((c: any) => c.type === "text" || c.text)?.text || ""
    try {
      value = JSON.parse(text)
    } catch {
      if (/failed|error|disabled|denied|失败|权限/i.test(text)) throw failure(name, text)
      value = { text }
    }
  }
  // A test result may carry ok/success false for a timed-out node; that is data, not a call failure.
  if (value?.error || ((value?.success === false || value?.ok === false) && !value?.results && !value?.policies))
    throw failure(name, JSON.stringify(value))
  return value
}

const SURGE_TOOLS = new Set([
  "get_status",
  "get_environment",
  "list_policy_groups",
  "list_policies",
  "get_policy_detail",
  "dump_runtime_data",
  "list_requests",
  "test_policies",
  "select_group_policy",
  "set_outbound_mode",
])

export async function discover(force = false): Promise<Tools> {
  const cached = Storage.get<Tools>(TOOLS_KEY)
  if (!force && cached && Date.now() - cached.time < 600_000) return cached
  const list: Tool[] = []
  let cursor = ""
  try {
    for (let page = 0; page < 8; page++) {
      const r = await rpc("tools/list", cursor ? { cursor } : {}, 6)
      if (!Array.isArray(r.tools)) throw new Error("缺少工具列表")
      for (const tool of r.tools) {
        if (!SURGE_TOOLS.has(tool.name)) continue
        const fields: Record<string, Input> = {}
        for (const [k, v] of Object.entries(tool.inputSchema?.properties || {})) {
          const spec = v as Input
          fields[k] = { type: spec.type, enum: spec.enum, items: spec.items }
        }
        list.push({ name: tool.name, inputSchema: { properties: fields, required: tool.inputSchema?.required || [] } })
      }
      if (!r.nextCursor || cursor === r.nextCursor) break
      cursor = r.nextCursor
    }
    const result: Tools = { time: Date.now(), listed: true, list }
    Storage.set(TOOLS_KEY, result)
    return result
  } catch {
    return { time: Date.now(), listed: false, list: [] }
  }
}

function match(tools: Tools, allowed: string[], fields: string[][], values: string[]): Action | undefined {
  for (const tool of tools.list) {
    if (!allowed.includes(tool.name)) continue
    const props = tool.inputSchema?.properties ?? {}
    const args: Args = {}
    for (let i = 0; i < fields.length; i++) {
      const field = fields[i].find((k) => k in props && (!props[k].type || props[k].type === "string") && !(k in args))
      if (field) args[field] = values[i]
    }
    if (Object.keys(args).length === fields.length && tool.inputSchema?.required?.every((k) => k in args)) return { name: tool.name, args }
  }
}

const GROUP_FIELDS = ["group", "groupName", "policyGroup", "policyGroupName", "name"]

export function details(tools: Tools, group: string): Action | undefined {
  return match(tools, ["get_policy_detail"], [[...GROUP_FIELDS, "policy"]], [group])
}

export function selection(tools: Tools, group: string, node: string): Action | undefined {
  return match(
    tools,
    ["select_group_policy"],
    [
      [...GROUP_FIELDS],
      ["policy", "policyName", "node", "nodeName", "member", "selected", "target", "name"],
    ],
    [group, node],
  )
}

export function modeArgument(tools: Tools, mode: number): Action | undefined {
  if (![0, 1, 2].includes(mode)) return
  const names = [["direct"], ["rule"], ["proxy", "global"]][mode]
  for (const tool of tools.list) {
    if (tool.name !== "set_outbound_mode") continue
    const props = tool.inputSchema?.properties ?? {}
    const k = ["mode", "outboundMode", "runningMode"].find((x) => x in props)
    if (!k || !tool.inputSchema?.required?.every((x) => x === k)) continue
    const spec = props[k]
    const val = spec.enum?.find((v) => typeof v === "string" && names.includes(v.toLowerCase()))
    if (val !== undefined) return { name: tool.name, args: { [k]: val } }
    if (spec.type === "string" && !spec.enum) return { name: tool.name, args: { [k]: names[0] } }
  }
  if (!tools.listed) return { name: "set_outbound_mode", args: { mode: names[0] } }
}

export function hasTool(tools: Tools, name: string): boolean {
  return !tools.listed || tools.list.some((t) => t.name === name)
}

export function inspectCapabilities(tools: Tools, modeKnown: boolean): Capabilities {
  return {
    listed: tools.listed,
    status: true,
    policies: hasTool(tools, "list_policy_groups"),
    policyDetail: !tools.listed || Boolean(details(tools, "")),
    stats: hasTool(tools, "dump_runtime_data"),
    policyStats: false,
    memory: hasTool(tools, "dump_runtime_data"),
    domains: hasTool(tools, "list_requests"),
    benchmark: hasTool(tools, "test_policies"),
    select: !tools.listed || Boolean(selection(tools, "", "")),
    // set_outbound_mode exists in Surge 6.1.1 (enum rule/direct/proxy,
    // verified 2026-12-29); a stale/partial tools cache must not hide it.
    mode: modeKnown,
  }
}
