/**
 * @module harness-git/ui/helpers/change-tree
 * @description Folds one status band into a compact directory tree.
 */
import type { GitStatusEntry } from "../../shared/index";

export interface ChangeFile {
  kind: 'file'
  name: string
  path: string
  entry: GitStatusEntry
}

export interface ChangeDir {
  kind: 'dir'
  name: string
  path: string
  children: ChangeNode[]
  changes: number
}

export type ChangeNode = ChangeDir | ChangeFile

interface DirDraft {
  name: string
  path: string
  dirs: Map<string, DirDraft>
  files: ChangeFile[]
}

function compareName(left: string, right: string): number {
  return left.localeCompare(right, 'en', { sensitivity: 'base' }) || (left < right ? -1 : left === right ? 0 : 1)
}

function compareNode(left: ChangeNode, right: ChangeNode): number {
  if (left.kind !== right.kind) return left.kind === 'dir' ? -1 : 1
  return compareName(left.name, right.name)
}

function countFiles(nodes: readonly ChangeNode[]): number {
  return nodes.reduce((count, node) => count + (node.kind === 'dir' ? node.changes : 1), 0)
}

function finishDir(draft: DirDraft): ChangeDir {
  let name = draft.name
  let current = draft
  while (current.files.length === 0 && current.dirs.size === 1) {
    current = [...current.dirs.values()][0]!
    name += `/${current.name}`
  }
  const children = finishChildren(current)
  return { kind: 'dir', name, path: current.path, children, changes: countFiles(children) }
}

function finishChildren(draft: DirDraft): ChangeNode[] {
  const nodes: ChangeNode[] = []
  for (const child of draft.dirs.values()) nodes.push(finishDir(child))
  nodes.push(...draft.files)
  return nodes.sort(compareNode)
}

/** Fold one staged or unstaged Git status band into a compact directory tree. */
export function buildChangeTree(entries: readonly GitStatusEntry[]): ChangeNode[] {
  const root: DirDraft = { name: '', path: '', dirs: new Map(), files: [] }
  const seen = new Set<string>()
  for (const entry of entries) {
    const segments = entry.path.replace(/\\/g, '/').split('/').filter(part => part !== '' && part !== '.')
    if (segments.length === 0) continue
    const key = segments.join('/')
    if (seen.has(key)) continue
    seen.add(key)
    let at = root
    for (let index = 0; index < segments.length - 1; index += 1) {
      const name = segments[index]!
      let next = at.dirs.get(name)
      if (next === undefined) {
        next = { name, path: segments.slice(0, index + 1).join('/'), dirs: new Map(), files: [] }
        at.dirs.set(name, next)
      }
      at = next
    }
    at.files.push({ kind: 'file', name: segments[segments.length - 1]!, path: entry.path, entry })
  }
  return finishChildren(root)
}
