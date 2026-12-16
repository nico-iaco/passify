import { useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { isCorrect } from '../lib/grade'
import {
  createForegroundTimer,
  isPageForeground,
  pauseForegroundTimer,
  readForegroundElapsed,
  syncForegroundTimer,
} from '../lib/questionTimer'
import type { ForegroundTimerState } from '../lib/questionTimer'
import type { QuizSession } from '../types'
import { ExamTimer } from './ExamTimer'
import { ProgressBar } from './ProgressBar'
import { QuestionCard } from './QuestionCard'
import { QuestionNavigator } from './QuestionNavigator'
import styles from './QuizScreen.module.css'

interface Props {
  session: QuizSession
  onSelectAnswer: (questionId: number, option: string, isMulti: boolean) => void
  onConfirmAnswer: (questionId: number, elapsedMs: number) => void
  onNavigate: (targetIndex: number, questionId: number, elapsedMs: number) => void
  onFinish: (questionId: number, elapsedMs: number) => void
  onExit: () => void
  flaggedIds: Set<number>
  onToggleFlag: (questionId: number) => void
}

/** True when the key event comes from a field where typing letters must not trigger shortcuts. */
function isTextEntry(el: HTMLElement): boolean {
  if (el.isContentEditable) return true
  const tag = el.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type
    return type !== 'radio' && type !== 'checkbox'
  }
  return false
}

export function QuizScreen({
  session,
  onSelectAnswer,
  onConfirmAnswer,
  onNavigate,
  onFinish,
  onExit,
  flaggedIds,
  onToggleFlag,
}: Props) {
  const { t } = useI18n()
  const [showExitConfirm, setShowExitConfirm] = useState(false)
  const [showOverview, setShowOverview] = useState(false)

  const { questions, currentIndex, answers, confirmed, config } = session
  const question = questions[currentIndex]
  const selected = answers[question.id] ?? []
  const isConfirmed = !!confirmed[question.id]
  const isPractice = config.mode === 'practice'
  const isLast = currentIndex === questions.length - 1

  // Can go next in practice: must have confirmed OR in exam mode must have answered
  // In exam mode: can finish only when on last question
  const canFinish = isLast && !isPractice

  // In practice mode: can navigate to next after confirming
  const canPracticeNext = isPractice && isConfirmed

  // Answered count for exam mode progress dot summary
  const answeredCount = Object.keys(answers).length

  // Foreground-only per-question timer: pauses when tab is hidden or window loses focus
  const timerRef = useRef<{ questionId: number; state: ForegroundTimerState }>({
    questionId: question.id,
    state: createForegroundTimer(false),
  })

  useEffect(() => {
    if (isPractice && isConfirmed) {
      timerRef.current = { questionId: question.id, state: createForegroundTimer(false) }
      return
    }

    timerRef.current = {
      questionId: question.id,
      state: createForegroundTimer(isPageForeground()),
    }

    const sync = () => {
      if (timerRef.current.questionId !== question.id) return
      timerRef.current.state = syncForegroundTimer(timerRef.current.state, isPageForeground())
    }

    const pause = () => {
      if (timerRef.current.questionId !== question.id) return
      timerRef.current.state = pauseForegroundTimer(timerRef.current.state)
    }

    document.addEventListener('visibilitychange', sync)
    window.addEventListener('focus', sync)
    window.addEventListener('blur', pause)
    window.addEventListener('pageshow', sync)
    window.addEventListener('pagehide', pause)

    return () => {
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('focus', sync)
      window.removeEventListener('blur', pause)
      window.removeEventListener('pageshow', sync)
      window.removeEventListener('pagehide', pause)
    }
  }, [question.id, isConfirmed, isPractice])

  const consumeElapsedMs = useCallback((): number => {
    if (timerRef.current.questionId !== question.id) return 0
    const elapsed = readForegroundElapsed(timerRef.current.state)
    timerRef.current.state = createForegroundTimer(false)
    return elapsed
  }, [question.id])

  const handleConfirm = useCallback(() => {
    const elapsed = consumeElapsedMs()
    onConfirmAnswer(question.id, elapsed)
  }, [consumeElapsedMs, onConfirmAnswer, question.id])

  const handleGoTo = useCallback((targetIndex: number) => {
    if (targetIndex === currentIndex || targetIndex < 0 || targetIndex >= questions.length) return
    const elapsed = (isPractice && isConfirmed) ? 0 : consumeElapsedMs()
    // Drop focus from the clicked nav button, otherwise Enter on the next question would
    // be handled natively by that (possibly now disabled) button instead of the shortcut
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    onNavigate(targetIndex, question.id, elapsed)
  }, [consumeElapsedMs, currentIndex, isConfirmed, isPractice, onNavigate, question.id, questions.length])

  const handleNavigate = useCallback((delta: 1 | -1) => {
    handleGoTo(currentIndex + delta)
  }, [currentIndex, handleGoTo])

  const handleFinish = useCallback(() => {
    const elapsed = (isPractice && isConfirmed) ? 0 : consumeElapsedMs()
    onFinish(question.id, elapsed)
  }, [consumeElapsedMs, isConfirmed, isPractice, onFinish, question.id])

  // Primary action, shared by the "Next/Finish" button and the Enter key
  const handlePrimary = useCallback(() => {
    if (isPractice) {
      if (!isConfirmed) return
      if (isLast) handleFinish()
      else handleNavigate(1)
    } else if (isLast) {
      // Exam mode: review the overview before submitting, like a real exam
      setShowOverview(true)
    } else {
      handleNavigate(1)
    }
  }, [handleFinish, handleNavigate, isConfirmed, isLast, isPractice])

  // ─── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    if (showExitConfirm || showOverview) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target && isTextEntry(target)) return
      // Another dialog (e.g. settings) is open on top of the quiz
      if (document.querySelector('[aria-modal="true"]')) return

      const locked = isPractice && isConfirmed
      const upper = e.key.length === 1 ? e.key.toUpperCase() : e.key

      // Option selection: by letter (as shown) or by position (1–9).
      // F and G stay reserved for flag/overview; such options are reachable by number.
      let optionKey: string | undefined
      if (upper !== 'F' && upper !== 'G' && question.optionKeys.includes(upper)) optionKey = upper
      else if (/^[1-9]$/.test(e.key)) optionKey = question.optionKeys[Number(e.key) - 1]
      if (optionKey) {
        if (!locked) {
          e.preventDefault()
          onSelectAnswer(question.id, optionKey, question.isMulti)
        }
        return
      }

      switch (upper) {
        case 'Enter': {
          // Let focused buttons/links handle Enter natively to avoid double actions
          if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) return
          e.preventDefault()
          if (isPractice && !isConfirmed) {
            if (selected.length > 0) handleConfirm()
          } else {
            handlePrimary()
          }
          return
        }
        case 'ArrowRight':
          if (isLast || (isPractice && !isConfirmed)) return
          e.preventDefault()
          handleNavigate(1)
          return
        case 'ArrowLeft':
          if (currentIndex === 0) return
          e.preventDefault()
          handleNavigate(-1)
          return
        case 'F':
          e.preventDefault()
          onToggleFlag(question.id)
          return
        case 'G':
          e.preventDefault()
          setShowOverview(true)
          return
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    currentIndex, handleConfirm, handleNavigate, handlePrimary, isConfirmed, isLast, isPractice,
    onSelectAnswer, onToggleFlag, question, selected.length, showExitConfirm, showOverview,
  ])

  return (
    <div className={styles.root}>
      {/* Sticky header */}
      <header className={styles.header}>
        <div className="container">
          <div className={styles.headerInner}>
            <div className={styles.examInfo}>
              <span className={styles.examName}>{session.exam.name}</span>
              <span className={styles.modeBadge}>
                {isPractice ? t.setup_mode_practice : t.setup_mode_exam}
                {config.questionRange && ` · ${config.questionRange.from}–${config.questionRange.to}`}
              </span>
            </div>
            <ProgressBar current={currentIndex + 1} total={questions.length} />
            <button
              className={`btn btn--ghost btn--sm ${styles.exitBtn}`}
              onClick={() => setShowExitConfirm(true)}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"/>
                <line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
              {t.quiz_exit}
            </button>
          </div>
        </div>
      </header>

      {/* Question */}
      <main className={styles.main}>
        <div className={`container ${session.expiresAt ? 'container--wide' : ''}`}>
          <div className={session.expiresAt ? styles.layout : undefined}>
            <div className={styles.content}>
              <div className={styles.questionMeta}>
                <span className={styles.questionNumber}>
                  {t.quiz_question} {currentIndex + 1} {t.quiz_of} {questions.length}
                </span>
                <div className={styles.metaActions}>
                  {!isPractice && (
                    <span className={styles.answeredCount}>
                      {answeredCount}/{questions.length}
                    </span>
                  )}
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => setShowOverview(true)}
                    title={`${t.quiz_overview} (G)`}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="3" width="7" height="7"/>
                      <rect x="14" y="3" width="7" height="7"/>
                      <rect x="14" y="14" width="7" height="7"/>
                      <rect x="3" y="14" width="7" height="7"/>
                    </svg>
                    {t.quiz_overview}
                  </button>
                </div>
              </div>

              <QuestionCard
                key={question.id}
                examName={session.exam.name}
                question={question}
                selected={selected}
                confirmed={isConfirmed}
                isPractice={isPractice}
                durationMs={session.durations?.[question.id]}
                isFlagged={flaggedIds.has(question.id)}
                onToggleFlag={() => onToggleFlag(question.id)}
                onSelect={(key) => onSelectAnswer(question.id, key, question.isMulti)}
                onConfirm={handleConfirm}
              />

              {/* Navigation */}
              <div className={styles.nav}>
                <button
                  className="btn btn--ghost"
                  onClick={() => handleNavigate(-1)}
                  disabled={currentIndex === 0}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="15 18 9 12 15 6"/>
                  </svg>
                  {t.quiz_prev}
                </button>

                <div className={styles.navDots}>
                  {questions.slice(Math.max(0, currentIndex - 2), Math.min(questions.length, currentIndex + 3)).map((q, i) => {
                    const realIdx = Math.max(0, currentIndex - 2) + i
                    const isCurrent = realIdx === currentIndex
                    const hasAnswer = !!answers[q.id]
                    const wasCorrect = isPractice && confirmed[q.id] && isCorrect(q, answers[q.id] ?? [])
                    const wasWrong = isPractice && confirmed[q.id] && !isCorrect(q, answers[q.id] ?? [])
                    return (
                      <span
                        key={q.id}
                        className={`${styles.dot}
                          ${isCurrent ? styles.dotCurrent : ''}
                          ${!isCurrent && hasAnswer && !confirmed[q.id] ? styles.dotAnswered : ''}
                          ${wasCorrect ? styles.dotCorrect : ''}
                          ${wasWrong ? styles.dotWrong : ''}
                          ${flaggedIds.has(q.id) ? styles.dotFlagged : ''}
                        `}
                      />
                    )
                  })}
                </div>

                {canFinish ? (
                  <button className="btn btn--primary" onClick={handlePrimary}>
                    {t.quiz_finish}
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="9 18 15 12 9 6"/>
                    </svg>
                  </button>
                ) : (
                  <button
                    className="btn btn--primary"
                    onClick={handlePrimary}
                    disabled={isPractice ? !canPracticeNext : isLast}
                  >
                    {isPractice && isLast && isConfirmed ? t.quiz_finish : t.quiz_next}
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="9 18 15 12 9 6"/>
                    </svg>
                  </button>
                )}
              </div>

              <p className={styles.shortcutHint}>{t.quiz_shortcuts}</p>
            </div>

            {session.expiresAt && (
              <aside className={styles.sidebar}>
                <ExamTimer expiresAt={session.expiresAt} onExpire={handleFinish} />
              </aside>
            )}
          </div>
        </div>
      </main>

      {/* Question overview: jump to any question, review flags, submit */}
      {showOverview && (
        <QuestionNavigator
          questions={questions}
          currentIndex={currentIndex}
          answers={answers}
          confirmed={confirmed}
          isPractice={isPractice}
          flaggedIds={flaggedIds}
          onJump={index => {
            setShowOverview(false)
            handleGoTo(index)
          }}
          onSubmit={() => {
            setShowOverview(false)
            handleFinish()
          }}
          onClose={() => setShowOverview(false)}
        />
      )}

      {/* Exit confirmation dialog */}
      {showExitConfirm && (
        <div className={styles.overlay} onClick={() => setShowExitConfirm(false)}>
          <div className={`${styles.dialog} card animate-fade-up`} onClick={e => e.stopPropagation()}>
            <p className={styles.dialogText}>{t.quiz_exit_confirm}</p>
            <div className={styles.dialogActions}>
              <button className="btn btn--ghost" onClick={() => setShowExitConfirm(false)}>
                {t.quiz_cancel}
              </button>
              <button className="btn btn--danger" onClick={onExit}>
                {t.quiz_exit}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
