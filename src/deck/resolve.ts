import { isActive, type Elem, type Slide } from './model'

/**
 * 某一步应该出现在画面上的元素。
 * move 组只取其中最新的一个，并且沿用组里第一个元素的 id：同组里换人时始终是同一个组件，看起来就是它移动过去了。
 */
export function resolve(slide: Slide, step: number): Elem[] {
  const current = new Map<string, Elem>()
  for (const e of slide.elems) {
    if (!e.move || e.build > step) continue
    const last = current.get(e.move)
    if (!last || e.build >= last.build) current.set(e.move, e)
  }
  const drawn = new Set<string>()
  const out: Elem[] = []
  for (const e of slide.elems) {
    if (!e.move) {
      if (isActive(e, step)) out.push(e)
      continue
    }
    if (drawn.has(e.move)) continue
    const now = current.get(e.move)
    if (!now) continue
    drawn.add(e.move)
    out.push(now === e ? e : { ...now, id: e.id })
  }
  return out
}
