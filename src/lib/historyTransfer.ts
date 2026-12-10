import type {
  AnalyticsStore,
  ExamHistoryData,
  HistoryExportPayload,
  QuestionRange,
  QuestionSnapshot,
  SessionRecord,
} from '../types'
import {
  loadAllLastRanges,
  loadAnalytics,
  loadFlags,
  saveAllLastRanges,
  saveAnalytics,
  saveFlags,
} from './storage'
import type { FlagStore } from './storage'

const MAX_SESSIONS_PER_EXAM = 100

export type HistoryImportErrorCode = 'invalid_json' | 'invalid_format' | 'empty_history'

export class HistoryImportError extends Error {
  constructor(public readonly code: HistoryImportErrorCode, message: string) {
    super(message)
    this.name = 'HistoryImportError'
  }
}

export function buildHistoryExportPayload(
  analytics: AnalyticsStore = loadAnalytics(),
  lastRanges: Record<string, QuestionRange> = loadAllLastRanges(),
  flags: FlagStore = loadFlags(),
): HistoryExportPayload {
  return {
    app: 'passify',
    version: 1,
    exportedAt: Date.now(),
    analytics,
    ...(Object.keys(lastRanges).length > 0 ? { lastRanges } : {}),
    ...(Object.keys(flags).length > 0 ? { flags } : {}),
  }
}

function normalizeFlags(raw: unknown): FlagStore {
  if (!isPlainObject(raw)) return {}
  const out: FlagStore = {}
  for (const [key, ids] of Object.entries(raw)) {
    if (!Array.isArray(ids)) continue
    const clean = Array.from(new Set(
      ids.filter((id): id is number => typeof id === 'number' && Number.isFinite(id)),
    ))
    if (clean.length > 0) out[key.trim().toLowerCase()] = clean
  }
  return out
}

export function formatExportFilename(epochMs = Date.now()): string {
  const d = new Date(epochMs)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `passify-history-${yyyy}-${mm}-${dd}.json`
}

export function downloadHistoryExport(payload: HistoryExportPayload): void {
  const json = JSON.stringify(payload, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = formatExportFilename(payload.exportedAt)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isValidSessionRecord(raw: unknown): raw is SessionRecord {
  if (!isPlainObject(raw)) return false
  return (
    typeof raw.id === 'string' &&
    raw.id.length > 0 &&
    typeof raw.examName === 'string' &&
    (raw.mode === 'practice' || raw.mode === 'exam') &&
    typeof raw.finishedAt === 'number' &&
    Number.isFinite(raw.finishedAt) &&
    typeof raw.total === 'number' &&
    typeof raw.correct === 'number' &&
    typeof raw.wrong === 'number' &&
    typeof raw.scorePct === 'number' &&
    Array.isArray(raw.results)
  )
}

function normalizeRanges(raw: unknown): Record<string, QuestionRange> {
  if (!isPlainObject(raw)) return {}
  const out: Record<string, QuestionRange> = {}
  for (const [key, val] of Object.entries(raw)) {
    if (
      isPlainObject(val) &&
      typeof val.from === 'number' &&
      typeof val.to === 'number' &&
      Number.isInteger(val.from) &&
      Number.isInteger(val.to) &&
      val.from >= 1 &&
      val.to >= val.from
    ) {
      out[key.trim().toLowerCase()] = { from: val.from, to: val.to }
    }
  }
  return out
}

function normalizeAnalyticsStore(raw: unknown): AnalyticsStore {
  if (!isPlainObject(raw)) {
    throw new HistoryImportError('invalid_format', 'Analytics store must be an object.')
  }

  // Reject exam question files accidentally passed to history import
  if (typeof raw.exam === 'string' && Array.isArray(raw.questions)) {
    throw new HistoryImportError('invalid_format', 'Exam files cannot be imported as history.')
  }

  const normalized: AnalyticsStore = {}

  for (const [rawKey, rawExam] of Object.entries(raw)) {
    if (!isPlainObject(rawExam) || typeof rawExam.examName !== 'string' || !Array.isArray(rawExam.sessions)) {
      throw new HistoryImportError('invalid_format', `Invalid exam history entry "${rawKey}".`)
    }

    const examKey = (typeof rawExam.examKey === 'string' && rawExam.examKey.trim()
      ? rawExam.examKey
      : rawKey).trim().toLowerCase()

    const validSessions = rawExam.sessions.filter(isValidSessionRecord).map(s => ({
      ...s,
      examKey,
      source: s.source ?? 'all',
    }))

    if (validSessions.length !== rawExam.sessions.length) {
      throw new HistoryImportError('invalid_format', `Malformed session record in "${rawKey}".`)
    }

    const snapshots: Record<number, QuestionSnapshot> = {}
    if (isPlainObject(rawExam.snapshots)) {
      for (const [qIdStr, snap] of Object.entries(rawExam.snapshots)) {
        const qId = Number(qIdStr)
        if (Number.isFinite(qId) && isPlainObject(snap) && typeof snap.question === 'string') {
          snapshots[qId] = snap as unknown as QuestionSnapshot
        }
      }
    }

    if (validSessions.length === 0) continue

    const sortedSessions = [...validSessions]
      .sort((a, b) => a.finishedAt - b.finishedAt || a.startedAt - b.startedAt)
      .slice(-MAX_SESSIONS_PER_EXAM)

    const latestFinished = sortedSessions[sortedSessions.length - 1]?.finishedAt ?? Date.now()
    const updatedAt = typeof rawExam.updatedAt === 'number' && Number.isFinite(rawExam.updatedAt)
      ? rawExam.updatedAt
      : latestFinished

    normalized[examKey] = {
      examKey,
      examName: rawExam.examName,
      sessions: sortedSessions,
      snapshots,
      updatedAt,
    }
  }

  return normalized
}

export interface ParsedHistoryImport {
  payload: HistoryExportPayload
  examCount: number
  sessionCount: number
}

/** Validates and parses a Passify history backup JSON string. */
export function parseHistoryImport(rawText: string): ParsedHistoryImport {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    throw new HistoryImportError('invalid_json', 'The file is not valid JSON.')
  }

  if (!isPlainObject(parsed)) {
    throw new HistoryImportError('invalid_format', 'Root must be a JSON object.')
  }

  // Reject exam question JSONs
  if (typeof parsed.exam === 'string' && Array.isArray(parsed.questions)) {
    throw new HistoryImportError('invalid_format', 'This is an exam question file, not a history backup.')
  }

  let analytics: AnalyticsStore
  let lastRanges: Record<string, QuestionRange> = {}
  let flags: FlagStore = {}

  if ('analytics' in parsed) {
    if (parsed.app !== undefined && parsed.app !== 'passify') {
      throw new HistoryImportError('invalid_format', 'Unsupported backup app identifier.')
    }
    analytics = normalizeAnalyticsStore(parsed.analytics)
    lastRanges = normalizeRanges(parsed.lastRanges)
    flags = normalizeFlags(parsed.flags)
  } else {
    analytics = normalizeAnalyticsStore(parsed)
  }

  const exams = Object.values(analytics)
  const sessionCount = exams.reduce((acc, ex) => acc + ex.sessions.length, 0)
  if (sessionCount === 0) {
    throw new HistoryImportError('empty_history', 'The backup contains no sessions.')
  }

  return {
    payload: {
      app: 'passify',
      version: 1,
      exportedAt: typeof parsed.exportedAt === 'number' ? parsed.exportedAt : Date.now(),
      analytics,
      ...(Object.keys(lastRanges).length > 0 ? { lastRanges } : {}),
      ...(Object.keys(flags).length > 0 ? { flags } : {}),
    },
    examCount: exams.length,
    sessionCount,
  }
}

export interface ImportHistoryResult {
  store: AnalyticsStore
  ranges: Record<string, QuestionRange>
  addedSessions: number
  skippedDuplicates: number
  examCount: number
}

/**
 * Merges or replaces local analytics + saved question ranges with an imported backup,
 * deduplicating sessions by ID and preserving chronological order.
 */
export function applyHistoryImport(
  imported: HistoryExportPayload,
  mode: 'merge' | 'replace',
  currentStore: AnalyticsStore = loadAnalytics(),
  currentRanges: Record<string, QuestionRange> = loadAllLastRanges(),
  currentFlags: FlagStore = loadFlags(),
): ImportHistoryResult {
  if (mode === 'replace') {
    const nextStore: AnalyticsStore = {}
    let totalAdded = 0
    for (const [key, data] of Object.entries(imported.analytics)) {
      const sorted = [...data.sessions]
        .sort((a, b) => a.finishedAt - b.finishedAt || a.startedAt - b.startedAt)
        .slice(-MAX_SESSIONS_PER_EXAM)
      totalAdded += sorted.length
      nextStore[key] = {
        ...data,
        sessions: sorted,
      }
    }
    const nextRanges = { ...(imported.lastRanges ?? {}) }
    saveAnalytics(nextStore)
    saveAllLastRanges(nextRanges)
    saveFlags({ ...(imported.flags ?? {}) })
    return {
      store: nextStore,
      ranges: nextRanges,
      addedSessions: totalAdded,
      skippedDuplicates: 0,
      examCount: Object.keys(nextStore).length,
    }
  }

  // Merge mode: combine exams, deduplicate sessions by id, merge snapshots
  const nextStore: AnalyticsStore = { ...currentStore }
  let addedSessions = 0
  let skippedDuplicates = 0

  for (const [examKey, impData] of Object.entries(imported.analytics)) {
    const existing = nextStore[examKey]
    if (!existing) {
      const sorted = [...impData.sessions]
        .sort((a, b) => a.finishedAt - b.finishedAt || a.startedAt - b.startedAt)
        .slice(-MAX_SESSIONS_PER_EXAM)
      addedSessions += sorted.length
      nextStore[examKey] = { ...impData, sessions: sorted }
      continue
    }

    const seenIds = new Set(existing.sessions.map(s => s.id))
    const mergedSessions: SessionRecord[] = [...existing.sessions]

    for (const sess of impData.sessions) {
      if (seenIds.has(sess.id)) {
        skippedDuplicates++
      } else {
        seenIds.add(sess.id)
        mergedSessions.push(sess)
        addedSessions++
      }
    }

    mergedSessions.sort((a, b) => a.finishedAt - b.finishedAt || a.startedAt - b.startedAt)

    const mergedExam: ExamHistoryData = {
      examKey,
      examName: existing.examName || impData.examName,
      sessions: mergedSessions.slice(-MAX_SESSIONS_PER_EXAM),
      snapshots: { ...impData.snapshots, ...existing.snapshots },
      updatedAt: Math.max(existing.updatedAt, impData.updatedAt),
    }
    nextStore[examKey] = mergedExam
  }

  const nextRanges: Record<string, QuestionRange> = {
    ...(imported.lastRanges ?? {}),
    ...currentRanges,
  }

  const nextFlags: FlagStore = { ...currentFlags }
  for (const [examKey, ids] of Object.entries(imported.flags ?? {})) {
    nextFlags[examKey] = Array.from(new Set([...(nextFlags[examKey] ?? []), ...ids]))
  }

  saveAnalytics(nextStore)
  saveAllLastRanges(nextRanges)
  saveFlags(nextFlags)

  return {
    store: nextStore,
    ranges: nextRanges,
    addedSessions,
    skippedDuplicates,
    examCount: Object.keys(imported.analytics).length,
  }
}
