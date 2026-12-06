/**
 * 把讲义里的 GitHub 页面画面从 dist/index.html 里截出来，存到 build/pptx/views/。
 * 构建 .pptx 的脚本会自己调用这一步，一般不用单独运行；只想看看截出来的画面时可以用。
 * 用法：npm run export（需要先 npm run build）
 */
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ViewElem } from '../src/deck/model'
import { SLIDES } from '../src/deck/slides'
import { exportViews } from './lib/snapshots'

const html = resolve('dist/index.html')
if (!existsSync(html)) {
  console.log('还没有 dist/index.html，先运行 npm run build。')
  process.exit(1)
}

const views = SLIDES.flatMap((s) => s.elems.filter((e): e is ViewElem => e.kind === 'view'))
const images = await exportViews(html, views, 'build/pptx/views')
for (const [key, png] of images) console.log(`${key}：${(png.length / 1024).toFixed(0)} KB`)
console.log(`共 ${images.size} 张，在 build/pptx/views/`)
