# vps-traffic · VPS 流量面板

Surge 面板模块：在面板页显示 VPS 本月（计费周期，每月 7 日重置）与今日
上下行流量、重置剩余天数与到期时间。数据由 VPS 上 vnstat 记录，经
Tailscale 内网的网关接口 `/traffic` 获取，不走公网。

## 安装

- Surge 模块一键安装：surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fchenxi1222%2Fscripting%2Fmain%2Fvps-traffic%2Fvps-traffic.sgmodule
- 或在 Surge 模块页手动添加远程模块，地址：
  https://raw.githubusercontent.com/chenxi1222/scripting/main/vps-traffic/vps-traffic.sgmodule

## 填写参数

安装/启用时在模块参数里填写：

- `token`：流量接口令牌（必填）。从你本地已有的模块文件 argument 里复制，
  不要把 token 发到公开渠道。
- `url`：流量接口地址（必填），形如 `https://你的tailnet域名/traffic`。
- `policy`：Tailscale 策略名，默认 `Home Tailnet`，改名过就填实际名称。

填好后启用模块，在 Surge 面板页查看「VPS 流量」面板，每 60 秒刷新。

## 说明

- 仓库里不含 token 与接口地址，两者都只存在你手机的模块参数里。
- 接口只经 tailnet 可达且需要 token 鉴权，公网访问不到。
