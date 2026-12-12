import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Agent, Item, McpServerConfig, Settings } from '@shared/types'

export interface StoreData {
  version: 1
  agents: Agent[]
  items: Item[]
  settings: Settings
  mcpServers: McpServerConfig[]
  /** Names of skills that are switched off. */
  disabledSkills: string[]
}

export const DEFAULT_SETTINGS: Settings = {
  masterId: null,
  port: 7788,
  lan: false,
  language: 'system',
  autoUpdate: true,
  theme: 'dark',
  a2aEnabled: true,
  a2aKey: ''
}

/** Keep at most this many items on disk (oldest finished items are dropped). */
const MAX_ITEMS = 2000

/**
 * Tiny JSON-file store. Writes are debounced and atomic (write temp + rename),
 * so no native modules are needed on any platform.
 */
export class Store {
  data: StoreData
  private timer: NodeJS.Timeout | null = null

  constructor(private file: string) {
    this.data = this.load()
  }

  private load(): StoreData {
    try {
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<StoreData>
      return {
        version: 1,
        agents: raw.agents ?? [],
        items: raw.items ?? [],
        settings: { ...DEFAULT_SETTINGS, ...(raw.settings ?? {}) },
        mcpServers: raw.mcpServers ?? [],
        disabledSkills: raw.disabledSkills ?? []
      }
    } catch {
      return {
        version: 1,
        agents: [],
        items: [],
        settings: { ...DEFAULT_SETTINGS },
        mcpServers: [],
        disabledSkills: []
      }
    }
  }

  save(): void {
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.flush()
    }, 300)
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    const items = this.data.items
    if (items.length > MAX_ITEMS) {
      this.data.items = items.slice(items.length - MAX_ITEMS)
    }
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = this.file + '.tmp'
    writeFileSync(tmp, JSON.stringify(this.data, null, 2))
    renameSync(tmp, this.file)
  }
}
