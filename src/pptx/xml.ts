/**
 * .pptx 版讲义的底层换算和 XML 小工具。
 * 画布是 1600×900 像素，对应最宽的幻灯片尺寸 13.333×7.5 英寸（960×540 磅），
 * 所以 1 像素是 0.6 磅、也就是 1/120 英寸；字号 1 磅 = 5/3 像素。
 */

/** 画布上的 1 像素合多少 EMU（1 英寸 = 914400 EMU，画布 1600 像素宽正好是 13.333 英寸） */
const PX = 914400 / 120

/** 画布像素换成 EMU。 */
export const emu = (px: number): number => Math.round(px * PX)

/** 画布像素换成英寸，PptxGenJS 用英寸。 */
export const inch = (px: number): number => px / 120

/** 磅换成 XML 里的字号（百分之一磅）。 */
export const hundredths = (pt: number): number => Math.round(pt * 100)

/** #rrggbb 或 rrggbb 换成 XML 里用的大写十六进制。 */
export const hex = (c: string): string => c.replace('#', '').toUpperCase()

/** XML 属性值里不能直接出现的字符。 */
const attrBad = /["&<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/g
/** XML 文本里不能直接出现的字符。 */
const textBad = /[&<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/g

const attrMap: Record<string, string> = { '"': '&quot;', '&': '&amp;', '<': '&lt;', '>': '&gt;', '\t': '&#9;', '\n': '&#10;', '\r': '&#13;' }
const textMap: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\t': '&#9;', '\n': '&#10;', '\r': '&#13;' }

export const escAttr = (s: string): string => s.replace(attrBad, (c) => attrMap[c] ?? '')
export const escText = (s: string): string => s.replace(textBad, (c) => textMap[c] ?? '')

/** 中日韩文字、全角标点。有这些字符的run按中文排版。 */
const CJK = /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/

/** 这段文字的语言标记：主要语言和备用语言。中文文字要标成 zh-CN，PowerPoint 才按中文的规则断行和选字体。 */
export function langOf(s: string): { lang: string; alt: string } {
  return CJK.test(s) ? { lang: 'zh-CN', alt: 'en-US' } : { lang: 'en-US', alt: 'zh-CN' }
}

/**
 * 检查一段 XML 的标签是否配对、属性是否加了引号。
 * PowerPoint 对格式的要求很严，构建时先自己过一遍，比打开时弹「需要修复」要好。
 * 返回第一处问题的说明，没有问题返回 null。
 */
export function xmlProblem(xml: string): string | null {
  const stack: string[] = []
  const tag = /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<\/?([A-Za-z_][\w.:-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>/g
  let m: RegExpExecArray | null
  let last = 0
  while ((m = tag.exec(xml))) {
    const between = xml.slice(last, m.index)
    // 标签之间的文本里不能有裸露的 < 或 &
    if (between.includes('<')) return `标签之间多出一个 <（位置 ${last}）`
    const amp = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.exec(between)
    if (amp) return `没有转义的 &（位置 ${last + amp.index}）`
    last = m.index + m[0].length
    // 开头的声明和注释不算标签
    if (m[0].startsWith('<?') || m[0].startsWith('<!')) continue
    const [raw, name, attrs, close] = m
    if (raw.startsWith('</')) {
      const top = stack.pop()
      if (top !== name) return `标签不配对：${top ?? '（空）'} 对 ${name}（位置 ${m.index}）`
    } else {
      // 属性必须都有引号
      const bad = /(?:^|\s)[\w.:-]+=(?!["'])/.exec(attrs)
      if (bad) return `${name} 的属性没有加引号：${bad[0].trim()}（位置 ${m.index}）`
      if (!close) stack.push(name)
    }
  }
  if (stack.length) return `有标签没有关闭：${stack.at(-1)}`
  return null
}
