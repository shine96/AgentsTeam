import { memo, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'
import { cx } from '../ui'

const PLUGINS = [remarkGfm, remarkBreaks]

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
  return (
    <div className={cx('md selectable', className)}>
      <ReactMarkdown
        remarkPlugins={PLUGINS}
        components={{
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
