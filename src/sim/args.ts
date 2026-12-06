/** 把一行命令切成参数：支持单双引号、反斜杠转义，> 和 >> 单独成一个参数。 */
export function tokenize(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let quote: string | null = null
  let has = false
  const flush = () => {
    if (has || quote) {
      out.push(cur)
      cur = ''
      has = false
    }
  }
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quote) {
      if (ch === quote) {
        quote = null
        continue
      }
      if (ch === '\\' && quote === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
        continue
      }
      cur += ch
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      has = true
      continue
    }
    if (ch === '\\' && i + 1 < line.length && line[i + 1] !== '\n') {
      cur += line[++i]
      has = true
      continue
    }
    if (ch === ' ' || ch === '\t' || ch === '|') {
      flush()
      if (ch === '|') out.push('|')
      continue
    }
    if (ch === '>') {
      flush()
      if (line[i + 1] === '>') {
        out.push('>>')
        i++
      } else out.push('>')
      continue
    }
    cur += ch
    has = true
  }
  flush()
  return out
}

// 这些短选项后面要跟一个值，-am "说明" 这种连写要拆成 -a -m "说明"
const VALUE_FLAGS = new Set(['m', 'n', 'b', 'c', 'C', 'B', 's', 'F', 't', 'T', 'e'])

export function expandShort(args: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (!a.startsWith('-') || a.startsWith('--') || a.length <= 2) {
      out.push(a)
      continue
    }
    for (let k = 1; k < a.length; k++) {
      const ch = a[k]
      out.push(`-${ch}`)
      if (!VALUE_FLAGS.has(ch)) continue
      const rest = a.slice(k + 1)
      out.push(rest || (args[++i] ?? ''))
      break
    }
  }
  return out
}

/** 取走布尔选项，返回是否出现。 */
export function takeFlag(args: string[], ...names: string[]): boolean {
  let found = false
  for (let i = args.length - 1; i >= 0; i--) {
    if (names.includes(args[i])) {
      args.splice(i, 1)
      found = true
    }
  }
  return found
}

/** 取走带值的选项，返回它的值（没出现则返回 undefined）。 */
export function takeOpt(args: string[], ...names: string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    if (!names.includes(args[i])) continue
    const inline = args[i].includes('=') ? args[i].slice(args[i].indexOf('=') + 1) : undefined
    const value = inline ?? args[i + 1]
    args.splice(i, inline !== undefined ? 1 : 2)
    return value
  }
  return undefined
}

/** pathspec 匹配：支持 . * 目录前缀 和通配符。 */
export function matchPathspec(path: string, spec: string): boolean {
  if (spec === '.' || spec === '*' || spec === './' || spec === '') return true
  let s = spec
  if (s.startsWith('./')) s = s.slice(2)
  if (s.endsWith('/')) s = s.slice(0, -1)
  if (path === s || path.startsWith(s + '/')) return true
  if (!s.includes('*') && !s.includes('?')) return false
  const re = new RegExp(
    '^' +
      s
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*\*/g, '\u0000')
        .replace(/\*/g, '[^/]*')
        .replace(/\?/g, '[^/]')
        .replace(/\u0000/g, '.*') +
      '(/.*)?$',
  )
  return re.test(path)
}
