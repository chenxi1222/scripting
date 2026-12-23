import { Navigation, NavigationStack, ScrollView, Script, Widget, VStack, Text, SecureField, Button, useState, RoundedRectangle } from 'scripting'
import { hasKey, read, saveToken } from './client'
import { diagnose, refreshIP, sampleDetails } from './checks'

function Setup() {
  const dismiss = Navigation.useDismiss()
  const details=sampleDetails()
  const [input, change] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, show] = useState(hasKey() ? '已保存 Key。仅在更换时需要重新输入。' : '请填 Surge 配置 [General] 里 http-api 的 Key（需 http-api-mcp = true）。')
  async function save() {
    if (busy) return
    const token = input.trim().replace(/^Bearer\s+/i,'').trim()
    if (!token) return show('请先粘贴 MCP Key。')
    setBusy(true)
    try {
      const status = await read('get_status', {}, token)
      if (!status?.mode) throw Error()
      saveToken(token)
      change('')
      Widget.reloadAll()
      show('已连接 Surge，Key 已保存到钥匙串。返回桌面点 ↻ 即可测速。')
    } catch (e) {
      show(e instanceof Error && e.message === '检查授权' ? '授权失败，请重新复制 MCP Key。' :
        e instanceof Error && e.message === '握手失败' ? 'MCP 握手失败，请确认 Surge 版本支持 http-api-mcp。' :
        e instanceof Error && e.message === '检查权限' ? 'MCP 未开启或订阅不支持（403）。' :
        e instanceof Error && e.message === '钥匙串不可用' ? '无法保存，请检查钥匙串。' :
        '连接失败，请检查 Surge 正在运行、http-api 端口 6171 且 http-api-mcp 已开启。')
    } finally { setBusy(false) }
  }
  async function check(ipOnly=false) {
    if (busy) return
    if (!hasKey()) return show('请先验证并保存 Key。')
    setBusy(true)
    try { show(await (ipOnly?refreshIP:diagnose)(show)); Widget.reloadAll() }
    catch { show('检测未完成，请检查本机 MCP、策略读取权限和钥匙串。') }
    finally { setBusy(false) }
  }
  return <NavigationStack><ScrollView><VStack alignment="leading" spacing={12} padding={20}>
    <Text font={14} foregroundStyle="#3688EF">Surge Radar · 1.0.0</Text>
    <Text font={26} fontWeight="bold">设置 MCP Key</Text>
    <Text font={15}>{message}</Text>
    <SecureField title="MCP Key" prompt="在这里粘贴 Surge http-api Key" value={input} onChanged={change}
      padding={14} background={<RoundedRectangle cornerRadius={12} fill={{light:'#EAF2FF',dark:'#20344C'}}/>}/>
    <Button action={save} buttonStyle="plain">
      <Text font={17} fontWeight="semibold" foregroundStyle="#FFFFFF" padding={14}
        frame={{maxWidth:'infinity'}} background={<RoundedRectangle cornerRadius={12} fill="#0967D2"/>}>
        {busy ? '正在验证…' : '验证并保存 Key'}
      </Text>
    </Button>
    <Text font={13} foregroundStyle="#85858C">Key 仅发送到本机 127.0.0.1:6171，不回显。</Text>
    <Text font={18} fontWeight="semibold">网络诊断</Text>
    {details ? <Text font={13}>{details}</Text> : null}
    <Text font={13}>IP 查询按需依次访问 ipapi.is、IPQuery、ipwho.is 和 IPinfo。各服务可见本次请求的来源 IP。完整检测还会解析 example.net 并访问 12 个服务首页。结果显示 1 小时。</Text>
    <Button title="仅重查 IP" action={()=>check(true)}/>
    <Button title="完整联网检测" action={()=>check(false)}/>
    <Text font={12}>ipapi.is 按风险标记估算纯净度。IPQuery 以 100 减去其风险分，两者口径不同。ipwho.is、IPinfo 仅提供基础属性。底部时间为 IP 样本时间。点击组件底部 IP 检测可直接重查 IP。</Text>
    <Text font={12}>仅重查 IP 不更新 DNS 和服务状态。OK 表示首页返回 2xx。地区来自响应头，≈ 表示推断。IP 属性未分类表示数据源没有确认网络类型。点大组件右上卡片的延迟行可单独测速。</Text>
    <Button title="关闭设置" action={() => dismiss()}/>
  </VStack></ScrollView></NavigationStack>
}
async function main() {
  try {
    await Navigation.present({element:<Setup/>,modalPresentationStyle:'fullScreen'})
  } catch {
    await Dialog.alert({title:'Surge Radar 1.0.0',message:'设置页面启动失败。请在 Scripting 内运行此脚本，并检查应用版本。'})
  }
  Script.exit()
}
void main()

