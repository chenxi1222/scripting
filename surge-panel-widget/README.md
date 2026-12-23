# Surge Panel

由 Loon Panel 1.1.2 改版的 Scripting 小组件：Surge 状态面板（小/中/大组件）。

- 数据源：Surge 本机 MCP `http://127.0.0.1:6171/v1/mcp`，需 Surge 配置开启 `http-api` 与 `http-api-mcp = true`。
- 首次打开脚本在设置页填 http-api Key（只存本机 Keychain），测试连接后添加桌面小组件选本脚本。
- 展示：运行模式、累计下载/上传、内存已用、出口节点、域名数、活跃连接、节点延迟，以及 OpenAI/YouTube/Disney+/Spotify 策略组地区。
- 与 Loon 版差异：Surge 无内存总量，内存不显示百分比；「DNS 缓存」改为请求列表域名数；延迟走 `test_policies`（返回格式未真机确认，解析兼容多种形态，测不出显示「—」）；累计流量为 connector 求和，口径可能与 Surge 界面略有差异。
