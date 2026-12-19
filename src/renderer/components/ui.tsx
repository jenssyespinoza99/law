import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'

export const cn = (...v: ClassValue[]) => twMerge(clsx(v))

type BtnVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'
const btn: Record<BtnVariant, string> = {
  primary: 'bg-primary text-primary-foreground hover:bg-neutral-200',
  secondary: 'bg-muted text-foreground hover:bg-neutral-700/70',
  outline: 'border border-white/15 text-foreground hover:bg-white/5',
  ghost: 'text-muted-foreground hover:text-foreground hover:bg-white/5',
  danger: 'bg-red-500/15 text-red-300 hover:bg-red-500/25'
}
export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'icon' }) {
  return (
    <button
      {...p}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none select-none cursor-default',
        size === 'sm' && 'h-8 px-3 text-[13px]',
        size === 'md' && 'h-9 px-4 text-sm',
        size === 'icon' && 'h-8 w-8',
        btn[variant],
        className
      )}
    />
  )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-3xl bg-card p-6', className)}>{children}</div>
}
export function CardTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-5">
      <h3 className="text-[17px] font-semibold tracking-tight">{children}</h3>
      {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
    </div>
  )
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input
    ref={ref}
    {...p}
    className={cn(
      'h-9 w-full rounded-full bg-input px-4 text-sm text-foreground placeholder:text-subtle outline-none ring-0 focus:bg-white/[0.09] transition-colors',
      className
    )}
  />
))

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea
    ref={ref}
    {...p}
    className={cn(
      'w-full resize-none rounded-2xl bg-input px-4 py-3 text-sm text-foreground placeholder:text-subtle outline-none focus:bg-white/[0.09] transition-colors',
      className
    )}
  />
))

export function Label({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between">
      <span className="text-sm font-medium">{children}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  )
}

export function Badge({ children, tone = 'default', className }: { children: ReactNode; tone?: 'default' | 'green' | 'amber' | 'red' | 'outline'; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap',
        tone === 'default' && 'bg-muted text-foreground',
        tone === 'outline' && 'border border-white/15 text-muted-foreground',
        tone === 'green' && 'bg-emerald-500/10 text-emerald-300',
        tone === 'amber' && 'bg-amber-500/10 text-amber-300',
        tone === 'red' && 'bg-red-500/10 text-red-300',
        className
      )}
    >
      {children}
    </span>
  )
}

export function Dot({ status }: { status: 'idle' | 'thinking' | 'done' | 'error' | 'skipped' | 'ready' | 'off' }) {
  return (
    <span
      className={cn(
        'inline-block h-2 w-2 shrink-0 rounded-full',
        status === 'thinking' && 'bg-amber-400 pulse-dot',
        (status === 'done' || status === 'ready') && 'bg-emerald-400',
        status === 'error' && 'bg-red-400',
        (status === 'idle' || status === 'skipped' || status === 'off') && 'bg-neutral-600'
      )}
    />
  )
}

export function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-40',
        checked ? 'bg-primary' : 'bg-neutral-700'
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 h-4 w-4 rounded-full transition-all',
          checked ? 'left-[18px] bg-neutral-900' : 'left-0.5 bg-neutral-300'
        )}
      />
    </button>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: { value: T; label: string; title?: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="inline-flex h-8 items-center rounded-full bg-input p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-7 rounded-full px-3 text-[13px] font-medium transition-colors cursor-default',
            value === o.value ? 'bg-muted text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Progress({ value, className }: { value: number; className?: string }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-neutral-800', className)}>
      <div className={cn('h-full rounded-full transition-all', v >= 90 ? 'bg-red-400' : v >= 70 ? 'bg-amber-300' : 'bg-neutral-300')} style={{ width: `${v}%` }} />
    </div>
  )
}

export function Select({ value, onChange, options, className }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; className?: string }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn('h-9 w-full appearance-none rounded-full bg-input px-4 text-sm text-foreground outline-none focus:bg-white/[0.09]', className)}
      style={{ backgroundImage: 'url("data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23a1a1a1%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>")', backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center' }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-neutral-900">
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Modal({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div className="w-[440px] max-w-[90vw] rounded-3xl border border-white/10 bg-card p-6 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}

export const money = (n: number, digits = 2) =>
  `$${(n || 0).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
export const moneySmart = (n: number) => (n > 0 && n < 0.01 ? '<$0.01' : money(n))
