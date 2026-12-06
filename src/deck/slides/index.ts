import { CANVAS, type Slide } from '../model'
import { parasOf, plain } from '../builders'
import part1 from './part1'
import part2 from './part2'
import part3 from './part3'
import part4 from './part4'

/** 全部 25 页。顺序就是放映顺序。 */
export const SLIDES: Slide[] = [...part1, ...part2, ...part3, ...part4]

const outOf = (v: number, max: number): boolean => v < -0.5 || v > max + 0.5

/** 中文正文里不使用破折号字符（— 和 –），改用冒号、逗号断句。 */
const hasDash = (s: string): boolean => /[\u2013\u2014]/.test(s)

/** 检查讲义内容本身有没有写错：id 重复、元素超出画布、出现和消失的步骤前后颠倒、破折号字符。返回所有问题的列表。 */
export function slideProblems(slides: Slide[] = SLIDES): string[] {
  const problems: string[] = []
  slides.forEach((s, i) => {
    const ids = new Set<string>()
    if (s.notes.includes('—') || s.notes.includes('–')) problems.push(`第 ${i + 1} 页：备注里有破折号字符`)
    for (const e of s.elems) {
      const where = `第 ${i + 1} 页「${s.title}」的 ${e.id}`
      if (ids.has(e.id)) problems.push(`${where}：id 重复`)
      ids.add(e.id)
      const left = e.kind === 'line' ? Math.min(e.x, e.x2) : e.x
      const top = e.kind === 'line' ? Math.min(e.y, e.y2) : e.y
      const right = e.kind === 'line' ? Math.max(e.x, e.x2) : e.x + e.w
      const bottom = e.kind === 'line' ? Math.max(e.y, e.y2) : e.y + e.h
      if (outOf(left, CANVAS.w) || outOf(top, CANVAS.h) || outOf(right, CANVAS.w) || outOf(bottom, CANVAS.h)) {
        problems.push(`${where}：超出画布（${Math.round(left)}, ${Math.round(top)} 到 ${Math.round(right)}, ${Math.round(bottom)}）`)
      }
      if (e.build < 0) problems.push(`${where}：出现步骤是负数`)
      if (e.until !== undefined && e.until <= e.build) problems.push(`${where}：消失步骤不晚于出现步骤`)
      const spec = e.kind === 'text' ? e : e.kind === 'shape' ? e.text : undefined
      if (spec) {
        for (const p of parasOf(spec.text)) {
          if (hasDash(plain(p))) problems.push(`${where}：文字里有破折号字符`)
        }
        if (spec.size < 13) problems.push(`${where}：字号 ${spec.size}pt 小于 13pt`)
      }
    }
  })
  return problems
}
