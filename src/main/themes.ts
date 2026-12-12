import { EventEmitter } from 'node:events'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { ThemePlugin } from '@shared/types'
import { BUILTIN_THEME_PLUGINS } from './builtin-themes'
import { t } from './i18n'
import { TeamError } from './team'

const MANIFEST = 'theme.json'
const STYLE = 'theme.css'
const ID = /^[a-z0-9][a-z0-9_-]{0,40}$/
const RESERVED = new Set(['system', 'dark', 'light', 'midnight', 'forest'])

/** What a theme.json may contain (theme.css is read separately). */
export type ThemeManifest = Omit<ThemePlugin, 'available' | 'builtin' | 'css' | 'effects'> & {
  effects?: ThemePlugin['effects']
  css?: string
}

/**
 * Theme plugins: one folder per theme with a theme.json manifest and an
 * optional theme.css. Plugins only change colors and CSS (no scripts), so
 * installing one is safe. Built-in plugins (e.g. the Christmas theme) use the
 * same format and can be limited to a yearly date window.
 */
export class ThemeLibrary extends EventEmitter {
  constructor(readonly dir: string) {
    super()
    mkdirSync(dir, { recursive: true })
  }

  list(now = new Date()): ThemePlugin[] {
    const user: ThemePlugin[] = []
    for (const name of safeReaddir(this.dir).sort()) {
      const p = this.load(join(this.dir, name), false, now)
      if (p) user.push(p)
    }
    const builtin = BUILTIN_THEME_PLUGINS.map((m) => toPlugin(m, true, now))
    const ids = new Set(builtin.map((b) => b.id))
    return [...builtin, ...user.filter((u) => !ids.has(u.id))]
  }

  get(id: string, now = new Date()): ThemePlugin | undefined {
    return this.list(now).find((p) => p.id === id)
  }

  private load(dir: string, builtin: boolean, now: Date): ThemePlugin | null {
    const file = join(dir, MANIFEST)
    if (!existsSync(file)) return null
    try {
      const m = JSON.parse(readFileSync(file, 'utf8')) as ThemeManifest
      if (!m || !ID.test(m.id ?? '') || RESERVED.has(m.id)) return null
      const css = existsSync(join(dir, STYLE)) ? readFileSync(join(dir, STYLE), 'utf8') : (m.css ?? '')
      return toPlugin({ ...m, css }, builtin, now)
    } catch {
      return null
    }
  }

  /** Install a theme folder, or every theme folder inside `src`. */
  import(src: string): number {
    const dirs = existsSync(join(src, MANIFEST))
      ? [src]
      : safeReaddir(src)
          .map((n) => join(src, n))
          .filter((d) => existsSync(join(d, MANIFEST)))
    if (!dirs.length) throw new TeamError(t('err.noThemeJson'))
    let n = 0
    for (const d of dirs) {
      const p = this.load(d, false, new Date())
      if (!p) continue
      const dest = join(this.dir, p.id)
      rmSync(dest, { recursive: true, force: true })
      cpSync(d, dest, { recursive: true })
      n++
    }
    if (!n) throw new TeamError(t('err.noThemeJson'))
    this.emit('change')
    return n
  }

  remove(id: string): void {
    const dest = join(this.dir, basename(id))
    if (ID.test(id) && existsSync(dest)) rmSync(dest, { recursive: true, force: true })
    this.emit('change')
  }
}

function toPlugin(m: ThemeManifest, builtin: boolean, now: Date): ThemePlugin {
  const vars: Record<string, string> = {}
  // Only custom properties, so a manifest cannot inject arbitrary CSS here.
  for (const [k, v] of Object.entries(m.vars ?? {})) {
    if (/^--[a-z0-9-]+$/i.test(k) && typeof v === 'string' && !/[;{}<>]/.test(v)) vars[k] = v
  }
  return {
    id: m.id,
    name: typeof m.name === 'object' && m.name?.en ? m.name : { en: String(m.name ?? m.id) },
    base: m.base === 'light' ? 'light' : 'dark',
    swatch: Array.isArray(m.swatch) && m.swatch.length === 2 ? m.swatch : ['#05070d', '#22d3ee'],
    vars,
    css: (m.css ?? '').replace(/<\/?style/gi, ''),
    effects: (m.effects ?? []).filter((e) => e === 'snow' || e === 'snowdrift'),
    titleBar: m.titleBar,
    window: m.window,
    available: inWindow(m.window, now),
    builtin
  }
}

/** Is `now` within a yearly "MM-DD" window (which may wrap the new year)? */
export function inWindow(w: ThemePlugin['window'], now: Date): boolean {
  if (!w) return true
  const md = (now.getMonth() + 1) * 100 + now.getDate()
  const parse = (s: string): number => {
    const [mm, dd] = s.split('-').map(Number)
    return mm * 100 + dd
  }
  const from = parse(w.from)
  const to = parse(w.to)
  return from <= to ? md >= from && md <= to : md >= from || md <= to
}

function safeReaddir(dir: string): string[] {
  try {
    return readdirSync(dir).filter((n) => !n.startsWith('.') && statSync(join(dir, n)).isDirectory())
  } catch {
    return []
  }
}
