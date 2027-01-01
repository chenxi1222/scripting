# Surge Tailscale 外部反射模块

替代 Surge 6.2.0+ 移除的 `[IP Rewrite] reflect` 回环：将 `10.7.0.1` 流量经 Tailscale 反射主机回环到本机（如 SideStore 刷新时关 Local VPN、Surge 保持唯一 VPN）。

上游项目（MIT）：https://github.com/passeway/surge-tailscale-reflect
反射主机部署、子网路由批准等完整步骤见上游仓库。

## 导入

模块链接：
https://raw.githubusercontent.com/chenxi1222/scripting/main/surge-reflect/surge-reflect.sgmodule

## 使用说明

1. 导入时将 `policy` 参数改为你主配置 `[Proxy]` 中实际的 Tailscale 策略名（一字不差，含特殊字符与空格）。默认占位名 `MyTailscale` 不是可用策略，不改规则不会生效。
2. 主配置 `[Tailscale <section-name>]` 段内另加（Surge 6.2.0+）：
   - `allow-peer-access = true`
   - `peer-passthrough-ports = 49152-65535`
   不要把本地服务端口（如 Surge HTTP API）加进直通范围。
3. 反射主机需已部署上游服务并通告 `10.7.0.1/32` 子网路由，且已在 Tailscale 后台批准。
4. 模块全局关闭 `ipv6-vif`；IPv6 场景异常时先排查或停用本模块。
