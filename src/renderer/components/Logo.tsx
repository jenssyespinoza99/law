import logo from '../logo.png'

export function LogoMark({ size = 28 }: { size?: number }) {
  return <img src={logo} width={size} height={size} alt="LAW" draggable={false} className="select-none" />
}

export function Wordmark() {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={30} />
      <span className="text-[13px] text-muted-foreground">Five minds, one answer</span>
    </div>
  )
}
