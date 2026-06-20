import type { ReliabilityBin } from '@/lib/queries'

// Hand-built reliability diagram: predicted probability (x) vs observed frequency (y).
// Points on the dashed diagonal are perfectly calibrated.
export default function ReliabilityChart({ bins }: { bins: ReliabilityBin[] }) {
  const P = 22
  const S = 176
  const X = (v: number) => P + v * S
  const Y = (v: number) => P + S - v * S
  const pts = bins.filter((b) => b.count > 0).sort((a, b) => a.mean_predicted - b.mean_predicted)

  return (
    <svg viewBox="0 0 220 220" className="w-full max-w-[340px]" role="img" aria-label="reliability diagram">
      {/* axes */}
      <line x1={X(0)} y1={Y(0)} x2={X(1)} y2={Y(0)} stroke="var(--bd)" />
      <line x1={X(0)} y1={Y(0)} x2={X(0)} y2={Y(1)} stroke="var(--bd)" />
      {/* perfect-calibration diagonal */}
      <line x1={X(0)} y1={Y(0)} x2={X(1)} y2={Y(1)} stroke="var(--mut)" strokeWidth={1.5} strokeDasharray="4 4" />
      {/* our curve */}
      {pts.map((p, i) =>
        i > 0 ? (
          <line
            key={`l${i}`}
            x1={X(pts[i - 1].mean_predicted)}
            y1={Y(pts[i - 1].observed)}
            x2={X(p.mean_predicted)}
            y2={Y(p.observed)}
            stroke="var(--home)"
            strokeWidth={2.5}
          />
        ) : null
      )}
      {pts.map((p, i) => (
        <circle
          key={`c${i}`}
          cx={X(p.mean_predicted)}
          cy={Y(p.observed)}
          r={4}
          fill="var(--home)"
          stroke="var(--bg)"
          strokeWidth={1.5}
        />
      ))}
    </svg>
  )
}
