import { memo, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'
import { cx } from '../ui'
import { HtmlPreview } from './HtmlPreview'

const PLUGINS = [remarkGfm, remarkBreaks]

/** A whole reply that is an HTML document (not wrapped in a code fence). */
const HTML_DOC = /^\s*(<!doctype html|<html[\s>])/i

type HastNode = { type: string; value?: string; tagName?: string; properties?: { className?: unknown }; children?: HastNode[] }

const textOf = (n?: HastNode): string =>
  !n ? '' : n.type === 'text' ? (n.value ?? '') : (n.children ?? []).map(textOf).join('')

/**
 * Renders agent replies, messages and progress notes as GitHub-flavored
 * Markdown (tables, task lists, strikethrough; single newlines kept).
 * Raw HTML is not rendered. Links open in the system browser.
 */
export const Markdown = memo(function Markdown({
  text,
  className
}: {
  text: string
  className?: string
}): ReactNode {
  if (HTML_DOC.test(text)) {
    return (
      <div className={cx('md selectable', className)}>
        <HtmlPreview html={text} />
      </div>
    )
  }
  return (
    <div className={cx('md selectable', className)}>
      <ReactMarkdown
        remarkPlugins={PLUGINS}
        components={{
          // ```html code blocks get a live preview.
          pre: ({ node, children }) => {
            const code = (node as HastNode | undefined)?.children?.find((c) => c.tagName === 'code')
            const cls = code?.properties?.className
            const lang = Array.isArray(cls) ? cls.join(' ') : String(cls ?? '')
            if (/\blanguage-(html|htm)\b/.test(lang)) return <HtmlPreview html={textOf(code).replace(/\n$/, '')} />
            return <pre>{children}</pre>
          },
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          )
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
})
