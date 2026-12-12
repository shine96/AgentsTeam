import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { dialog, type BrowserWindow } from 'electron'
import { t } from './i18n'

/**
 * When the window's page stops responding (a script stuck in a loop, a
 * blocking dialog, ...), note it in <dataDir>/logs/hangs.log and offer to
 * reload the window instead of leaving it frozen. Agents and messages live in
 * the main process, so a reload loses nothing.
 *
 * (The page's call stack cannot be captured here: a stuck page only pauses
 * for a debugger enabled beforehand, and an attached debugger turns off
 * Chromium's hang detection.)
 */
export function guardHangs(win: BrowserWindow, dataDir: string, context: () => string): void {
  const file = join(dataDir, 'logs', 'hangs.log')
  const log = (line: string): void => {
    try {
      mkdirSync(join(dataDir, 'logs'), { recursive: true })
      appendFileSync(file, `${new Date().toISOString()} ${line}\n`)
    } catch {
      /* logging is best effort */
    }
  }
  let asking = false
  win.webContents.on('unresponsive', () => {
    if (asking) return
    asking = true
    log(`window not responding; ${context()}`)
    void dialog
      .showMessageBox(win, {
        type: 'warning',
        message: t('hang.title'),
        detail: t('hang.detail', { file }),
        buttons: [t('hang.reload'), t('hang.wait')],
        defaultId: 0,
        cancelId: 1
      })
      .then((r) => {
        if (r.response !== 0 || win.isDestroyed()) return
        log('reloaded by the user')
        // Reload once the stuck page is really gone, not while it is dying.
        win.webContents.once('render-process-gone', () => {
          if (!win.isDestroyed()) win.webContents.reload()
        })
        win.webContents.forcefullyCrashRenderer()
      })
      .finally(() => (asking = false))
  })
  win.webContents.on('responsive', () => log('responsive again'))
}
