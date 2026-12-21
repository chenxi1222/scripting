// Scripting MCP — 在手机上起一个 MCP 服务 (Streamable HTTP, POST /mcp)
// 让 Muse 经 tailnet + VPS 网关操作 Scripting 里的脚本:
// 列出 / 运行 / 读取 / 写入 / 删除脚本。
//
// 安全: Bearer token 鉴权, token 首次运行由用户设置、只存本脚本 Keychain;
// 服务只监听 8765, 链路只走 tailnet。写操作工具在 Muse 侧默认拦截、逐次确认。

import { Button, List, Navigation, NavigationStack, Path, Script, Section, Text, useState } from 'scripting'

const PORT = 8765
const TOKEN_KEY = 'scriptingmcp.token'

// ── 工具清单 ──────────────────────────────────────────────────────────────

const TOOLS = [
  {
    name: 'list_scripts',
    description: '列出 Scripting 里所有脚本项目 (名称、入口文件、文件清单)。只读。',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'run_script',
    description: '运行指定脚本并等待其 Script.exit(result) 返回值。queryParameters 会作为 Script.queryParameters 传给目标脚本。',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '脚本名 (list_scripts 返回的 name)' },
        queryParameters: { type: 'object', description: '传给目标脚本的参数 (可选)' },
        singleMode: { type: 'boolean', description: 'true 时先结束同名已运行实例 (可选)' },
      },
      required: ['name'],
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: 'get_script',
    description: '读取一个脚本项目的文件内容。默认读入口文件; 传 file 可读项目内任意文件 (相对路径)。只读。',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '脚本名' },
        file: { type: 'string', description: '项目内相对路径, 如 index.tsx (可选, 默认入口文件)' },
      },
      required: ['name'],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'save_script',
    description: '写入/更新脚本。新建项目时自动生成 script.json; 传 file 可写项目内任意文件。写操作。',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '脚本名 (项目目录名)' },
        content: { type: 'string', description: '文件内容' },
        file: { type: 'string', description: '项目内相对路径 (可选, 默认 index.tsx)' },
        description: { type: 'string', description: '新建项目时写入 script.json 的描述 (可选)' },
      },
      required: ['name', 'content'],
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: 'delete_script',
    description: '删除整个脚本项目 (递归删除目录)。写操作, 不可恢复。不能删本 MCP 服务脚本自身。',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '脚本名' },
      },
      required: ['name'],
    },
    annotations: { readOnlyHint: false },
  },
]

// ── 脚本目录操作 ──────────────────────────────────────────────────────────
// 脚本项目存放在 FileManager.scriptsDirectory 下, 每项目一个目录, 含 script.json。

function scriptsRoot(): string {
  return FileManager.scriptsDirectory
}

// 防目录穿越: 名字/相对路径不许含 .. 或绝对路径
function safeName(name: unknown): string {
  const n = String(name ?? '').trim()
  if (!n || n.includes('/') || n.includes('\\') || n === '.' || n === '..') {
    throw new Error(`非法脚本名: ${n}`)
  }
  return n
}

function safeRel(file: unknown, fallback: string): string {
  const f = String(file ?? fallback).trim() || fallback
  if (f.startsWith('/') || f.split('/').includes('..')) throw new Error(`非法文件路径: ${f}`)
  return f
}

async function readJSON(path: string): Promise<any | null> {
  try {
    return JSON.parse(await FileManager.readAsString(path))
  } catch {
    return null
  }
}

async function listScripts(): Promise<any[]> {
  const root = scriptsRoot()
  const entries = await FileManager.readDirectory(root)
  const out: any[] = []
  for (const entry of entries) {
    const dir = Path.join(root, entry)
    if (!(await FileManager.isDirectory(dir))) continue
    const meta = await readJSON(Path.join(dir, 'script.json'))
    let files: string[] = []
    try {
      files = await FileManager.readDirectory(dir, true)
    } catch {
      files = []
    }
    out.push({
      name: meta?.name ?? entry,
      directory: entry,
      entry: meta?.entry ?? 'index.tsx',
      version: meta?.version ?? null,
      description: meta?.localizedDescriptions?.zh ?? meta?.description ?? null,
      files,
    })
  }
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name)))
}

// 按 name (script.json 的 name 或目录名) 找项目目录
async function findScriptDir(name: string): Promise<{ dir: string; meta: any }> {
  const root = scriptsRoot()
  const direct = Path.join(root, name)
  if (await FileManager.isDirectory(direct)) {
    return { dir: direct, meta: await readJSON(Path.join(direct, 'script.json')) }
  }
  for (const s of await listScripts()) {
    if (s.name === name) {
      const dir = Path.join(root, s.directory)
      return { dir, meta: await readJSON(Path.join(dir, 'script.json')) }
    }
  }
  throw new Error(`脚本不存在: ${name}`)
}

async function callTool(name: string, args: any): Promise<any> {
  switch (name) {
    case 'list_scripts':
      return { scripts: await listScripts() }

    case 'run_script': {
      const scriptName = safeName(args?.name)
      if (scriptName === Script.name) throw new Error('不能运行 MCP 服务脚本自身')
      const result = await Script.run({
        name: scriptName,
        queryParameters: args?.queryParameters ?? {},
        singleMode: args?.singleMode === true,
      })
      return { name: scriptName, result: result ?? null }
    }

    case 'get_script': {
      const { dir, meta } = await findScriptDir(safeName(args?.name))
      const file = safeRel(args?.file, meta?.entry ?? 'index.tsx')
      const content = await FileManager.readAsString(Path.join(dir, file))
      return { name: args.name, file, content }
    }

    case 'save_script': {
      const scriptName = safeName(args?.name)
      if (scriptName === Script.name) throw new Error('不能覆盖 MCP 服务脚本自身')
      const content = String(args?.content ?? '')
      const file = safeRel(args?.file, 'index.tsx')
      const dir = Path.join(scriptsRoot(), scriptName)
      const isNew = !(await FileManager.isDirectory(dir))
      await FileManager.createDirectory(dir, true)
      const target = Path.join(dir, file)
      const parent = target.slice(0, target.lastIndexOf('/'))
      if (parent && parent !== dir) await FileManager.createDirectory(parent, true)
      await FileManager.writeAsString(target, content)
      if (isNew && !(await FileManager.exists(Path.join(dir, 'script.json')))) {
        const meta = {
          name: scriptName,
          version: '1.0.0',
          description: String(args?.description ?? ''),
          author: { name: 'Muse' },
          entry: file.endsWith('.tsx') || file.endsWith('.ts') ? file : 'index.tsx',
          icon: 'doc.text',
          color: 'rgba(88, 86, 214, 1)',
          runInApp: false,
          contributors: [],
          iconImage: null,
          intentInputTypes: [],
          localizedNames: { zh: scriptName },
          localizedDescriptions: { zh: String(args?.description ?? '') },
        }
        await FileManager.writeAsString(Path.join(dir, 'script.json'), JSON.stringify(meta, null, 2))
      }
      return { name: scriptName, file, created: isNew, bytes: content.length }
    }

    case 'delete_script': {
      const scriptName = safeName(args?.name)
      if (scriptName === Script.name) throw new Error('不能删除 MCP 服务脚本自身')
      const { dir } = await findScriptDir(scriptName)
      await FileManager.remove(dir)
      return { name: scriptName, deleted: true }
    }

    default:
      throw new Error(`未知工具: ${name}`)
  }
}

// ── MCP (JSON-RPC over Streamable HTTP) ──────────────────────────────────

function jsonResponse(status: number, phrase: string, obj: any): any {
  const data = Data.fromRawString(JSON.stringify(obj), 'utf-8')
  return HttpResponse.raw(status, phrase, {
    headers: { 'Content-Type': 'application/json' },
    body: data ?? undefined,
  })
}

function rpcResult(id: any, result: any): any {
  return jsonResponse(200, 'OK', { jsonrpc: '2.0', id: id ?? null, result })
}

function rpcError(id: any, code: number, message: string): any {
  return jsonResponse(200, 'OK', { jsonrpc: '2.0', id: id ?? null, error: { code, message } })
}

async function handleMcp(req: any): Promise<any> {
  const token = Keychain.get(TOKEN_KEY) ?? ''
  const auth = String(req.headers?.['authorization'] ?? req.headers?.['Authorization'] ?? '')
  if (!token || auth !== `Bearer ${token}`) {
    return jsonResponse(401, 'Unauthorized', { error: 'invalid token' })
  }
  if (String(req.method ?? 'POST').toUpperCase() !== 'POST') {
    return jsonResponse(405, 'Method Not Allowed', { error: 'POST only' })
  }

  let msg: any
  try {
    msg = JSON.parse(req.body?.toRawString('utf-8') ?? '')
  } catch {
    return rpcError(null, -32700, 'Parse error')
  }

  const { id, method, params } = msg ?? {}
  // 通知 (无 id) 不回复内容
  if (id === undefined || id === null) {
    return HttpResponse.raw(202, 'Accepted', { headers: {}, body: undefined })
  }

  switch (method) {
    case 'initialize':
      return rpcResult(id, {
        protocolVersion: params?.protocolVersion ?? '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'scripting-mcp', version: '1.0.0' },
      })
    case 'ping':
      return rpcResult(id, {})
    case 'tools/list':
      return rpcResult(id, { tools: TOOLS })
    case 'tools/call': {
      try {
        const result = await callTool(String(params?.name ?? ''), params?.arguments ?? {})
        return rpcResult(id, {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          structuredContent: result,
          isError: false,
        })
      } catch (e: any) {
        return rpcResult(id, {
          content: [{ type: 'text', text: `错误: ${e?.message ?? String(e)}` }],
          isError: true,
        })
      }
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method}`)
  }
}

// ── 启动 ──────────────────────────────────────────────────────────────────

let server: any = null
let statusText = '未启动'

async function ensureToken(): Promise<boolean> {
  if (Keychain.get(TOKEN_KEY)) return true
  const token = await Dialog.prompt({
    title: '设置 MCP token',
    message: '起一个强口令, Muse 连接时用它鉴权。只存本机钥匙串, 不要发到聊天里。',
    placeholder: 'token',
    obscureText: true,
    confirmLabel: '保存',
  })
  if (!token?.trim()) return false
  Keychain.set(TOKEN_KEY, token.trim())
  return true
}

async function startServer(): Promise<string> {
  if (server?.state === 'running') return `运行中, 端口 ${PORT}`
  if (!(await ensureToken())) return '未设置 token, 服务未启动'
  server = new HttpServer()
  server.registerAsyncHandler('/mcp', handleMcp)
  server.setNotFoundHandler(async (req: any) =>
    jsonResponse(404, 'Not Found', { error: `No route: ${req.path}` }),
  )
  const error = server.start({ port: PORT })
  if (error) return `启动失败: ${error}`
  // 后台保活 (PRO): 失败不阻断, 前台/最小化时服务照常
  try {
    await BackgroundKeeper.keepAlive()
  } catch {
    // 无 PRO 或被系统拒绝时忽略
  }
  return `运行中, 端口 ${PORT}`
}

function Page() {
  const [status, setStatus] = useState(statusText)
  return (
    <NavigationStack>
      <List navigationTitle="Scripting MCP">
        <Section header={<Text>状态</Text>}>
          <Text>{status}</Text>
          <Text>端点: POST /mcp (Bearer token 鉴权)</Text>
        </Section>
        <Section header={<Text>操作</Text>}>
          <Button
            title="启动 / 重启服务"
            action={async () => {
              try {
                server?.stop?.()
              } catch {}
              server = null
              statusText = await startServer()
              setStatus(statusText)
            }}
          />
          <Button
            title="重新设置 token"
            action={async () => {
              Keychain.remove(TOKEN_KEY)
              if (await ensureToken()) setStatus('token 已更新, 服务继续运行')
            }}
          />
          <Button
            title="最小化 (保持运行)"
            action={async () => {
              await Script.minimize()
            }}
          />
        </Section>
        <Section header={<Text>说明</Text>}>
          <Text>最小化后服务继续运行; iOS 仍可能杀掉 App, 被杀后重新打开本脚本即可。首次监听如弹本地网络权限, 请允许。</Text>
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  statusText = await startServer()
  await Navigation.present({ element: <Page /> })
  // 页面关闭 (非最小化) 后停服务并退出
  try {
    server?.stop?.()
  } catch {}
  try {
    await BackgroundKeeper.stopKeepAlive()
  } catch {}
  Script.exit()
}

run()
