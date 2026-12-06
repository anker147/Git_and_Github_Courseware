export interface IgnoreRule {
  re: RegExp
  negate: boolean
}

/** 读取仓库根目录的 .gitignore，覆盖常见写法：字面量、*.log、目录/、/开头的锚定路径。 */
export class IgnoreRules {
  private rules: IgnoreRule[] = []

  constructor(files: Record<string, string>) {
    const src = files['.gitignore']
    if (!src) return
    for (const raw of src.split('\n')) {
      const line = raw.trim()
      if (!line || line.startsWith('#')) continue
      let negate = false
      let body = line
      if (body.startsWith('!')) {
        negate = true
        body = body.slice(1)
      }
      if (!body) continue
      const dirOnly = body.endsWith('/')
      if (dirOnly) body = body.slice(0, -1)
      const anchored = body.startsWith('/')
      if (anchored) body = body.slice(1)
      const glob = body
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*\*/g, '\u0000')
        .replace(/\*/g, '[^/]*')
        .replace(/\?/g, '[^/]')
        .replace(/\u0000/g, '.*')
      const tail = '(/.*)?$'
      const re = anchored ? new RegExp(`^${glob}${tail}`) : new RegExp(`(^|.*/)${glob}${tail}`)
      this.rules.push({ re, negate })
    }
  }

  ignored(path: string): boolean {
    let hit = false
    for (const r of this.rules) if (r.re.test(path)) hit = !r.negate
    return hit
  }
}
