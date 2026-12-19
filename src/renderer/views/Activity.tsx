import { useMemo, useState } from 'react'
import { PROVIDER_INFO, type UsageEntry } from '../../shared/types'
import { Badge, Card, CardTitle, Dot, Input, moneySmart } from '../components/ui'

export default function ActivityView({ usage }: { usage: UsageEntry[] }) {
  const [q, setQ] = useState('')
  const rows = useMemo(() => {
    const s = q.toLowerCase()
    return [...usage]
      .reverse()
      .filter((u) => !s || `${u.provider} ${u.model} ${u.step} ${u.error ?? ''}`.toLowerCase().includes(s))
      .slice(0, 500)
  }, [usage, q])

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-8 py-8">
        <Card>
          <div className="flex items-start justify-between gap-4">
            <CardTitle sub="Every call each AI made: which model, which step, tokens and cost.">Activity log</CardTitle>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter…" className="w-56" />
          </div>
          {rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">Nothing yet. Run a job and every call shows up here.</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-3 font-medium">When</th>
                  <th className="pb-3 font-medium">AI</th>
                  <th className="pb-3 font-medium">Step</th>
                  <th className="pb-3 font-medium">Model</th>
                  <th className="pb-3 text-right font-medium">Tokens in / out</th>
                  <th className="pb-3 text-right font-medium">Cost</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id} className="border-t border-white/[0.05]">
                    <td className="py-2.5 text-muted-foreground tabular-nums">
                      {new Date(u.ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    </td>
                    <td className="py-2.5">
                      <span className="flex items-center gap-2">
                        <Dot status={u.ok ? 'done' : 'error'} />
                        {PROVIDER_INFO[u.provider].name}
                      </span>
                    </td>
                    <td className="py-2.5 text-muted-foreground">{u.step}</td>
                    <td className="max-w-[220px] truncate py-2.5 font-mono text-xs text-muted-foreground" title={u.error ?? u.model}>
                      {u.ok ? u.model : <span className="text-red-300">{u.error}</span>}
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                      {u.inputTokens.toLocaleString()} / {u.outputTokens.toLocaleString()}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      {moneySmart(u.cost)} {!u.priced && <Badge tone="amber" className="ml-1">est.</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  )
}
