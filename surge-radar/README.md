# Surge Radar 1.0.0

Loon Radar 3.8.0 的 Surge 版：大号网络诊断雷达（小/中/大组件），手动检测，隐藏 IP。保留原版雷达 UI：流媒体/AI 服务 12 项可达性与地区推断、出口 IP 纯净度仪表、DNS 状态、累计流量、请求数、活跃请求、内存、当前出口延迟手动测速。

## 安装

1. Scripting 导入 `surge-radar.zip`。
2. Surge 配置 `[General]` 需有 `http-api = <key>@0.0.0.0:6171` 且 `http-api-mcp = true`。
3. 运行脚本，在设置页填 http-api Key（只存本机钥匙串，不回显），验证通过后添加小组件。
4. 大组件右上卡片点 ↻ 手动测速；底部 IP 检测点按重查 IP；完整联网检测在设置页手动触发。

## 数据源映射（Loon → Surge 本机 MCP `http://127.0.0.1:6171/v1/mcp`）

| 原版 | Surge 版 |
|---|---|
| loon_status | `get_status`（mode/profile） |
| loon_policy_list | `list_policy_groups`（name/selected/options） |
| 全球手动组 | 根策略组 PROXY（容忍粗体等装饰字符匹配），地区只显示不回显节点名 |
| loon_benchmark_node | `test_policies {policies:[node], test:"latency"}`，仅手动触发 |
| loon_dns_query A/AAAA | `dns_lookup example.net` 一次返回 v4/v6/server（DoQ/DoH/DoH3 识别） |
| loon_rule_match_batch | 逐个 `match_rule`（12 个并行），取 final 节点推断地区 |
| loon_request_stats | `list_requests`（recent/active 计数；observed 按 remoteHost+policyName 归因）+ `dump_runtime_data traffic`（connector in/out 求和为累计流量） |
| loon_memory | `dump_runtime_data performance` 的 `memory-bytes` |

小组件服务卡：OpenAI / YouTube / Japan / Singapore 组（模糊匹配组名，找不到显示「未找到」）。

## 与原版差异 / 未真机验证

- Surge 无内存总量接口，内存只显示已用字节，不显示百分比（不编造）。
- `test_policies` 返回格式未真机确认，解析兼容 results 字典/数组、latency/ms/delay 字段与 "123 ms" 字符串；测不出时显示测速失败。
- `list_requests` 的 startDate 格式未确认，observed 归因做了容错（时间解析失败时不过滤）。
- 累计流量为各 connector 计数求和，与 Surge 界面口径可能略有差异。
- 模式胶囊链接 `surge://` 未验证能否唤起 Surge。
- IP 查询仍访问 ipapi.is / IPQuery / ipwho.is / IPinfo（手动触发，各服务可见请求来源 IP）；完整检测访问 12 个服务首页。结果缓存 1 小时，策略变化自动失效。
- 其余接口结构（get_status/list_policy_groups/match_rule/dns_lookup/list_requests/dump_runtime_data）已于 2026-12-23 用连接器实测返回结构。
