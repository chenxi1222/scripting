# Surge 面板

由 MaYIHEI 的 loon-panel 改造的 Surge 版：Scripting 小组件 + Surge 模块，
看机场流量、节点延迟/出口体检，切换模式和节点。

## 一键安装

1. **Surge 模块**（iPhone 上点开）：

   surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fchenxi1222%2Fscripting%2Fmain%2Fsurge-panel%2Fsurge%2Fsurge-panel.sgmodule

   模块脚本从本仓库远程加载，装好后启用「Surge 面板」模块并开启 Surge 的脚本功能。
   验证：保持 Surge 开启，Safari 打开 `http://1.1.1.1/surge-panel/data` 能看到 JSON。

2. **Scripting 脚本**（iPhone 上点开）：

   https://www.scripting.fun/import_scripts/?urls=%5B%22https%3A%2F%2Fgithub.com%2Fchenxi1222%2Fscripting%2Ftree%2Fmain%2Fsurge-panel%22%5D

   导入后运行「Surge 面板」，按引导添加机场订阅、跑一次体检，再添加小组件。

---

# Surge 面板 · 安装说明

把 MaYIHEI 的 loon-panel（Scripting 小组件 + Loon 插件）改造成 Surge 版：
Scripting 侧功能基本保留，Loon 插件层换成 Surge 模块（`.sgmodule` + 脚本），
数据接口契约与原版一致（只是路径从 `/loon-panel/` 换成 `/surge-panel/`）。

## 文件说明

- `surge-panel.zip`（在 `~/workspace/your_files/`）：Scripting 脚本包，根目录直接是 `script.json` 等文件。
- `surge-panel/`：源码。里面 `surge/` 子目录是 Surge 模块：
  - `surge-panel.sgmodule`：模块声明（cron 体检、网络切换复测、拦截数据地址）
  - `surge-panel.js`：模块脚本（体检、解锁、深度检测、模式/节点切换）
  - `icon.png`：原包图标（复用）

## 第一步：装 Surge 模块

Surge 的模块脚本不能内嵌在 `.sgmodule` 里，`script-path=surge-panel.js` 是相对
Surge 配置目录的路径，所以两个文件要放在一起：

1. 把 `surge-panel.sgmodule` 和 `surge-panel.js` 放到 Surge 的配置目录
   （iPhone 上：文件 App 里的 Surge 文件夹 / iCloud Drive 的 Surge 文件夹，
   和你的配置文件同一目录，不要再套一层子文件夹）。
2. 打开 Surge → 模块（Modules）→ 找到「Surge 面板」并启用。
3. 确认 Surge 的「脚本（Scripting）」功能已开启。
4. 验证：保持 Surge 开启，用 Safari 打开 `http://1.1.1.1/surge-panel/data`，
   能看到一段 JSON 就说明模块已经接管。看不到（打开的是 Cloudflare 页面或 404）
   说明请求没被模块拦下：检查模块是否启用、脚本功能是否开启，
   以及不要把 `1.1.1.1` 加进配置的 `skip-proxy`。
   `1.1.1.1` 到不了模块时，小组件会自动改用 `http://8.8.8.8/surge-panel/data`。

> 另一种装法：把 `surge-panel.js` 上传到你自己的服务器或 GitHub，
> 把 `.sgmodule` 里的四处 `script-path=surge-panel.js` 改成那个 URL，
> 再用 `surge:///install-module?url=<模块URL编码>` 一键安装模块。
> 本包默认用本地文件方式，不依赖任何第三方托管。

体检频率默认每 30 分钟一次，改模块里 `surge-panel-check` 那行的 `cronexp`。
其余设置（通知、自动切换、超时、测速地址等）都在 Scripting 的「Surge 面板」App 里改。

## 第二步：导入 Scripting 脚本

1. 把 `surge-panel.zip` 传到 iPhone，在 Scripting 里导入这个 zip
   （或在 Scripting 里选择导入脚本文件）。
2. 运行「Surge 面板」，按引导走：模块装好后点刷新 → 添加机场订阅 → 跑一次体检。
3. 桌面长按 → + → 搜 Scripting → 选「Surge 面板」添加小组件；
   控制中心也可以添加它的按钮（切最快）和开关（分流 ↔ 全局代理）。

添加机场订阅时：从 Surge 配置文件导入会识别 `[Proxy Group]` 里带
`policy-path=` 的策略组；也可以从剪贴板或手动添加订阅链接。
订阅链接只保存在本机钥匙串。

## 与 Loon 版的差异

功能基本对等：机场用量（与代理软件无关，原样保留）、37 种小组件样式、
节点体检/延迟历史、解锁检测、深度检测、模式与节点切换、锁定策略组、
节点挂了通知/自动切换、网络切换复测、控制中心按钮/开关。

差异和降级：

- **本地 DNS 污染检测不支持**：Surge 脚本没有 Loon 的 `$dns.query` 系统 DNS
  查询接口，深度检测里这一项会显示不支持；DNS 黑名单查询改走 DoH，其余深度
  检测项（IP 类型/风险、解锁、三网、回程、DNS 泄漏、测速、MTR、BGP）保留。
- **自动类策略组**（url-test / fallback / load-balance / smart / subnet）由
  Surge 自己选节点，小组件里只能整组使用、不能点进去选节点（和 Loon 版一致，
  但 Surge 版能从配置读出组类型，判断比 Loon 版靠名字猜更准）。
- **外部策略组（policy-path）成员**：靠 Surge HTTP API 的 external-policies
  列表补齐（需要 Surge iOS 6.0+ 才能按 identifier 指定节点体检）；旧版本上
  这类组的成员可能列不全、体检不到，select 组和写在配置里的成员不受影响。
- **「更新订阅」按钮改为「打开 Surge」**：Surge 没有公开的一键更新全部订阅的
  URL Scheme，点按钮打开 Surge 后手动更新配置/外部资源。
- **不自动更新**：Surge 版没有远程更新源，script.json 已移除 remoteResource，
  App 里「检查更新」已禁用，避免被原 Loon 版覆盖。新版手动导入 zip 和模块文件。
- **模式对应关系**：全局直连 = Surge 的 direct，分流 = rule，
  全局代理 = global-proxy（HTTP API 里叫 proxy）。
- 模块脚本通过 Surge 脚本内的 `$httpAPI` 读策略组/模式（免鉴权），
  **不需要**开启 Surge 的 HTTP API，也不需要填 API 地址或密钥。

## 接口说明（与原版同构）

| 地址 | 作用 |
|---|---|
| `http://1.1.1.1/surge-panel/data` | 运行模式、策略组、当前节点、体检结果 |
| `http://1.1.1.1/surge-panel/set?mode=0\|1\|2` | 切换全局直连 / 分流 / 全局代理 |
| `http://1.1.1.1/surge-panel/set?group=<策略组>&node=<节点>` | 切换策略组（可加 `&lock=1` 锁定，`?group=<策略组>&lock=0` 解锁） |
| `http://1.1.1.1/surge-panel/set` | 不带参数：复测各策略组当前节点 |
| `http://1.1.1.1/surge-panel/deep?node=<节点>` | 深度检测（`&speed=1` 测速，`&full=1` 加 MTR/BGP） |
| `http://1.1.1.1/surge-panel/clear?node=<节点>` | 清除深度检测结果（`?all=1` 清全部） |
| `POST http://1.1.1.1/surge-panel/opts` | 保存 App 设置 |

这些请求都被模块在 Surge 内部拦截直接返回，不出网。
