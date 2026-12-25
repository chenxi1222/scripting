# Scripting 脚本合集

## surge-panel · Surge 面板

Scripting 小组件 + Surge 模块：机场流量、节点体检、模式/节点切换。
由 MaYIHEI 的 loon-panel 改造。

- Surge 模块一键安装：surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fchenxi1222%2Fscripting%2Fmain%2Fsurge-panel%2Fsurge%2Fsurge-panel.sgmodule
- Scripting 一键导入：https://www.scripting.fun/import_scripts/?urls=%5B%22https%3A%2F%2Fgithub.com%2Fchenxi1222%2Fscripting%2Ftree%2Fmain%2Fsurge-panel%22%5D

详细说明见 [surge-panel/README.md](surge-panel/README.md)。

## scripting-mcp · Scripting MCP

在 Scripting 里起一个带 token 鉴权的 MCP 服务，让 Muse 经 tailnet + VPS 网关
列出、运行、读取、写入和删除里面的脚本。

- Scripting 一键导入：https://www.scripting.fun/import_scripts/?urls=%5B%22https%3A%2F%2Fgithub.com%2Fchenxi1222%2Fscripting%2Ftree%2Fmain%2Fscripting-mcp%22%5D

详细说明见 [scripting-mcp/README.md](scripting-mcp/README.md)。

## vps-traffic · VPS 流量面板

Surge 面板模块：显示 VPS 本月（计费周期）与今日上下行、重置与到期时间，
数据经 Tailscale 内网从 VPS 网关获取。安装后需在模块参数里填 token 与接口地址。

- Surge 模块一键安装：surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fchenxi1222%2Fscripting%2Fmain%2Fvps-traffic%2Fvps-traffic.sgmodule

详细说明见 [vps-traffic/README.md](vps-traffic/README.md)。

## xuipulse · XuiPulse 服务器监控

Scripting 小组件：监控服务器 CPU、内存、磁盘、计费周期流量与 Xray 状态（SSH 直连或 3x-ui 面板 MCP）。基于 xiaowen13d 的 XuiPulse 修改，底部显示计费周期上下行总流量。

- Scripting 一键导入：https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2Fchenxi1222%2Fscripting%2Ftree%2Fmain%2Fxuipulse%22%5D
