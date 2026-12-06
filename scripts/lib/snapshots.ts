/**
 * 把讲义里由网页组件渲染的画面（模拟的 GitHub 页面）从构建好的 index.html 里截出来，存成 PNG，供 .pptx 插入。
 * 每个画面按它在讲义里的原始尺寸排版，按 2 倍像素密度截，投影放大后仍然清楚。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { imageKey } from '../../src/pptx/build'
import type { ViewElem } from '../../src/deck/model'
import { findBrowser } from './browser'

/** 截出来的画面：键见 imageKey，值是 PNG 内容 */
export type Images = Map<string, Buffer>

/** 画面四角的圆角半径（画布像素），和网页版一致 */
const RADIUS = 12
/** 画面里的入场动画走完需要的时间 */
const SETTLE = 1800

/** 给图片切出圆角：四角变透明，叠在幻灯片底色上就是圆角。 */
async function round(png: Buffer, w: number, h: number): Promise<Buffer> {
  const W = w * 2
  const H = h * 2
  const r = RADIUS * 2
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect x="0" y="0" width="${W}" height="${H}" rx="${r}" ry="${r}" fill="#fff"/></svg>`)
  return sharp(png).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
}

/**
 * 截一组画面。html 是构建好的单文件页面；views 里每一项是一个画面和它在讲义里的尺寸。
 * 同一个画面同样尺寸只截一次。
 */
export async function exportViews(html: string, views: ViewElem[], outDir: string): Promise<Images> {
  const todo = new Map<string, ViewElem>()
  for (const v of views) if (!todo.has(imageKey(v))) todo.set(imageKey(v), v)
  mkdirSync(outDir, { recursive: true })
  const url = pathToFileURL(resolve(html)).href
  const browser = await chromium.launch({ executablePath: findBrowser(), headless: true })
  const images: Images = new Map()
  const errors: string[] = []
  try {
    for (const [key, v] of todo) {
      const page = await browser.newPage({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: 2 })
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`${key}: ${m.text()}`)
      })
      page.on('pageerror', (e) => errors.push(`${key}: ${e.message}`))
      await page.goto(`${url}#/export/${v.view}?w=${v.w}&h=${v.h}`)
      await page.evaluate('document.fonts.ready.then(() => true)')
      await page.waitForTimeout(SETTLE)
      const png = await page.screenshot({ clip: { x: 0, y: 0, width: v.w, height: v.h } })
      const rounded = await round(png, v.w, v.h)
      writeFileSync(resolve(outDir, `${key.replace(/[^\w.-]/g, '_')}.png`), rounded)
      images.set(key, rounded)
      await page.close()
    }
  } finally {
    await browser.close()
  }
  if (errors.length) throw new Error(`截画面时页面报错：\n${[...new Set(errors)].join('\n')}`)
  return images
}
