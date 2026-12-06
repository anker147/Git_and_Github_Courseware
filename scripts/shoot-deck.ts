/**
 * 开发用：用本机 Chrome 打开构建好的 dist/index.html，逐页截图，并报告文字溢出的元素。
 * 用法：npx tsx scripts/shoot-deck.ts [宽] [高] [输出目录]
 */
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { SLIDES } from '../src/deck/slides'
import { maxBuild } from '../src/deck/model'

const width = Number(process.argv[2] ?? 1920)
const height = Number(process.argv[3] ?? 1080)
const outDir = resolve(process.argv[4] ?? `.scratch/shots/${width}`)
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'

/** 在页面里找放不下文字的元素：内容比盒子高，或者等宽的一行比盒子宽。 */
const OVERFLOW = `(() => {
  // 只看真的放不下：段落的总高度超过盒子高度，或者等宽的一行比盒子宽 2px 以上
  const problems = []
  const boxes = new Set()
  for (const p of document.querySelectorAll('[data-slide] p')) boxes.add(p.parentElement)
  for (const box of boxes) {
    if (!box) continue
    const paras = [...box.children]
    const textH = paras.reduce((n, p) => n + p.getBoundingClientRect().height, 0)
    const tooTall = textH > box.clientHeight + 2
    const tooWide = getComputedStyle(box).whiteSpace === 'pre' && box.scrollWidth > box.clientWidth + 2
    if (tooTall || tooWide) {
      problems.push((box.dataset.eid ?? box.parentElement?.dataset.eid ?? '?') + ' ' + (box.textContent || '').slice(0, 28) + ' [' + (tooWide ? 'wide ' + box.scrollWidth + '>' + box.clientWidth + ' ' : '') + (tooTall ? 'tall ' + textH + '>' + box.clientHeight : '') + ']')
    }
  }
  return problems
})()`
const browser = await chromium.launch({ executablePath: CHROME, headless: true })
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
const errors: string[] = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
const url = pathToFileURL(resolve('dist/index.html')).href
mkdirSync(outDir, { recursive: true })
const wait = (ms: number) => page.waitForTimeout(ms)

for (const [i, slide] of SLIDES.entries()) {
  await page.goto('about:blank')
  await page.goto(`${url}#/${i + 1}`)
  await wait(1800)
  await page.screenshot({ path: `${outDir}/s${String(i + 1).padStart(2, '0')}-0.png` })
  const problems: string[] = []
  problems.push(...((await page.evaluate(OVERFLOW)) as string[]))
  for (let k = 0; k < maxBuild(slide); k++) {
    await page.keyboard.press('ArrowRight')
    await wait(1400)
    problems.push(...((await page.evaluate(OVERFLOW)) as string[]))
  }
  await page.screenshot({ path: `${outDir}/s${String(i + 1).padStart(2, '0')}.png` })
  const state = await page.getAttribute('[data-slide]', 'data-step')
  console.log(`${i + 1}`.padStart(2), slide.title, `| step ${state}/${maxBuild(slide)} |`, problems.length ? [...new Set(problems)].join(' ; ') : 'ok')
}

// 模拟器
await page.goto(`${url}#/sim`)
await wait(2000)
await page.screenshot({ path: `${outDir}/sim.png` })
await page.goto(`${url}#/sim/team`)
await wait(2000)
await page.keyboard.type('git log --oneline --graph --all')
await page.keyboard.press('Enter')
await wait(1500)
await page.screenshot({ path: `${outDir}/sim-team.png` })

console.log(errors.length ? `ERRORS (${errors.length}):\n${[...new Set(errors)].join('\n')}` : 'no console errors')
await browser.close()
