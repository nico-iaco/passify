import type { AnalyticsStore, QuestionRange, QuizSession } from '../types'
import { DEFAULT_MODEL } from './gemini'

const KEYS = {
  SESSION: 'qf_session',
  LANG: 'qf_lang',
  THEME: 'qf_theme',
  API_KEY: 'qf_api_key',
  AI_MODEL: 'qf_ai_model',
  ANALYTICS: 'qf_analytics',
  LAST_RANGE: 'qf_last_range',
  FLAGS: 'qf_flags',
} as const

// ─── Session ─────────────────────────────────────────────────────────────────

export function saveSession(session: QuizSession): void {
  try {
    // Study materials are only used before a quiz starts: leave them out to save space.
    const exam = { ...session.exam, studyMaterials: [] }
    localStorage.setItem(KEYS.SESSION, JSON.stringify({ ...session, exam }))
  } catch {
    // storage full or unavailable — fail silently
  }
}

export function loadSession(): QuizSession | null {
  try {
    const raw = localStorage.getItem(KEYS.SESSION)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<QuizSession>
    if (!parsed || !parsed.exam || !Array.isArray(parsed.questions)) return null
    return {
      ...parsed,
      exam: { ...parsed.exam, studyMaterials: [] },
      id: parsed.id ?? `${parsed.startedAt ?? Date.now()}`,
      config: {
        ...parsed.config!,
        source: parsed.config?.source ?? 'all',
        questionRange: parsed.config?.questionRange ?? null,
      },
    } as QuizSession
  } catch {
    return null
  }
}

export function saveLastRange(examName: string, range: QuestionRange): void {
  try {
    const raw = localStorage.getItem(KEYS.LAST_RANGE)
    const map: Record<string, QuestionRange> = raw ? JSON.parse(raw) : {}
    map[examName.trim().toLowerCase()] = range
    localStorage.setItem(KEYS.LAST_RANGE, JSON.stringify(map))
  } catch {
    // ignore storage errors
  }
}

export function loadLastRange(examName: string): QuestionRange | null {
  try {
    const raw = localStorage.getItem(KEYS.LAST_RANGE)
    if (!raw) return null
    const map = JSON.parse(raw) as Record<string, QuestionRange>
    return map[examName.trim().toLowerCase()] ?? null
  } catch {
    return null
  }
}

export function loadAllLastRanges(): Record<string, QuestionRange> {
  try {
    const raw = localStorage.getItem(KEYS.LAST_RANGE)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    return parsed as Record<string, QuestionRange>
  } catch {
    return {}
  }
}

export function saveAllLastRanges(ranges: Record<string, QuestionRange>): void {
  try {
    if (Object.keys(ranges).length === 0) {
      localStorage.removeItem(KEYS.LAST_RANGE)
    } else {
      localStorage.setItem(KEYS.LAST_RANGE, JSON.stringify(ranges))
    }
  } catch {
    // ignore storage errors
  }
}

export function clearSession(): void {
  localStorage.removeItem(KEYS.SESSION)
}

// ─── Flagged questions (per exam key) ────────────────────────────────────────

export type FlagStore = Record<string, number[]>

export function loadFlags(): FlagStore {
  try {
    const raw = localStorage.getItem(KEYS.FLAGS)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    const out: FlagStore = {}
    for (const [key, ids] of Object.entries(parsed)) {
      if (!Array.isArray(ids)) continue
      const clean = ids.filter((id): id is number => typeof id === 'number' && Number.isFinite(id))
      if (clean.length > 0) out[key] = clean
    }
    return out
  } catch {
    return {}
  }
}

export function saveFlags(flags: FlagStore): void {
  try {
    const nonEmpty = Object.fromEntries(Object.entries(flags).filter(([, ids]) => ids.length > 0))
    if (Object.keys(nonEmpty).length === 0) {
      localStorage.removeItem(KEYS.FLAGS)
    } else {
      localStorage.setItem(KEYS.FLAGS, JSON.stringify(nonEmpty))
    }
  } catch {
    // ignore storage errors
  }
}

// ─── Analytics / History ─────────────────────────────────────────────────────

export function loadAnalytics(): AnalyticsStore {
  try {
    const raw = localStorage.getItem(KEYS.ANALYTICS)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    return parsed as AnalyticsStore
  } catch {
    return {}
  }
}

export function saveAnalytics(store: AnalyticsStore): void {
  try {
    localStorage.setItem(KEYS.ANALYTICS, JSON.stringify(store))
  } catch {
    try {
      const pruned: AnalyticsStore = {}
      for (const [key, data] of Object.entries(store)) {
        pruned[key] = {
          ...data,
          sessions: data.sessions.slice(-25),
        }
      }
      localStorage.setItem(KEYS.ANALYTICS, JSON.stringify(pruned))
    } catch {
      // ignore if still unavailable
    }
  }
}

export function clearAnalytics(): void {
  localStorage.removeItem(KEYS.ANALYTICS)
}

// ─── Language ─────────────────────────────────────────────────────────────────

export type Lang = 'it' | 'en'

export function saveLang(lang: Lang): void {
  localStorage.setItem(KEYS.LANG, lang)
}

export function loadLang(): Lang {
  const saved = localStorage.getItem(KEYS.LANG)
  if (saved === 'it' || saved === 'en') return saved
  return navigator.language.startsWith('it') ? 'it' : 'en'
}

// ─── Theme ────────────────────────────────────────────────────────────────────

export type Theme = 'light' | 'dark'

export function saveTheme(theme: Theme): void {
  localStorage.setItem(KEYS.THEME, theme)
}

export function loadTheme(): Theme {
  const saved = localStorage.getItem(KEYS.THEME)
  if (saved === 'light' || saved === 'dark') return saved
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

// ─── AI API key ───────────────────────────────────────────────────────────────

export function saveApiKey(key: string): void {
  localStorage.setItem(KEYS.API_KEY, key)
}

export function loadApiKey(): string {
  return localStorage.getItem(KEYS.API_KEY) ?? ''
}

export function clearApiKey(): void {
  localStorage.removeItem(KEYS.API_KEY)
}

// ─── AI model ─────────────────────────────────────────────────────────────────

export function saveAiModel(model: string): void {
  localStorage.setItem(KEYS.AI_MODEL, model)
}

export function loadAiModel(): string {
  return localStorage.getItem(KEYS.AI_MODEL) ?? DEFAULT_MODEL
}

export function clearAiModel(): void {
  localStorage.removeItem(KEYS.AI_MODEL)
}
