import { ControlWidget, ControlWidgetToggle } from "scripting"
import { ToggleGlobalModeIntent } from "./app_intents"
import { cachedSurge, loadSurge } from "./surge"

async function run() {
  const { data } = await Promise.race([
    loadSurge({ full: false }),
    new Promise<{ data: null; error: string }>((resolve) => setTimeout(() => resolve({ data: null, error: "" }), 4_000)),
  ])
  const isGlobal = (data ?? cachedSurge())?.mode === 2
  ControlWidget.present(
    <ControlWidgetToggle
      intent={ToggleGlobalModeIntent({ value: !isGlobal })}
      label={{ title: "Surge 全局模式", systemImage: isGlobal ? "globe" : "arrow.triangle.branch" }}
      activeValueLabel={{ title: "全局代理" }}
      inactiveValueLabel={{ title: "自动分流" }}
    />,
  )
}

run()
