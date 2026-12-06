/**
 * 构建 .pptx 版讲义：截出 GitHub 页面画面 → 生成对象、平滑切换和动画 → 写出 Git与GitHub.pptx，
 * 顺带写出「在模拟器中打开」按钮要用的启动页。
 * 用法：npm run pptx（需要先 npm run build，因为画面是从 dist/index.html 里截的）
 */
import { existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ViewElem } from '../src/deck/model'
import { SLIDES } from '../src/deck/slides'
import { buildPptx, withDemoButtons } from '../src/pptx/build'
import { PRESETS } from '../src/sim/scenarios'
import { exportViews } from './lib/snapshots'

const html = resolve('dist/index.html')
if (!existsSync(html)) {
  console.log('还没有 dist/index.html，先运行 npm run build。')
  process.exit(1)
}

// 1. 截画面
const views = SLIDES.flatMap((s) => s.elems.filter((e): e is ViewElem => e.kind === 'view'))
const images = await exportViews(html, views, 'build/pptx/views')
console.log(`截出 ${images.size} 张画面：${[...images.keys()].map((k) => `${k} ${Math.round(images.get(k)!.length / 1024)}KB`).join('，')}`)

// 2. 生成 .pptx
const { pptx, manifest, summary } = await buildPptx(withDemoButtons(SLIDES), images)
const out = resolve('dist/Git与GitHub.pptx')
writeFileSync(out, pptx)
writeFileSync(resolve('build/pptx/manifest.json'), JSON.stringify(manifest, null, 2))
for (const line of summary) console.log(line)
console.log(`写出 ${out}（${(pptx.length / 1024 / 1024).toFixed(2)} MB）`)

// 3. 启动页：.pptx 里的按钮用超链接打开它，它再跳到 index.html 里对应的场景
for (const p of PRESETS) {
  const target = `index.html#/sim/${p.id}`
  writeFileSync(
    resolve(`dist/demo-${p.id}.html`),
    [
      '<!doctype html>',
      '<html lang="zh-CN">',
      '<head>',
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
      '<meta name="color-scheme" content="dark">',
      `<title>虚拟操作台：${p.title}</title>`,
      '<style>html,body{height:100%;margin:0;background:#0d1117;color:#e6edf3;font:16px/1.6 "Microsoft YaHei UI","Microsoft YaHei","PingFang SC",system-ui,sans-serif}main{height:100%;display:grid;place-content:center;gap:8px;text-align:center}p{margin:0;color:#8d96a0}a{color:#58a6ff}</style>',
      '</head>',
      '<body>',
      '<main>',
      `<strong>正在打开虚拟操作台：${p.title}</strong>`,
      `<p>没有自动跳转时，<a href="${target}">点这里</a></p>`,
      '</main>',
      `<script>location.replace('${target}');</script>`,
      '</body>',
      '</html>',
      '',
    ].join('\n'),
  )
}
console.log(`写出 ${PRESETS.length} 个启动页：${PRESETS.map((p) => `demo-${p.id}.html`).join('、')}`)

// 4. 拷到课堂电脑后先看的那几行说明。放在构建里生成，重新构建网页版把 dist 清空时也不会丢
writeFileSync(
  resolve('dist/使用说明.txt'),
  [
    'Git 与 GitHub 课堂材料（离线可用）',
    '',
    '1. 网页版：双击 index.html，按 F 全屏。空格或右方向键下一步，Esc 总览，S 看备注，D 进模拟器。',
    '2. PowerPoint 版：双击 Git与GitHub.pptx。平滑切换需要 PowerPoint 2019 或 Microsoft 365；更老的版本和 WPS 会退化成淡入淡出。',
    '3. .pptx 右下角的「在模拟器中打开」会打开同文件夹的 demo-*.html，再跳到 index.html 的对应场景。弹出安全提示时选允许打开。',
    '',
    '整套材料不需要联网，也不需要在这台电脑上安装 Git。',
    '',
  ].join('\n'),
)
console.log('写出 dist/使用说明.txt')
