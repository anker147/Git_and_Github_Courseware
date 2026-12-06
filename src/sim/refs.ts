import type { Repo, Signature, World } from './types'
import { HEADS, REMOTES, TAGS, branchName, headOid } from './status'
import { commitOf } from './objects'

export const short = (oid: string | null | undefined): string => (oid ? oid.slice(0, 7) : '0000000')

/** 解析 HEAD、main、origin/main、v1.0、a1b2c3d 这类名字，支持 ~n 和 ^n 后缀。 */
export function resolveRev(repo: Repo, spec: string): string | null {
  const m = spec.match(/^(.+?)((?:[~^]\d*)+)?$/)
  if (!m) return null
  let oid = resolveBase(repo, m[1])
  for (const step of m[2]?.match(/[~^]\d*/g) ?? []) {
    if (!oid) return null
    const n = Number(step.slice(1) || 1)
    const c = commitOf(repo, oid)
    if (!c) return null
    if (step[0] === '^') {
      if (n > 0) oid = c.parents[n - 1] ?? null
    } else {
      for (let i = 0; i < n && oid; i++) oid = commitOf(repo, oid)?.parents[0] ?? null
    }
  }
  return oid ?? null
}

function resolveBase(repo: Repo, name: string): string | null {
  if (name === 'HEAD' || name === '@') return headOid(repo)
  for (const cand of [name, `${HEADS}${name}`, `${TAGS}${name}`, `${REMOTES}${name}`]) if (repo.refs[cand]) return repo.refs[cand]
  const stash = name.match(/^stash@\{(\d+)\}$/)
  if (stash) return repo.stashes[Number(stash[1])] ?? null
  if (name === '@{u}' || name === '@{upstream}') {
    const up = upstreamOf(repo)
    return up ? (repo.refs[`${REMOTES}${up.remote}/${up.branch}`] ?? null) : null
  }
  if (/^[0-9a-f]{4,40}$/i.test(name)) {
    const prefix = name.toLowerCase()
    const hits = Object.keys(repo.objects).filter((o) => o.startsWith(prefix) && repo.objects[o].type === 'commit')
    if (hits.length === 1) return hits[0]
  }
  return null
}

export function upstreamOf(repo: Repo): { remote: string; branch: string } | null {
  const branch = branchName(repo)
  return branch ? (repo.upstreams[branch] ?? null) : null
}

/** `(HEAD -> main, origin/main, tag: v1.0)` 里的那串引用名。 */
export function decorations(repo: Repo, oid: string): string[] {
  const out: string[] = []
  const cur = branchName(repo)
  if (headOid(repo) === oid) out.push(cur ? `HEAD -> ${cur}` : 'HEAD')
  const refs = Object.keys(repo.refs).sort()
  for (const ref of refs) if (repo.refs[ref] === oid && ref.startsWith(TAGS)) out.push(`tag: ${ref.slice(TAGS.length)}`)
  for (const ref of refs) if (repo.refs[ref] === oid && ref.startsWith(REMOTES)) out.push(ref.slice(REMOTES.length))
  for (const ref of refs) {
    if (repo.refs[ref] !== oid || !ref.startsWith(HEADS)) continue
    const name = ref.slice(HEADS.length)
    if (name !== cur) out.push(name)
  }
  return out
}

export const decorationString = (repo: Repo, oid: string): string => {
  const d = decorations(repo, oid)
  return d.length ? ` (${d.join(', ')})` : ''
}

export function identityOf(repo: Repo | null, world: World): { name: string; email: string } | null {
  const name = repo?.config['user.name'] ?? world.globalConfig['user.name']
  const email = repo?.config['user.email'] ?? world.globalConfig['user.email']
  return name && email ? { name, email } : null
}

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n: number) => String(n).padStart(2, '0')

/** Git 默认日期格式：`Sat Dec 6 14:03:00 2026 +0800`。 */
export function fmtDate(sig: Signature): string {
  const m = sig.tz.match(/^([+-])(\d{2})(\d{2})$/)
  const offset = m ? (m[1] === '+' ? 1 : -1) * (Number(m[2]) * 3600 + Number(m[3]) * 60) : 0
  const d = new Date((sig.time + offset) * 1000)
  return `${WD[d.getUTCDay()]} ${MON[d.getUTCMonth()]} ${d.getUTCDate()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} ${d.getUTCFullYear()} ${sig.tz}`
}
