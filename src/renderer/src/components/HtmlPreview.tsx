import { useEffect, useState, type ReactNode } from 'react'
import { Code2, ExternalLink, Eye } from 'lucide-react'
import { useT } from '../i18n'
import { cx } from '../ui'

/**
 * Live preview of HTML from an agent: rendered in a sandboxed iframe (scripts
 * allowed, no access to AgentsTeam), with a code view and "open in browser".
 */
export function HtmlPreview({ html }: { html: string }): ReactNode {
  const t = useT()
  const [mode, setMode] = useState<'preview' | 'code'>('preview')
  const [id, setId] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void window.api.createHtmlPreview(html).then((v) => live && setId(v))
    return () => {
      live = false
    }
  }, [html])

  const tab = (m: 'preview' | 'code', icon: ReactNode, label: string): ReactNode => (
    <button
      onClick={() => setMode(m)}
      className={cx(
        'flex items-center gap-1 rounded-md px-2 py-1 text-[12px] cursor-pointer',
        mode === m ? 'bg-accent/15 text-accent' : 'text-muted hover:text-fg'
      )}
    >
      {icon} {label}
    </button>
  )

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-line bg-field">
      <div className="flex items-center gap-1 border-b border-line px-2 py-1.5">
        <span className="mr-1 font-mono text-[11px] text-muted">HTML</span>
        {tab('preview', <Eye size={13} />, t('html.preview'))}
        {tab('code', <Code2 size={13} />, t('html.code'))}
        <div className="flex-1" />
        <button
          onClick={() => void window.api.openHtmlExternal(html)}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-[12px] text-muted hover:text-fg cursor-pointer"
        >
          <ExternalLink size={13} /> {t('html.open')}
        </button>
      </div>
      {mode === 'preview' ? (
        <div className="h-[420px] min-h-[160px] resize-y overflow-hidden bg-white">
          {id && (
            <iframe
              title="HTML preview"
              src={`atpreview://${id}/`}
              sandbox="allow-scripts allow-forms allow-modals allow-popups"
              className="size-full border-0"
            />
          )}
        </div>
      ) : (
        <pre className="selectable m-0 max-h-[420px] overflow-auto p-3 font-mono text-[12px] leading-relaxed text-fg/90">
          {html}
        </pre>
      )}
    </div>
  )
}
