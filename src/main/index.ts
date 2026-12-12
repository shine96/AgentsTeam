import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { app, nativeTheme, BrowserWindow, clipboard, dialog, ipcMain, protocol, shell } from 'electron'
import type { AppState, NewAgentInput, NewMcpServer, Settings, Theme } from '@shared/types'
import { CliRunner } from './cli-runner'
import { fetchCard } from './a2a'
import { guardHangs } from './hang-guard'
import { Hub } from './hub'
import { currentLang, setLanguage, t } from './i18n'
import { McpGateway } from './mcp-gateway'
import { a2aSetup, joinPrompt, upgradePrompt } from './prompts'
import { SkillLibrary } from './skills'
import { ThemeLibrary } from './themes'
import { Store } from './store'
import { Team, TeamError } from './team'
import { Updater } from './updater'

/** GUI apps on macOS/Linux don't inherit the login shell PATH; CLIs live there. */
function fixPath(): void {
  if (process.platform === 'win32') return
  try {
    const sh = process.env.SHELL || '/bin/bash'
    const out = execFileSync(sh, ['-ilc', 'printf "__PATH__%s__PATH__" "$PATH"'], {
      encoding: 'utf8',
      timeout: 5000
    })
    const m = out.match(/__PATH__(.*)__PATH__/)
    if (m?.[1]) process.env.PATH = m[1]
  } catch {
    /* keep the inherited PATH */
  }
}

fixPath()

// HTML previews are served from their own scheme so the page CSP (no inline
// scripts) does not apply to them; the renderer shows them in a sandboxed
// iframe without same-origin access.
protocol.registerSchemesAsPrivileged([
  { scheme: 'atpreview', privileges: { standard: true, secure: true, supportFetchAPI: true } }
])
const previews = new Map<string, string>()

let win: BrowserWindow | null = null
// AGENTSTEAM_DATA_DIR lets you run isolated instances (development, tests).
const dataDir = process.env.AGENTSTEAM_DATA_DIR || app.getPath('userData')
const store = new Store(join(dataDir, 'agentsteam.json'))
const team = new Team(store)
const skills = new SkillLibrary(join(dataDir, 'skills'), store)
const themes = new ThemeLibrary(join(dataDir, 'themes'))
const gateway = new McpGateway(store)
const hub = new Hub(team, skills, gateway, () => app.getVersion())
// Key A2A clients must send to the team endpoint (/a2a).
if (!team.settings.a2aKey) team.updateSettings({ a2aKey: newA2aKey() })
team.upgradeText = (a) => upgradePrompt(a, hub.url)
const runner = new CliRunner(team, () => ({
  // Hosted CLIs run on this machine: always use the loopback address.
  hubUrl: `http://127.0.0.1:${team.settings.port}`,
  skills: skills.enabled(),
  tools: gateway.tools()
}))
const updater = new Updater(team, () => team.settings.autoUpdate)

const RELEASES_URL = 'https://github.com/shine96/AgentsTeam/releases'

function snapshot(): AppState {
  return {
    agents: team.views(),
    items: team.items.slice(-500),
    settings: { ...team.settings },
    hubUrl: hub.url,
    hubError: hub.error,
    skills: skills.list(),
    mcpServers: gateway.views(),
    lang: currentLang(),
    themes: themes.list(),
    update: updater.view()
  }
}

let pushTimer: NodeJS.Timeout | null = null
function push(): void {
  if (pushTimer) return
  pushTimer = setTimeout(() => {
    pushTimer = null
    win?.webContents.send('state', snapshot())
  }, 80)
}
team.on('change', push)
skills.on('change', push)
themes.on('change', push)
gateway.on('change', push)
updater.on('change', push)
// Online/offline is time based: refresh periodically.
setInterval(() => {
  team.expireChecks()
  push()
}, 15_000)

/** Window-button overlay colors per theme (Windows/Linux). */
const TITLE_BAR: Record<string, { color: string; symbolColor: string; bg: string }> = {
  dark: { color: '#05070d', symbolColor: '#9fb0cc', bg: '#05070d' },
  light: { color: '#f4f7fb', symbolColor: '#334155', bg: '#f4f7fb' },
  midnight: { color: '#0b0716', symbolColor: '#b9aee0', bg: '#0b0716' },
  forest: { color: '#050d0b', symbolColor: '#9cc5b6', bg: '#050d0b' }
}

function effectiveTheme(): Theme {
  const s = team.settings.theme ?? 'dark'
  if (s === 'system') return nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
  if (s in TITLE_BAR) return s
  // A theme plugin: fall back to dark when it is missing or out of season.
  return themes.get(s)?.available ? s : 'dark'
}

function titleBarColors(): { color: string; symbolColor: string; bg: string } {
  const id = effectiveTheme()
  if (TITLE_BAR[id]) return TITLE_BAR[id]
  const p = themes.get(id)
  const base = TITLE_BAR[p?.base ?? 'dark']
  return p?.titleBar ? { ...p.titleBar, bg: p.titleBar.color } : base
}

function applyTitleBar(): void {
  if (!win || process.platform === 'darwin') return
  const c = titleBarColors()
  win.setTitleBarOverlay({ color: c.color, symbolColor: c.symbolColor, height: 36 })
  win.setBackgroundColor(c.bg)
}
nativeTheme.on('updated', applyTitleBar)

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: titleBarColors().bg,
    title: 'AgentsTeam',
    // macOS: traffic lights over the sidebar. Windows/Linux: no white native
    // title bar; the window buttons are drawn over the dark UI instead.
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset' as const }
      : {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: {
            color: titleBarColors().color,
            symbolColor: titleBarColors().symbolColor,
            height: 36
          }
        }),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })
  win.once('ready-to-show', () => win?.show())
  guardHangs(
    win,
    dataDir,
    () =>
      `v${app.getVersion()} ${process.platform} theme=${team.settings.theme} agents=${team.agents.length} items=${team.items.length}\n  last clicks:\n${breadcrumbs.map((b) => `    ${b}`).join('\n') || '    (none)'}`
  )
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
  win.on('closed', () => (win = null))
}

/** Wrap handlers so TeamErrors reach the renderer as readable messages. */
function handle<A extends unknown[], R>(channel: string, fn: (...args: A) => R | Promise<R>): void {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return await fn(...(args as A))
    } catch (e) {
      throw new Error(e instanceof TeamError || e instanceof Error ? e.message : String(e))
    }
  })
}

/** The last UI clicks, for hang reports. */
const breadcrumbs: string[] = []
ipcMain.on('breadcrumb', (_e, text: unknown) => {
  breadcrumbs.push(`${new Date().toISOString().slice(11, 19)} ${String(text).slice(0, 120)}`)
  if (breadcrumbs.length > 20) breadcrumbs.shift()
})

handle('getState', () => snapshot())
handle('addAgent', (input: NewAgentInput) => {
  const a = team.addAgent(input)
  return team.views().find((v) => v.id === a.id)
})
handle('updateAgent', (id: string, patch: Partial<NewAgentInput>) => team.updateAgent(id, patch))
handle('removeAgent', (id: string) => team.removeAgent(id))
handle('setMaster', (id: string | null) => team.setMaster(id))
handle('sendMessage', (to: string, content: string) => void team.sendUserMessage(to, content))
handle('cancelItem', (id: string) => team.cancel(id))
handle('verifyAgent', (id: string) => void team.verify(id))
handle('sendUpgrade', (id: string) => void team.sendUpgrade(id))
handle('getA2aSetup', (id: string) => {
  const a = team.agent(id)
  if (!a) throw new Error(t('err.agentNotFound'))
  return a2aSetup(a, hub.url)
})
handle('clearHistory', () => team.clearHistory())
handle('getJoinPrompt', (id: string) => {
  const a = team.agent(id)
  if (!a) throw new TeamError(t('err.agentNotFound'))
  return joinPrompt(a, hub.url)
})
handle('updateSettings', async (patch: Partial<Settings>) => {
  const restart = (patch.port !== undefined && patch.port !== team.settings.port) ||
    (patch.lan !== undefined && patch.lan !== team.settings.lan)
  team.updateSettings(patch)
  if (patch.language) setLanguage(patch.language)
  if (patch.theme) applyTitleBar()
  if (restart) await hub.start()
  push()
})
handle('copy', (text: string) => clipboard.writeText(text))

handle('createSkill', (name: string, description: string, body: string) =>
  skills.create(name, description, body)
)
handle('importSkills', async () => {
  const r = await dialog.showOpenDialog(win!, {
    title: t('dialog.importSkills'),
    properties: ['openDirectory']
  })
  return r.canceled || !r.filePaths[0] ? 0 : skills.import(r.filePaths[0])
})
handle('importThemes', async () => {
  const r = await dialog.showOpenDialog(win!, { title: t('dialog.importThemes'), properties: ['openDirectory'] })
  if (r.canceled || !r.filePaths[0]) return 0
  const n = themes.import(r.filePaths[0])
  applyTitleBar()
  return n
})
handle('fetchA2aCard', (url: string, auth?: string) => fetchCard(url, auth))
handle('resetA2aKey', () => team.updateSettings({ a2aKey: newA2aKey() }))
handle('removeTheme', (id: string) => {
  themes.remove(id)
  applyTitleBar()
})
handle('getSkill', (name: string) => skills.read(name))
handle('saveSkill', (name: string, content: string) => skills.save(name, content))
handle('removeSkill', (name: string) => skills.remove(name))
handle('setSkillEnabled', (name: string, enabled: boolean) => skills.setEnabled(name, enabled))
handle('revealSkill', (name: string) => {
  const s = skills.list().find((x) => x.name === name)
  if (s) shell.showItemInFolder(join(s.dir, 'SKILL.md'))
})
handle('addMcpServer', (cfg: NewMcpServer) => gateway.add(cfg))
handle('updateMcpServer', (id: string, cfg: Partial<NewMcpServer>) => gateway.update(id, cfg))
handle('removeMcpServer', (id: string) => gateway.remove(id))
handle('reconnectMcpServer', (id: string) => gateway.connect(id))

handle('createHtmlPreview', (html: string) => {
  const id = randomBytes(8).toString('hex')
  previews.set(id, html)
  // Keep the most recent previews only.
  while (previews.size > 200) previews.delete(previews.keys().next().value!)
  return id
})
handle('openHtmlExternal', async (html: string) => {
  const file = join(tmpdir(), `agentsteam-preview-${randomBytes(4).toString('hex')}.html`)
  writeFileSync(file, html, 'utf8')
  const err = await shell.openPath(file)
  if (err) throw new Error(err)
})

handle('checkForUpdates', () => updater.check(true))
handle('installUpdate', () => updater.install())
handle('setInstallWhenIdle', (on: boolean) => updater.setInstallWhenIdle(on))
handle('openReleases', () => shell.openExternal(RELEASES_URL))

app.whenReady().then(async () => {
  protocol.handle('atpreview', (req) => {
    const html = previews.get(new URL(req.url).host) ?? ''
    return new Response(html, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'"
      }
    })
  })
  setLanguage(team.settings.language)
  await hub.start()
  runner.start()
  void gateway.start()
  createWindow()
  updater.start()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  store.flush()
  void hub.stop()
  void gateway.stop()
  updater.stop()
})

function newA2aKey(): string {
  return 'at_' + randomBytes(24).toString('base64url')
}
