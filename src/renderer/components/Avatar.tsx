import { createContext, useContext } from 'react'
import { BadgeCheck, Crown, Layers, Lightbulb, Swords, type LucideIcon } from 'lucide-react'
import type { ProviderId } from '../../shared/types'
import { cn } from './ui'

/** Original role icons, shown until the user picks their own picture. */
const ROLE_ICON: Record<ProviderId, LucideIcon> = {
  claude: Crown,
  chatgpt: Lightbulb,
  gemini: Layers,
  grok: Swords,
  perplexity: BadgeCheck
}

export const AvatarContext = createContext<Partial<Record<ProviderId, string>>>({})

export function Avatar({ p, size = 28, className }: { p: ProviderId; size?: number; className?: string }) {
  const custom = useContext(AvatarContext)[p]
  const Icon = ROLE_ICON[p]
  return (
    <div
      className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-neutral-200', className)}
      style={{ width: size, height: size }}
    >
      {custom ? (
        <img src={custom} alt="" draggable={false} className="h-full w-full object-cover" />
      ) : (
        <Icon size={Math.round(size * 0.5)} strokeWidth={1.8} />
      )}
    </div>
  )
}

/** Shrinks a picked image to a small square PNG so settings stay light. */
export function imageToAvatar(file: File, size = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = c.height = size
      const ctx = c.getContext('2d')!
      const s = Math.min(img.width, img.height)
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = () => reject(new Error('That file is not an image.'))
    img.src = url
  })
}
