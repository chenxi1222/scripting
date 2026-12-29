import {
  Capabilities,
  details,
  discover,
  forgetTools,
  hasTool,
  inspectCapabilities,
  mcp,
  modeArgument,
  selection,
  Tools,
} from "./mcp"
import { fetch } from "scripting"
import { ACTIVITY_KEY } from "./activity"
import { getPrefs, Prefs } from "./settings"

export type Group = {
  name: string
  now: string
  leaf: string
  subs: string[]
  type: string
  selectable: boolean
  gone: boolean
}

export type NodeResult = {
  ms: number
  ok: boolean
  t: number
  h: number[]
}

export type SurgeData = {
  t: number
  version: string
  mode: number
  final: string
  global: string
  groups: Group[]
  nodes: Record<string, NodeResult>
  warnings: string[]
  usedMemory?: number
  availableMemory?: number
  memoryRatio?: number
  activeConns?: number
  domainCount?: number
  download?: number
  upload?: number
  policy?: { name: string; bytes?: number; active?: number }
  capabilities: Capabilities
  canMode: boolean
  canSelect: boolean
  canTest: boolean
  stale?: boolean
  demo?: boolean
}

export type ModeMeta = {
  id: 0 | 1 | 2
  name: string
  short: string
  icon: string
}

export const MODE_META: ModeMeta[] = [
  { id: 0, name: "全局直连", short: "直连", icon: "paperplane.fill" },
  { id: 1, name: "自动分流", short: "分流", icon: "arrow.triangle.branch" },
  { id: 2, name: "全局代理", short: "全局", icon: "globe" },
]

export function modeInfo(mode: number): ModeMeta | undefined {
  return MODE_META.find((m) => m.id === mode)
}

export function modeLabel(mode: number, short = false): string {
  const m = modeInfo(mode)
  return m ? (short ? m.short : m.name) : "未知"
}

const CACHE_KEY = "surgeplus.snapshot"
const HISTORY_KEY = "surgeplus.history"
const NOTE_KEY = "surgeplus.note"
const FORCE_KEY = "surgeplus.force"
const UI_FOCUS_KEY = "surgeplus.ui.focus"
const UI_PICK_PAGE_KEY = "surgeplus.ui.ppage"

export function activeGroup(d: SurgeData, p: Prefs): Group | undefined {
  if (d.mode === 0) return undefined
  const name = d.mode === 2 ? d.global : p.main || d.final
  if (name) {
    const exact = d.groups.find((g) => g.name === name)
    if (exact) return exact
  }
  if (d.mode !== 2) {
    const fallback = d.groups.find((g) => /^(final|match|proxy|(?:最终)?兜底(?:策略)?|漏网之鱼)$/i.test(g.name))
    if (fallback) return fallback
  }
  return d.groups.find((g) => g.selectable) ?? d.groups[0]
}

export function currentNode(d: SurgeData, prefs = getPrefs()): string {
  if (d.mode === 0) return "DIRECT"
  const group = activeGroup(d, prefs)
  if (group) return group.gone ? "—" : group.leaf
  if (d.mode === 2) return d.global || "—"
  return prefs.main ? "—" : d.final || "—"
}

export function shownGroups(d: SurgeData, p: Prefs): Group[] {
  const pinned = p.groups.flatMap((name) => d.groups.filter((g) => g.name === name))
  if (pinned.length) return pinned
  const manual = d.groups.filter((g) => g.selectable)
  return manual.length ? manual : d.groups
}

export function measurable(name: string): boolean {
  return Boolean(name) && !/^(DIRECT|REJECT.*|—|PROXY)$/i.test(name)
}

export function rankedNodes(d: SurgeData, prefs = getPrefs()): { name: string; r: NodeResult; current: boolean }[] {
  const active = currentNode(d, prefs)
  return Object.entries(d.nodes)
    .map(([name, r]) => ({ name, r, current: name === active }))
    .sort((a, b) => {
      if (a.current !== b.current) return a.current ? -1 : 1
      if (a.r.ok !== b.r.ok) return a.r.ok ? -1 : 1
      if (a.r.ok && b.r.ok) return a.r.ms - b.r.ms
      return b.r.t - a.r.t
    })
}

export function pathToNode(d: SurgeData, startGroup: string, target: string): { group: string; node: string }[] | null {
  const byName = new Map(d.groups.map((g) => [g.name, g]))
  const start = byName.get(startGroup)
  if (!start) return null
  const queue: { group: Group; path: { group: string; node: string }[] }[] = [{ group: start, path: [] }]
  const seen = new Set<string>([start.name])
  while (queue.length) {
    const { group, path } = queue.shift()!
    if (!group.selectable) continue
    if (group.subs.includes(target)) return [...path, { group: group.name, node: target }]
    for (const sub of group.subs) {
      const child = byName.get(sub)
      if (child && !seen.has(child.name)) {
        seen.add(child.name)
        queue.push({ group: child, path: [...path, { group: group.name, node: child.name }] })
      }
    }
  }
  return null
}

// ────────────────────────────────────────────────────────────
// Widget interactive state helpers (in-widget group switcher & pager)
// ────────────────────────────────────────────────────────────
export type WidgetFocus = {
  size: string
  stack: string[]
  t: number
}

const FOCUS_TTL = 10 * 60_000

export function getWidgetFocus(size: string): WidgetFocus | null {
  const saved = Storage.get<WidgetFocus>(UI_FOCUS_KEY)
  if (!saved || saved.size !== size || !Array.isArray(saved.stack) || !saved.stack.length) return null
  if (Date.now() - saved.t > FOCUS_TTL) {
    Storage.remove(UI_FOCUS_KEY)
    return null
  }
  return saved
}

export function setWidgetFocus(focus: WidgetFocus | null): void {
  if (!focus || !focus.stack.length) {
    Storage.remove(UI_FOCUS_KEY)
    Storage.remove(UI_PICK_PAGE_KEY)
  } else {
    Storage.set(UI_FOCUS_KEY, { ...focus, t: Date.now() })
  }
}

export function getPickerPage(): number {
  const n = Storage.get<number>(UI_PICK_PAGE_KEY)
  return typeof n === "number" && n >= 0 ? n : 0
}

export function setPickerPage(page: number): void {
  Storage.set(UI_PICK_PAGE_KEY, Math.max(0, Math.floor(page)))
}

export type ActionNote = { t: number; ok: boolean; text: string }

export function readActionNote(): ActionNote | null {
  const note = Storage.get<ActionNote>(NOTE_KEY)
  if (!note || Date.now() - note.t > 45_000) return null
  return note
}

export function writeActionNote(text: string, ok = false): void {
  Storage.set(NOTE_KEY, { t: Date.now(), ok, text })
}

export function clearActionNote(): void {
  Storage.remove(NOTE_KEY)
}

export function markForceRefresh(): void {
  Storage.set(FORCE_KEY, true)
}

export function consumeForceRefresh(): boolean {
  const v = Boolean(Storage.get(FORCE_KEY))
  if (v) Storage.remove(FORCE_KEY)
  return v
}

// ────────────────────────────────────────────────────────────
// Surge MCP parsing & snapshot
// ────────────────────────────────────────────────────────────
const num = (n: unknown) =>
  (typeof n === "number" || (typeof n === "string" && n.trim() !== "")) && Number.isFinite(+n) && +n >= 0 ? +n : undefined

const label = (n: any): string => (typeof n === "string" ? n : typeof n?.name === "string" ? n.name : "")

export function parseMode(x: any): number {
  const key = String(x?.flowMode ?? x?.mode ?? x?.runningMode ?? "").toLowerCase()
  if (["0", "direct"].includes(key)) return 0
  if (["1", "rule", "auto"].includes(key)) return 1
  if (["2", "global", "proxy"].includes(key)) return 2
  return -1
}

function groupOf(x: any, prior?: Group): Group {
  const name = label(x) || prior?.name || ""
  const members = x.options ?? x.members ?? x.policies ?? x.children ?? x.subPolicies ?? x.nodes ?? x.all
  const subs: string[] = Array.isArray(members) ? [...new Set<string>(members.map(label).filter(Boolean))] : (prior?.subs ?? [])
  const now = label(x.selected ?? x.selectedPolicy ?? x.current ?? x.now) || prior?.now || ""
  const kind = String(x.type ?? x.policyType ?? prior?.type ?? "")
  const manual = x.manual ?? x.isManual ?? x.selectable
  const selectable = /url.?test|fallback|load.?balance|smart|auto|ssid|自动|智能|故障转移|负载均衡/i.test(kind)
    ? false
    : typeof manual === "boolean"
      ? manual
      : kind
        ? /select|selector|manual|手动选择/i.test(kind)
        : (prior?.selectable ?? Boolean(subs.length))
  return {
    name,
    now,
    subs,
    leaf: now,
    type: kind || (selectable ? "manual" : ""),
    selectable,
    gone: Boolean(now && subs.length && !subs.includes(now)),
  }
}

export function resolveGroups(groups: Group[]): Group[] {
  const by = new Map(groups.map((g) => [g.name, g]))
  for (const group of groups) {
    let leaf = group.now
    const seen = new Set([group.name])
    while (leaf && by.has(leaf)) {
      if (seen.has(leaf)) {
        leaf = ""
        break
      }
      seen.add(leaf)
      leaf = by.get(leaf)!.now
    }
    group.leaf = leaf || "—"
  }
  return groups
}

type ReadOptions = { full?: boolean; detailMain?: boolean; group?: string; probe?: boolean }

async function readGroups(): Promise<Group[]> {
  const [data, env] = await Promise.all([
    mcp("list_policy_groups"),
    mcp("get_environment").catch(() => null),
  ])
  const items = data.groups ?? data.items ?? data.policies ?? (Array.isArray(data) ? data : null)
  if (!Array.isArray(items)) throw new Error("策略组数据格式未知")
  const selections: Record<string, string> = env?.environment?.ProxyGroupSelection ?? env?.ProxyGroupSelection ?? {}
  const list: Group[] = []
  for (const item of items) {
    const name = label(item)
    if (!name || list.some((g) => g.name === name)) continue
    const g = groupOf(item)
    if (!g.now && selections[name]) g.now = selections[name]
    list.push(g)
  }
  return resolveGroups(list)
}

async function enrich(groups: Group[], tools: Tools, key: string): Promise<void> {
  const group = groups.find((g) => g.name === key)
  if (!group || (group.subs.length && group.now && group.type)) return
  const action = tools.listed ? details(tools, key) : { name: "get_policy_detail", args: { group: key } }
  if (!action) return
  const r = await mcp(action.name, action.args)
  const x = r.group && typeof r.group === "object" ? r.group : r
  if (label(x) && label(x) !== key) throw new Error("策略组名称不一致")
  Object.assign(group, groupOf(x, group))
  resolveGroups(groups)
}

const readHistory = () => Storage.get<Record<string, NodeResult>>(HISTORY_KEY) || {}

export function cachedSurge(): SurgeData | null {
  const d = Storage.get<SurgeData>(CACHE_KEY)
  if (!d) return null
  const caps: Capabilities = d.capabilities ?? {
    listed: false,
    status: true,
    policies: true,
    policyDetail: false,
    stats: false,
    policyStats: false,
    memory: false,
    domains: false,
    benchmark: false,
    select: false,
    mode: false,
  }
  return { ...d, capabilities: caps, stale: true, canMode: false, canSelect: false, canTest: false }
}

export function recentSurge(maxAgeMs = 60_000): SurgeData | null {
  const d = Storage.get<SurgeData>(CACHE_KEY)
  if (!d || Date.now() - d.t >= maxAgeMs) return null
  return d
}

export function clearSurgeCache(): void {
  for (const k of [ACTIVITY_KEY, CACHE_KEY, HISTORY_KEY, NOTE_KEY, FORCE_KEY, UI_FOCUS_KEY, UI_PICK_PAGE_KEY]) {
    Storage.remove(k)
  }
  forgetTools()
}

function validStatus(s: any): boolean {
  return Boolean(s) && typeof s === "object" && ["mode", "profile", "version", "outboundMode"].some((k) => k in s)
}

async function snapshot(options: ReadOptions): Promise<SurgeData> {
  const status = await mcp("get_status")
  if (!validStatus(status)) throw new Error("未识别到 Surge 状态，请检查 http-api-mcp 是否开启")
  const tools = await discover(options.probe)
  const warnings: string[] = []
  const optional = async (tool: string, args: Record<string, string | number> = {}) => {
    if (!hasTool(tools, tool)) return undefined
    try {
      return await mcp(tool, args)
    } catch (e) {
      const message = (e as Error).message
      if (!warnings.includes(message)) warnings.push(message)
      return undefined
    }
  }
  const full = options.full !== false
  if (!tools.listed) warnings.push("未取得 MCP 工具清单，写操作暂不可用")
  if (full && !hasTool(tools, "dump_runtime_data")) warnings.push("未开放运行数据，流量显示为 —")
  const prefs = getPrefs()
  if (full && prefs.monitor) warnings.push("Surge 无按策略统计，监控策略流量显示为 —")

  const [groups, traffic, perf, reqs] = await Promise.all([
    readGroups().catch((e) => {
      warnings.push((e as Error).message)
      return [] as Group[]
    }),
    full ? optional("dump_runtime_data", { type: "traffic" }) : undefined,
    full ? optional("dump_runtime_data", { type: "performance" }) : undefined,
    full && hasTool(tools, "list_requests") ? optional("list_requests", { limit: 500 }) : undefined,
  ])
  const connectors: any[] = traffic?.connectors ?? traffic?.traffic?.connectors ?? []
  const sumField = (keys: string[]) =>
    connectors.length
      ? connectors.reduce((a: number, c: any) => a + (keys.map((k) => num(c?.[k])).find((v) => v !== undefined) ?? 0), 0)
      : undefined
  const stats = {
    downloadBytes: sumField(["downloadBytes", "inBytes", "download", "in"]) ?? num(traffic?.downloadBytes),
    uploadBytes: sumField(["uploadBytes", "outBytes", "upload", "out"]) ?? num(traffic?.uploadBytes),
  }
  const reqList: any[] = reqs?.requests ?? reqs?.items ?? (Array.isArray(reqs) ? reqs : [])
  const mem = { usedBytes: num(perf?.["memory-bytes"] ?? perf?.memoryBytes ?? perf?.memory) }
  const topDomains = { groupCount: new Set(reqList.map((r: any) => r?.host ?? r?.domain).filter(Boolean)).size || undefined }
  const mode = parseMode(status)
  if (mode < 0) warnings.push("当前未返回分流模式")
  const capabilities = inspectCapabilities(tools, mode >= 0)
  const nodes = readHistory()
  const download = num(stats?.downloadBytes)
  const upload = num(stats?.uploadBytes)
  const usedMemory = num(mem?.usedBytes)
  // Surge 无内存总量接口，只显示已用，不算百分比
  const availableMemory = undefined
  const memoryRatio = undefined

  const d: SurgeData = {
    t: Date.now(),
    version: label(status.version ?? status.appVersion),
    mode,
    final: groups.find((g) => /proxy/i.test(g.name.replace(/[^a-z]/gi, "")))?.name ?? label(status.finalPolicy ?? status.finalGroup),
    global: label(status["global-policy"] ?? status.globalPolicy ?? status.globalGroup ?? status.globalProxy),
    groups,
    nodes,
    download,
    upload,
    usedMemory,
    availableMemory,
    memoryRatio,
    activeConns: reqList.length ? reqList.filter((r: any) => r?.active ?? r?.status === "active").length : undefined,
    domainCount: num(topDomains?.groupCount),
    policy: undefined,
    capabilities,
    canMode: capabilities.mode,
    canSelect: capabilities.select,
    canTest: capabilities.benchmark,
    warnings,
  }

  const targets = new Set<string>()
  if (options.group) targets.add(options.group)
  const main = activeGroup(d, prefs)
  if (main && (options.detailMain || !main.now)) targets.add(main.name)
  if (full) {
    for (const g of shownGroups(d, prefs).slice(0, 12)) {
      if (!g.now || g.leaf === "—") targets.add(g.name)
    }
  }
  const fill = async (name: string) => {
    try {
      await enrich(groups, tools, name)
    } catch {
      if (!warnings.includes("部分策略组详情不可用")) warnings.push("部分策略组详情不可用")
    }
  }
  await Promise.all([...targets].map(fill))

  // Resolve nested policy chains lazily without walking unrelated groups or looping.
  let frontier = new Set(targets)
  if (main) frontier.add(main.name)
  const visited = new Set(frontier)
  for (let i = 0; i < 5 && frontier.size; i++) {
    const next = new Set<string>()
    for (const name of frontier) {
      const selected = groups.find((x) => x.name === name)?.now
      if (selected && !visited.has(selected) && groups.some((x) => x.name === selected)) {
        next.add(selected)
        visited.add(selected)
      }
    }
    await Promise.all([...next].filter((name) => !groups.find((x) => x.name === name)?.now).map(fill))
    frontier = next
  }

  if (full) Storage.set(CACHE_KEY, d)
  return d
}

export async function loadSurge(options: ReadOptions = {}): Promise<{ data: SurgeData | null; error: string }> {
  try {
    const data = await snapshot(options)
    return { data, error: "" }
  } catch (e) {
    return { data: cachedSurge(), error: e instanceof Error ? e.message : "本机 MCP 不可用" }
  }
}

const isEmpty = (value: unknown) => value === undefined || value === null || value === ""

/** The milliseconds in a reply, 0 for no response, or `undefined` when it can't be told.
 * Surge reports durations as fractional seconds in places, so a bare value under 10
 * with a fraction is read as seconds; explicit "ms" text is always milliseconds. */
export function delayOf(raw: unknown): number | undefined {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) return raw < 0 ? 0 : undefined
    return raw > 0 && raw < 10 && !Number.isInteger(raw) ? Math.round(raw * 1000) : Math.round(raw)
  }
  if (typeof raw === "string") {
    const ms = raw.match(/(\d+(?:\.\d+)?)\s*(?:ms|毫秒)/i)?.[1]
    if (ms !== undefined) return Math.round(Number(ms))
    const sec = raw.match(/(\d+(?:\.\d+)?)\s*(?:s|秒)(?![a-z])/i)?.[1] ?? raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*$/)?.[1]
    if (sec !== undefined) return delayOf(Number(sec))
    return /time\s*d?\s*-?out|超时|fail|失败|error|unreachable|不可用/i.test(raw) ? 0 : undefined
  }
  if (!raw || typeof raw !== "object") return undefined
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const found = delayOf(item)
      if (found !== undefined) return found
    }
    return undefined
  }
  const x = raw as Record<string, unknown>
  if (x.success === false || x.ok === false) {
    const found = delayOf(x.error ?? x.message ?? x.status)
    return found ?? 0
  }
  for (const key of [
    "round-one-total", "roundOneTotal", "available", "latencyMs", "delayMs", "latency-ms", "delay-ms", "ms", "latency", "delay",
    "tcpLatency", "tcp-latency", "tcp", "rtt", "ping", "duration", "elapsed",
    "value", "result", "results", "policies", "data", "time", "status", "text", "message",
  ]) {
    const found = isEmpty(x[key]) ? undefined : delayOf(x[key])
    if (found !== undefined) return found
  }
  return undefined
}

/** Surge may add to the node's name in its reply. Only one node was asked for, so the first result is the one. */
export function benchmarkOf(reply: any, name: string): number | undefined {
  for (const pool of [reply?.results, reply?.policies, reply?.data, reply?.result, reply]) {
    if (!pool || typeof pool !== "object") continue
    if (Array.isArray(pool)) {
      const named = pool.find((item) => label(item) === name || item?.policy === name || item?.node === name)
      const found = delayOf(named ?? pool[0])
      if (found !== undefined) return found
    } else if (name in pool) {
      const found = delayOf(pool[name])
      if (found !== undefined) return found
    }
  }
  return delayOf(reply)
}

async function timedFetch(): Promise<number | undefined> {
  let best: number | undefined
  for (let i = 0; i < 3; i++) {
    const start = Date.now()
    try {
      const res: any = await fetch(`https://www.gstatic.com/generate_204?t=${start}`, { timeout: 8 })
      await res.text?.().catch(() => "")
      const took = Date.now() - start
      if (best === undefined || took < best) best = took
    } catch {}
  }
  return best
}

export async function testNode(name: string): Promise<SurgeData> {
  if (!measurable(name)) throw new Error("当前没有可测速节点")
  const tools = await discover()
  if (!hasTool(tools, "test_policies")) throw new Error("当前 Surge 版本未提供节点测速")
  const result = await mcp("test_policies", { policies: [name], test: "latency" }, 30)
  let ms = benchmarkOf(result, name)
  if (ms === undefined) {
    // Verified 2026-12-29: test_policies returns {} for external
    // subscription policies (they "don't exist" in the MCP policy
    // namespace), while profile policies return
    // { "<name>": { tcp, receive, dns, available, "round-one-total" } }.
    // For the node currently in use, time a real request through Surge
    // instead; other nodes cannot be measured without switching to them.
    const d = await snapshot({})
    if (currentNode(d) !== name) throw new Error("外部订阅节点无法单独测速，切换到该节点后再测")
    ms = await timedFetch()
    if (ms === undefined) throw new Error("测速失败：节点无响应")
  }
  const cache = Object.assign(Object.create(null) as Record<string, NodeResult>, readHistory())
  const old = cache[name]
  cache[name] = { ok: Boolean(ms), t: Date.now(), ms: ms || 0, h: [...(old?.h || []), ms || -1].slice(-24) }
  const sorted = Object.entries(cache)
    .sort((a, b) => b[1].t - a[1].t)
    .slice(0, 250)
  Storage.set(HISTORY_KEY, Object.fromEntries(sorted))
  return snapshot({})
}

export async function switchMember(name: string, node: string): Promise<SurgeData> {
  const tools = await discover(true)
  const groups = await readGroups()
  await enrich(groups, tools, name)
  const g = groups.find((x) => x.name === name)
  const action = selection(tools, name, node) ?? (!tools.listed ? { name: "select_group_policy", args: { group: name, policy: node } } : undefined)
  if (!action || !g?.selectable) throw new Error("此组为自动策略，或未开放切换权限")
  if (!node || !g.subs.includes(node)) throw new Error("成员已变化，请刷新后重试")
  if (g.now !== node) await mcp(action.name, action.args)
  const d = await snapshot({ group: name })
  if (d.groups.find((x) => x.name === name)?.now !== node) throw new Error("未确认切换结果，请在 Surge 中核对")
  return d
}

export async function switchChain(hops: { group: string; node: string }[]): Promise<SurgeData> {
  if (!hops.length) throw new Error("未指定切换路径")
  const tools = await discover(true)
  const groups = await readGroups()
  for (const hop of hops) {
    await enrich(groups, tools, hop.group)
    const g = groups.find((x) => x.name === hop.group)
    const action = selection(tools, hop.group, hop.node) ?? (!tools.listed ? { name: "select_group_policy", args: { group: hop.group, policy: hop.node } } : undefined)
    if (!action || !g?.selectable) throw new Error(`${hop.group} 不支持手动切换`)
    if (!g.subs.includes(hop.node)) throw new Error(`${hop.group} 成员已变更`)
    if (g.now !== hop.node) await mcp(action.name, action.args)
  }
  const last = hops[hops.length - 1]
  const d = await snapshot({ group: last.group })
  if (d.groups.find((x) => x.name === last.group)?.now !== last.node) throw new Error("未确认切换结果，请在 Surge 中核对")
  return d
}

export async function switchMode(mode: number): Promise<SurgeData> {
  const action =
    modeArgument(await discover(true), mode) ??
    ({ name: "set_outbound_mode", args: { mode: ["direct", "rule", "proxy"][mode] } } as const)
  await mcp(action.name, action.args)
  const d = await snapshot({})
  if (d.mode !== mode) throw new Error("未确认模式变化，请在 Surge 中核对")
  return d
}

export async function testCurrent(): Promise<SurgeData> {
  const d = await snapshot({ full: false, detailMain: true })
  return testNode(currentNode(d))
}

// ────────────────────────────────────────────────────────────
// Made-up data for widget previews before Surge is connected
// ────────────────────────────────────────────────────────────
export function sampleSurge(): SurgeData {
  const now = Date.now()
  const G = 1024 ** 3
  const M = 1024 ** 2
  const groups: Group[] = [
    {
      name: "Proxy",
      now: "🇸🇬 新加坡 01",
      leaf: "🇸🇬 新加坡 01",
      subs: ["🇸🇬 新加坡 01", "🇭🇰 香港 IEPL 02", "🇯🇵 东京 01", "🇺🇸 硅谷 01", "DIRECT"],
      type: "select",
      selectable: true,
      gone: false,
    },
    {
      name: "AI 服务",
      now: "🇺🇸 硅谷 01",
      leaf: "🇺🇸 硅谷 01",
      subs: ["🇺🇸 硅谷 01", "🇯🇵 东京 01", "🇸🇬 新加坡 01"],
      type: "select",
      selectable: true,
      gone: false,
    },
    {
      name: "流媒体",
      now: "🇭🇰 香港 IEPL 02",
      leaf: "🇭🇰 香港 IEPL 02",
      subs: ["🇭🇰 香港 IEPL 02", "🇹🇼 台北 01", "🇯🇵 东京 01"],
      type: "select",
      selectable: true,
      gone: false,
    },
    {
      name: "国际研发",
      now: "🇯🇵 东京 01",
      leaf: "🇯🇵 东京 01",
      subs: ["🇯🇵 东京 01", "🇸🇬 新加坡 01", "🇺🇸 硅谷 01"],
      type: "select",
      selectable: true,
      gone: false,
    },
    {
      name: "自动择优",
      now: "🇭🇰 香港 IEPL 02",
      leaf: "🇭🇰 香港 IEPL 02",
      subs: ["🇭🇰 香港 IEPL 02", "🇸🇬 新加坡 01", "🇯🇵 东京 01"],
      type: "url-test",
      selectable: false,
      gone: false,
    },
    {
      name: "国内直连",
      now: "DIRECT",
      leaf: "DIRECT",
      subs: ["DIRECT", "Proxy"],
      type: "select",
      selectable: true,
      gone: false,
    },
  ]
  const nodes: Record<string, NodeResult> = {
    "🇸🇬 新加坡 01": { ms: 68, ok: true, t: now - 120_000, h: [72, 65, 78, 69, 64, 71, 66, 75, 69, 63, 70, 68] },
    "🇭🇰 香港 IEPL 02": { ms: 42, ok: true, t: now - 180_000, h: [46, 41, 45, 39, 44, 48, 42, 40, 43, 45, 41, 42] },
    "🇯🇵 东京 01": { ms: 94, ok: true, t: now - 240_000, h: [102, 95, 91, 98, 96, 89, 93, 97, 92, 95, 91, 94] },
    "🇹🇼 台北 01": { ms: 118, ok: true, t: now - 300_000, h: [124, 115, 130, 119, 122, 116, 118] },
    "🇺🇸 硅谷 01": { ms: 176, ok: true, t: now - 200_000, h: [188, 179, 184, 171, 180, -1, 174, 178, 172, 176] },
  }
  return {
    t: now,
    version: "6.1.1",
    mode: 1,
    final: "Proxy",
    global: "Proxy",
    groups,
    nodes,
    warnings: [],
    download: 3.42 * G,
    upload: 428 * M,
    usedMemory: 29.4 * M,
    availableMemory: undefined,
    memoryRatio: undefined,
    activeConns: 19,
    domainCount: 164,
    policy: { name: "AI 服务", bytes: 612 * M, active: 4 },
    capabilities: {
      listed: true,
      status: true,
      policies: true,
      policyDetail: true,
      stats: true,
      policyStats: true,
      memory: true,
      domains: true,
      benchmark: true,
      select: true,
      mode: true,
    },
    canMode: true,
    canSelect: true,
    canTest: true,
    demo: true,
  }
}
