import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Code2, ExternalLink, Eye, PanelRight, RotateCw, X } from 'lucide-react'
import { useT } from '../i18n'
import { cx } from '../ui'

/** Opens HTML in the right-side preview pane (provided by the app shell). */
export const PreviewPaneContext = createContext<{ open: (html: string) => void; current: string | null } | null>(
  null
)

/**
 * Live preview of HTML from an agent: rendered in a sandboxed iframe (scripts
 * allowed, no access to AgentsTeam), with a code view, "open in browser" and
 * "open on the right" (side pane).
 */
export function HtmlPreview({ html }: { html: string }): ReactNode {
  const t = useT()
  const pane = useContext(PreviewPaneContext)
  const inPane = pane?.current === html
  return (
    <HtmlView
      html={html}
      className="my-2 rounded-xl border border-line"
      bodyClass="h-[420px] min-h-[160px] resize-y"
      placeholder={inPane ? t('html.inPane') : undefined}
      extra={
        pane && (
          <ToolButton onClick={() => pane.open(html)} active={inPane} title={t('html.openPane')}>
            <PanelRight size={13} /> <span className="hidden @lg:inline">{t('html.openPane')}</span>
          </ToolButton>
        )
      }
    />
  )
}

/**
 * The side pane: the same preview, full height, resizable from its left
 * edge. Its width is remembered.
 */
export function HtmlSidePane({ html, onClose }: { html: string; onClose: () => void }): ReactNode {
  const t = useT()
  const [width, setWidth] = useState(() => Number(localStorage.getItem('htmlPaneWidth')) || 520)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; w: number } | null>(null)

  useEffect(() => {
    if (!dragging) return
    const move = (e: MouseEvent): void => {
      if (!start.current) return
      const max = Math.max(360, innerWidth - 560)
      setWidth(Math.min(max, Math.max(320, start.current.w + start.current.x - e.clientX)))
    }
    const up = (): void => setDragging(false)
    addEventListener('mousemove', move)
    addEventListener('mouseup', up)
    return () => {
      removeEventListener('mousemove', move)
      removeEventListener('mouseup', up)
    }
  }, [dragging])
  useEffect(() => {
    if (!dragging) localStorage.setItem('htmlPaneWidth', String(Math.round(width)))
  }, [dragging, width])

  return (
    <aside className="relative flex shrink-0 border-l border-line bg-panel/60" style={{ width }}>
      {/* Resize handle */}
      <div
        onMouseDown={(e) => {
          start.current = { x: e.clientX, w: width }
          setDragging(true)
          e.preventDefault()
        }}
        className={cx(
          'absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize transition hover:bg-accent/30',
          dragging && 'bg-accent/40'
        )}
      />
      <HtmlView
        html={html}
        className="flex min-w-0 flex-1 flex-col"
        bodyClass="min-h-0 flex-1"
        // The iframe would swallow mouse events while resizing.
        blockPointer={dragging}
        extra={
          <ToolButton onClick={onClose} title={t('common.close')}>
            <X size={14} />
          </ToolButton>
        }
      />
    </aside>
  )
}

function ToolButton({
  onClick,
  children,
  active = false,
  title
}: {
  onClick: () => void
  children: ReactNode
  active?: boolean
  title?: string
}): ReactNode {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cx(
        'flex items-center gap-1 rounded-md px-2 py-1 text-[12px] cursor-pointer',
        active ? 'bg-accent/15 text-accent' : 'text-muted hover:text-fg'
      )}
    >
      {children}
    </button>
  )
}

function HtmlView({
  html,
  className,
  bodyClass,
  extra,
  placeholder,
  blockPointer = false
}: {
  html: string
  className: string
  bodyClass: string
  extra?: ReactNode
  /** Shown instead of the preview (e.g. while it is open in the side pane). */
  placeholder?: string
  blockPointer?: boolean
}): ReactNode {
  const t = useT()
  const [mode, setMode] = useState<'preview' | 'code'>('preview')
  const [id, setId] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true
    void window.api.createHtmlPreview(html).then((v) => live && setId(v))
    return () => {
      live = false
    }
  }, [html])

  return (
    <div className={cx('@container overflow-hidden bg-field', className)}>
      <div className="flex shrink-0 items-center gap-1 whitespace-nowrap border-b border-line px-2 py-1.5">
        <span className="mr-1 font-mono text-[11px] text-muted">HTML</span>
        <ToolButton onClick={() => setMode('preview')} active={mode === 'preview'} title={t('html.preview')}>
          <Eye size={13} /> <span className="hidden @sm:inline">{t('html.preview')}</span>
        </ToolButton>
        <ToolButton onClick={() => setMode('code')} active={mode === 'code'} title={t('html.code')}>
          <Code2 size={13} /> <span className="hidden @sm:inline">{t('html.code')}</span>
        </ToolButton>
        <div className="flex-1" />
        {mode === 'preview' && !placeholder && (
          <ToolButton onClick={() => setReload((n) => n + 1)} title={t('html.reload')}>
            <RotateCw size={13} />
          </ToolButton>
        )}
        <ToolButton onClick={() => void window.api.openHtmlExternal(html)} title={t('html.open')}>
          <ExternalLink size={13} /> <span className="hidden @lg:inline">{t('html.open')}</span>
        </ToolButton>
        {extra}
      </div>
      {mode === 'preview' ? (
        placeholder ? (
          <div className="grid h-24 place-items-center text-xs text-muted">{placeholder}</div>
        ) : (
          <div className={cx('overflow-hidden bg-white', bodyClass)}>
            {id && (
              <iframe
                key={reload}
                title="HTML preview"
                src={`atpreview://${id}/`}
                sandbox="allow-scripts allow-forms allow-modals allow-popups"
                className={cx('size-full border-0', blockPointer && 'pointer-events-none')}
              />
            )}
          </div>
        )
      ) : (
        <pre
          className={cx(
            'selectable m-0 overflow-auto p-3 font-mono text-[12px] leading-relaxed text-fg/90',
            placeholder ? 'max-h-[420px]' : bodyClass.includes('flex-1') ? 'min-h-0 flex-1' : 'max-h-[420px]'
          )}
        >
          {html}
        </pre>
      )}
    </div>
  )
}
