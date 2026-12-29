import { Button, HStack, Image, List, ProgressView, Section, SecureField, Spacer, Text, TextField, useState, Widget } from "scripting"
import { clearSurgeCache } from "../surge"
import { getApiSecret, saveSecret } from "../settings"
import { WARNING } from "../theme"
import { AppState, toastOf } from "./shared"

/** `onDone` is for when the page is shown on its own rather than pushed. */
export function ConnectionPage({ app, onDone }: { app: AppState; onDone?: () => void }) {
  const [port, setPort] = useState(String(app.prefs.port))
  const [secret, setSecret] = useState("")
  const [hasSecret, setHasSecret] = useState(() => Boolean(getApiSecret()))
  const [isTesting, setIsTesting] = useState(false)
  const [problem, setProblem] = useState("")

  async function connect() {
    const next = Number(port.trim())
    if (!Number.isInteger(next) || next < 1 || next > 65535) {
      setProblem("端口是 1 到 65535 之间的数字。")
      return
    }
    setIsTesting(true)
    setProblem("")
    try {
      if (secret.trim()) {
        saveSecret(secret)
        setSecret("")
        setHasSecret(true)
      }
      clearSurgeCache()
      app.updatePrefs({ port: next })
      await app.reload({ probe: true })
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "没有保存成功，请重试。")
    } finally {
      setIsTesting(false)
    }
  }

  async function removeSecret() {
    const isConfirmed = await Dialog.confirm({ title: "移除密钥？", message: "之后需要重新输入才能连接 Surge。", confirmLabel: "移除", cancelLabel: "取消" })
    if (!isConfirmed) return
    try {
      saveSecret("")
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "没有移除成功，请重试。")
      return
    }
    clearSurgeCache()
    setHasSecret(false)
    Widget.reloadAll()
    await app.reload({ probe: true })
  }

  const { surge } = app
  const isLive = Boolean(surge && !surge.stale)
  const caps = surge?.capabilities
  const permissions: [string, boolean][] = [
    ["运行状态", Boolean(caps?.status)],
    ["策略组", Boolean(caps?.policies)],
    ["流量统计", Boolean(caps?.stats && surge?.download !== undefined)],
    ["内存", Boolean(caps?.memory && surge?.usedMemory !== undefined)],
    ["测速", Boolean(caps?.benchmark)],
    ["切换节点", Boolean(caps?.select)],
    ["切换模式", Boolean(caps?.mode)],
  ]
  const error = problem || app.surgeErr

  return (
    <List
      navigationTitle="连接"
      navigationBarTitleDisplayMode="inline"
      toolbar={onDone ? { confirmationAction: <Button title="完成" action={onDone} /> } : undefined}
      toast={onDone ? undefined : toastOf(app)}
    >
      <Section footer={<Text>在 Surge 配置 [General] 中开启 http-api 与 http-api-mcp = true，把 http-api 的端口（默认 6171）和密钥填到这里。只连接这台设备上的 Surge，密钥保存在钥匙串中。</Text>}>
        <HStack>
          <Text>端口</Text>
          <TextField title="端口" labelsHidden prompt="6171" value={port} onChanged={setPort} keyboardType="numberPad" multilineTextAlignment="trailing" />
        </HStack>
        <HStack>
          <Text>密钥</Text>
          <SecureField title="密钥" labelsHidden prompt={hasSecret ? "已保存" : "粘贴密钥"} value={secret} onChanged={setSecret} multilineTextAlignment="trailing" />
        </HStack>
      </Section>

      <Section>
        <Button disabled={isTesting} action={() => void connect()}>
          <HStack>
            <Text>{isTesting ? "正在连接" : "连接"}</Text>
            <Spacer />
            {isTesting ? <ProgressView /> : null}
          </HStack>
        </Button>
        {error && !isTesting ? (
          <Text font="subheadline" foregroundStyle={WARNING}>
            {error}
          </Text>
        ) : null}
      </Section>

      {isLive ? (
        <Section header={<Text>{`已连接${surge!.version ? ` · Surge ${surge!.version}` : ""}`}</Text>} footer={<Text>没有开放的项目，多为 Surge 版本或订阅不支持对应工具。</Text>}>
          {permissions.map(([title, isOn]) => (
            <HStack key={title} accessibilityElement="combine">
              <Text>{title}</Text>
              <Spacer />
              {isOn ? <Image systemName="checkmark" fontWeight="semibold" foregroundStyle="secondaryLabel" accessibilityLabel="可用" /> : <Text foregroundStyle="secondaryLabel">未开放</Text>}
            </HStack>
          ))}
        </Section>
      ) : null}

      {hasSecret ? (
        <Section>
          <Button title="移除密钥" role="destructive" action={() => void removeSecret()} />
        </Section>
      ) : null}
    </List>
  )
}
