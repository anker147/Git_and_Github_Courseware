/**
 * 开发用：用本机 Chrome 真实地把虚拟操作台点一遍。
 * 从讲义跳进模拟器再回来，然后只靠界面（终端输入、文件面板、GitHub 页签、队友面板）走完六个关卡。
 * 用法：npx tsx scripts/smoke-sim.ts
 */
import { chromium, type Page } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const url = pathToFileURL(resolve('dist/index.html')).href

type Action =
  | { do: 'cmd'; text: string }
  | { do: 'tab'; name: string }
  | { do: 'file'; path: string; content: string }
  | { do: 'newfile'; path: string; content: string }
  | { do: 'click'; name: string | RegExp }
  | { do: 'fill'; label: string; text: string }
  | { do: 'teammate'; label: string }
  | { do: 'wait'; ms: number }

const describe = (a: Action): string => {
  switch (a.do) {
    case 'cmd':
      return `$ ${a.text}`
    case 'file':
    case 'newfile':
      return `${a.do} ${a.path}`
    case 'tab':
      return `切到页签 ${a.name}`
    case 'teammate':
      return `队友：${a.label}`
    case 'wait':
      return `等 ${a.ms} 毫秒`
    default:
      return `${a.do} ${'label' in a ? `${a.label} = ${a.text}` : a.name.toString()}`
  }
}

const NOTES = '# 团队笔记\n\n1. 周一例会 10:45\n2. 代码评审 周三\n3. 周五整理周报\n'
const MISSIONS: [string, Action[]][] = [
  ['初始化与首次提交', [
    { do: 'cmd', text: 'git init' },
    { do: 'cmd', text: 'git config --global user.name "李华"' },
    { do: 'cmd', text: 'git config --global user.email "lihua@example.com"' },
    { do: 'newfile', path: 'notes.md', content: '# 我的笔记\n' },
    { do: 'cmd', text: 'git add .' },
    { do: 'cmd', text: 'git commit -m "我的第一次提交"' },
  ]],
  ['分支与合并', [
    { do: 'cmd', text: 'git switch -c feature' },
    { do: 'cmd', text: 'git commit -am "feature: 我的新想法"' },
    { do: 'cmd', text: 'git switch main' },
    { do: 'cmd', text: 'git merge feature' },
  ]],
  ['解决冲突', [
    { do: 'file', path: 'notes.md', content: NOTES },
    { do: 'cmd', text: 'git add notes.md' },
    { do: 'cmd', text: 'git commit -m "merge: 例会时间定稿"' },
  ]],
  ['连接 GitHub', [
    { do: 'tab', name: 'GitHub' },
    { do: 'click', name: '新建仓库' },
    { do: 'fill', label: 'Repository name', text: 'notes' },
    { do: 'click', name: 'Create repository' },
    { do: 'cmd', text: 'git remote add origin https://github.com/lihua/notes.git' },
    { do: 'cmd', text: 'git push -u origin main' },
  ]],
  ['团队协作', [
    { do: 'cmd', text: 'git switch -c update-docs' },
    { do: 'file', path: 'docs.md', content: '# 接口约定\n\n- 所有接口返回 JSON\n- 出错时返回 4xx 或 5xx 状态码\n- 新增接口先在 PR 里写清楚入参和返回值\n' },
    { do: 'cmd', text: 'git commit -am "docs: 补充新增接口的约定"' },
    { do: 'cmd', text: 'git push -u origin update-docs' },
    { do: 'tab', name: 'GitHub' },
    { do: 'click', name: /lihua\/team-notes/ },
    { do: 'click', name: /Compare & pull request/ },
    { do: 'click', name: 'Create pull request' },
    { do: 'fill', label: 'Title', text: '补充新增接口的约定' },
    { do: 'click', name: 'Create pull request' },
    { do: 'teammate', label: '批准我的 PR' },
    { do: 'tab', name: 'GitHub' },
    { do: 'wait', ms: 5000 },
    { do: 'click', name: 'Merge pull request' },
    { do: 'click', name: 'Confirm merge' },
    { do: 'cmd', text: 'git switch main' },
    { do: 'cmd', text: 'git pull' },
  ]],
  ['撤销与回滚', [
    { do: 'cmd', text: 'git restore notes.md' },
    { do: 'cmd', text: 'git checkout v1.0' },
    { do: 'cmd', text: 'git switch main' },
    { do: 'file', path: 'notes.md', content: '# 学习笔记\n\n## Git\n1. 工作区、暂存区、本地仓库、远程\n2. 先 add 再 commit\n\n## 分支\n1. git switch -c 新分支\n2. 合并前先切回 main\n3. 撤销与回滚\n' },
    { do: 'cmd', text: 'git add notes.md' },
    { do: 'cmd', text: 'git restore --staged notes.md' },
    { do: 'cmd', text: 'git stash' },
    { do: 'cmd', text: 'git stash pop' },
    { do: 'cmd', text: 'git commit -am "docs: 撤销练习"' },
    { do: 'cmd', text: 'git reset --soft HEAD~1' },
  ]],
]

const terminal = async (page: Page): Promise<void> => {
  await page.getByRole('tab', { name: '终端' }).click()
  await page.locator('input.font-mono').first().focus()
}

async function run(page: Page, action: Action): Promise<void> {
  switch (action.do) {
    case 'cmd':
      await terminal(page)
      await page.keyboard.type(action.text)
      await page.keyboard.press('Enter')
      await page.waitForTimeout(320)
      return
    case 'tab':
      await page.getByRole('tab', { name: action.name }).click()
      return
    case 'file':
      // 左侧文件面板里的那一行。中间的 GitHub 页签里也有同名的文件，但它是隐藏的，排在后面
      await page.getByRole('button', { name: new RegExp(`${action.path.replace(/\./g, '\\.')}$`) }).first().click()
      await page.locator(`textarea[aria-label="编辑 ${action.path}"]`).fill(action.content)
      return
    case 'newfile':
      await page.getByRole('button', { name: '新建文件' }).click()
      await page.getByLabel('新文件的名字').fill(action.path)
      await page.getByRole('button', { name: '创建', exact: true }).click()
      await page.locator(`textarea[aria-label="编辑 ${action.path}"]`).fill(action.content)
      return
    case 'click':
      await page.getByRole('button', { name: action.name }).last().click()
      await page.waitForTimeout(250)
      return
    case 'fill':
      await page.getByLabel(action.label).fill(action.text)
      return
    case 'teammate':
      await page.getByRole('tab', { name: '队友与动态' }).click()
      await page.getByRole('button', { name: new RegExp(action.label) }).click()
      return
    case 'wait':
      await page.waitForTimeout(action.ms)
  }
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true })
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
page.setDefaultTimeout(8000)
const errors: string[] = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => {
  const stack = (e.stack ?? '').split(/\r?\n/).slice(0, 8).join(' / ')
  errors.push(`pageerror: ${e.message}（${stack}）`)
  console.log(`!! 页面异常：${e.message}（${stack}）`)
})
const shot = (name: string): Promise<Buffer> => page.screenshot({ path: `.scratch/shots/${name}.png` })

// 1. 从讲义跳进模拟器，再按 Esc 回到同一页
await page.goto(`${url}#/7`)
await page.waitForTimeout(1200)
await page.getByRole('button', { name: '在模拟器中打开' }).click()
await page.waitForTimeout(1500)
if (!page.url().includes('#/sim/blank?from=7')) throw new Error(`跳转后的地址不对：${page.url()}`)
console.log('讲义第 7 页 → 模拟器（空白开始）')
await page.keyboard.press('Escape')
await page.waitForTimeout(1200)
if ((await page.getAttribute('[data-slide]', 'data-slide')) !== '7') throw new Error('Esc 之后没有回到第 7 页')
console.log('Esc 回到讲义第 7 页')

// 2. 六个关卡，只靠界面走完
for (const [index, [title, actions]] of MISSIONS.entries()) {
  console.log(`关卡「${title}」`)
  await page.goto('about:blank')
  await page.goto(`${url}#/sim`)
  await page.waitForTimeout(1200)
  await page.getByRole('tab', { name: '关卡' }).click()
  // 上一次自动保存的可能是一个还在进行或已完成的关卡，先退回关卡列表
  const quit = page.getByRole('button', { name: '退出关卡' })
  if (await quit.isVisible()) await quit.click()
  await page.getByRole('button', { name: new RegExp(title) }).click()
  await page.getByRole('button', { name: '开始', exact: true }).click()
  await page.waitForTimeout(600)
  try {
    for (const action of actions) {
      await run(page, action)
      console.log(`  ${describe(action)}`)
    }
    await page.getByText('关卡完成').waitFor()
    await shot(`mission-${index + 1}`)
  } catch (err) {
    await shot(`fail-${index + 1}`)
    console.log((await page.getByRole('tabpanel').filter({ hasText: title }).last().innerText()).slice(0, 600))
    throw err
  }
}

// 3. 重置要确认，速查表能开关
await page.getByRole('button', { name: '速查表' }).click()
await page.getByText('Git 命令速查表').waitFor()
await page.keyboard.press('Escape')
await page.getByRole('button', { name: '重置' }).click()
await page.getByText(/^重置场景/).first().waitFor()
await page.keyboard.press('Escape')
console.log('速查表、重置确认')

console.log(errors.length ? `ERRORS (${errors.length}):\n${[...new Set(errors)].join('\n')}` : 'no console errors')
await browser.close()
