import { describe, expect, it } from 'vitest'
import { parasOf, plain, terminal, text, textWidth } from '../src/deck/builders'
import { fresh } from '../src/deck/fixtures'
import { maxBuild } from '../src/deck/model'
import { resolve } from '../src/deck/resolve'
import { SLIDES, slideProblems } from '../src/deck/slides'

describe('讲义内容', () => {
  it('一共 25 页，id、画布范围、分步都没有写错', () => {
    expect(SLIDES).toHaveLength(25)
    expect(slideProblems()).toEqual([])
  })

  it('每一页都有标题、章节和讲者备注', () => {
    for (const s of SLIDES) {
      expect(s.title.length).toBeGreaterThan(0)
      expect(s.section.length).toBeGreaterThan(0)
      expect(s.notes.length).toBeGreaterThan(20)
    }
  })

  it('每点一次画面上都有变化，没有空步骤', () => {
    SLIDES.forEach((s, i) => {
      for (let step = 0; step <= maxBuild(s); step++) {
        const before = new Set(step === 0 ? [] : resolve(s, step - 1).map((e) => e.id))
        const now = new Set(resolve(s, step).map((e) => e.id))
        const changed = [...now].some((id) => !before.has(id)) || [...before].some((id) => !now.has(id))
        if (!changed) throw new Error(`第 ${i + 1} 页「${s.title}」第 ${step} 步点了没有变化`)
      }
    })
  })

  it('等宽文字（终端每一行、命令）都放得进自己的文本框', () => {
    for (const [i, s] of SLIDES.entries()) {
      for (const e of s.elems) {
        if (e.kind !== 'text' || !e.mono) continue
        for (const runs of parasOf(e.text)) {
          const w = textWidth(plain(runs), e.size, true)
          if (w > e.w + 1) throw new Error(`第 ${i + 1} 页 ${e.id}：「${plain(runs)}」宽 ${Math.round(w)}，盒子只有 ${e.w}`)
        }
      }
    }
  })

  it('跨页相同的 id 指向同一类元素，平滑切换时不会把一条线变成一段字', () => {
    for (const [i, s] of SLIDES.entries()) {
      if (i === 0) continue
      const prev = new Map(SLIDES[i - 1]?.elems.map((e) => [e.id, e]))
      for (const e of s.elems) {
        const old = prev.get(e.id)
        if (old) expect(old.kind, `第 ${i + 1} 页的 ${e.id}`).toBe(e.kind)
      }
    }
  })
})

describe('讲义的构建工具', () => {
  it('字符串、片段数组、字符串数组都能统一成段落', () => {
    expect(parasOf('a')).toEqual([[{ t: 'a' }]])
    expect(parasOf([{ t: 'a', c: 'added' }, { t: 'b' }])).toEqual([[{ t: 'a', c: 'added' }, { t: 'b' }]])
    expect(parasOf(['a', 'b'])).toEqual([[{ t: 'a' }], [{ t: 'b' }]])
  })

  it('move 组每一步只显示最新的那个元素，id 沿用组里第一个', () => {
    const s = SLIDES[6] as (typeof SLIDES)[number]
    const at = (step: number): string[] => resolve(s, step).filter((e) => e.move === 'chip').map((e) => `${e.id}@${e.x},${e.y}`)
    expect(at(0)).toHaveLength(1)
    expect(at(1)).toHaveLength(1)
    expect(at(2)).toHaveLength(1)
    expect(new Set([...at(0), ...at(1), ...at(2)].map((x) => x.split('@')[0])).size).toBe(1)
    expect(at(1)[0]).not.toBe(at(0)[0])
  })

  it('终端按字符宽度折行，中文占两个窄字符的位置', () => {
    const out = terminal('t', 0, 0, 300, fresh(), ['echo "' + '很长的中文'.repeat(8) + '"'], { prompt: 'short', size: 13 })
    const rows = out.filter((e) => e.kind === 'text').map((e) => plain(parasOf(e.text)[0] as { t: string }[]))
    expect(rows.length).toBeGreaterThan(2)
    for (const r of rows) expect(textWidth(r, 13, true)).toBeLessThanOrEqual(300 - 52 + 1)
    expect(out[0]?.id).toBe('t')
  })

  it('文本框不传高度时按行数算', () => {
    expect(text(0, 0, 400, { text: '一行', size: 20, color: 'ink' }).h).toBe(44)
  })
})
