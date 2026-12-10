import type { SessionRecord } from '../types'

/**
 * Leitner-style spaced repetition derived from the session history.
 *
 * Every question starts in box 0. A correct answer given when the question is due
 * promotes it one box (longer interval); a correct answer before it is due leaves
 * the box unchanged (no cramming bonus); a wrong answer always sends it back to box 0.
 * The schedule is recomputed from history, so it survives export/import for free.
 */

const DAY_MS = 24 * 60 * 60 * 1000

/** Review interval for each box, in days. Box 0 = due immediately. */
export const BOX_INTERVALS_DAYS = [0, 1, 3, 7, 14, 30] as const
export const MAX_BOX = BOX_INTERVALS_DAYS.length - 1

export interface ReviewState {
  questionId: number
  box: number
  lastReviewedAt: number
  dueAt: number
}

export function intervalMs(box: number): number {
  return BOX_INTERVALS_DAYS[Math.min(Math.max(box, 0), MAX_BOX)] * DAY_MS
}

export function computeReviewStates(sessions: SessionRecord[]): Map<number, ReviewState> {
  const states = new Map<number, ReviewState>()
  const chronological = [...sessions].sort((a, b) => a.finishedAt - b.finishedAt)

  for (const session of chronological) {
    const at = session.finishedAt
    for (const r of session.results) {
      const prev = states.get(r.questionId)
      let box: number
      if (!r.correct) {
        box = 0
      } else if (!prev) {
        box = 1
      } else if (at >= prev.dueAt) {
        box = Math.min(prev.box + 1, MAX_BOX)
      } else {
        box = prev.box
      }
      states.set(r.questionId, {
        questionId: r.questionId,
        box,
        lastReviewedAt: at,
        dueAt: at + intervalMs(box),
      })
    }
  }

  return states
}

/**
 * Question IDs due for review now, weakest first (lowest box, then most overdue).
 * Only IDs in `availableIds` are returned, so stale history entries are ignored.
 */
export function getDueQuestionIds(
  sessions: SessionRecord[],
  availableIds: Iterable<number>,
  now = Date.now(),
): number[] {
  const available = new Set(availableIds)
  return [...computeReviewStates(sessions).values()]
    .filter(s => available.has(s.questionId) && s.dueAt <= now)
    .sort((a, b) => a.box - b.box || a.dueAt - b.dueAt)
    .map(s => s.questionId)
}

export interface MasterySummary {
  due: number
  learning: number    // seen, box 0–2
  mastered: number    // box ≥ 3
  unseen: number
}

export function summarizeMastery(
  sessions: SessionRecord[],
  availableIds: number[],
  now = Date.now(),
): MasterySummary {
  const states = computeReviewStates(sessions)
  const summary: MasterySummary = { due: 0, learning: 0, mastered: 0, unseen: 0 }
  for (const id of availableIds) {
    const s = states.get(id)
    if (!s) { summary.unseen++; continue }
    if (s.dueAt <= now) summary.due++
    if (s.box >= 3) summary.mastered++
    else summary.learning++
  }
  return summary
}
