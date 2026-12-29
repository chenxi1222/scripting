# Surge Panel Plus

Surge 面板：查看线路延迟，切换节点和策略组，跟踪机场订阅流量。附仪表盘风格的桌面、锁屏小组件和控制中心按钮。

基于 [Fanbuz](https://github.com/fanbuz) 的 [Loon Panel Plus](https://github.com/fanbuz/oh-my-scripting/tree/main/scripts/Loon%20Panel%20Plus) v1.0.4（MIT License，见 [LICENSE](LICENSE) 与 [NOTICE.md](NOTICE.md)）移植：保留版面与功能，数据层改为 Surge 本机 MCP。

## 连接 Surge

1. Surge 配置 `[General]` 中开启 `http-api` 与 `http-api-mcp = true`（端口默认 6171）。
2. 在脚本「连接」页填端口和 http-api 密钥。密钥只保存在本机 Keychain，不硬编码、不上传。
3. 数据走 `http://127.0.0.1:6171/v1/mcp`（initialize 握手 + session）。

## 与上游差异

- 数据源：`get_status` / `list_policy_groups` / `get_environment` / `dump_runtime_data` / `list_requests` / `test_policies` / `select_group_policy` / `set_outbound_mode`，写操作参数按工具 schema 匹配。
- Surge 无内存总量接口，内存只显示已用、不显示百分比。
- Surge 无按策略流量统计，监控策略流量显示为 —。
- 不附带 Surge 图标，小组件用 SF Symbol 占位。
- 订阅用量请求的 User-Agent 默认 `Surge`。

## 导入

https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2Fchenxi1222%2Fscripting%2Ftree%2Fmain%2Fsurge-panel-plus%22%5D
