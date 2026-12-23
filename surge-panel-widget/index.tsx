import { Script, Navigation, NavigationStack, ScrollView, VStack, HStack, Text, Image, Button, SecureField, RoundedRectangle, useState, Widget } from 'scripting'
import type { Color, DynamicShapeStyle } from 'scripting'
import { hasKey, saveKey, mcp } from './client'

const BLUE: Color = '#0A84FF', GREEN: Color = '#34A853', ORANGE: Color = '#FF9500'
const T1: DynamicShapeStyle = { light: '#1C1C1E', dark: '#FFFFFF' }
const T2: DynamicShapeStyle = { light: '#6E6E73', dark: '#98989F' }
const CARD: DynamicShapeStyle = { light: '#F2F2F7', dark: '#2C2C2E' }

function Main() {
  const [key, setKey] = useState('')
  const [ready, setReady] = useState(hasKey())
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  async function test() {
    if (busy || !key.trim()) return
    setBusy(true); setNotice('')
    try {
      const st = await mcp('get_status', {}, key.trim())
      if (!st.profile && !st.mode) throw Error('未返回 Surge 状态')
      saveKey(key); setKey(''); setReady(true)
      Widget.reloadAll()
      setNotice('Surge 连接成功，Key 已保存在本机 Keychain。现在添加桌面小组件选本脚本。')
    } catch (e) { setNotice(e instanceof Error ? e.message : '连接失败') }
    setBusy(false)
  }
  return (
    <NavigationStack>
      <ScrollView navigationTitle="Surge Panel" navigationBarTitleDisplayMode="inline">
        <VStack alignment="leading" spacing={14} padding={16}>
          <VStack alignment="leading" spacing={10} padding={13} frame={{ maxWidth: 'infinity', alignment: 'leading' }}
            background={<RoundedRectangle cornerRadius={14} fill={CARD} />}>
            <Text font={17} fontWeight="semibold" foregroundStyle={T1}>Surge 连接</Text>
            <HStack spacing={6}>
              <Image systemName="server.rack" foregroundStyle={BLUE} />
              <Text font={14} foregroundStyle={T1}>127.0.0.1:6171</Text>
              <Image systemName={ready ? 'checkmark.circle.fill' : 'key.fill'} foregroundStyle={ready ? GREEN : ORANGE} />
            </HStack>
            <SecureField title="API Key" prompt={ready ? '填入新 Key 以替换' : '粘贴 Surge http-api Key'} value={key} onChanged={setKey} />
            <Button title="测试连接并保存" action={() => void test()} disabled={busy || !key.trim()} />
            <Text font={12} foregroundStyle={T2}>需 Surge 配置开启 http-api 与 http-api-mcp = true。Key 只保存在此设备 Keychain，不随项目导出。</Text>
          </VStack>
          {notice ? <Text font={12} foregroundStyle={notice.includes('成功') ? GREEN : ORANGE}>{notice}</Text> : null}
        </VStack>
      </ScrollView>
    </NavigationStack>
  )
}
async function main() { await Navigation.present(<Main />); Script.exit() }
void main()
