// VPS 流量面板：经 Tailscale 内网请求 VPS 网关 /traffic（vnstat 数据）
// argument: token=xxx&policy=Home Tailnet&url=https://.../traffic
const args = {};
($argument || "").split("&").forEach((pair) => {
  const i = pair.indexOf("=");
  if (i > 0) args[pair.slice(0, i)] = decodeURIComponent(pair.slice(i + 1));
});
const url = args.url || "";
const policy = args.policy || "Home Tailnet";
const token = args.token || "";

function fmtBytes(n) {
  if (!n) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return n.toFixed(i >= 3 ? 2 : 1) + " " + units[i];
}
function fmtRate(bps) {
  if (!bps) return "0 Kbps";
  if (bps >= 1e6) return (bps / 1e6).toFixed(1) + " Mbps";
  return Math.round(bps / 1e3) + " Kbps";
}
function nowTime() {
  const d = new Date();
  const p = (n) => (n < 10 ? "0" + n : "" + n);
  return p(d.getHours()) + ":" + p(d.getMinutes());
}
function done(content) {
  $done({
    title: "𝐃𝐞𝐝𝐢𝐑𝐨𝐜𝐤 | " + nowTime(),
    content: content,
    icon: "server.rack",
    "icon-color": "#30B0C7",
  });
}

if (!url || !token) {
  done("请在模块参数里填写 url 与 token");
} else {
  // Try the configured policy first, then known Tailscale policy names,
  // so a renamed/removed policy in the profile does not break the panel.
  const candidates = [policy, "𝐌𝐮𝐬𝐞 .𝐀𝐢", "Home Tailnet"]
    .filter((name, i, arr) => name && arr.indexOf(name) === i);
  const attempt = (index) => $httpClient.get(
    { url: url, headers: { "X-Traffic-Token": token }, policy: candidates[index], timeout: 10 },
    (error, response, data) => {
      if (error || !data) {
        if (index + 1 < candidates.length) { attempt(index + 1); return; }
        done("请求失败：" + (error || "无返回数据") +
          "（策略 " + candidates.join(" / ") + "）");
        return;
      }
      if (response && response.status === 401) {
        done("请求失败：token 不正确（HTTP 401）");
        return;
      }
    let d;
    try { d = JSON.parse(data); } catch (e) {
      done("返回数据异常（HTTP " + (response && response.status) + "）");
      return;
    }
    const expiry = new Date(2027, 10, 7);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const remainDays = Math.max(0, Math.round((expiry - today) / 86400000));
    // Billing cycle resets on the 7th; gateway returns cycle usage.
    const cycle = d.cycle || d.month;
    if (!cycle || !d.today) {
      done("返回数据异常（HTTP " + (response && response.status) + "）");
      return;
    }
    let resetDays = cycle.days_remaining;
    if (resetDays === undefined || resetDays === null) {
      const nextReset = today.getDate() >= 7
        ? new Date(today.getFullYear(), today.getMonth() + 1, 7)
        : new Date(today.getFullYear(), today.getMonth(), 7);
      resetDays = Math.round((nextReset - today) / 86400000);
    }
    const lines = [
      "本月：↓ " + fmtBytes(cycle.rx) + "  ↑ " + fmtBytes(cycle.tx),
      "今日：↓ " + fmtBytes(d.today.rx) + "  ↑ " + fmtBytes(d.today.tx),
      "重置：剩余 " + resetDays + " 天",
      "到期：2027年11月7日（剩余 " + remainDays + " 天）",
    ];
      done(lines.join("\n"));
    }
  );
  attempt(0);
}
