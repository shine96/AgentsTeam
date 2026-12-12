import { useState, type ReactNode } from 'react'
import { Download, ExternalLink, Loader2, RotateCw, X } from 'lucide-react'
import { displayVersion } from '@shared/i18n'
import type { UpdateState } from '@shared/types'
import { useT } from '../i18n'
import { Button, cx } from '../ui'

/**
 * Top banner for downloaded updates. Installing restarts AgentsTeam, so
 * while agents are running tasks it offers to wait for them instead.
 */
export function UpdateBanner({ update }: { update: UpdateState }): ReactNode {
  const t = useT()
  const [hidden, setHidden] = useState<string | null>(null)
  const { status, version, busy } = update
  const v = displayVersion(version)

  // "Later" hides the banner for this version; it installs on quit.
  if (hidden && hidden === `${status}:${v}`) return null
  if (status !== 'ready' && status !== 'installing' && status !== 'error' && status !== 'available') return null

  const later = (): void => setHidden(`${status}:${v}`)

  let icon: ReactNode = <Download size={15} />
  let text: string
  let actions: ReactNode = null
  let tone = 'accent'

  if (status === 'installing') {
    icon = <Loader2 size={15} className="animate-spin" />
    text = t('update.installing')
  } else if (status === 'error') {
    tone = 'bad'
    text = t('update.error', { e: update.error ?? '' })
    actions = (
      <>
        <Button onClick={() => void window.api.openReleases()}>
          <ExternalLink size={14} /> {t('update.openReleases')}
        </Button>
        <IconClose onClick={later} />
      </>
    )
  } else if (status === 'available') {
    text = t('update.available', { v })
    actions = (
      <>
        <Button variant="primary" onClick={() => void window.api.openReleases()}>
          <ExternalLink size={14} /> {t('update.openReleases')}
        </Button>
        <IconClose onClick={later} />
      </>
    )
  } else if (update.installWhenIdle) {
    tone = 'warn'
    icon = <RotateCw size={15} className="animate-spin [animation-duration:3s]" />
    text = t('update.waiting', { v, n: busy })
    actions = (
      <Button onClick={() => void window.api.setInstallWhenIdle(false)}>{t('update.cancelWait')}</Button>
    )
  } else if (busy > 0) {
    tone = 'warn'
    text = t('update.readyBusy', { v, n: busy })
    actions = (
      <>
        <Button variant="primary" onClick={() => void window.api.setInstallWhenIdle(true)}>
          {t('update.afterTasks')}
        </Button>
        <Button
          onClick={() => {
            if (confirm(t('update.confirmInterrupt', { n: busy }))) void window.api.installUpdate()
          }}
        >
          {t('update.updateNow')}
        </Button>
        <Button onClick={later}>{t('update.later')}</Button>
      </>
    )
  } else {
    text = t('update.readyIdle', { v })
    actions = (
      <>
        <Button variant="primary" onClick={() => void window.api.installUpdate()}>
          <RotateCw size={14} /> {t('update.restartNow')}
        </Button>
        <Button onClick={later}>{t('update.later')}</Button>
      </>
    )
  }

  return (
    <div
      className={cx(
        'no-drag rise flex items-center gap-3 border-b px-5 py-2.5 text-[13px] backdrop-blur',
        tone === 'accent' && 'border-accent/25 bg-accent/[0.08] text-accent',
        tone === 'warn' && 'border-warn/25 bg-warn/[0.08] text-warn',
        tone === 'bad' && 'border-bad/25 bg-bad/[0.08] text-bad'
      )}
    >
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0 flex-1 truncate text-fg/90" title={text}>
        {text}
      </span>
      <div className="flex shrink-0 items-center gap-1">{actions}</div>
    </div>
  )
}

function IconClose({ onClick }: { onClick: () => void }): ReactNode {
  return (
    <button onClick={onClick} className="ml-1 text-muted hover:text-fg cursor-pointer">
      <X size={15} />
    </button>
  )
}
