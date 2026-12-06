import { useEffect, useMemo, useRef, useState } from 'react'
import { StageElem, type Cue } from './DeckViews'
import type { Elem, Slide } from './model'
import { resolve } from './resolve'

/** 一次出现很多元素时（比如速查页），让它们在这么长的时间里均匀地陆续出现 */
const CROWD = 16
const SPREAD = 0.7
const STAGGER = 0.045

/** 排进入场的时间：按讲义里的先后顺序依次错开一点。 */
const stagger = (fresh: Elem[]): Map<string, number> =>
  new Map(fresh.map((e, i) => [e.id, fresh.length > CROWD ? (i / fresh.length) * SPREAD : i * STAGGER]))

const STILL: Cue = { enter: false, leaving: false, delay: 0 }

/**
 * 一页的画面。每个元素按 id 挂载：翻页后 id 还在的元素留在原地接着用，新出现的元素入场，不再需要的元素先淡出再卸载。
 */
export function DeckLayer({ slide, step, onDemo }: { slide: Slide; step: number; onDemo: (() => void) | null }) {
  const target = useMemo(() => resolve(slide, step), [slide, step])
  const shown = useMemo(() => new Set(target.map((e) => e.id)), [target])
  const [retired, setRetired] = useState<Elem[]>([])
  /** 上一次提交时画面上有哪些元素 */
  const seen = useRef(new Map<string, Elem>())
  /** 这次挂载是不是带着入场动画，以及它排在第几个 */
  const born = useRef(new Map<string, number>())
  const timers = useRef(new Map<string, number>())

  useEffect(() => {
    const now = new Map(target.map((e) => [e.id, e]))
    for (const [id, delay] of stagger(target.filter((e) => !seen.current.has(e.id)))) born.current.set(id, delay)
    // 已经不属于这一步的元素：先淡出，稍后再从画面上拿掉
    for (const [id, e] of seen.current) {
      if (now.has(id)) continue
      born.current.delete(id)
      setRetired((r) => (r.some((x) => x.id === id) ? r : [...r, e]))
      timers.current.set(
        id,
        window.setTimeout(() => {
          timers.current.delete(id)
          setRetired((r) => r.filter((x) => x.id !== id))
        }, 420),
      )
    }
    // 淡出到一半又被叫回来的，取消卸载
    for (const [id, timer] of timers.current) {
      if (now.has(id)) {
        window.clearTimeout(timer)
        timers.current.delete(id)
      }
    }
    seen.current = now
  }, [target])

  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const timer of pending.values()) window.clearTimeout(timer)
      pending.clear()
    }
  }, [])

  // 状态刚变、上面的 effect 还没跑到的那一帧，按同样的规则现算一遍，两次的结果一致
  const pending = stagger(target.filter((e) => !seen.current.has(e.id)))
  const cueOf = (e: Elem): Cue => {
    const delay = born.current.get(e.id)
    if (delay !== undefined) return { enter: true, leaving: false, delay }
    return seen.current.has(e.id) ? STILL : { enter: true, leaving: false, delay: pending.get(e.id) ?? 0 }
  }
  const leaving = retired.filter((e) => !shown.has(e.id))

  return (
    <>
      {leaving.map((e) => (
        <StageElem key={e.id} e={e} c={{ enter: false, leaving: true, delay: 0 }} onDemo={null} />
      ))}
      {target.map((e) => (
        <StageElem key={e.id} e={e} c={cueOf(e)} onDemo={onDemo} />
      ))}
    </>
  )
}
