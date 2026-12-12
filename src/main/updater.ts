import { EventEmitter } from 'node:events'
import { app } from 'electron'
import electronUpdater from 'electron-updater'
import type { UpdateState } from '@shared/types'
import type { Team } from './team'

const { autoUpdater } = electronUpdater

/**
 * Unsigned macOS apps cannot replace themselves (Squirrel.Mac checks the code
 * signature), so on macOS new versions are offered as a download instead.
 */
const MANUAL_INSTALL = process.platform === 'darwin'

/** The newest tag exists but its release files are not uploaded yet. */
const NOT_PUBLISHED_YET = /latest(-mac|-linux)?\.yml|404|No published versions|Unable to find latest version/i

const FIRST_CHECK_MS = 15_000
const CHECK_EVERY_MS = 4 * 60 * 60_000
/** Team must stay idle this long before an automatic restart. */
const IDLE_GRACE_MS = 5_000

/**
 * Checks GitHub Releases for new versions and downloads them in the
 * background. Installing means restarting AgentsTeam, which would interrupt
 * agents, so it never happens on its own while tasks are running:
 *  - the user can restart now,
 *  - or ask to install automatically once every agent is idle,
 *  - or leave it for the next quit (autoInstallOnAppQuit).
 */
export class Updater extends EventEmitter {
  private state: UpdateState
  private timer: NodeJS.Timeout | null = null
  private idleTimer: NodeJS.Timeout | null = null

  constructor(
    private team: Team,
    private autoCheck: () => boolean
  ) {
    super()
    this.state = {
      status: app.isPackaged ? 'idle' : 'disabled',
      current: app.getVersion(),
      version: null,
      percent: 0,
      error: null,
      installWhenIdle: false,
      busy: 0
    }
    team.on('change', () => this.onTeamChange())
  }

  view(): UpdateState {
    return { ...this.state, busy: this.team.busyCount() }
  }

  private set(patch: Partial<UpdateState>): void {
    Object.assign(this.state, patch)
    this.emit('change')
  }

  start(): void {
    if (!app.isPackaged) return
    autoUpdater.autoDownload = !MANUAL_INSTALL
    autoUpdater.autoInstallOnAppQuit = true
    // 0.x releases are published as pre-releases on GitHub.
    autoUpdater.allowPrerelease = true
    autoUpdater.logger = null

    autoUpdater.on('checking-for-update', () => this.set({ status: 'checking', error: null }))
    autoUpdater.on('update-not-available', () => this.set({ status: 'none' }))
    autoUpdater.on('update-available', (info) =>
      this.set({ status: MANUAL_INSTALL ? 'available' : 'downloading', version: info.version, percent: 0 })
    )
    autoUpdater.on('download-progress', (p) => this.set({ status: 'downloading', percent: Math.round(p.percent) }))
    autoUpdater.on('update-downloaded', (info) => {
      this.set({ status: 'ready', version: info.version, percent: 100 })
      this.onTeamChange()
    })
    autoUpdater.on('error', (e) => {
      const msg = e instanceof Error ? e.message : String(e)
      const checking = this.state.status === 'checking'
      // A release that is still being built counts as "no update yet".
      if (checking && NOT_PUBLISHED_YET.test(msg)) {
        this.set({ status: 'none', error: null })
        return
      }
      // A failed background check while nothing is pending is not worth a banner.
      const quiet = checking && !this.manual
      this.set({
        status: quiet ? 'idle' : 'error',
        error: quiet ? null : shortError(msg),
        installWhenIdle: false
      })
    })

    setTimeout(() => this.autoCheckNow(), FIRST_CHECK_MS)
    this.timer = setInterval(() => this.autoCheckNow(), CHECK_EVERY_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    if (this.idleTimer) clearTimeout(this.idleTimer)
  }

  private manual = false

  private autoCheckNow(): void {
    if (this.autoCheck() && this.canCheck()) void this.check(false)
  }

  private canCheck(): boolean {
    return !['checking', 'downloading', 'ready', 'installing', 'disabled'].includes(this.state.status)
  }

  async check(manual = true): Promise<void> {
    if (!app.isPackaged || !this.canCheck()) return
    this.manual = manual
    try {
      await autoUpdater.checkForUpdates()
    } catch {
      /* reported through the 'error' event */
    } finally {
      this.manual = false
    }
  }

  install(): void {
    if (this.state.status !== 'ready') return
    this.set({ status: 'installing' })
    // Let the UI render the "installing" state before the app quits.
    setTimeout(() => autoUpdater.quitAndInstall(false, true), 400)
  }

  setInstallWhenIdle(on: boolean): void {
    this.set({ installWhenIdle: on })
    this.onTeamChange()
  }

  /** Install once the team has been idle for a short grace period. */
  private onTeamChange(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
    if (this.state.status !== 'ready' || !this.state.installWhenIdle) return
    if (this.team.busyCount() > 0) {
      this.emit('change')
      return
    }
    this.idleTimer = setTimeout(() => {
      if (this.state.status === 'ready' && this.state.installWhenIdle && this.team.busyCount() === 0) {
        this.install()
      }
    }, IDLE_GRACE_MS)
  }
}

/** electron-updater errors can carry whole HTTP responses: keep the gist. */
function shortError(msg: string): string {
  const line = msg.split('\n').find((l) => l.trim()) ?? msg
  return line.length > 200 ? `${line.slice(0, 200)}…` : line
}
