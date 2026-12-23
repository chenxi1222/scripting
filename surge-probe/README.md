# Surge Probe v0.1.0

Loon Probe 的 Surge 版：Scripting 小组件 + 面板，通过本机 Surge MCP 取原生延迟，0–4 条线路展示、24h 延迟曲线、失败率、当前策略链。

## 安装

1. Surge 配置 `[General]` 开启：
   ```
   http-api = <你的key>@0.0.0.0:6171
   http-api-mcp = true
   ```
2. Scripting 导入 `surge-probe.zip`（或本文件夹），打开 Surge Probe。
3. 设置页填入上面的 http-api Key，点「测试连接并保存」（Key 只存本机 Keychain）。
4. 「从 Surge 获取节点列表」添加监测线路（最多 12 条、展示 4 条），保存。
5. 添加 Scripting 小组件选 Surge Probe。

## 数据源

- 本机直连 `http://127.0.0.1:6171/v1/mcp`（Surge 官方文档确认同机 MCP 地址），Bearer/X-Key 鉴权。
- 延迟：MCP `test_policies {policies:[name], test:"latency"}` 串行采样。
- 状态/策略链：`get_status` + `get_environment`（ProxyGroupSelection）+ `list_policy_groups`。
- 节点发现：`list_policy_groups` + `list_policies`。
- 采样时机：小组件刷新、面板打开、手动立即采样；最短间隔可设 1–60 分钟。无后台 Cron（Surge 版未移植 Loon 的 LPX Cron）。

## 未真机验证（重要）

- `test_policies` 的返回格式未在真机确认：解析器已兼容多种形态（results 字典/数组、数值/"123 ms"字符串、latency/ms/delay 字段）。若采样报「未返回节点结果」，需抓一次真实返回再适配。
- `list_policies` 返回结构未确认（已做容错，节点发现主要靠 `list_policy_groups`，该接口已实测）。
- 底部流量/活跃请求/内存四格暂无数据源（Surge MCP 无对应只读汇总已确认），显示「—」。
- Web 延迟：Surge 延迟测试只有单值，已去掉原版 Web 行。
- 当前出口解析按规则模式 𝐏𝐑𝐎𝐗𝐘 组为根、全局模式用 global-policy；其他配置结构可能需调整。
