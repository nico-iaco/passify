import { useRef, useState } from 'react'
import { useI18n } from '../i18n'
import type { NormalizedQuestion } from '../types'
import { AiExplanation } from './AiExplanation'
import { OptionItem } from './OptionItem'
import { RichText } from './RichText'
import styles from './QuestionCard.module.css'

interface Props {
  examName: string
  question: NormalizedQuestion
  selected: string[]
  confirmed: boolean
  isPractice: boolean
  durationMs?: number
  isFlagged: boolean
  onToggleFlag: () => void
  onSelect: (key: string) => void
  onConfirm: () => void
}

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return m > 0 ? `${m}m ${s}s` : `${s}s`
}

export function QuestionCard({
  examName,
  question,
  selected,
  confirmed,
  isPractice,
  durationMs,
  isFlagged,
  onToggleFlag,
  onSelect,
  onConfirm,
}: Props) {
  const { t } = useI18n()
  const confirmRef = useRef<HTMLButtonElement>(null)
  const [copied, setCopied] = useState(false)

  const handleSelect = (key: string) => {
    onSelect(key)
    // Mobile: after picking a single answer, bring the Confirm button into view
    if (isPractice && !question.isMulti && window.matchMedia('(max-width: 640px)').matches) {
      requestAnimationFrame(() =>
        confirmRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      )
    }
  }

  const handleCopy = async () => {
    const text = [
      question.question,
      '',
      ...question.optionKeys.map(k => `${k}. ${question.options[k]}`),
    ].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // clipboard unavailable — ignore
    }
  }

  const canConfirm = selected.length > 0
  const isCorrectAnswer = isPractice && confirmed &&
    selected.length === question.answers.length &&
    question.answers.every(a => selected.includes(a))

  const questionRefLabel = question.position && question.position !== question.id
    ? `#${question.position} · ID ${question.id}`
    : `#${question.id}`

  return (
    <div className={`${styles.card} card animate-fade-up`}>
      {/* Header row */}
      <div className={styles.header}>
        <span className="badge badge--topic">
          Topic {question.topic}
        </span>
        <span className={styles.questionRef}>{questionRefLabel}</span>
        <button
          type="button"
          className={`btn btn--ghost btn--sm ${styles.flagBtn} ${isFlagged ? styles.flagBtnActive : ''}`}
          onClick={onToggleFlag}
          aria-pressed={isFlagged}
          title={t.quiz_flag_title}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill={isFlagged ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
          </svg>
          {isFlagged ? t.quiz_unflag : t.quiz_flag}
        </button>
        <button type="button" className={`btn btn--ghost btn--sm ${styles.copyBtn}`} onClick={handleCopy}>
          {copied ? t.quiz_copied : t.quiz_copy}
        </button>
        {question.isMulti && (
          <span className={styles.multiHint}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 11 12 14 22 4"/>
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
            </svg>
            {t.quiz_select_multi} {question.answers.length} {t.quiz_select_multi_answers}
          </span>
        )}
      </div>

      {/* Question text */}
      <p className={styles.questionText}><RichText text={question.question} /></p>

      {/* Images */}
      {question.imageUrls.length > 0 && (
        <div className={styles.images}>
          {question.imageUrls.map((url, i) => (
            <img
              key={i}
              src={url}
              alt={`Diagram ${i + 1}`}
              className={styles.image}
              loading="lazy"
            />
          ))}
        </div>
      )}

      {/* Options */}
      <div className={styles.options}>
        {question.optionKeys.map(key => (
          <OptionItem
            key={key}
            optKey={key}
            text={question.options[key]}
            isSelected={selected.includes(key)}
            isMulti={question.isMulti}
            isConfirmed={isPractice && confirmed}
            isCorrect={question.answers.includes(key)}
            onSelect={handleSelect}
          />
        ))}
      </div>

      {/* Practice mode: confirm + feedback */}
      {isPractice && (
        <div className={styles.practiceFooter}>
          {!confirmed ? (
            <button
              ref={confirmRef}
              className="btn btn--primary"
              onClick={onConfirm}
              disabled={!canConfirm}
            >
              {t.quiz_confirm}
            </button>
          ) : (
            <div className={styles.feedback}>
              <span className={`badge ${isCorrectAnswer ? 'badge--correct' : 'badge--wrong'}`}>
                {isCorrectAnswer ? (
                  <>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    {t.quiz_correct_label}
                  </>
                ) : (
                  <>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                    {t.quiz_wrong_label}
                  </>
                )}
              </span>
              {durationMs !== undefined && (
                <span className={styles.timeSpent}>
                  {t.quiz_time_spent} <strong>{formatDuration(durationMs)}</strong>
                </span>
              )}
              {!isCorrectAnswer && (
                <span className={styles.correctAnswerHint}>
                  {t.quiz_correct_answer} <strong>{question.answers.join(', ')}</strong>
                </span>
              )}
              <a
                href={question.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`btn btn--ghost btn--sm ${styles.explanationLink}`}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                  <polyline points="15 3 21 3 21 9"/>
                  <line x1="10" y1="14" x2="21" y2="3"/>
                </svg>
                {t.quiz_explanation}
              </a>
              <AiExplanation examName={examName} question={question} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
