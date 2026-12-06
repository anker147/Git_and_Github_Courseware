import { sha1Hex, utf8 } from './sha1'
import type { Commit, GitObject, ObjectStore, Oid, Signature, Tree, TreeEntry } from './types'

function hexBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

/** Git 对象的 id = SHA-1("类型 字节数\0" + 内容)，与真实 Git 完全一致。 */
export function hashBytes(type: string, payload: Uint8Array): Oid {
  const head = utf8(`${type} ${payload.length}\0`)
  const all = new Uint8Array(head.length + payload.length)
  all.set(head)
  all.set(payload, head.length)
  return sha1Hex(all)
}

interface Node {
  dirs: Map<string, Node>
  files: Map<string, Oid>
}

const newNode = (): Node => ({ dirs: new Map(), files: new Map() })

function writeNode(repo: ObjectStore, node: Node): Oid {
  const entries: TreeEntry[] = []
  for (const [name, child] of node.dirs) entries.push({ mode: '40000', name, oid: writeNode(repo, child) })
  for (const [name, oid] of node.files) entries.push({ mode: '100644', name, oid })
  entries.sort((a, b) => {
    const ka = a.name + (a.mode === '40000' ? '/' : '')
    const kb = b.name + (b.mode === '40000' ? '/' : '')
    return ka < kb ? -1 : ka > kb ? 1 : 0
  })
  const parts: Uint8Array[] = []
  let size = 0
  for (const e of entries) {
    const head = utf8(`${e.mode} ${e.name}\0`)
    const oid = hexBytes(e.oid)
    parts.push(head, oid)
    size += head.length + oid.length
  }
  const data = new Uint8Array(size)
  let off = 0
  for (const p of parts) {
    data.set(p, off)
    off += p.length
  }
  const oid = hashBytes('tree', data)
  repo.objects[oid] = { type: 'tree', entries } satisfies Tree
  return oid
}

/** 由「路径 → blob id」写出嵌套的 tree 对象，返回根 tree 的 id。 */
export function writeTree(repo: ObjectStore, files: Record<string, Oid>): Oid {
  const root = newNode()
  for (const [path, oid] of Object.entries(files)) {
    const parts = path.split('/')
    let node = root
    for (let i = 0; i < parts.length - 1; i++) {
      let next = node.dirs.get(parts[i])
      if (!next) {
        next = newNode()
        node.dirs.set(parts[i], next)
      }
      node = next
    }
    node.files.set(parts[parts.length - 1], oid)
  }
  return writeNode(repo, root)
}

export function putBlob(repo: ObjectStore, data: string): Oid {
  const oid = hashBytes('blob', utf8(data))
  repo.objects[oid] = { type: 'blob', data }
  return oid
}

export function blobData(repo: ObjectStore, oid: Oid | null | undefined): string {
  if (!oid) return ''
  const obj = repo.objects[oid]
  return obj && obj.type === 'blob' ? obj.data : ''
}

export function commitOf(repo: ObjectStore, oid: Oid): Commit | null {
  const obj = repo.objects[oid]
  return obj && obj.type === 'commit' ? obj : null
}

export function treeOf(repo: ObjectStore, oid: Oid | null): Record<string, Oid> {
  if (!oid) return {}
  const out: Record<string, Oid> = {}
  const obj = repo.objects[oid]
  if (!obj || obj.type !== 'tree') return out
  for (const e of obj.entries) {
    const path = e.name
    if (e.mode === '40000') {
      const sub = treeOf(repo, e.oid)
      for (const [p, o] of Object.entries(sub)) out[`${path}/${p}`] = o
    } else out[path] = e.oid
  }
  return out
}

export function headTreeOf(repo: ObjectStore, commit: Commit | null): Record<string, Oid> {
  return commit ? treeOf(repo, commit.tree) : {}
}

export function cleanMessage(message: string): string {
  const m = message.replace(/\r\n/g, '\n').trim()
  return m ? m + '\n' : '\n'
}

export interface CommitInput {
  tree: Oid
  parents: Oid[]
  message: string
  author: Signature
  committer?: Signature
}

export function putCommit(repo: ObjectStore, input: CommitInput): Oid {
  const committer = input.committer ?? input.author
  const sig = (s: Signature) => `${s.name} <${s.email}> ${s.time} ${s.tz}`
  const message = cleanMessage(input.message)
  let body = `tree ${input.tree}\n`
  for (const p of input.parents) body += `parent ${p}\n`
  body += `author ${sig(input.author)}\ncommitter ${sig(committer)}\n\n${message}`
  const oid = hashBytes('commit', utf8(body))
  const commit: Commit = { type: 'commit', tree: input.tree, parents: [...input.parents], author: input.author, committer, message }
  repo.objects[oid] = commit
  return oid
}

export function firstLine(message: string): string {
  return message.split('\n')[0] ?? ''
}

export type { GitObject }
