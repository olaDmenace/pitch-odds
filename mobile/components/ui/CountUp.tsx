import { useEffect, useRef, useState } from 'react'
import { Text, type StyleProp, type TextStyle } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import { dur, seq } from '../../lib/motion'

const easeOut = (t: number) => 1 - Math.pow(1 - t, 4)

// Count-up, 0 to value over the data duration, once per mount. Values under 10 and reduced
// motion show the end state straight away. Visual only: the parent Numeral carries the real
// value in its accessibility label. Renders a Text so it can nest inside another Text and
// keep the baseline with its unit.
export function CountUp({
  value,
  delay = seq.data,
  duration = dur.data,
  style,
}: {
  value: number
  delay?: number
  duration?: number
  style?: StyleProp<TextStyle>
}) {
  const reduce = useReducedMotion()
  const skip = reduce || value < 10
  const [shown, setShown] = useState(skip ? value : 0)
  const played = useRef(false)

  useEffect(() => {
    // Once per mount: a value that changes later (live data) is shown directly.
    if (skip || played.current) {
      setShown(value)
      return
    }
    played.current = true
    let raf = 0
    let start: number | null = null
    const frame = (now: number) => {
      if (start === null) start = now + delay
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      setShown(Math.round(value * easeOut(t)))
      if (t < 1) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      // An interrupted run (value changed mid-count) must not leave a stale partial number.
      setShown(value)
    }
  }, [value, skip, delay, duration])

  return <Text style={style}>{shown}</Text>
}
