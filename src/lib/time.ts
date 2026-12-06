/** 面向中文界面的相对时间；GitHub 页面用的是 humanTime 的英文写法。 */
export function agoZh(now: number, t: number): string {
  const s = Math.max(0, now - t)
  if (s < 60) return '刚刚'
  const min = Math.round(s / 60)
  if (min < 60) return `${min} 分钟前`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} 小时前`
  const d = Math.round(h / 24)
  if (d < 30) return `${d} 天前`
  const mo = Math.round(d / 30)
  if (mo < 12) return `${mo} 个月前`
  return `${Math.round(d / 365)} 年前`
}
