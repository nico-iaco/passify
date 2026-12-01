import { Fragment } from 'react'
import styles from './RichText.module.css'

const IMG_RE = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g

/** Renders plain text, turning markdown images `![alt](url)` into <img> (no HTML injection). */
export function RichText({ text }: { text: string }) {
  const parts: React.ReactNode[] = []
  let last = 0
  let i = 0
  for (const m of text.matchAll(IMG_RE)) {
    const idx = m.index ?? 0
    if (idx > last) parts.push(<Fragment key={`t${i}`}>{text.slice(last, idx).replace(/[ \t]+\n/g, '\n')}</Fragment>)
    parts.push(<img key={`i${i}`} src={m[2]} alt={m[1] || 'Image'} className={styles.image} loading="lazy" />)
    last = idx + m[0].length
    i++
  }
  if (last < text.length) parts.push(<Fragment key="end">{text.slice(last)}</Fragment>)
  return <>{parts}</>
}
