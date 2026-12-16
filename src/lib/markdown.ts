import DOMPurify from 'dompurify'
import { Marked } from 'marked'

// Own instance: AiExplanation sets `breaks: true` globally, which would turn the
// line wrapping of hand-written documents into <br>.
const markdown = new Marked({ gfm: true })

/**
 * Renders Markdown that comes with an exam file. The file can come from anyone and
 * the app keeps an API key in localStorage, so the HTML is always sanitized.
 */
export function renderUntrustedMarkdown(source: string): string {
  const html = markdown.parse(source, { async: false })
  const fragment = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'],
    FORBID_ATTR: ['style', 'class', 'id', 'name'],
    RETURN_DOM_FRAGMENT: true,
  })
  if (!fragment) return ''

  for (const link of fragment.querySelectorAll('a[href]')) {
    link.setAttribute('target', '_blank')
    link.setAttribute('rel', 'noopener noreferrer')
  }

  const container = document.createElement('div')
  container.append(fragment)
  return container.innerHTML
}
