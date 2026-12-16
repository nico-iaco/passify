import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { renderUntrustedMarkdown } from '../lib/markdown'
import { loadStudyMaterial } from '../lib/studyMaterials'
import type { StudyMaterial } from '../types'
import styles from './StudyMaterialModal.module.css'

interface Props {
  material: StudyMaterial
  onClose: () => void
}

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; html: string }

export function StudyMaterialModal({ material, onClose }: Props) {
  const { t } = useI18n()
  const [state, setState] = useState<State>({ status: 'loading' })
  const bodyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    setState({ status: 'loading' })
    loadStudyMaterial(material, controller.signal)
      .then(source => {
        if (!controller.signal.aborted) setState({ status: 'ready', html: renderUntrustedMarkdown(source) })
      })
      .catch(err => {
        if (controller.signal.aborted) return
        console.warn('Study material not loaded:', err)
        setState({ status: 'error' })
      })
    return () => controller.abort()
  }, [material])

  // Focus the scrollable body so arrow keys and Page Down work right away.
  useEffect(() => { bodyRef.current?.focus() }, [])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={`${styles.panel} card animate-fade-up`}
        role="dialog"
        aria-modal="true"
        aria-label={material.title}
        onClick={e => e.stopPropagation()}
      >
        <div className={styles.header}>
          <h2 className={styles.title}>{material.title}</h2>
          <button className="btn btn--ghost btn--icon" onClick={onClose} aria-label={t.quiz_close}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <div className={styles.body} ref={bodyRef} tabIndex={-1}>
          {state.status === 'loading' && (
            <div className={styles.message}>
              <span className="spinner" />
              {t.study_loading}
            </div>
          )}
          {state.status === 'error' && <p className={styles.message} role="alert">{t.study_error}</p>}
          {state.status === 'ready' && (
            <div
              className={styles.markdown}
              lang={material.lang ?? undefined}
              dangerouslySetInnerHTML={{ __html: state.html }}
            />
          )}
        </div>
      </div>
    </div>
  )
}
