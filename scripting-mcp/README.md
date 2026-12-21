# Scripting MCP

在 Scripting 里起一个 MCP 服务，让 Muse 经 tailnet + VPS 网关操作里面的脚本。

## 使用

1. 一键导入：https://www.scripting.fun/import_scripts/?urls=%5B%22https%3A%2F%2Fgithub.com%2Fchenxi1222%2Fscripting%2Ftree%2Fmain%2Fscripting-mcp%22%5D
   （或把本目录打包成 zip 手动导入。）
2. 运行「Scripting MCP」，首次运行按提示设置一个强 token（只存本机钥匙串，不要发到聊天里；之后在 Muse 的安全录入页填同一个 token）。
3. 首次监听如弹本地网络权限，允许。
4. 点「最小化 (保持运行)」，服务在后台继续监听 8765 端口。iOS 仍可能杀掉 App，被杀后重新打开本脚本即可。
5. 告诉 Muse 已运行，Muse 注册连接器并验证。

## 工具

- `list_scripts`：列出所有脚本（只读）
- `run_script`：运行指定脚本并拿返回值（可带参数）
- `get_script`：读脚本文件（只读）
- `save_script`：写入/更新脚本（写操作，Muse 侧逐次确认）
- `delete_script`：删除脚本项目（写操作，Muse 侧逐次确认；不能删本服务自身）

## 安全

- Bearer token 鉴权，无 token 一律 401。
- 链路只走 tailnet（Serve https → VPS 网关 → 手机 8765），不暴露公网。
- token 等于 Scripting 的完全控制权，保管好，不要外发。
