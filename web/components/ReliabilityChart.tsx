import type { CSSProperties } from 'react'
import type { ReliabilityBin } from '@/lib/queries'

const pc = (v: number) => `${Math.round(v * 100)}%`

// Hand-built reliability diagram: predicted probability (x) vs observed frequency (y).
// Points on the dashed diagonal are perfectly calibrated. The model line is ink and draws
// left to right once on mount; the diagonal stays faint. Every point's real values are in
// the aria-label.
export default function ReliabilityChart({ bins }: { bins: ReliabilityBin[] }) {
  const L = 30
  const T = 8
  const S = 176
  const X = (v: number) => L + v * S
  const Y = (v: number) => T + S - v * S
  const pts = bins.filter((b) => b.count > 0).sort((a, b) => a.mean_predicted - b.mean_predicted)

  const d = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${X(p.mean_predicted).toFixed(1)} ${Y(p.observed).toFixed(1)}`)
    .join(' ')
  // Path length in viewBox units, for the stroke-dashoffset draw.
  const len =
    Math.ceil(
      pts.reduce(
        (sum, p, i) =>
          i === 0
            ? 0
            : sum +
              Math.hypot(
                X(p.mean_predicted) - X(pts[i - 1].mean_predicted),
                Y(p.observed) - Y(pts[i - 1].observed)
              ),
        0
      )
    ) + 1

  const label =
    pts.length === 0
      ? 'Reliability diagram: no data yet'
      : `Reliability diagram, predicted against observed: ${pts
          .map((p) => `predicted ${pc(p.mean_predicted)} happened ${pc(p.observed)} of the time`)
          .join('; ')}`

  return (
    <svg viewBox="0 0 214 206" className="w-full max-w-[380px]" role="img" aria-label={label}>
      {/* half-way guides */}
      <line x1={X(0)} y1={Y(0.5)} x2={X(1)} y2={Y(0.5)} stroke="var(--bd)" strokeWidth={0.75} />
      <line x1={X(0.5)} y1={Y(0)} x2={X(0.5)} y2={Y(1)} stroke="var(--bd)" strokeWidth={0.75} />
      {/* axes */}
      <line x1={X(0)} y1={Y(0)} x2={X(1)} y2={Y(0)} stroke="var(--bd)" />
      <line x1={X(0)} y1={Y(0)} x2={X(0)} y2={Y(1)} stroke="var(--bd)" />
      {/* axis values */}
      <g aria-hidden="true" fill="var(--mut)" fontSize={8} fontWeight={600}>
        {[0, 0.5, 1].map((v) => (
          <text key={`x${v}`} x={X(v)} y={Y(0) + 13} textAnchor={v === 0 ? 'start' : v === 1 ? 'end' : 'middle'}>
            {pc(v)}
          </text>
        ))}
        {[0.5, 1].map((v) => (
          <text key={`y${v}`} x={X(0) - 5} y={Y(v) + 3} textAnchor="end">
            {pc(v)}
          </text>
        ))}
      </g>
      {/* perfect-calibration diagonal */}
      <line
        x1={X(0)}
        y1={Y(0)}
        x2={X(1)}
        y2={Y(1)}
        stroke="var(--faint)"
        strokeWidth={1}
        strokeDasharray="3 4"
      />
      {/* the model's curve */}
      {pts.length > 1 && (
        <path
          d={d}
          fill="none"
          stroke="var(--ink)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          className="anim-draw"
          style={{ '--len': len } as CSSProperties}
        />
      )}
      <g className="anim-fade" style={{ '--delay': '620ms' } as CSSProperties}>
        {pts.map((p, i) => (
          <circle
            key={i}
            cx={X(p.mean_predicted)}
            cy={Y(p.observed)}
            r={3.5}
            fill="var(--ink)"
            stroke="var(--bg)"
            strokeWidth={1.5}
          />
        ))}
      </g>
    </svg>
  )
}
