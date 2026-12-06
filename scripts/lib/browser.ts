/** 本机上可用的 Chromium 系浏览器：先找 Chrome，找不到再找 Edge。截图和导出画面都用它，无界面运行，不弹窗口。 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const candidates = (): string[] => {
  const out: string[] = []
  if (process.env.CHROME_PATH) out.push(process.env.CHROME_PATH)
  const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter((p): p is string => !!p)
  for (const root of roots) {
    out.push(join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    out.push(join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
  }
  return out
}

/** 返回浏览器可执行文件的位置；找不到时抛错并说明怎么办。 */
export function findBrowser(): string {
  const hit = candidates().find((p) => existsSync(p))
  if (!hit) throw new Error('找不到 Chrome 或 Edge。可以设置环境变量 CHROME_PATH 指向浏览器的可执行文件')
  return hit.replace(/\\/g, '/')
}
