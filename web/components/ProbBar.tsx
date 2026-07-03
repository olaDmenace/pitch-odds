import { pct } from '@/lib/format'

export default function ProbBar({
  home, draw, away, size = 'lg',
}: { home: number; draw: number; away: number; size?: 'lg' | 'sm' }) {
  const h = size === 'lg' ? 'h-12 rounded-xl' : 'h-2 rounded'
  const seg = (w: number, color: string, label: string, val: number, on: string) => (
    <div
      style={{ width: `${w * 100}%`, background: `var(${color})`, transformOrigin: 'left',
               animation: 'grow 1s cubic-bezier(.16,1,.3,1) both' }}
      className={size === 'lg' ? 'flex flex-col justify-center pl-4' : ''}
    >
      {size === 'lg' && (
        <>
          <b className="font-display text-[22px] font-extrabold leading-none" style={{ color: `var(${on})` }}>{pct(val)}</b>
          <small className="text-[11px] uppercase tracking-wider" style={{ color: `var(${on})`, opacity: 0.85 }}>{label}</small>
        </>
      )}
    </div>
  )
  return (
    <div
      role="img"
      aria-label={`Home win ${pct(home)}, draw ${pct(draw)}, away win ${pct(away)}`}
      className={`flex overflow-hidden ${h}`}
      style={{ background: 'var(--surface)' }}
    >
      {seg(home, '--home', 'Home win', home, '--on-home')}
      {seg(draw, '--draw', 'Draw', draw, '--ink')}
      {seg(away, '--away', 'Away win', away, '--ink')}
    </div>
  )
}
