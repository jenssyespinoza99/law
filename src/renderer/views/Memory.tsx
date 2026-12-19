import { useState } from 'react'
import { Check } from 'lucide-react'
import type { Settings } from '../../shared/types'
import { api } from '../api'
import { Button, Card, CardTitle, Textarea } from '../components/ui'

export default function MemoryView({ settings, onSettings }: { settings: Settings; onSettings: (s: Settings) => void }) {
  const [text, setText] = useState(settings.memory)
  const [saved, setSaved] = useState(false)
  const dirty = text !== settings.memory
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-8 py-8">
        <Card>
          <CardTitle sub="All five AIs read this before every job, so none of them starts from zero. Put who you are, your businesses, how you like answers, and anything they should always know.">
            Shared memory
          </CardTitle>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={20}
            placeholder={'Example:\n- I run call center / lead-gen operations for home-improvement companies.\n- I build my own systems (Next.js, Supabase, Vercel).\n- Be direct, no sugarcoating.'}
            className="font-mono text-[13px] leading-relaxed"
          />
          <div className="mt-4 flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {text.length.toLocaleString()} characters · roughly {Math.ceil(text.length / 4).toLocaleString()} tokens added to each call
            </span>
            <Button
              variant="primary"
              disabled={!dirty}
              onClick={async () => {
                onSettings(await api().saveSettings({ ...settings, memory: text }))
                setSaved(true)
                setTimeout(() => setSaved(false), 1500)
              }}
            >
              {saved ? (
                <>
                  <Check size={15} /> Saved
                </>
              ) : (
                'Save memory'
              )}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  )
}
