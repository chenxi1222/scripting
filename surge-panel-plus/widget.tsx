import { Widget } from "scripting"
import { Activity, cachedActivity, loadActivity } from "./activity"
import { readSurgeIcon } from "./icon"
import { cachedSurge, consumeForceRefresh, loadSurge, SurgeData, readActionNote, recentSurge } from "./surge"
import { checkPlanAlerts, listPlanViews, PlanView, syncDuePlans } from "./plans"
import { Family, getLook, getPrefs } from "./settings"
import { renderWidget, resolveKind } from "./widgets/registry"

function normalizeFamily(raw: string): Family {
  if (raw === "systemExtraLarge") return "systemLarge"
  if (
    raw === "systemSmall" ||
    raw === "systemMedium" ||
    raw === "systemLarge" ||
    raw === "accessoryCircular" ||
    raw === "accessoryRectangular" ||
    raw === "accessoryInline"
  ) {
    return raw
  }
  return "systemMedium"
}

async function run() {
  const prefs = getPrefs()
  const family = normalizeFamily(Widget.family)
  const kind = resolveKind(Widget.parameter, family)
  const forced = consumeForceRefresh()

  let plans: PlanView[] = listPlanViews()
  let activity: Activity | null = null
  // The overview only needs it to find the groups in use.
  const needsActivity = kind.needsActivity && (kind.id !== "overview" || prefs.fillGroups)
  const reading = needsActivity ? Promise.race([loadActivity(), new Promise<null>((resolve) => setTimeout(() => resolve(null), 9_000))]) : null
  let surge: SurgeData | null = null
  let surgeErr = ""
  // On the Lock Screen the route fills in until there is a subscription.
  if (kind.needsSurge || !plans.length) {
    const freshCache = !forced ? recentSurge(55_000) : null
    if (freshCache) {
      surge = freshCache
    } else {
      const result = await Promise.race([
        loadSurge(),
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 9_000)),
      ])
      surge = result ? result.data : cachedSurge()
      surgeErr = result ? result.error : "读取超时"
    }
  }

  if (kind.id === "overview") await readSurgeIcon()
  if (reading) activity = (await reading) ?? cachedActivity()

  if (plans.length) {
    const synced = await Promise.race([
      syncDuePlans(false).catch(() => plans),
      new Promise<PlanView[]>((resolve) => setTimeout(() => resolve(plans), 7_000)),
    ])
    plans = synced
    await checkPlanAlerts(plans, prefs.alerts).catch(() => {})
  }

  const view = renderWidget(kind, family, {
    inApp: false,
    surge,
    surgeErr,
    activity,
    plans,
    look: getLook(),
    prefs,
    note: readActionNote(),
  })

  Widget.present(view, {
    policy: "after",
    date: new Date(Date.now() + prefs.refresh * 60_000),
  })
}

run()
