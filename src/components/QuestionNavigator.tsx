import { useEffect, useRef } from 'react'
import { useI18n } from '../i18n'
import { isCorrect } from '../lib/grade'
import type { NormalizedQuestion } from '../types'
import styles from './QuestionNavigator.module.css'

interface Props {
  questions: NormalizedQuestion[]
  currentIndex: number
  answers: Record<number, string[]>
  confirmed: Record<number, boolean>
  isPractice: boolean
  flaggedIds: Set<number>
  onJump: (index: number) => void
  onSubmit: () => void
  onClose: () => void
}

type CellStatus = 'unanswered' | 'answered' | 'correct' | 'wrong'

export function QuestionNavigator({
  questions,
  currentIndex,
  answers,
  confirmed,
  isPractice,
  flaggedIds,
  onJump,
  onSubmit,
  onClose,
}: Props) {
  const { t } = useI18n()
  const currentRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    currentRef.current?.focus()
    currentRef.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  const statusOf = (q: NormalizedQuestion): CellStatus => {
    const selected = answers[q.id]
    if (!selected || selected.length === 0) return 'unanswered'
    if (isPractice && confirmed[q.id]) return isCorrect(q, selected) ? 'correct' : 'wrong'
    return 'answered'
  }

  const answeredCount = questions.filter(q => (answers[q.id]?.length ?? 0) > 0).length
  const unansweredCount = questions.length - answeredCount
  const flaggedCount = questions.filter(q => flaggedIds.has(q.id)).length

  const statusClass: Record<CellStatus, string> = {
    unanswered: '',
    answered: styles.cellAnswered,
    correct: styles.cellCorrect,
    wrong: styles.cellWrong,
  }

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={`${styles.panel} card animate-fade-up`}
        role="dialog"
        aria-modal="true"
        aria-label={t.quiz_overview_title}
        onClick={e => e.stopPropagation()}
      >
        <div className={styles.header}>
          <h2 className={styles.title}>{t.quiz_overview_title}</h2>
          <button className="btn btn--ghost btn--icon" onClick={onClose} aria-label={t.quiz_close}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <div className={styles.summary}>
          <span><strong>{answeredCount}</strong> {t.quiz_overview_answered}</span>
          <span><strong>{unansweredCount}</strong> {t.quiz_overview_unanswered}</span>
          {flaggedCount > 0 && <span><strong>{flaggedCount}</strong> {t.quiz_overview_flagged}</span>}
        </div>

        <div className={styles.grid}>
          {questions.map((q, i) => {
            const status = statusOf(q)
            const isCurrent = i === currentIndex
            const isFlagged = flaggedIds.has(q.id)
            return (
              <button
                key={q.id}
                ref={isCurrent ? currentRef : undefined}
                type="button"
                className={`${styles.cell} ${statusClass[status]} ${isCurrent ? styles.cellCurrent : ''}`}
                onClick={() => onJump(i)}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={`${t.quiz_question} ${i + 1}${isFlagged ? ` (${t.quiz_overview_legend_flagged})` : ''}`}
              >
                {i + 1}
                {isFlagged && <span className={styles.flagMark} aria-hidden="true">★</span>}
              </button>
            )
          })}
        </div>

        <div className={styles.legend}>
          <span><i className={`${styles.swatch} ${styles.cellCurrent}`} />{t.quiz_overview_legend_current}</span>
          {isPractice ? (
            <>
              <span><i className={`${styles.swatch} ${styles.cellCorrect}`} />{t.quiz_overview_legend_correct}</span>
              <span><i className={`${styles.swatch} ${styles.cellWrong}`} />{t.quiz_overview_legend_wrong}</span>
            </>
          ) : (
            <span><i className={`${styles.swatch} ${styles.cellAnswered}`} />{t.quiz_overview_legend_answered}</span>
          )}
          <span><i className={styles.swatch} />{t.quiz_overview_legend_unanswered}</span>
          <span><span className={styles.legendFlag}>★</span>{t.quiz_overview_legend_flagged}</span>
        </div>

        {unansweredCount > 0 && (
          <p className={styles.warning}>{t.quiz_overview_unanswered_warning}</p>
        )}

        <div className={styles.actions}>
          <button className="btn btn--ghost" onClick={onClose}>{t.quiz_close}</button>
          <button className="btn btn--primary" onClick={onSubmit}>
            {isPractice ? t.quiz_finish : t.quiz_submit}
          </button>
        </div>
      </div>
    </div>
  )
}
