export default function Heatmap({ matrix, homeName, awayName }: { matrix: number[][]; homeName: string; awayName: string }) {
  const N = 5
  let max = 0
  for (let x = 0; x <= N; x++) for (let y = 0; y <= N; y++) max = Math.max(max, matrix[x]?.[y] ?? 0)
  const cell = (v: number) => {
    const a = max > 0 ? 0.06 + (v / max) * 0.92 : 0.06
    return `rgba(198,241,53,${a.toFixed(3)})`
  }
  return (
    <div>
      <div className="grid max-w-[430px] gap-1" style={{ gridTemplateColumns: `auto repeat(${N + 1}, 1fr)` }}>
        <div />
        {Array.from({ length: N + 1 }, (_, x) => <div key={`hx${x}`} className="grid place-items-center text-[11px] text-mut">{x}</div>)}
        {Array.from({ length: N + 1 }, (_, y) => (
          <Row key={`r${y}`} y={y} n={N} cellColor={cell} matrix={matrix} />
        ))}
      </div>
      <p className="mt-3 text-xs text-mut">
        Full exact-score distribution ({homeName} goals → / {awayName} goals ↓). Individual scorelines are
        inherently low-confidence; the spread is the point.
      </p>
    </div>
  )
}

function Row({ y, n, cellColor, matrix }: { y: number; n: number; cellColor: (v: number) => string; matrix: number[][] }) {
  return (
    <>
      <div className="grid place-items-center text-[11px] text-mut">{y}</div>
      {Array.from({ length: n + 1 }, (_, x) => {
        const v = matrix[x]?.[y] ?? 0
        return <div key={`c${x}${y}`} className="grid aspect-square place-items-center rounded-[5px] text-[11px] text-[#0f0f0e]" style={{ background: cellColor(v) }}>{v > 0.04 ? Math.round(v * 100) : ''}</div>
      })}
    </>
  )
}
