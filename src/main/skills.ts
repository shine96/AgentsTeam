import { EventEmitter } from 'node:events'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { basename, join, relative, resolve, sep } from 'node:path'
import type { SkillInfo } from '@shared/types'
import { t } from './i18n'
import type { Store } from './store'
import { TeamError } from './team'

const SKILL_FILE = 'SKILL.md'
const MAX_FILES = 200

/**
 * Skill library compatible with the SKILL.md format: one folder per skill,
 * a SKILL.md with YAML front matter (`name`, `description`) and instructions,
 * plus optional scripts and reference files. Agents see the catalog
 * (name + description) with every item and load a skill when it fits.
 */
export class SkillLibrary extends EventEmitter {
  constructor(
    readonly dir: string,
    private store: Store
  ) {
    super()
    mkdirSync(dir, { recursive: true })
  }

  private changed(): void {
    this.store.save()
    this.emit('change')
  }

  list(): SkillInfo[] {
    const disabled = new Set(this.store.data.disabledSkills)
    const out: SkillInfo[] = []
    for (const name of safeReaddir(this.dir).sort()) {
      const dir = join(this.dir, name)
      const file = join(dir, SKILL_FILE)
      if (!existsSync(file)) continue
      const meta = frontMatter(readFileSync(file, 'utf8'))
      out.push({
        name,
        description: meta.description ?? '',
        enabled: !disabled.has(name),
        dir,
        files: walk(dir).filter((f) => f !== SKILL_FILE)
      })
    }
    return out
  }

  enabled(): SkillInfo[] {
    return this.list().filter((s) => s.enabled)
  }

  private path(name: string): string {
    const dir = resolve(this.dir, name)
    if (!dir.startsWith(resolve(this.dir) + sep) || !existsSync(join(dir, SKILL_FILE))) {
      throw new TeamError(`skill not found: ${name}`, 404)
    }
    return dir
  }

  read(name: string): string {
    return readFileSync(join(this.path(name), SKILL_FILE), 'utf8')
  }

  /** Read a file inside a skill folder (no escaping the folder). */
  readFile(name: string, rel: string): string {
    const dir = this.path(name)
    const file = resolve(dir, rel)
    if (!file.startsWith(dir + sep) || !existsSync(file) || !statSync(file).isFile()) {
      throw new TeamError(`file not found: ${rel}`, 404)
    }
    return readFileSync(file, 'utf8')
  }

  create(name: string, description: string, body: string): void {
    const slug = slugify(name)
    if (!slug) throw new TeamError(t('err.skillName'))
    const dir = join(this.dir, slug)
    if (existsSync(dir)) throw new TeamError(t('err.skillExists', { name: slug }))
    mkdirSync(dir, { recursive: true })
    const desc = description.replace(/\r?\n/g, ' ').trim()
    writeFileSync(
      join(dir, SKILL_FILE),
      `---\nname: ${slug}\ndescription: ${JSON.stringify(desc)}\n---\n\n${body.trim()}\n`
    )
    this.changed()
  }

  save(name: string, content: string): void {
    writeFileSync(join(this.path(name), SKILL_FILE), content)
    this.changed()
  }

  remove(name: string): void {
    rmSync(this.path(name), { recursive: true, force: true })
    this.store.data.disabledSkills = this.store.data.disabledSkills.filter((n) => n !== name)
    this.changed()
  }

  setEnabled(name: string, enabled: boolean): void {
    this.path(name)
    const set = new Set(this.store.data.disabledSkills)
    if (enabled) set.delete(name)
    else set.add(name)
    this.store.data.disabledSkills = [...set]
    this.changed()
  }

  /**
   * Import a folder that is either one skill (contains SKILL.md) or a
   * collection of skills (sub folders with SKILL.md, e.g. ~/.claude/skills).
   * Existing skills with the same name are replaced.
   */
  import(src: string): number {
    const sources = existsSync(join(src, SKILL_FILE))
      ? [src]
      : safeReaddir(src)
          .map((n) => join(src, n))
          .filter((d) => existsSync(join(d, SKILL_FILE)))
    if (!sources.length) throw new TeamError(t('err.noSkillMd'))
    for (const s of sources) {
      const dest = join(this.dir, slugify(basename(s)) || 'skill')
      if (resolve(s) === resolve(dest)) continue
      rmSync(dest, { recursive: true, force: true })
      cpSync(s, dest, {
        recursive: true,
        dereference: true,
        filter: (p) => !/(^|[\\/])(node_modules|\.git)([\\/]|$)/.test(p)
      })
    }
    this.changed()
    return sources.length
  }
}

function safeReaddir(dir: string): string[] {
  try {
    return readdirSync(dir).filter((n) => !n.startsWith('.'))
  } catch {
    return []
  }
}

function walk(root: string): string[] {
  const out: string[] = []
  const go = (d: string): void => {
    for (const n of safeReaddir(d)) {
      if (out.length >= MAX_FILES) return
      const p = join(d, n)
      if (statSync(p).isDirectory()) go(p)
      else out.push(relative(root, p).split(sep).join('/'))
    }
  }
  go(root)
  return out.sort()
}

export function slugify(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9一-龥぀-ヿ_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

/** Minimal YAML front matter reader (single-line `key: value` pairs). */
export function frontMatter(text: string): Record<string, string> {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  const out: Record<string, string> = {}
  if (!m) return out
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/)
    if (!kv) continue
    let v = kv[2].trim()
    if (/^".*"$/.test(v)) {
      try {
        v = JSON.parse(v) as string
      } catch {
        v = v.slice(1, -1)
      }
    } else if (/^'.*'$/.test(v)) v = v.slice(1, -1).replace(/''/g, "'")
    out[kv[1]] = v
  }
  return out
}
