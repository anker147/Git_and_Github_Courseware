/**
 * 开发用：把网页版和 PowerPoint 导出的同一页上下拼在一起对比。
 * 网页版按 1600×900（和画布 1:1）截每一页最后一步；PowerPoint 的图来自 verify-pptx.ps1 的导出
 * （编辑视图，所有对象都画出来）。同时给出一个粗略的差异度，用来挑出最该细看的页。
 * 用法：npx tsx scripts/compare-pptx.ts [输出目录]
 */
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { existsSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { maxBuild } from '../src/deck/model'
import { SLIDES } from '../src/deck/slides'
import { findBrowser } from './lib/browser'

const outDir = resolve(process.argv[2] ?? 'build/pptx/verify/compare')
const exportDir = resolve('build/pptx/verify/export')
const html = resolve('dist/index.html')
if (!existsSync(html) || !existsSync(resolve(exportDir, 'slide-01.png'))) {
  console.log('需要先 npm run build，再运行 scripts/verify-pptx.ps1 导出 PowerPoint 的图。')
  process.exit(1)
}
mkdirSync(outDir, { recursive: true })

// 网页版：开启「减少动效」，每一步立刻到位；等底部的提示条自己隐藏
const browser = await chromium.launch({ executablePath: findBrowser(), headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
const url = pathToFileURL(html).href
const web: Buffer[] = []
for (const [i, slide] of SLIDES.entries()) {
  await page.goto('about:blank')
  await page.goto(`${url}#/${i + 1}`)
  await page.waitForTimeout(900)
  for (let k = 0; k < maxBuild(slide); k++) {
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(120)
  }
  await page.mouse.move(1590, 890)
  await page.waitForTimeout(3000)
  web.push(await page.screenshot())
}
await browser.close()

const report: { n: number; title: string; diff: number }[] = []
const tiles: Buffer[] = []
for (const [i, slide] of SLIDES.entries()) {
  const mine = await sharp(resolve(exportDir, `slide-${String(i + 1).padStart(2, '0')}.png`)).ensureAlpha().png().toBuffer()
  // 网页版右下角的放映按钮和进度条是放映界面的一部分，PowerPoint 版把它画在了画布里，比对时把最下面一条去掉
  const top = await sharp(web[i]!).extract({ left: 0, top: 0, width: 1600, height: 846 }).png().toBuffer()
  const bottom = await sharp(mine).extract({ left: 0, top: 0, width: 1600, height: 846 }).png().toBuffer()
  // 差异度：缩到 200×106 的灰度图后，平均每个像素差多少（0 到 255）
  const a = await sharp(top).resize(200, 106, { fit: 'fill' }).greyscale().raw().toBuffer()
  const b = await sharp(bottom).resize(200, 106, { fit: 'fill' }).greyscale().raw().toBuffer()
  let sum = 0
  for (let k = 0; k < a.length; k++) sum += Math.abs(a[k]! - b[k]!)
  const diff = sum / a.length
  report.push({ n: i + 1, title: slide.title, diff: Math.round(diff * 10) / 10 })
  const bar = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="8"><rect width="1600" height="8" fill="#f05133"/></svg>')
  const stacked = await sharp({ create: { width: 1600, height: 1700, channels: 3, background: '#000000' } })
    .composite([{ input: top, left: 0, top: 0 }, { input: bar, left: 0, top: 846 }, { input: bottom, left: 0, top: 854 }])
    .png()
    .toBuffer()
  mkdirSync(outDir, { recursive: true })
  await sharp(stacked).toFile(resolve(outDir, `s${String(i + 1).padStart(2, '0')}.png`))
  tiles.push(await sharp(stacked).resize(480, 510).png().toBuffer())
}
// 总览：5 列
const sheet = sharp({ create: { width: 5 * 484, height: 5 * 514, channels: 3, background: '#555555' } }).composite(
  tiles.map((input, i) => ({ input, left: (i % 5) * 484, top: Math.floor(i / 5) * 514 })),
)
await sheet.png().toFile(resolve(outDir, 'sheet.png'))
for (const r of [...report].sort((x, y) => y.diff - x.diff)) console.log(`${String(r.n).padStart(2)} ${r.title}：差异度 ${r.diff}`)
console.log(`对比图在 ${outDir}（上：网页版，下：PowerPoint）`)
