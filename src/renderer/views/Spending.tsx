import { useMemo } from 'react'
import { PROVIDERS, PROVIDER_INFO, type Settings, type UsageEntry } from '../../shared/types'
import { Card, CardTitle, Progress, money, moneySmart } from '../components/ui'

export default function SpendingView({ usage, settings }: { usage: UsageEntry[]; settings: Settings }) {
  const d = useMemo(() => {
    const now = new Date()
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const month = usage.filter((u) => u.ts >= monthStart)
    const total = month.reduce((s, u) => s + u.cost, 0)
    const today = usage.filter((u) => u.ts >= dayStart).reduce((s, u) => s + u.cost, 0)
    const byProvider = PROVIDERS.map((p) => ({ p, cost: month.filter((u) => u.provider === p).reduce((s, u) => s + u.cost, 0), calls: month.filter((u) => u.provider === p).length }))
    const days: { label: string; cost: number }[] = []
    for (let i = 13; i >= 0; i--) {
      const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i).getTime()
      const e = s + 86400000
      days.push({ label: new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), cost: usage.filter((u) => u.ts >= s && u.ts < e).reduce((a, u) => a + u.cost, 0) })
    }
    const dayOfMonth = now.getDate()
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    const projected = dayOfMonth > 0 ? (total / dayOfMonth) * daysInMonth : 0
    const jobs = new Set(month.map((u) => u.jobId)).size
    return { total, today, byProvider, days, projected, jobs }
  }, [usage])

  const cap = settings.monthlyCap
  const maxP = Math.max(0.0001, ...d.byProvider.map((x) => x.cost))
  const maxD = Math.max(0.0001, ...d.days.map((x) => x.cost))

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-6xl grid-cols-3 gap-4 px-8 py-8">
        <Card className="col-span-1">
          <div className="text-sm text-muted-foreground">Spent this month</div>
          <div className="mt-1 text-[40px] font-semibold leading-tight tracking-tight tabular-nums">{money(d.total)}</div>
          <div className="mt-4 flex justify-between text-xs text-muted-foreground">
            <span>{Math.round((d.total / cap) * 100)}% of cap</span>
            <span>{money(cap, 0)}</span>
          </div>
          <Progress value={(d.total / cap) * 100} className="mt-2" />
          <div className="mt-6 space-y-3 rounded-2xl bg-white/[0.03] p-4 text-sm">
            <Row label="Today" value={money(d.today)} />
            <Row label="Jobs this month" value={String(d.jobs)} />
            <Row label="Projected by month end" value={money(d.projected)} warn={d.projected > cap} />
            <Row label="Left before cap" value={money(Math.max(0, cap - d.total))} />
          </div>
        </Card>

        <Card className="col-span-2">
          <CardTitle sub="Last 14 days">Daily spend</CardTitle>
          <div className="flex h-56 items-end gap-2">
            {d.days.map((x, i) => (
              <div key={i} className="group flex flex-1 flex-col items-center gap-2">
                <div className="relative flex h-48 w-full items-end">
                  <div
                    className={`w-full rounded-xl transition-colors ${i === d.days.length - 1 ? 'bg-neutral-300' : 'bg-neutral-700 group-hover:bg-neutral-600'}`}
                    style={{ height: `${Math.max(4, (x.cost / maxD) * 100)}%` }}
                    title={`${x.label}: ${money(x.cost)}`}
                  />
                </div>
                <span className="text-[10px] text-subtle">{x.label.split(' ')[1]}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="col-span-3">
          <CardTitle sub="This month, by AI">Where the money went</CardTitle>
          <div className="space-y-4">
            {d.byProvider.map(({ p, cost, calls }) => (
              <div key={p} className="grid grid-cols-[140px_1fr_90px_70px] items-center gap-4 text-sm">
                <span className="font-medium">{PROVIDER_INFO[p].name}</span>
                <div className="h-2 overflow-hidden rounded-full bg-neutral-800">
                  <div className="h-full rounded-full bg-neutral-300" style={{ width: `${(cost / maxP) * 100}%` }} />
                </div>
                <span className="text-right tabular-nums">{moneySmart(cost)}</span>
                <span className="text-right text-xs text-muted-foreground tabular-nums">{calls} calls</span>
              </div>
            ))}
          </div>
          <p className="mt-6 text-xs text-subtle">
            These numbers are calculated from the tokens each company reports and the prices in Settings. Each company's own billing page is the final word, and it's worth setting a hard limit there too.
          </p>
        </Card>
      </div>
    </div>
  )
}

function Row({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={`tabular-nums ${warn ? 'text-amber-300' : ''}`}>{value}</span>
    </div>
  )
}
